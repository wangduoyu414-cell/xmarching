import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { CommunityDigest } from '../../generated/prisma/client';
import { CommunityProviders } from '../../infra/community-providers';
import { Jobs } from '../../jobs/jobs';
import { Principal } from '../auth/sessions';
import { lockConfiguration } from '../site/configuration';
import { recordActivity } from './activity-facts';
import { Community } from './community';
import { communityText, computedTrust } from './community-rules';
import { TrustOverrideDto } from './community.dto';
import { GraphTx } from './graph-access';
import { CommunityModeration } from './moderation';
import { inQuietHours, minuteOfDay, shanghaiClock } from './ops-digests';
import { schoolRecord } from './school-access';
import { PlanDecisionDto, PlanListQueryDto } from './shared.dto';

@Injectable()
export class CommunityProgress implements OnApplicationBootstrap {
  constructor(
    private readonly community: Community,
    private readonly moderation: CommunityModeration,
    private readonly jobs: Jobs,
    private readonly providers: CommunityProviders,
  ) {
    jobs.register('community.trustDaily', () => this.computeAll());
    jobs.register('community.weeklyDigest', () => this.digestTick());
  }
  private get access() {
    return this.community.access;
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT === 'true') return;
    await this.jobs.schedule('community.trustDaily', '45 0 * * *');
    await this.jobs.schedule('community.weeklyDigest', 60000);
  }
  async trust(tx: GraphTx, userId: string) {
    const r = await tx.trustLevel.findUnique({ where: { userId } });
    return r
      ? {
          ...r,
          id: r.userId,
          computedAt: r.computedAt.toISOString(),
          reasons: r.reasons as string[],
        }
      : {
          id: userId,
          userId,
          level: 0,
          points: 0,
          overrideLevel: null,
          reasons: ['新用户'],
          computedAt: '1970-01-01T00:00:00.000Z',
          version: 0,
        };
  }
  getTrust(p: Principal, id = p.id) {
    return this.access.run(p, false, async (tx) => {
      if (p.typ !== 'admin' && id !== p.id) throw new BizException('FORBIDDEN');
      return this.trust(tx, id);
    });
  }
  trusts(p: Principal, q: PlanListQueryDto) {
    return this.access.run(p, false, async (tx) => {
      if (q.q) {
        const exists = await tx.user.count({ where: { id: q.q, status: 'ACTIVE' } });
        return pageResult(exists && q.page === 1 ? [await this.trust(tx, q.q)] : [], exists, q);
      }
      const where = {};
      const rows = await tx.trustLevel.findMany({
        where,
        take: q.pageSize,
        skip: (q.page - 1) * q.pageSize,
        orderBy: { userId: 'asc' },
      });
      return pageResult(
        rows.map((r) => ({ ...r, id: r.userId, computedAt: r.computedAt.toISOString() })),
        await tx.trustLevel.count({ where }),
        q,
      );
    });
  }
  private async recalculate(tx: GraphTx, userId: string, now: Date, override?: number | null) {
    const config = await this.access.config(tx);
    const people = await tx.person.findMany({
      where: { userId, deletedAt: null, mergedIntoId: null },
    });
    const credits = await tx.credit.findMany({
      where: {
        subjectType: 'PERSON',
        subjectId: { in: people.map((p) => p.id) },
        status: 'CONFIRMED',
      },
    });
    for (const c of credits)
      await this.moderation.contribution(
        tx,
        userId,
        'CREDIT_CONFIRMED',
        config.creditPoints,
        'CREDIT',
        c.id,
      );
    const ledger = await tx.contributionLedger.findMany({ where: { userId } });
    let points = 0;
    for (const r of ledger) {
      if (r.refType === 'POST') {
        const p = await tx.communityPost.findUnique({ where: { id: r.refId } });
        if (
          !p ||
          p.status !== 'PUBLISHED' ||
          (p.parentId &&
            !(await tx.communityPost.count({ where: { id: p.parentId, status: 'PUBLISHED' } })))
        )
          continue;
      }
      if (r.refType === 'REACTION') {
        const reaction = await tx.reaction.findUnique({ where: { id: r.refId } });
        if (
          !reaction ||
          !(await tx.user.count({ where: { id: reaction.userId, status: 'ACTIVE' } }))
        )
          continue;
        if (reaction.targetType === 'POST') {
          const post = await tx.communityPost.findUnique({ where: { id: reaction.targetId } });
          if (
            !post ||
            post.status !== 'PUBLISHED' ||
            (post.parentId &&
              !(await tx.communityPost.count({
                where: { id: post.parentId, status: 'PUBLISHED' },
              })))
          )
            continue;
        }
        if (
          reaction.targetType === 'COMMENT' &&
          !(await tx.comment.count({ where: { id: reaction.targetId, status: 'PUBLISHED' } }))
        )
          continue;
      }
      if (r.refType === 'CREDIT' && !credits.some((c) => c.id === r.refId)) continue;
      points += r.points;
    }
    const old = await tx.trustLevel.findUnique({ where: { userId } });
    const overrideLevel = override === undefined ? (old?.overrideLevel ?? null) : override;
    const data = {
      points,
      level: computedTrust(points, config, overrideLevel),
      overrideLevel,
      reasons: [overrideLevel === null ? '按有效贡献每日计算' : '管理员指定等级'],
      computedAt: now,
    };
    return tx.trustLevel.upsert({
      where: { userId },
      create: { userId, ...data },
      update: { ...data, version: { increment: 1 } },
    });
  }
  async computeAll(now = new Date()) {
    const db = this.access.access.db.client;
    if (!(await db.featureFlag.findUnique({ where: { key: 'community' } }))?.enabled) return;
    let cursor = '';
    for (;;) {
      const rows = await db.user.findMany({
        where: { id: { gt: cursor }, status: 'ACTIVE' },
        orderBy: { id: 'asc' },
        take: 100,
      });
      if (!rows.length) return;
      for (const user of rows)
        await db.$transaction(async (tx) => {
          await lockConfiguration(tx);
          if (
            !(await tx.featureFlag.findUnique({ where: { key: 'community' } }))?.enabled ||
            !(await tx.user.count({ where: { id: user.id, status: 'ACTIVE' } }))
          )
            return;
          await this.recalculate(tx, user.id, now);
        });
      cursor = rows[rows.length - 1].id;
    }
  }
  override(p: Principal, id: string, input: TrustOverrideDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      if (
        input.overrideLevel === undefined ||
        !(await tx.user.count({ where: { id, status: 'ACTIVE' } }))
      )
        throw new BizException('VALIDATION_FAILED');
      const old = await tx.trustLevel.findUnique({ where: { userId: id } });
      if ((old?.version ?? 0) !== input.version) throw new BizException('VERSION_CONFLICT');
      const row = await this.recalculate(tx, id, new Date(), input.overrideLevel);
      await this.access.access.log(
        tx,
        p,
        actor,
        'community.trust_override',
        'trust_levels',
        id,
        old,
        row,
        communityText(input.reason, 200),
      );
      return this.trust(tx, id);
    });
  }
  contributions(p: Principal, q: PlanListQueryDto, credits = false) {
    return this.access.run(p, false, async (tx) => {
      const paging = {
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        orderBy: { createdAt: 'desc' as const },
      };
      if (credits) {
        const where = { userId: p.id, ...(q.year ? { year: q.year } : {}) };
        const rows = await tx.learningCredit.findMany({ where, ...paging });
        return pageResult(
          rows.map((r) => ({
            id: r.id,
            hours: r.hours,
            source: r.source,
            refId: r.refId,
            year: r.year,
            ...(r.approvedBy ? { approvedBy: r.approvedBy } : {}),
          })),
          await tx.learningCredit.count({ where }),
          q,
        );
      }
      const where = { userId: p.id };
      return pageResult(
        (await tx.contributionLedger.findMany({ where, ...paging })).map((r) => ({
          id: r.id,
          kind: r.kind,
          points: r.points,
          refType: r.refType,
          refId: r.refId,
          createdAt: r.createdAt.toISOString(),
        })),
        await tx.contributionLedger.count({ where }),
        q,
      );
    });
  }
  private async digestView(tx: GraphTx, r: CommunityDigest) {
    const p = { typ: 'user', id: r.userId } as Principal;
    const follows = await tx.follow.findMany({ where: { userId: r.userId } });
    const spaces = await this.access.spaces(tx, p);
    const selected = spaces.filter((s) =>
      follows.some(
        (f) =>
          (f.targetType === 'SPACE' && f.targetId === s.id) ||
          (f.targetType === s.scopeType && f.targetId === s.scopeId),
      ),
    );
    const rows = await tx.communityPost.findMany({
      where: {
        AND: [
          await this.access.postWhere(tx, p),
          { id: { in: r.postIds as string[] }, status: 'PUBLISHED' },
          {
            OR: [
              { spaceId: { in: selected.map((s) => s.id) } },
              { id: { in: follows.filter((f) => f.targetType === 'POST').map((f) => f.targetId) } },
            ],
          },
        ],
      },
      orderBy: { id: 'desc' },
    });
    return {
      ...schoolRecord(r),
      userId: r.userId,
      week: r.week,
      status: r.status,
      posts: await Promise.all(rows.map((row) => this.community.postView(tx, p, row))),
      ...(r.sentAt ? { sentAt: r.sentAt.toISOString() } : {}),
      ...(r.provider ? { provider: r.provider } : {}),
    };
  }
  digests(p: Principal, q: PlanListQueryDto, id?: string) {
    return this.access.run(p, false, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      if (id)
        return this.digestView(tx, await tx.communityDigest.findUniqueOrThrow({ where: { id } }));
      const where = { status: q.status };
      const rows = await tx.communityDigest.findMany({
        where,
        take: q.pageSize,
        skip: (q.page - 1) * q.pageSize,
        orderBy: { id: 'desc' },
      });
      return pageResult(
        await Promise.all(rows.map((r) => this.digestView(tx, r))),
        await tx.communityDigest.count({ where }),
        q,
      );
    });
  }
  approveDigest(p: Principal, id: string, input: PlanDecisionDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = await tx.communityDigest.findUnique({ where: { id } });
      if (!old) throw new BizException('NOT_FOUND');
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (old.status !== 'DRAFT') throw new BizException('INVALID_STATE_TRANSITION');
      const row = await tx.communityDigest.update({
        where: { id },
        data: {
          status: input.decision === 'APPROVE' ? 'APPROVED' : 'CANCELLED',
          approvedBy: p.id,
          version: { increment: 1 },
        },
      });
      await this.access.access.log(
        tx,
        p,
        actor,
        'community.digest_review',
        'community_digests',
        id,
        { status: old.status },
        { status: row.status },
        input.reason,
      );
      return this.digestView(tx, row);
    });
  }
  async digestTick(now = new Date()) {
    const db = this.access.access.db.client;
    if (!(await db.featureFlag.findUnique({ where: { key: 'community' } }))?.enabled) return;
    const follows = await db.follow.findMany({ distinct: ['userId'], select: { userId: true } });
    for (const { userId } of follows)
      await db.$transaction(
        async (tx) => {
          await lockConfiguration(tx);
          if (
            !(await tx.featureFlag.findUnique({ where: { key: 'community' } }))?.enabled ||
            !(await tx.user.count({ where: { id: userId, status: 'ACTIVE' } }))
          )
            return;
          const settings = (await this.access.policies.forDomain(tx, 'digest.schedule', userId))
            .value;
          const conf = Object.fromEntries(settings.fields!.map((f) => [f.key, f.value]));
          const parts = Object.fromEntries(
            new Intl.DateTimeFormat('en-CA', {
              timeZone: conf.timezone,
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
              hourCycle: 'h23',
            })
              .formatToParts(now)
              .map((p) => [p.type, p.value]),
          );
          const day = `${parts.year}-${parts.month}-${parts.day}`,
            dayMs = Date.parse(day + 'T00:00:00Z'),
            weekday = ((new Date(dayMs).getUTCDay() + 6) % 7) + 1;
          const due =
            weekday > Number(conf.weekday) ||
            (weekday === Number(conf.weekday) &&
              Number(parts.hour) * 60 + Number(parts.minute) >= minuteOfDay(conf.time));
          const week = new Date(dayMs - (weekday - 1) * 86400000).toISOString().slice(0, 10);
          const p = { typ: 'user', id: userId } as Principal;
          let row = await tx.communityDigest.findUnique({
            where: { userId_week: { userId, week } },
          });
          if (!row && due) {
            const feed = await this.community.feedTx(tx, p, { page: 1, pageSize: 10 });
            const recent = feed.items.filter((v) => Date.parse(v.createdAt) >= +now - 7 * 86400000);
            if (!recent.length) return;
            row = await tx.communityDigest.create({
              data: { id: ulid(), userId, week, postIds: recent.map((v) => v.id) },
            });
          }
          row = await tx.communityDigest.findFirst({
            where: { userId, status: 'APPROVED' },
            orderBy: { week: 'asc' },
          });
          if (!row) return;
          const quiet = (await this.access.policies.forDomain(tx, 'notify.quietHours', userId))
            .value;
          const minute = shanghaiClock(now).minute;
          if (
            quiet.windows?.some((w) => minute >= w.startMinute && minute < w.endMinute) ||
            (quiet.start && quiet.end && inQuietHours(minute, quiet.start, quiet.end))
          )
            return;
          const digest = await this.digestView(tx, row);
          if (!digest.posts.length) {
            await tx.communityDigest.update({
              where: { id: row.id },
              data: { status: 'CANCELLED', version: { increment: 1 } },
            });
            return;
          }
          await tx.notification.upsert({
            where: { id: row.id },
            update: {},
            create: {
              id: row.id,
              userId,
              key: 'follow_digest',
              title: '本周社区更新',
              body: `你关注的内容本周有 ${digest.posts.length} 条更新。`,
              link: '/learn/community',
            },
          });
          // The transport receives only internal references, never private post text or an audience snapshot.
          const delivery = await this.providers.digest.deliver({
            requestId: row.id,
            userId,
            notificationId: row.id,
          });
          await tx.communityDigest.update({
            where: { id: row.id },
            data: {
              status: 'SENT',
              sentAt: now,
              provider: delivery.provider,
              version: { increment: 1 },
            },
          });
          await recordActivity(tx, {
            type: 'digest_sent',
            userId,
            targetType: 'DIGEST',
            targetId: row.id,
            dedupeKey: row.id,
            at: now,
          });
        },
        { timeout: 30000 },
      );
  }
}
