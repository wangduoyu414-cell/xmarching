import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { LText, validateLText } from '../../common/i18n';
import { pageResult, parseSort } from '../../common/pagination';
import { GlossaryInputDto, GlossaryPatchDto, GlossaryQueryDto } from './glossary.dto';
import { Jobs } from '../../jobs/jobs';
import { lockConfiguration } from '../site/configuration';
@Injectable()
export class Glossary {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
  ) {}
  async list(q: GlossaryQueryDto) {
    const where = {
      sourceLocale: q.sourceLocale,
      enabled: q.enabled,
      ...(q.q ? { term: { contains: q.q } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.client.glossaryTerm.findMany({
        where,
        orderBy: parseSort(q.sort, ['term'], 'term'),
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.glossaryTerm.count({ where }),
    ]);
    return pageResult(rows, total, q);
  }
  async detail(id: string) {
    const row = await this.db.client.glossaryTerm.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  async save(input: GlossaryInputDto | GlossaryPatchDto, actor: AuditActor, id?: string) {
    const locales = await this.db.client.locale.findMany();
    if (input.sourceLocale && !locales.some((l) => l.code === input.sourceLocale))
      throw new BizException('LOCALE_NOT_SUPPORTED');
    if (input.translations !== undefined) validateLText(input.translations, locales);
    if (input.term !== undefined && !input.term.trim()) throw new BizException('VALIDATION_FAILED');
    try {
      const result = await this.db.client.$transaction(
        async (tx) => {
          await lockConfiguration(tx);
          if (id) await tx.$queryRaw`SELECT id FROM glossary_terms WHERE id=${id} FOR UPDATE`;
          const old = id ? await tx.glossaryTerm.findUnique({ where: { id } }) : null;
          if (id && !old) throw new BizException('NOT_FOUND');
          const data = {
            ...input,
            translations: { ...((old?.translations ?? {}) as LText), ...input.translations },
          };
          const row = old
            ? await tx.glossaryTerm.update({ where: { id }, data })
            : await tx.glossaryTerm.create({
                data: {
                  ...data,
                  id: ulid(),
                  term: input.term!,
                  sourceLocale: input.sourceLocale!,
                  enabled: input.enabled!,
                },
              });
          await this.audit.write(
            {
              ...actor,
              action: old ? 'glossary.update' : 'glossary.create',
              resourceType: 'glossary_terms',
              resourceId: row.id,
              before: old ?? undefined,
              after: row,
            },
            tx,
          );
          return row;
        },
        { isolationLevel: 'ReadCommitted' },
      );
      if (await this.db.client.communityTerm.count({ where: { glossaryTermId: result.id } }))
        await this.jobs.kick('search.rebuild');
      return result;
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002')
        throw new BizException('VALIDATION_FAILED', 400, [
          { field: 'term', message: 'Term already exists in source locale' },
        ]);
      throw error;
    }
  }
  async remove(id: string, actor: AuditActor) {
    const linked = await this.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      await tx.$queryRaw`SELECT id FROM glossary_terms WHERE id=${id} FOR UPDATE`;
      const old = await tx.glossaryTerm.findUnique({ where: { id } });
      if (!old) throw new BizException('NOT_FOUND');
      const linked = await tx.communityTerm.updateMany({
        where: { glossaryTermId: id },
        data: { glossaryTermId: null, version: { increment: 1 } },
      });
      await tx.glossaryTerm.delete({ where: { id } });
      await this.audit.write(
        {
          ...actor,
          action: 'glossary.delete',
          resourceType: 'glossary_terms',
          resourceId: id,
          before: old,
        },
        tx,
      );
      return linked.count;
    });
    if (linked) await this.jobs.kick('search.rebuild');
  }
}
