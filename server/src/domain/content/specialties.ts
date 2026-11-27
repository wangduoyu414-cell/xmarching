import { manualTranslationMeta, translationStatus } from './translation-meta';
import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { Prisma, ExpertSpecialty } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { LText, validateLText } from '../../common/i18n';
import { pageResult, parseSort } from '../../common/pagination';
import { Jobs } from '../../jobs/jobs';
import { SpecialtyInputDto, SpecialtyPatchDto } from './specialties.dto';
import { EnabledCatalogQueryDto } from './catalog.dto';
@Injectable()
export class ExpertSpecialties {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
  ) {}
  private async view(row: ExpertSpecialty) {
    const locales = await this.db.client.locale.findMany();
    return {
      ...row,
      translationStatus: translationStatus([row.name], row.translationMeta, locales),
    };
  }
  async list(q: EnabledCatalogQueryDto) {
    const locale = await this.db.client.locale.findFirstOrThrow({ where: { isDefault: true } });
    const where: Prisma.ExpertSpecialtyWhereInput = {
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
      this.db.client.expertSpecialty.findMany({
        where,
        orderBy: parseSort(q.sort, ['sort'], 'sort'),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.expertSpecialty.count({ where }),
    ]);
    return pageResult(await Promise.all(rows.map((row) => this.view(row))), total, q);
  }
  async detail(code: string) {
    const row = await this.db.client.expertSpecialty.findUnique({ where: { code } });
    if (!row) throw new BizException('NOT_FOUND');
    return this.view(row);
  }
  async save(input: SpecialtyInputDto | SpecialtyPatchDto, actor: AuditActor, code?: string) {
    const locales = await this.db.client.locale.findMany();
    if (input.name !== undefined) validateLText(input.name, locales);
    let row;
    try {
      row = await this.db.client.$transaction(
        async (tx) => {
          if (code)
            await tx.$queryRaw`SELECT code FROM expert_specialties WHERE code=${code} FOR UPDATE`;
          const old = code ? await tx.expertSpecialty.findUnique({ where: { code } }) : null;
          if (code && !old) throw new BizException('NOT_FOUND');
          if (
            old &&
            input.code &&
            input.code !== old.code &&
            ((await tx.expert.count({ where: { specialties: { array_contains: [old.code] } } })) ||
              (await tx.course.count({ where: { track: old.code, deletedAt: null } })))
          )
            throw new BizException('INVALID_STATE_TRANSITION');
          const name = { ...((old?.name ?? {}) as LText), ...input.name };
          validateLText(name, locales, true, 'name');
          const data = {
            ...input,
            name,
            translationMeta: manualTranslationMeta(
              { name: old?.name },
              { name },
              ['name'],
              old?.translationMeta,
              locales,
            ) as unknown as Prisma.InputJsonValue,
          };
          const saved = old
            ? await tx.expertSpecialty.update({ where: { code }, data })
            : await tx.expertSpecialty.create({ data: data as Prisma.ExpertSpecialtyCreateInput });
          await this.audit.write(
            {
              ...actor,
              action: old ? 'expert-specialty.update' : 'expert-specialty.create',
              resourceType: 'expert_specialties',
              resourceId: saved.code,
              before: old ?? undefined,
              after: saved,
            },
            tx,
          );
          return saved;
        },
        { isolationLevel: 'ReadCommitted' },
      );
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002')
        throw new BizException('VALIDATION_FAILED', 400, [
          { field: 'code', message: 'Code already exists' },
        ]);
      throw e;
    }
    await this.jobs.revalidate(['experts', 'home', 'courses']);
    return this.view(row);
  }
  async remove(code: string, actor: AuditActor) {
    await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT code FROM expert_specialties WHERE code=${code} FOR UPDATE`;
        const row = await tx.expertSpecialty.findUnique({ where: { code } });
        if (!row) throw new BizException('NOT_FOUND');
        if (
          (await tx.expert.count({ where: { specialties: { array_contains: [row.code] } } })) ||
          (await tx.course.count({ where: { track: row.code, deletedAt: null } }))
        )
          throw new BizException('INVALID_STATE_TRANSITION');
        await tx.expertSpecialty.delete({ where: { code } });
        await this.audit.write(
          {
            ...actor,
            action: 'expert-specialty.delete',
            resourceType: 'expert_specialties',
            resourceId: code,
            before: row,
          },
          tx,
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.jobs.revalidate(['experts', 'home']);
  }
  async sort(items: { id: string; sort: number }[], actor: AuditActor) {
    await this.db.client.$transaction(async (tx) => {
      for (const item of [...items].sort((a, b) => a.id.localeCompare(b.id))) {
        if (!(await tx.expertSpecialty.findUnique({ where: { code: item.id } })))
          throw new BizException('NOT_FOUND');
        await tx.expertSpecialty.update({ where: { code: item.id }, data: { sort: item.sort } });
      }
      await this.audit.write(
        {
          ...actor,
          action: 'expert-specialty.sort',
          resourceType: 'expert_specialties',
          after: { items },
        },
        tx,
      );
    });
    await this.jobs.revalidate(['experts', 'home']);
  }
}
