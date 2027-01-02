import { assertEditorFields } from '../content/editor-policy';
import { validateDraftFiles } from '../content/article-draft';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { businessRange } from '../../common/date-range';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { RedisStore } from '../../infra/redis';
import { Event, Prisma } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { LText, validateLText } from '../../common/i18n';
import { parseSort, pageResult } from '../../common/pagination';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import { Settings } from '../site/settings';
import { Prices } from '../site/prices';
import { Jobs } from '../../jobs/jobs';
import { ContentPresentation } from '../content/presentation';
import { manualTranslationMeta, TranslationMeta, aggregateMeta } from '../content/translation-meta';
import { TranslationStore, TRANSLATABLE, textFields } from '../content/translation-store';
import { Translations } from '../content/translations';
import { RichText } from '../content/rich-text';
import { eventState, validateEventTiming } from './event-state';
import {
  assertEventDraftVersion,
  eventCopy,
  eventDraftState,
  eventPreviewVersion,
  EventPreviewVersion,
  normalizeEventCopy,
} from './event-draft';
import {
  EVENT_COPY_FIELDS,
  EventDraftFieldsDto,
  EventDraftSaveDto,
  EventDraftVersionDto,
  EventInputDto,
  EventPatchDto,
  AdminEventQueryDto,
  EventDivisionDto,
  EventVenueDto,
} from './event.dto';
const textKeys = [
  'name',
  'summary',
  'description',
  'city',
  'feeNote',
  'notes',
  'organizer',
] as const;
const nullable = [
  'organizer',
  'officialUrl',
  'coverFileId',
  'mapUrl',
  'priceBase',
  'feeNote',
  'memberDiscountRate',
  'registrationOpensAt',
  'registrationClosesAt',
  'quota',
  'registrationStatusOverride',
] as const;
const dates = ['startAt', 'endAt', 'registrationOpensAt', 'registrationClosesAt'] as const;
const flatten = (row: Record<string, unknown>) =>
  Object.fromEntries(textFields(row, TRANSLATABLE.EVENT).map((f) => [f.path.join('.'), f.value]));
