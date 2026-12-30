import { ApiProperty } from '@nestjs/swagger';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { logger } from '../../common/logging';
import { EcosystemOperations } from '../ecosystem/operations';
import { Article, Prisma } from '../../generated/prisma/client';
import { Jobs } from '../../jobs/jobs';
import { Db } from '../../infra/prisma';

function tags(row: Article, previous?: Article | null) {
  return [
    ...new Set([
      'articles',
      'home',
      'articles:' + row.categoryCode,
      'article:' + row.slug,
      ...(previous ? ['articles:' + previous.categoryCode, 'article:' + previous.slug] : []),
    ]),
  ];
}
export async function queueArticleChange(
  tx: Prisma.TransactionClient,
  prior: Article | null,
  row: Article,
) {
  if (prior?.version === row.version || (!prior && row.status !== 'PUBLISHED')) return;
  await tx.articleDispatch.create({
    data: {
      articleId: row.id,
      version: row.version,
      tags: tags(row, prior),
      availableAt: new Date(),
    },
  });
}
const limit = 5;
type Key = { articleId: string; version: number };
const ref = (key: Key) => key.articleId + '-' + key.version;
export class ArticleSyncDto {
  @ApiProperty() articleId!: string;
  @ApiProperty() version!: number;
  @ApiProperty() attempts!: number;
  @ApiProperty() availableAt!: Date;
}
export async function dispatchArticle(
  db: Db,
  jobs: Jobs,
  ops: EcosystemOperations,
  key: Key,
  manual?: { actor: AuditActor; audit: Audit },
) {
  const now = new Date(),
    taskKey = { source: 'SYSTEM', refType: 'ARTICLE_SYNC', refId: ref(key) };
  const row = await db.client.$transaction(async (tx) => {
    const claim = await tx.articleDispatch.updateMany({
      where: {
        ...key,
        attempts: manual ? { gte: limit } : { lt: limit },
        availableAt: { lte: now },
      },
      data: { availableAt: new Date(+now + 120000) },
    });
    if (!claim.count) {
      if (manual) throw new BizException('VERSION_CONFLICT');
      return null;
    }
    if (manual)
      await manual.audit.write(
        {
          ...manual.actor,
          action: 'article.sync.retry',
          resourceType: 'articles',
          resourceId: key.articleId,
          after: { version: key.version },
        },
        tx,
      );
    return tx.articleDispatch.findUniqueOrThrow({ where: { articleId_version: key } });
  });
  if (!row) return;
  const lease = { ...key, availableAt: row.availableAt };
  try {
    await jobs.revalidate(row.tags as string[]);
    await jobs.kick('search.sync', { type: 'ARTICLE', id: row.articleId });
    await db.client.$transaction(async (tx) => {
      const removed = await tx.articleDispatch.deleteMany({ where: lease });
      if (manual && removed.count)
        await ops.completeFromDomain(
          tx,
          'SYSTEM',
          'ARTICLE_SYNC',
          ref(key),
          manual.actor,
          '缓存与检索同步任务已提交',
        );
    });
  } catch {
    const attempts = row.attempts + 1;
    logger.warn({ ...key, attempts }, 'Article dispatch deferred');
    await db.client.$transaction(async (tx) => {
      const updated = await tx.articleDispatch.updateMany({
        where: lease,
        data: {
          attempts,
          availableAt: new Date(Date.now() + (attempts < limit ? attempts * 60000 : 0)),
        },
      });
      if (updated.count && attempts >= limit)
        await ops.enqueue(tx, {
          ...taskKey,
          source: 'SYSTEM',
          title: '请在日常内容编辑中补办文章同步 ' + ref(key),
          priority: 3,
        });
    });
    if (manual) throw new BizException('INVALID_STATE_TRANSITION');
  }
}
export async function retryArticles(db: Db, jobs: Jobs, ops: EcosystemOperations) {
  const items = await db.client.articleDispatch.findMany({
    where: { availableAt: { lte: new Date() }, attempts: { lt: limit } },
    select: { articleId: true, version: true },
    orderBy: { availableAt: 'asc' },
    take: 12,
  });
  for (const item of items) await dispatchArticle(db, jobs, ops, item);
}
export function syncIssues(db: Db) {
  return db.client.articleDispatch.findMany({
    where: { attempts: { gte: limit } },
    select: { articleId: true, version: true, attempts: true, availableAt: true },
    orderBy: { availableAt: 'asc' },
    take: 30,
  });
}
