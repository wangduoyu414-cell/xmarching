import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { MembershipLevel, Prisma } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { validateLText, LText } from '../../common/i18n';
import { pageResult, parseSort } from '../../common/pagination';
import { RichText } from '../content/rich-text';
import { Jobs } from '../../jobs/jobs';
import { manualTranslationMeta, translationStatus } from '../content/translation-meta';
import {
  MemberLevelInputDto,
  MemberLevelPatchDto,
  MemberLevelQueryDto,
  MemberLevelSortDto,
} from './levels.dto';
@Injectable()
export class MembershipLevels {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
    private readonly rich: RichText,
  ) {}
  private async view(row: MembershipLevel) {
    const [locales, authors] = await Promise.all([
      this.db.client.locale.findMany(),
      this.db.client.admin.findMany({
        where: { id: { in: [row.createdBy, row.updatedBy].filter((v): v is string => !!v) } },
      }),
    ]);
    return {
      ...row,
      registrationDiscountRate: row.registrationDiscountRate?.toNumber() ?? null,
      translationStatus: translationStatus([row.name], row.translationMeta, locales),
      createdByName: authors.find((a) => a.id === row.createdBy)?.displayName ?? null,
      updatedByName: authors.find((a) => a.id === row.updatedBy)?.displayName ?? null,
    };
  }
  async detail(id: string) {
    const row = await this.db.client.membershipLevel.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return this.view(row);
  }
  async list(q: MemberLevelQueryDto) {
    const locale = await this.db.client.locale.findFirstOrThrow({ where: { isDefault: true } });
    const where: Prisma.MembershipLevelWhereInput = {
      deletedAt: q.deleted ? { not: null } : null,
      enabled: q.enabled,
      ...(q.q
        ? {
            OR: [
              { name: { path: `$."${locale.code}"`, string_contains: q.q } },
              { name: { path: '$.en', string_contains: q.q } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.client.membershipLevel.findMany({
        where,
        orderBy: parseSort(q.sort, ['sort'], 'sort'),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.membershipLevel.count({ where }),
    ]);
    return pageResult(await Promise.all(rows.map((r) => this.view(r))), total, q);
  }
  async save(input: MemberLevelInputDto | MemberLevelPatchDto, actor: AuditActor, id?: string) {
    const locales = await this.db.client.locale.findMany();
    for (const field of ['name', 'description'] as const)
      if (input[field] !== undefined) validateLText(input[field], locales, false, field);
    if (input.description)
      input = { ...input, description: this.rich.localized(input.description) };
    const row = await this.db.client.$transaction(
      async (tx) => {
        let old: MembershipLevel | null = null;
        if (id) {
          await tx.$queryRaw`SELECT id FROM membership_levels WHERE id=${id} FOR UPDATE`;
          old = await tx.membershipLevel.findUnique({ where: { id } });
          if (!old) throw new BizException('NOT_FOUND');
          if (old.deletedAt) throw new BizException('INVALID_STATE_TRANSITION');
          if (old.version !== (input as MemberLevelPatchDto).version)
            throw new BizException('VERSION_CONFLICT', 409, { version: old.version });
        }
        if (
          input.code &&
          (await tx.membershipLevel.findFirst({
            where: { code: input.code, ...(id ? { id: { not: id } } : {}) },
          }))
        )
          throw new BizException('VALIDATION_FAILED', 400, [
            { field: 'code', message: 'Code already exists' },
          ]);
        if (old && ((input.code && old.code !== input.code) || input.enabled === false)) {
          const setting = await tx.siteSetting.findUniqueOrThrow({
            where: { key: 'membership.config' },
          });
          if ((setting.value as { defaultLevelCode: string }).defaultLevelCode === old.code)
            throw new BizException('VALIDATION_FAILED', 400, [
              {
                field: 'code',
                message: 'Change the configured default level before renaming or disabling it',
              },
            ]);
        }
        const name = { ...((old?.name ?? {}) as LText), ...input.name },
          description = { ...((old?.description ?? {}) as LText), ...input.description };
        if (!name[locales.find((l) => l.isDefault)!.code]?.trim())
          throw new BizException('VALIDATION_FAILED', 400, [
            { field: 'name', message: 'Default language name required' },
          ]);
        const meta = manualTranslationMeta(
          old ? { name: old.name, description: old.description } : {},
          { name, description },
          ['name', 'description'],
          old?.translationMeta,
          locales,
        );
        const fields = {
          code: input.code,
          name,
          description,
          registrationDiscountRate: input.registrationDiscountRate,
          validityMonths: input.validityMonths,
          requiresReview: input.requiresReview,
          enabled: input.enabled,
          sort: input.sort,
          translationMeta: meta as unknown as Prisma.InputJsonValue,
          updatedBy: actor.adminId,
        };
        const saved = old
          ? await tx.membershipLevel.update({
              where: { id: old.id },
              data: { ...fields, version: { increment: 1 } },
            })
          : await tx.membershipLevel.create({
              data: {
                ...fields,
                id: ulid(),
                code: input.code!,
                requiresReview: input.requiresReview!,
                enabled: input.enabled!,
                createdBy: actor.adminId,
              },
            });
        await this.audit.write(
          {
            ...actor,
            action: old ? 'membership_level.update' : 'membership_level.create',
            resourceType: 'membership_levels',
            resourceId: saved.id,
            before: old ?? undefined,
            after: saved,
          },
          tx,
        );
        return saved;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.jobs.revalidate(['membership-levels']);
    return this.view(row);
  }
  async remove(id: string, actor: AuditActor) {
    await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM membership_levels WHERE id=${id} FOR UPDATE`;
        const row = await tx.membershipLevel.findUnique({ where: { id } });
        if (!row) throw new BizException('NOT_FOUND');
        const setting = await tx.siteSetting.findUniqueOrThrow({
          where: { key: 'membership.config' },
        });
        if ((setting.value as { defaultLevelCode: string }).defaultLevelCode === row.code)
          throw new BizException('INVALID_STATE_TRANSITION');
        if (await tx.membership.count({ where: { levelId: id } }))
          throw new BizException('INVALID_STATE_TRANSITION');
        const after = await tx.membershipLevel.update({
          where: { id },
          data: { deletedAt: new Date(), updatedBy: actor.adminId, version: { increment: 1 } },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'membership_level.delete',
            resourceType: 'membership_levels',
            resourceId: id,
            before: row,
            after,
          },
          tx,
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.jobs.revalidate(['membership-levels']);
  }
  async restore(id: string, actor: AuditActor) {
    const row = await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM membership_levels WHERE id=${id} FOR UPDATE`;
        const old = await tx.membershipLevel.findUnique({ where: { id } });
        if (!old) throw new BizException('NOT_FOUND');
        if (!old.deletedAt) throw new BizException('INVALID_STATE_TRANSITION');
        const row = await tx.membershipLevel.update({
          where: { id },
          data: { deletedAt: null, version: { increment: 1 }, updatedBy: actor.adminId },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'membership_level.restore',
            resourceType: 'membership_levels',
            resourceId: id,
            before: old,
            after: row,
          },
          tx,
        );
        return row;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.jobs.revalidate(['membership-levels']);
    return this.view(row);
  }
  async sort(input: MemberLevelSortDto, actor: AuditActor) {
    await this.db.client.$transaction(
      async (tx) => {
        for (const item of [...input.items].sort((a, b) => a.id.localeCompare(b.id))) {
          await tx.$queryRaw`SELECT id FROM membership_levels WHERE id=${item.id} FOR UPDATE`;
          const row = await tx.membershipLevel.findUnique({ where: { id: item.id } });
          if (!row || row.deletedAt) throw new BizException('NOT_FOUND');
          await tx.membershipLevel.update({
            where: { id: item.id },
            data: { sort: item.sort, version: { increment: 1 }, updatedBy: actor.adminId },
          });
        }
        await this.audit.write(
          {
            ...actor,
            action: 'membership_level.sort',
            resourceType: 'membership_levels',
            after: input,
          },
          tx,
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.jobs.revalidate(['membership-levels']);
  }
}
