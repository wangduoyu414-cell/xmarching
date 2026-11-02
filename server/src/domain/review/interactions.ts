import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { RedisStore } from '../../infra/redis';
import { Jobs } from '../../jobs/jobs';
import { Prisma } from '../../generated/prisma/client';
import { HttpRequest } from '../../common/http';
import { sha256 } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Settings } from '../site/settings';
import { Consents } from '../auth/consents';
import { lockAccount } from '../auth/account-state';
import { PublicReview, publishedWork } from './public-review';
import { FavoritesQueryDto } from './interactions.dto';
@Injectable()
export class Interactions implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    private readonly redis: RedisStore,
    private readonly jobs: Jobs,
    private readonly settings: Settings,
    private readonly consents: Consents,
    private readonly review: PublicReview,
  ) {
    jobs.register('works.flushViews', () => this.flushViews());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true') await this.jobs.schedule('works.flushViews', 60000);
  }
  async set(id: string, kind: 'like' | 'favorite', enabled: boolean, req: HttpRequest) {
    if (
      enabled &&
      !(await this.settings.get<Record<string, boolean>>('features'))[
        kind === 'like' ? 'likes' : 'favorites'
      ]
    )
      throw new BizException('FEATURE_DISABLED');
    const lang = await this.settings.language(req);
    const result = await this.db.client.$transaction(
      async (tx) => {
        await lockAccount(tx, req.principal!.id, {
          active: true,
          sessionId: req.principal!.sessionId,
        });
        if (enabled && (await this.consents.pending(req.principal!.id, lang, tx)).length)
          throw new BizException('CONSENT_REQUIRED');
        await tx.$queryRaw`SELECT id FROM works WHERE id=${id} FOR UPDATE`;
        const work = await tx.work.findFirst({ where: { id, ...publishedWork() } });
        if (!work) throw new BizException('NOT_FOUND');
        const userId = req.principal!.id,
          workId = work.id;
        const existing =
          kind === 'like'
            ? await tx.workLike.findUnique({ where: { userId_workId: { userId, workId } } })
            : await tx.favorite.findUnique({
                where: {
                  userId_targetType_targetId: { userId, targetType: 'WORK', targetId: workId },
                },
              });
        if (enabled !== !!existing) {
          if (kind === 'like') {
            if (enabled) await tx.workLike.create({ data: { userId, workId } });
            else await tx.workLike.delete({ where: { userId_workId: { userId, workId } } });
          } else {
            if (enabled)
              await tx.favorite.create({ data: { userId, targetType: 'WORK', targetId: workId } });
            else
              await tx.favorite.delete({
                where: {
                  userId_targetType_targetId: { userId, targetType: 'WORK', targetId: workId },
                },
              });
          }
          // Interactions do not change the editorial version or modification timestamp.
          if (kind === 'like')
            await tx.$executeRaw`UPDATE works SET like_count=GREATEST(0,like_count+${enabled ? 1 : -1}) WHERE id=${workId}`;
          else
            await tx.$executeRaw`UPDATE works SET favorite_count=GREATEST(0,favorite_count+${enabled ? 1 : -1}) WHERE id=${workId}`;
        }
        const row = await tx.work.findUniqueOrThrow({ where: { id: workId } });
        return {
          changed: enabled !== !!existing,
          workId,
          likeCount: row.likeCount,
          favoriteCount: row.favoriteCount,
        };
      },
      { isolationLevel: 'ReadCommitted', maxWait: 10000, timeout: 15000 },
    );
    if (result.changed)
      await this.jobs.revalidate([
        'works',
        'work:' + result.workId,
        'home',
        'rankings',
        'teams',
        'events',
        'votes',
      ]);
    return kind === 'like'
      ? { liked: enabled, likeCount: result.likeCount }
      : { favorited: enabled, favoriteCount: result.favoriteCount };
  }
  async favorites(q: FavoritesQueryDto, userId: string, lang: string) {
    const filter = Prisma.sql`FROM favorites f INNER JOIN works w ON w.id=f.target_id WHERE f.user_id=${userId} AND f.target_type='WORK' AND w.deleted_at IS NULL AND w.status='PUBLISHED' AND w.published_at<=NOW(3)`;
    const [ids, count, locales] = await Promise.all([
      this.db.client.$queryRaw<{ id: string }[]>(
        Prisma.sql`SELECT w.id ${filter} ORDER BY f.created_at DESC,w.id ASC LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}`,
      ),
      this.db.client.$queryRaw<{ total: bigint }[]>(Prisma.sql`SELECT COUNT(*) AS total ${filter}`),
      this.db.client.locale.findMany(),
    ]);
    const rows = await this.db.client.work.findMany({
      where: { ...publishedWork(), id: { in: ids.map((r) => r.id) } },
    });
    return pageResult(
      await Promise.all(
        ids
          .flatMap((id) => rows.find((r) => r.id === id.id) ?? [])
          .map((r) => this.review.workCard(r, lang, locales)),
      ),
      Number(count[0].total),
      q,
    );
  }
  async view(id: string, viewer: string) {
    const row = await this.db.client.work.findFirst({
      where: { id, ...publishedWork() },
      select: { id: true },
    });
    if (!row) throw new BizException('NOT_FOUND');
    await this.redis.client.eval(
      `if redis.call('SET',KEYS[1],'1','EX',600,'NX') then redis.call('HINCRBY',KEYS[2],ARGV[1],1); return 1 end return 0`,
      2,
      'work-view:' + row.id + ':' + sha256(viewer),
      'work-view-counts',
      row.id,
    );
  }
  async flushViews() {
    // Each counter is claimed atomically. A failed DB batch is restored for the next sweep.
    const values = (await this.redis.client.eval(
      `local values=redis.call('HGETALL',KEYS[1]); redis.call('DEL',KEYS[1]); return values`,
      1,
      'work-view-counts',
    )) as string[];
    if (!values.length) return { views: 0 };
    const counters = [] as { id: string; count: number }[];
    for (let i = 0; i < values.length; i += 2)
      counters.push({ id: values[i], count: Number(values[i + 1]) });
    try {
      await this.db.client.$transaction(
        async (tx) => {
          for (const item of counters.sort((a, b) => a.id.localeCompare(b.id)))
            await tx.$executeRaw`UPDATE works SET view_count=view_count+${item.count} WHERE id=${item.id}`;
        },
        { timeout: 30000 },
      );
    } catch (error) {
      const restore = this.redis.client.multi();
      for (const item of counters) restore.hincrby('work-view-counts', item.id, item.count);
      await restore.exec();
      throw error;
    }
    await this.jobs.revalidate(['works', 'home', 'teams', 'events', 'votes', 'rankings']);
    return { views: counters.reduce((n, i) => n + i.count, 0) };
  }
}
