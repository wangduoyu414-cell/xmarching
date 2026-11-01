import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Prisma, Season } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { LText, validateLText } from '../../common/i18n';
import { parseSort, pageResult } from '../../common/pagination';
import { ContentPresentation } from '../content/presentation';
import { manualTranslationMeta } from '../content/translation-meta';
import { TranslationStore } from '../content/translation-store';
import { Translations } from '../content/translations';
import { RichText } from '../content/rich-text';
import { SeasonInputDto, SeasonPatchDto, SeasonQueryDto } from './season.dto';
@Injectable()
export class Seasons {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly presentation: ContentPresentation,
    private readonly changes: TranslationStore,
    private readonly translations: Translations,
    private readonly rich: RichText,
  ) {}
  private async lock(tx: Prisma.TransactionClient) {
    await tx.sequence.upsert({
      where: { name: 'season-current' },
      update: {},
      create: { name: 'season-current', value: 0 },
    });
    await tx.$queryRaw`SELECT name FROM sequences WHERE name='season-current' FOR UPDATE`;
  }
  async row(id: string, tx: Prisma.TransactionClient = this.db.client) {
    const row = await tx.season.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  private async view(row: Season) {
    return { ...row, ...(await this.presentation.metadata(row, [row.name])) };
  }
  async detail(id: string) {
    return this.view(await this.row(id));
  }
  async list(q: SeasonQueryDto) {
    const def = await this.db.client.locale.findFirstOrThrow({ where: { isDefault: true } });
    const where: Prisma.SeasonWhereInput = {
      deletedAt: q.deleted ? { not: null } : null,
      status: q.status,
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
      this.db.client.season.findMany({
        where,
        orderBy: parseSort(q.sort, ['year'], '-year'),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.season.count({ where }),
    ]);
    return pageResult(await Promise.all(rows.map((r) => this.view(r))), total, q);
  }
  private async clearCurrent(tx: Prisma.TransactionClient, except: string, actor: AuditActor) {
    const rows = await tx.season.findMany({ where: { isCurrent: true, id: { not: except } } });
    for (const old of rows) {
      const saved = await tx.season.update({
        where: { id: old.id },
        data: { isCurrent: false, version: { increment: 1 }, updatedBy: actor.adminId },
      });
      await this.audit.write(
        {
          ...actor,
          action: 'season.current.clear',
          resourceType: 'seasons',
          resourceId: old.id,
          before: old,
          after: saved,
        },
        tx,
      );
    }
    return rows;
  }
  async save(input: SeasonInputDto | SeasonPatchDto, actor: AuditActor, id?: string) {
    const locales = await this.db.client.locale.findMany();
    for (const field of ['name', 'notice', 'scheduleNote'] as const)
      if (input[field] !== undefined) validateLText(input[field], locales);
    let result: { saved: Season; changed: Season[] };
    try {
      result = await this.db.client.$transaction(
        async (tx) => {
          await this.lock(tx);
          if (id) await tx.$queryRaw`SELECT id FROM seasons WHERE id=${id} FOR UPDATE`;
          const old = id ? await this.row(id, tx) : null;
          if (old?.deletedAt) throw new BizException('INVALID_STATE_TRANSITION');
          if (old && old.version !== (input as SeasonPatchDto).version)
            throw new BizException('VERSION_CONFLICT', 409, { version: old.version });
          const name = { ...((old?.name as LText) ?? {}), ...input.name },
            notice = this.rich.localized({ ...((old?.notice as LText) ?? {}), ...input.notice }),
            scheduleNote = { ...((old?.scheduleNote as LText) ?? {}), ...input.scheduleNote };
          validateLText(name, locales, true, 'name');
          const first = (await tx.season.count({ where: { deletedAt: null } })) === 0;
          const isCurrent = first ? true : (input.isCurrent ?? old?.isCurrent ?? false);
          if (old?.isCurrent && !isCurrent)
            throw new BizException('VALIDATION_FAILED', 400, [
              {
                field: 'isCurrent',
                message: 'Select another current season before clearing this one',
              },
            ]);
          const newId = old?.id ?? ulid(),
            changed = isCurrent ? await this.clearCurrent(tx, newId, actor) : [];
          const data = {
            year: input.year ?? old!.year,
            name,
            notice,
            scheduleNote,
            isCurrent,
            sort: input.sort ?? old?.sort ?? 0,
            updatedBy: actor.adminId,
            translationMeta: manualTranslationMeta(
              old ?? {},
              { name, notice, scheduleNote },
              ['name', 'notice', 'scheduleNote'],
              old?.translationMeta,
              locales,
            ) as unknown as Prisma.InputJsonValue,
          };
          const saved = old
            ? await tx.season.update({
                where: { id },
                data: { ...data, version: { increment: 1 } },
              })
            : await tx.season.create({
                data: { ...data, id: newId, createdBy: actor.adminId, status: 'DRAFT' },
              });
          await this.audit.write(
            {
              ...actor,
              action: old ? 'season.update' : 'season.create',
              resourceType: 'seasons',
              resourceId: newId,
              before: old ?? undefined,
              after: saved,
            },
            tx,
          );
          return { saved, changed: [...changed, ...(old ? [old] : [])] };
        },
        { isolationLevel: 'ReadCommitted' },
      );
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002')
        throw new BizException('VALIDATION_FAILED', 400, [
          { field: 'year', message: 'Year already exists' },
        ]);
      throw e;
    }
    for (const row of [...result.changed, result.saved]) await this.changes.changed('SEASON', row);
    return this.view(result.saved);
  }
  async action(
    id: string,
    action: 'publish' | 'delete' | 'restore' | 'current',
    actor: AuditActor,
  ) {
    const result = await this.db.client.$transaction(
      async (tx) => {
        await this.lock(tx);
        await tx.$queryRaw`SELECT id FROM seasons WHERE id=${id} FOR UPDATE`;
        const old = await this.row(id, tx);
        if (action === 'restore' ? !old.deletedAt : !!old.deletedAt)
          throw new BizException('INVALID_STATE_TRANSITION');
        if (
          action === 'delete' &&
          (old.isCurrent ||
            (await tx.event.count({ where: { seasonId: old.id } })) ||
            (await tx.article.count({ where: { seasonId: old.id } })))
        )
          throw new BizException('INVALID_STATE_TRANSITION');
        if (action === 'publish') validateLText(old.name, await tx.locale.findMany(), true, 'name');
        const changed = action === 'current' ? await this.clearCurrent(tx, old.id, actor) : [];
        const saved = await tx.season.update({
          where: { id },
          data: {
            ...(action === 'publish'
              ? { status: 'PUBLISHED' }
              : action === 'current'
                ? { isCurrent: true }
                : action === 'delete'
                  ? { deletedAt: new Date() }
                  : { deletedAt: null }),
            updatedBy: actor.adminId,
            version: { increment: 1 },
          },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'season.' + action,
            resourceType: 'seasons',
            resourceId: id,
            before: old,
            after: saved,
          },
          tx,
        );
        if (action === 'publish') await this.translations.prepareAuto(tx, 'SEASON', id, actor);
        return { saved, changed };
      },
      { isolationLevel: 'ReadCommitted' },
    );
    for (const row of [...result.changed, result.saved]) await this.changes.changed('SEASON', row);
    await this.translations.wake();
    return this.view(result.saved);
  }
  async sort(items: { id: string; sort: number }[], actor: AuditActor) {
    const rows = await this.db.client.$transaction(
      async (tx) => {
        await this.lock(tx);
        const rows: Season[] = [];
        for (const item of [...items].sort((a, b) => a.id.localeCompare(b.id))) {
          const row = await this.row(item.id, tx);
          if (row.deletedAt) throw new BizException('NOT_FOUND');
          rows.push(
            await tx.season.update({
              where: { id: item.id },
              data: { sort: item.sort, version: { increment: 1 }, updatedBy: actor.adminId },
            }),
          );
        }
        await this.audit.write(
          { ...actor, action: 'season.sort', resourceType: 'seasons', after: { items } },
          tx,
        );
        return rows;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    for (const row of rows) await this.changes.changed('SEASON', row);
  }
}
