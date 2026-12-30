import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import type { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { sha256 } from '../../common/crypto';
import type { Article, Prisma } from '../../generated/prisma/client';
import { Db } from '../../infra/prisma';
import { RedisStore } from '../../infra/redis';
import type { Principal } from '../auth/sessions';
import { Articles } from './articles';
import {
  articleDraftFields,
  assertDraftArticle,
  assertDraftVersions,
  readArticleDraft,
} from './article-draft';
import { currentNewsEditor } from './news-editor';
import { NewsPreviewDto, NewsReceiptDto, NewsRevisionItemDto } from './news-revisions.dto';
import { RichText } from './rich-text';

type Target = Pick<NewsRevisionItemDto, 'articleId' | 'baseVersion' | 'draftVersion'> & {
  digest: string;
};
type Plan = { input: NewsPreviewDto; targets: Target[] };
export type NewsAccess = {
  adminId: string;
  grantId?: string;
  authorize: (tx: Prisma.TransactionClient, ids: string[]) => Promise<Principal>;
};
export function webEditor(p: Principal): NewsAccess {
  return { adminId: p.id, authorize: (tx) => currentNewsEditor(tx, p.id, p.sessionId) };
}
const receiptSelect = {
  batchId: true,
  articleId: true,
  field: true,
  locale: true,
  status: true,
  baseVersion: true,
  draftVersion: true,
  createdAt: true,
};
function key(access: NewsAccess, batchId: string) {
  return 'news:preview:' + access.adminId + ':' + (access.grantId ?? 'web') + ':' + batchId;
}

@Injectable()
export class NewsRevisions {
  constructor(
    private readonly db: Db,
    private readonly redis: RedisStore,
    private readonly articles: Articles,
    private readonly rich: RichText,
  ) {}
  private async prepare(
    tx: Prisma.TransactionClient,
    old: Article,
    p: Principal,
    input: NewsPreviewDto,
    target?: Target,
  ) {
    const { field, locale, find, replacement } = input;
    const draft = readArticleDraft(old);
    const version = target ?? { baseVersion: old.version, draftVersion: draft.draftVersion };
    assertDraftVersions(old, version);
    const fields = draft.fields ?? articleDraftFields(old);
    const before = fields[field][locale] ?? '';
    if (before.length > 32000) throw new BizException('VALIDATION_FAILED');
    let count = 0;
    const replace = (text: string) =>
      text.replaceAll(find, () => {
        if (++count > 100) throw new BizException('VALIDATION_FAILED');
        return replacement;
      });
    const after = field === 'content' ? this.rich.clean(before, replace) : replace(before);
    if (!count || before === after) return null;
    const prepared = await this.articles.prepareDraft(
      tx,
      old,
      {
        baseVersion: version.baseVersion,
        draftVersion: version.draftVersion,
        fields: { ...fields, [field]: { ...fields[field], [locale]: after } },
      },
      p,
    );
    const digest = sha256(JSON.stringify([before, prepared.fields[field][locale]]));
    if (target && target.digest !== digest) throw new BizException('VERSION_CONFLICT');
    return { prepared, before, after: prepared.fields[field][locale], digest };
  }
  async preview(input: NewsPreviewDto, access: NewsAccess) {
    if (
      input.find === input.replacement ||
      (input.field === 'content' && /[<>&]/.test(input.find + input.replacement))
    )
      throw new BizException('VALIDATION_FAILED');
    const batchId = ulid();
    const items: NewsRevisionItemDto[] = [];
    const targets: Target[] = [];
    await this.db.client.$transaction(
      async (tx) => {
        const p = await access.authorize(tx, input.ids);
        if (!(await tx.locale.findUnique({ where: { code: input.locale } })))
          throw new BizException('LOCALE_NOT_SUPPORTED');
        for (const articleId of input.ids) {
          const item: NewsRevisionItemDto = {
            articleId,
            title: '',
            baseVersion: 0,
            draftVersion: 0,
            before: '',
            after: '',
            status: 'NO_MATCH',
          };
          try {
            const old = await assertDraftArticle(
              tx,
              await tx.article.findUnique({ where: { id: articleId } }),
            );
            const draft = readArticleDraft(old);
            item.title = (draft.fields ?? articleDraftFields(old)).title[input.locale] ?? old.slug;
            item.baseVersion = old.version;
            item.draftVersion = draft.draftVersion;
            item.fromDraft = draft.fields != null;
            const change = await this.prepare(tx, old, p, input);
            if (change) {
              item.before = change.before;
              item.after = change.after;
              item.status = 'READY';
              targets.push({
                articleId,
                baseVersion: old.version,
                draftVersion: draft.draftVersion,
                digest: change.digest,
              });
            }
          } catch (error) {
            if (!(error instanceof BizException)) throw error;
            item.status = error.code;
          }
          items.push(item);
        }
      },
      { isolationLevel: 'ReadCommitted', timeout: 15000 },
    );
    if (targets.length)
      await this.redis.client.set(
        key(access, batchId),
        JSON.stringify({ input, targets }),
        'EX',
        1800,
      );
    return { batchId, items };
  }
  async save(batchId: string, ids: string[], access: NewsAccess, actor: AuditActor) {
    const stored = await this.redis.client.get(key(access, batchId));
    if (!stored) throw new BizException('NOT_FOUND');
    const { input, targets } = JSON.parse(stored) as Plan;
    const picked = ids.map((id) => {
      const target = targets.find((t) => t.articleId === id);
      if (!target) throw new BizException('FORBIDDEN');
      return target;
    });
    const receipts: NewsReceiptDto[] = [];
    for (const target of picked) {
      const { articleId, baseVersion, draftVersion } = target;
      const result = await this.db.client.$transaction(
        async (tx) => {
          const p = await access.authorize(tx, [articleId]);
          await tx.$queryRaw`SELECT id FROM articles WHERE id=${articleId} FOR UPDATE`;
          const previous = await tx.newsRevisionReceipt.findUnique({
            where: { batchId_articleId: { batchId, articleId } },
            select: receiptSelect,
          });
          if (previous) return previous;
          const receipt = (status: string, version: number) =>
            tx.newsRevisionReceipt.create({
              data: {
                batchId,
                articleId,
                adminId: p.id,
                grantId: access.grantId,
                field: input.field,
                locale: input.locale,
                status,
                baseVersion,
                draftVersion: version,
              },
              select: receiptSelect,
            });
          let old: Article, change;
          try {
            old = await assertDraftArticle(
              tx,
              await tx.article.findUnique({ where: { id: articleId } }),
            );
            change = await this.prepare(tx, old, p, input, target);
            if (!change) throw new BizException('VERSION_CONFLICT');
          } catch (error) {
            if (!(error instanceof BizException)) throw error;
            return receipt(error.code, draftVersion);
          }
          await this.articles.persistDraft(tx, old, change.prepared, actor, {
            batchId,
            grantId: access.grantId,
          });
          return receipt('SAVED', draftVersion + 1);
        },
        { isolationLevel: 'ReadCommitted' },
      );
      receipts.push(result);
    }
    return receipts;
  }
  async receipts(access: NewsAccess) {
    return this.db.client.$transaction(async (tx) => {
      const p = await access.authorize(tx, []);
      return tx.newsRevisionReceipt.findMany({
        where: { adminId: p.id, ...(access.grantId ? { grantId: access.grantId } : {}) },
        select: receiptSelect,
        orderBy: [{ createdAt: 'desc' }, { articleId: 'asc' }],
        take: 100,
      });
    });
  }
}
