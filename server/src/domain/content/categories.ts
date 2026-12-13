import { manualTranslationMeta, translationStatus } from './translation-meta';
import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import {
  Prisma,
  ArticleCategory,
  ArticleCategoryCustomerServiceScene,
} from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { LText, resolveText, validateLText } from '../../common/i18n';
import { pageResult, parseSort } from '../../common/pagination';
import { Jobs } from '../../jobs/jobs';
import { ArticleCategoryInputDto, ArticleCategoryPatchDto, CategoryQueryDto } from './article.dto';
@Injectable()
export class ArticleCategories {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
  ) {}
  private async view(row: ArticleCategory) {
    const locales = await this.db.client.locale.findMany();
    return {
      ...row,
      translationStatus: translationStatus([row.name], row.translationMeta, locales),
    };
  }
  async publicList(channel: 'NEWS' | 'LEARNING' | undefined, lang: string) {
    const [rows, locales] = await Promise.all([
      this.db.client.articleCategory.findMany({
        where: { channel, enabled: true },
        orderBy: [{ sort: 'asc' }, { code: 'asc' }],
      }),
      this.db.client.locale.findMany(),
    ]);
    return rows.map((r) => ({
      code: r.code,
      channel: r.channel,
      name: resolveText(r.name, lang, locales).value,
    }));
  }
  async list(q: CategoryQueryDto) {
    const locale = await this.db.client.locale.findFirstOrThrow({ where: { isDefault: true } });
    const where: Prisma.ArticleCategoryWhereInput = {
      channel: q.channel,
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
      this.db.client.articleCategory.findMany({
        where,
        orderBy: [...parseSort(q.sort, ['sort'], 'sort'), { code: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.articleCategory.count({ where }),
    ]);
    return pageResult(await Promise.all(rows.map((row) => this.view(row))), total, q);
  }
  async detail(code: string) {
    const row = await this.db.client.articleCategory.findUnique({ where: { code } });
    if (!row) throw new BizException('NOT_FOUND');
    return this.view(row);
  }
  async save(
    input: ArticleCategoryInputDto | ArticleCategoryPatchDto,
    actor: AuditActor,
    code?: string,
  ) {
    const locales = await this.db.client.locale.findMany();
    if (input.name !== undefined) validateLText(input.name, locales);
    let row;
    try {
      row = await this.db.client.$transaction(
        async (tx) => {
          if (code)
            await tx.$queryRaw`SELECT code FROM article_categories WHERE code=${code} FOR UPDATE`;
          const old = code ? await tx.articleCategory.findUnique({ where: { code } }) : null;
          if (code && !old) throw new BizException('NOT_FOUND');
          if (
            old &&
            input.code &&
            input.code !== code &&
            (await tx.article.count({ where: { categoryCode: code } }))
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
            customerServiceScene: input.customerServiceScene as
              ArticleCategoryCustomerServiceScene | undefined,
          };
          const saved = old
            ? await tx.articleCategory.update({ where: { code }, data })
            : await tx.articleCategory.create({ data: data as Prisma.ArticleCategoryCreateInput });
          await this.audit.write(
            {
              ...actor,
              action: old ? 'article-category.update' : 'article-category.create',
              resourceType: 'article_categories',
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
    await this.jobs.revalidate(['articles', 'home']);
    return this.view(row);
  }
  async remove(code: string, actor: AuditActor) {
    await this.db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT code FROM article_categories WHERE code=${code} FOR UPDATE`;
        const row = await tx.articleCategory.findUnique({ where: { code } });
        if (!row) throw new BizException('NOT_FOUND');
        if (await tx.article.count({ where: { categoryCode: code } }))
          throw new BizException('INVALID_STATE_TRANSITION');
        await tx.articleCategory.delete({ where: { code } });
        await this.audit.write(
          {
            ...actor,
            action: 'article-category.delete',
            resourceType: 'article_categories',
            resourceId: code,
            before: row,
          },
          tx,
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.jobs.revalidate(['articles', 'home']);
  }
  async sort(items: { id: string; sort: number }[], actor: AuditActor) {
    await this.db.client.$transaction(async (tx) => {
      for (const item of [...items].sort((a, b) => a.id.localeCompare(b.id))) {
        if (!(await tx.articleCategory.findUnique({ where: { code: item.id } })))
          throw new BizException('NOT_FOUND');
        await tx.articleCategory.update({ where: { code: item.id }, data: { sort: item.sort } });
      }
      await this.audit.write(
        {
          ...actor,
          action: 'article-category.sort',
          resourceType: 'article_categories',
          after: { items },
        },
        tx,
      );
    });
    await this.jobs.revalidate(['articles', 'home']);
  }
}