// Division rows may move; field provenance follows their stable code, not the former array index.
function translationBefore(old: Event | null, divisions: EventDivisionDto[]) {
  const meta = structuredClone(old?.translationMeta ?? {}) as unknown as Record<
    string,
    TranslationMeta
  >;
  const previous = (old?.divisions ?? []) as unknown as EventDivisionDto[];
  for (const value of Object.values(meta))
    if (value.fields) {
      const remapped = Object.fromEntries(
        Object.entries(value.fields).filter(([key]) => !key.startsWith('divisions.')),
      );
      previous.forEach((d, index) => {
        const target = divisions.findIndex((v) => v.code === d.code);
        if (target >= 0 && value.fields?.[`divisions.${index}.name`])
          remapped[`divisions.${target}.name`] = value.fields[`divisions.${index}.name`];
      });
      Object.assign(value, aggregateMeta(remapped, value.updatedAt));
    }
  return {
    before: flatten({
      ...old,
      divisions: divisions.map((d) => previous.find((v) => v.code === d.code) ?? { name: {} }),
    }),
    meta,
  };
}
@Injectable()
export class Events implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    private readonly redis: RedisStore,
    private readonly audit: Audit,
    private readonly presentation: ContentPresentation,
    private readonly changes: TranslationStore,
    private readonly translations: Translations,
    private readonly rich: RichText,
    private readonly files: Files,
    private readonly prices: Prices,
    private readonly settings: Settings,
    private readonly jobs: Jobs,
  ) {
    jobs.register('content.registrationWindowTick', () => this.windowTick());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('content.registrationWindowTick', 60000);
  }
  async occupied(ids: string[], tx: Prisma.TransactionClient = this.db.client) {
    if (!ids.length) return new Map<string, number>();
    return (await this.registrationSummary(ids, tx)).occupied;
  }
  async registrationSummary(ids: string[], tx: Prisma.TransactionClient = this.db.client) {
    const { quotaCountsSubmitted, maxAttachments } = await this.settings.get<{
      quotaCountsSubmitted: boolean;
      maxAttachments: number;
    }>('registration.config', tx);
    const rows = await tx.registration.groupBy({
      by: ['targetId'],
      where: {
        targetType: 'EVENT',
        targetId: { in: ids },
        status: {
          in: quotaCountsSubmitted
            ? ['SUBMITTED', 'AWAITING_PAYMENT', 'CONFIRMED']
            : ['AWAITING_PAYMENT', 'CONFIRMED'],
        },
      },
      _count: { _all: true },
    });
    return { occupied: new Map(rows.map((r) => [r.targetId, r._count._all])), maxAttachments };
  }
  async row(id: string, tx: Prisma.TransactionClient = this.db.client, lock = false) {
    if (lock) await tx.$queryRaw`SELECT id FROM events WHERE id=${id} FOR UPDATE`;
    const row = await tx.event.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  private async view(row: Event, occupied?: number, hasDraft?: boolean) {
    const state = eventState(row, occupied ?? (await this.occupied([row.id])).get(row.id) ?? 0);
    // 裁判名单、评分说明和成绩发布时间由成绩问询接口管理，不随活动编辑接口返回。
    const {
      judgeNames: _names,
      scoringExplanation: _explanation,
      resultsPublishedAt: _publishedAt,
      ...event
    } = row;
    return {
      ...event,
      hasDraft:
        hasDraft ??
        !!(await this.db.client.eventEditorialDraft.findFirst({
          where: { eventId: row.id, baseVersion: { not: null } },
          select: { eventId: true },
        })),
      coverFileId: await this.presentation.fileRef(row.coverFileId),
      memberDiscountRate: row.memberDiscountRate === null ? null : Number(row.memberDiscountRate),
      phase: state.phase,
      registrationStatus: state.registrationStatus,
      quarter: state.quarter,
      ...(await this.presentation.metadata(row, [row.name])),
    };
  }
  async detail(id: string) {
    return this.view(await this.row(id));
  }
  private async draftView(state: ReturnType<typeof eventDraftState>) {
    return { ...state, cover: await this.presentation.fileRef(state.fields.coverFileId ?? null) };
  }
  async draft(id: string) {
    const state = await this.db.client.$transaction(
      async (tx) =>
        eventDraftState(
          await this.row(id, tx),
          await tx.eventEditorialDraft.findUnique({ where: { eventId: id } }),
        ),
      { isolationLevel: 'RepeatableRead' },
    );
    return this.draftView(state);
  }
  async previewVersion(
    id: string,
    expected: Partial<EventPreviewVersion> = {},
  ): Promise<EventPreviewVersion> {
    return this.db.client.$transaction(
      async (tx) => {
        const row = await this.row(id, tx);
        const draft = await tx.eventEditorialDraft.findUnique({
          where: { eventId: id },
          select: { draftVersion: true, baseVersion: true },
        });
        return eventPreviewVersion(row, draft, expected);
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  async previewRow(id: string, expected: EventPreviewVersion) {
    return this.db.client.$transaction(
      async (tx) => {
        const row = await this.row(id, tx);
        const draft = await tx.eventEditorialDraft.findUnique({ where: { eventId: id } });
        eventPreviewVersion(row, draft, expected);
        if (!draft?.fields) return row;
        const fields = normalizeEventCopy(
          eventDraftState(row, draft).fields,
          await tx.locale.findMany(),
          this.rich,
        );
        return { ...row, ...fields };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  private async validateCopyFiles(
    tx: Prisma.TransactionClient,
    p: Principal,
    fields: EventDraftFieldsDto,
    retained: EventDraftFieldsDto[],
  ) {
    const images = (copy: EventDraftFieldsDto) => ({
      coverFileId: copy.coverFileId,
      content: copy.description,
    });
    await validateDraftFiles(tx, p, images(fields), retained.map(images), this.files, this.rich);
  }
  // All changes serialize on the parent event, even before the first draft exists.
  private async lockedDraft(
    tx: Prisma.TransactionClient,
    id: string,
    input: EventDraftVersionDto,
    action: 'save' | 'discard' | 'apply',
  ) {
    const row = await this.row(id, tx, true);
    const state = eventDraftState(
      row,
      await tx.eventEditorialDraft.findUnique({ where: { eventId: id } }),
    );
    assertEventDraftVersion(state, input, action);
    return { row, state };
  }
  private async writeDraft(
    tx: Prisma.TransactionClient,
    row: Event,
    actor: AuditActor,
    draftVersion: number,
    fields: EventDraftFieldsDto | null,
  ) {
    // A cleared draft keeps its counter, so a stale review can never target a later draft.
    const data = {
      baseVersion: fields ? row.version : null,
      draftVersion: draftVersion + 1,
      fields: fields ? (fields as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
      updatedBy: actor.adminId,
    };
    return tx.eventEditorialDraft.upsert({
      where: { eventId: row.id },
      create: { eventId: row.id, ...data },
      update: data,
    });
  }
  async saveDraftIn(
    tx: Prisma.TransactionClient,
    id: string,
    input: EventDraftSaveDto,
    p: Principal,
    actor: AuditActor,
  ) {
    assertEditorFields(p, 'event', input.fields);
    const { row, state } = await this.lockedDraft(tx, id, input, 'save');
    const fields = normalizeEventCopy(
      input.fields,
      await tx.locale.findMany(),
      this.rich,
      state.fields,
    );
    await this.validateCopyFiles(tx, p, fields, [eventCopy(row), state.fields]);
    const draft = await this.writeDraft(tx, row, actor, state.draftVersion, fields);
    await this.audit.write(
      {
        ...actor,
        action: 'event.draft.save',
        resourceType: 'events',
        resourceId: id,
        after: { baseVersion: row.version, draftVersion: draft.draftVersion },
      },
      tx,
    );
    return eventDraftState(row, draft);
  }
  async saveDraft(id: string, input: EventDraftSaveDto, p: Principal, actor: AuditActor) {
    const result = await this.db.client.$transaction(
      (tx) => this.saveDraftIn(tx, id, input, p, actor),
      { isolationLevel: 'ReadCommitted' },
    );
    return this.draftView(result);
  }
  async discardDraft(id: string, input: EventDraftVersionDto, p: Principal, actor: AuditActor) {
    if (!p.permissions.includes('event:publish')) throw new BizException('FORBIDDEN');
    const result = await this.db.client.$transaction(
      async (tx) => {
        const { row, state } = await this.lockedDraft(tx, id, input, 'discard');
        const draft = await this.writeDraft(tx, row, actor, state.draftVersion, null);
        await this.audit.write(
          {
            ...actor,
            action: 'event.draft.discard',
            resourceType: 'events',
            resourceId: id,
            after: { baseVersion: state.baseVersion, draftVersion: draft.draftVersion },
          },
          tx,
        );
        return eventDraftState(row, draft);
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return this.draftView(result);
  }
  async applyDraft(id: string, input: EventDraftVersionDto, p: Principal, actor: AuditActor) {
    if (!p.permissions.includes('event:publish')) throw new BizException('FORBIDDEN');
    const saved = await this.db.client.$transaction(
      async (tx) => {
        const { row, state } = await this.lockedDraft(tx, id, input, 'apply');
        const locales = await tx.locale.findMany();
        const fields = normalizeEventCopy(state.fields, locales, this.rich);
        await this.validateCopyFiles(tx, p, fields, [state.fields]);
        const next = { ...row, ...fields };
        await this.validate(next, tx, true);
        const copyText = ['name', 'summary', 'description'];
        const meta = manualTranslationMeta(row, next, copyText, row.translationMeta, locales);
        const updated = await tx.event.update({
          where: { id },
          data: {
            ...fields,
            version: { increment: 1 },
            updatedBy: actor.adminId,
            translationMeta: meta as unknown as Prisma.InputJsonValue,
          },
        });
        await this.writeDraft(tx, row, actor, state.draftVersion, null);
        await this.audit.write(
          {
            ...actor,
            action: 'event.draft.apply',
            resourceType: 'events',
            resourceId: id,
            before: { ...eventCopy(row), version: row.version },
            after: {
              ...eventCopy(updated),
              version: updated.version,
              draftVersion: state.draftVersion,
            },
          },
          tx,
        );
        await this.translations.prepareAuto(tx, 'EVENT', id, actor, copyText);
        return updated;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changes.changed('EVENT', saved);
    await this.translations.wake();
    return this.view(saved, undefined, false);
  }
  async list(q: AdminEventQueryDto) {
    const range = businessRange(q);
    const def = await this.db.client.locale.findFirstOrThrow({ where: { isDefault: true } });
    const where: Prisma.EventWhereInput = {
      ...(q.queue === 'REVIEW' ? { editorialDraft: { is: { baseVersion: { not: null } } } } : {}),
      deletedAt: q.deleted ? { not: null } : null,
      status: q.status,
      seasonId: q.seasonId,
      registrationMode: q.registrationMode,
      allianceRole: q.allianceRole,
      country: q.country,
      ...(q.from || q.to ? { startAt: range } : {}),
      ...(q.q
        ? {
            OR: [
              { name: { path: `$."${def.code}"`, string_contains: q.q } },
              { name: { path: '$.en', string_contains: q.q } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.client.event.findMany({
        where,
        orderBy: parseSort(q.sort, ['startAt', 'sort', 'createdAt'], 'startAt'),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.event.count({ where }),
    ]);
    const ids = rows.map((r) => r.id);
    const [occupied, drafts] = await Promise.all([
      this.occupied(ids),
      this.db.client.eventEditorialDraft.findMany({
        where: { eventId: { in: ids }, baseVersion: { not: null } },
        select: { eventId: true },
      }),
    ]);
    const pending = new Set(drafts.map((draft) => draft.eventId));
    return pageResult(
      await Promise.all(rows.map((r) => this.view(r, occupied.get(r.id) ?? 0, pending.has(r.id)))),
      total,
      q,
    );
  }
  private async validate(
    row: EventInputDto | Event,
    tx: Prisma.TransactionClient,
    publishing: boolean,
  ) {
    const timing = {
      ...row,
      startAt: new Date(row.startAt),
      endAt: new Date(row.endAt),
      registrationOpensAt: row.registrationOpensAt ? new Date(row.registrationOpensAt) : null,
      registrationClosesAt: row.registrationClosesAt ? new Date(row.registrationClosesAt) : null,
      registrationMode: row.registrationMode ?? 'CONTACT',
      registrationStatusOverride: row.registrationStatusOverride ?? null,
      quota: row.quota ?? null,
    };
    validateEventTiming(timing, publishing);
    await tx.$queryRaw`SELECT id FROM seasons WHERE id=${row.seasonId} FOR UPDATE`;
    const season = await tx.season.findFirst({ where: { id: row.seasonId, deletedAt: null } });
    if (!season || (publishing && season.status !== 'PUBLISHED'))
      throw new BizException('VALIDATION_FAILED', 400, [
        {
          field: 'seasonId',
          message: 'Existing season required; publish the season before its events',
        },
      ]);
    if (!(await tx.country.findUnique({ where: { code: row.country } })))
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'country', message: 'Unknown country' },
      ]);
    await this.prices.validate(row.priceBase, row.priceOverrides as Record<string, number>);
    const locales = await tx.locale.findMany();
    validateLText(row.name, locales, true, 'name');
    const venue = row.venue as unknown as EventVenueDto;
    if ((venue.lat === null) !== (venue.lng === null))
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'venue', message: 'Coordinates must be supplied together' },
      ]);
    for (const d of row.divisions as unknown as EventDivisionDto[]) {
      validateLText(d.name, locales, true, 'divisions.' + d.code + '.name');
      await this.prices.validate(d.priceBase, d.priceOverrides);
    }
  }
  async save(
    input: EventInputDto | EventPatchDto,
    p: Principal,
    actor: AuditActor,
    id?: string,
    beforeCreate?: (tx: Prisma.TransactionClient) => Promise<void>,
  ) {
    assertEditorFields(p, 'event', input, !id);
    const locales = await this.db.client.locale.findMany();
    const raw = Object.fromEntries(
      Object.entries(input).filter(([k, v]) => k !== 'version' && v !== undefined),
    );
    for (const [key, value] of Object.entries(raw))
      if (value === null && !nullable.includes(key as (typeof nullable)[number]))
        throw new BizException('VALIDATION_FAILED');
    for (const f of textFields(raw, TRANSLATABLE.EVENT))
      validateLText(f.value, locales, false, f.path.join('.'));
    let result: { saved: Event; old: Event | null };
    try {
      result = await this.db.client.$transaction(
        async (tx) => {
          if (!id) await beforeCreate?.(tx);
          const old = id ? await this.row(id, tx, true) : null;
          if (old?.deletedAt) throw new BizException('INVALID_STATE_TRANSITION');
          if (old && old.version !== (input as EventPatchDto).version)
            throw new BizException('VERSION_CONFLICT', 409, { version: old.version });
          const publicCopy = old && old.status !== 'DRAFT';
          if (
            publicCopy &&
            (!p.permissions.includes('event:write') || EVENT_COPY_FIELDS.some((key) => key in raw))
          )
            throw new BizException('FORBIDDEN', 403, { reason: 'USE_EDITORIAL_DRAFT' });
          const next: Record<string, unknown> = { ...old, ...raw };
          for (const field of nullable) if (next[field] === undefined) next[field] = null;
          for (const field of textKeys) {
            next[field] =
              raw[field] === null ||
              ((field === 'feeNote' || field === 'organizer') &&
                raw[field] === undefined &&
                old?.[field] == null)
                ? null
                : { ...((old?.[field] ?? {}) as LText), ...((raw[field] ?? {}) as LText) };
          }
          for (const field of publicCopy ? ['notes'] : ['description', 'notes'])
            next[field] = this.rich.localized(next[field] as LText);
          for (const field of ['venue', 'seo'] as const) {
            const prev = (old?.[field] ?? {}) as Record<string, unknown>,
              patch = (raw[field] ?? {}) as Record<string, unknown>;
            next[field] = { ...prev, ...patch };
            for (const name of field === 'venue' ? ['name', 'address'] : ['title', 'description'])
              (next[field] as Record<string, unknown>)[name] = {
                ...((prev[name] ?? {}) as LText),
                ...((patch[name] ?? {}) as LText),
              };
          }
          const divisions = (input.divisions ??
            old?.divisions ??
            []) as unknown as EventDivisionDto[];
          next.divisions = divisions.map((d) => ({
            ...d,
            name: {
              ...((old?.divisions as unknown as EventDivisionDto[] | undefined)?.find(
                (v) => v.code === d.code,
              )?.name ?? {}),
              ...d.name,
            },
          }));
          for (const field of dates)
            if (typeof next[field] === 'string') next[field] = new Date(next[field] as string);
          next.feeUnit ??= 'PER_TEAM';
          next.registrationMode ??= 'CONTACT';
          next.allianceRole ??= 'HOST';
          next.datePrecision ??= 'DAY';
          next.sort ??= 0;
          await this.validate(next as unknown as Event, tx, !!publicCopy);
          if (!publicCopy)
            await this.validateCopyFiles(
              tx,
              p,
              eventCopy(next as unknown as Event),
              old ? [eventCopy(old)] : [],
            );
          const prior = translationBefore(old, next.divisions as EventDivisionDto[]),
            after = flatten(next);
          const data: Record<string, unknown> = {
            ...next,
            translationMeta: manualTranslationMeta(
              prior.before,
              after,
              [...new Set([...Object.keys(prior.before), ...Object.keys(after)])],
              prior.meta,
              locales,
            ),
            updatedBy: actor.adminId,
          };
          for (const key of [
            'id',
            'createdAt',
            'updatedAt',
            'createdBy',
            'deletedAt',
            'version',
            'status',
            'publishedAt',
          ])
            delete data[key];
          if (publicCopy) for (const key of EVENT_COPY_FIELDS) delete data[key];
          if (data.feeNote === null) data.feeNote = Prisma.DbNull;
          if (data.organizer === null) data.organizer = Prisma.DbNull;
          const saved = old
            ? await tx.event.update({
                where: { id },
                data: { ...data, version: { increment: 1 } } as Prisma.EventUpdateInput,
              })
            : await tx.event.create({
                data: {
                  ...data,
                  id: ulid(),
                  createdBy: actor.adminId,
                  status: 'DRAFT',
                } as Prisma.EventCreateInput,
              });
          await this.audit.write(
            {
              ...actor,
              action: old ? 'event.update' : 'event.create',
              resourceType: 'events',
              resourceId: saved.id,
              before: old ?? undefined,
              after: saved,
            },
            tx,
          );
          return { saved, old };
        },
        { isolationLevel: 'ReadCommitted' },
      );
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new BizException('SLUG_TAKEN');
      throw e;
    }
    if (result.old) await this.changes.changed('EVENT', result.old);
    await this.changes.changed('EVENT', result.saved, {
      eventTargetChanged: !!result.old && result.old.slug !== result.saved.slug,
    });
    return this.view(result.saved);
  }
  async action(
    id: string,
    action: 'publish' | 'archive' | 'delete' | 'restore',
    p: Principal,
    actor: AuditActor,
    expectedVersion?: number,
  ) {
    const row = await this.db.client.$transaction(
      async (tx) => {
        const old = await this.row(id, tx, true);
        if (action === 'restore' ? !old.deletedAt : !!old.deletedAt)
          throw new BizException('INVALID_STATE_TRANSITION');
        if (action === 'publish') {
          if (!p.permissions.includes('event:publish')) throw new BizException('FORBIDDEN');
          if (expectedVersion === undefined) throw new BizException('VALIDATION_FAILED');
          if (expectedVersion !== old.version)
            throw new BizException('VERSION_CONFLICT', 409, { version: old.version });
          if (old.status === 'PUBLISHED') throw new BizException('INVALID_STATE_TRANSITION');
          await this.validate(old, tx, true);
          const fields = eventCopy(old);
          await this.validateCopyFiles(tx, p, fields, [fields]);
        }
        if (action === 'archive' && old.status !== 'PUBLISHED')
          throw new BizException('INVALID_STATE_TRANSITION');
        const saved = await tx.event.update({
          where: { id },
          data: {
            ...(action === 'publish'
              ? { status: 'PUBLISHED', publishedAt: old.publishedAt ?? new Date() }
              : action === 'archive'
                ? { status: 'ARCHIVED' }
                : action === 'delete'
                  ? { deletedAt: new Date() }
                  : { deletedAt: null }),
            version: { increment: 1 },
            updatedBy: actor.adminId,
          },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'event.' + action,
            resourceType: 'events',
            resourceId: id,
            before: old,
            after: saved,
          },
          tx,
        );
        if (action === 'publish') await this.translations.prepareAuto(tx, 'EVENT', id, actor);
        return saved;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changes.changed('EVENT', row, {
      eventTargetChanged: action === 'delete' || action === 'restore',
    });
    await this.translations.wake();
    return this.view(row);
  }
  async sort(items: { id: string; sort: number }[], actor: AuditActor) {
    const rows = await this.db.client.$transaction(
      async (tx) => {
        const rows: Event[] = [];
        for (const item of [...items].sort((a, b) => a.id.localeCompare(b.id))) {
          const old = await this.row(item.id, tx, true);
          if (old.deletedAt) throw new BizException('NOT_FOUND');
          rows.push(
            await tx.event.update({
              where: { id: item.id },
              data: { sort: item.sort, version: { increment: 1 }, updatedBy: actor.adminId },
            }),
          );
        }
        await this.audit.write(
          { ...actor, action: 'event.sort', resourceType: 'events', after: { items } },
          tx,
        );
        return rows;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    for (const row of rows) await this.changes.changed('EVENT', row);
  }
  async windowTick() {
    let after: string | undefined;
    for (;;) {
      const rows = await this.db.client.event.findMany({
        where: { status: 'PUBLISHED', deletedAt: null, ...(after ? { id: { gt: after } } : {}) },
        orderBy: { id: 'asc' },
        take: 200,
      });
      const occupied = await this.occupied(rows.map((r) => r.id));
      for (const row of rows) {
        const state = eventState(row, occupied.get(row.id) ?? 0),
          key = 'event-window:' + row.id,
          value = state.phase + ':' + state.registrationStatus;
        if ((await this.redis.client.get(key)) !== value) {
          await this.changes.changed('EVENT', row);
          await this.redis.client.set(key, value, 'EX', 86400 * 30);
        }
      }
      if (rows.length < 200) break;
      after = rows.at(-1)!.id;
    }
  }
}
