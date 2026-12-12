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
    const { quotaCountsSubmitted } = await this.settings.get<{ quotaCountsSubmitted: boolean }>(
      'registration.config',
    );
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
    return new Map(rows.map((r) => [r.targetId, r._count._all]));
  }
  async row(id: string, tx: Prisma.TransactionClient = this.db.client, lock = false) {
    if (lock) await tx.$queryRaw`SELECT id FROM events WHERE id=${id} FOR UPDATE`;
    const row = await tx.event.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  private async view(row: Event, occupied?: number) {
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
  async list(q: AdminEventQueryDto) {
    const range = businessRange(q);
    const def = await this.db.client.locale.findFirstOrThrow({ where: { isDefault: true } });
    const where: Prisma.EventWhereInput = {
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
    const occupied = await this.occupied(rows.map((r) => r.id));
    return pageResult(
      await Promise.all(rows.map((r) => this.view(r, occupied.get(r.id) ?? 0))),
      total,
      q,
    );
  }
  private async validate(
    row: EventInputDto | Event,
    tx: Prisma.TransactionClient,
    p: Principal,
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
    if (row.coverFileId) {
      const f = await this.files.reference(tx, p, row.coverFileId, ['CONTENT_IMAGE']);
      if (f.bucket !== 'PUBLIC' || !f.mime.startsWith('image/'))
        throw new BizException('FILE_NOT_READY');
    }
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
  async save(input: EventInputDto | EventPatchDto, p: Principal, actor: AuditActor, id?: string) {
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
          const old = id ? await this.row(id, tx, true) : null;
          if (old?.deletedAt) throw new BizException('INVALID_STATE_TRANSITION');
          if (old && old.version !== (input as EventPatchDto).version)
            throw new BizException('VERSION_CONFLICT', 409, { version: old.version });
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
          for (const field of ['description', 'notes'])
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
          await this.validate(next as unknown as Event, tx, p, !!old && old.status !== 'DRAFT');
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
    await this.changes.changed('EVENT', result.saved);
    return this.view(result.saved);
  }
  async action(
    id: string,
    action: 'publish' | 'archive' | 'delete' | 'restore',
    p: Principal,
    actor: AuditActor,
  ) {
    const row = await this.db.client.$transaction(
      async (tx) => {
        const old = await this.row(id, tx, true);
        if (action === 'restore' ? !old.deletedAt : !!old.deletedAt)
          throw new BizException('INVALID_STATE_TRANSITION');
        if (action === 'publish') await this.validate(old, tx, p, true);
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
    await this.changes.changed('EVENT', row);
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
