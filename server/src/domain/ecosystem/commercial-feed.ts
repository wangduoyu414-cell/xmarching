import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { BizException } from '../../common/errors/biz.exception';
import { resolveText } from '../../common/i18n';
import { Principal } from '../auth/sessions';
import { CommunityAccess } from './community-access';
import { GraphTx } from './graph-access';
import {
  ContentFeedDto,
  ContentFeedItemDto,
  ContentFeedQueryDto,
  CommercialFeedbackDto,
} from './community-feed.dto';
import { contentExcerpt } from './community-summary';
import { policyMinor } from './policies';
import { beijingDay, fallbackSeasonYear } from './metrics';
const DAY = 86400000;
export function commercialReduced(shown: number, hidden: number, useful: number) {
  return shown >= 20 && hidden / shown >= 0.2 && useful / shown < 0.05;
}
@Injectable()
export class CommercialFeed {
  constructor(private readonly access: CommunityAccess) {}
  async insert(
    tx: GraphTx,
    p: Principal | undefined,
    q: ContentFeedQueryDto,
    feed: Omit<ContentFeedDto, 'browseId'>,
  ): Promise<ContentFeedDto> {
    const empty = { ...feed, browseId: null };
    if (
      !p ||
      p.typ !== 'user' ||
      !(await tx.featureFlag.findUnique({ where: { key: 'commercial' } }))?.enabled
    )
      return empty;
    const user = await tx.user.findUniqueOrThrow({ where: { id: p.id } });
    if (policyMinor(user)) return empty;
    const now = new Date(),
      day = beijingDay(now);
    const context = JSON.stringify([q.tab, q.type ?? '', q.spaceCode ?? '', q.sectionCode ?? '']);
    let browse = q.browseId
      ? await tx.commercialBrowse.findUnique({ where: { id: q.browseId } })
      : null;
    if (
      q.browseId &&
      (!browse ||
        browse.userId !== p.id ||
        browse.context !== context ||
        browse.expiresAt <= now ||
        browse.nextCursor !== (q.cursor ?? null) ||
        !q.cursor)
    )
      throw new BizException('VALIDATION_FAILED', 400, {
        field: 'browseId',
        reason: 'BROWSE_EXPIRED_OR_CURSOR_MISMATCH',
      });
    if (!browse) {
      const season = await tx.season.findFirst({
        where: { isCurrent: true, deletedAt: null, status: 'PUBLISHED' },
      });
      browse = await tx.commercialBrowse.create({
        data: {
          id: ulid(),
          userId: p.id,
          context,
          seasonYear: season?.year ?? fallbackSeasonYear(day),
          expiresAt: new Date(+now + 2 * 3600000),
        },
      });
    }
    const visibleSpaces = await this.access.spaces(tx, p);
    const relevant = visibleSpaces.filter(
      (s) =>
        s.tier === 'PUBLIC' &&
        (!q.spaceCode || s.code === q.spaceCode) &&
        (!q.sectionCode || s.sectionCode === q.sectionCode),
    );
    const followedOrgs =
      q.tab === 'following'
        ? await tx.follow.findMany({
            where: { userId: p.id, targetType: 'ORG' },
            select: { targetId: true },
          })
        : [];
    const eligible =
      ((q.tab === 'recommended' && (q.spaceCode || q.sectionCode)) ||
        (q.tab === 'following' && followedOrgs.length > 0)) &&
      (await tx.featureFlag.findUnique({ where: { key: 'organizations' } }))?.enabled &&
      (await this.access.policies.forDomain(tx, 'community.sponsorship', p.id)).value.boolean;
    const used = await tx.commercialDelivery.findMany({
      where: {
        userId: p.id,
        OR: [{ day }, { feedback: 'HIDE', feedbackAt: { gte: new Date(+now - 30 * DAY) } }],
      },
      select: { orgId: true },
    });
    const posts = eligible
      ? await tx.communityPost.findMany({
          where: {
            AND: [
              await this.access.postWhere(tx, p),
              {
                isBrandContent: true,
                sponsorOrgId: {
                  not: null,
                  notIn: used.map((d) => d.orgId),
                  ...(q.tab === 'following' ? { in: followedOrgs.map((f) => f.targetId) } : {}),
                },
                spaceId: { in: relevant.map((s) => s.id) },
                parentId: null,
                status: 'PUBLISHED',
              },
            ],
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 30,
        })
      : [];
    const orgs = await tx.organization.findMany({
      where: {
        id: { in: posts.map((r) => r.sponsorOrgId!) },
        status: 'PUBLISHED',
        deletedAt: null,
        mergedIntoId: null,
      },
    });
    const locales = await tx.locale.findMany(),
      lang = q.lang ?? 'zh-CN';
    const recent = posts.length
      ? await tx.commercialDelivery.groupBy({
          by: ['postId', 'feedback'],
          where: {
            postId: { in: posts.map((r) => r.id) },
            shownAt: { gte: new Date(+now - 30 * DAY) },
          },
          _count: true,
        })
      : [];
    const candidates = posts.filter((post) => {
      if (!orgs.some((o) => o.id === post.sponsorOrgId)) return false;
      const rows = recent.filter((r) => r.postId === post.id);
      const count = (feedback?: string) =>
        rows.filter((r) => !feedback || r.feedback === feedback).reduce((n, r) => n + r._count, 0);
      // Poor feedback reduces delivery to one of four days, without changing organic order.
      return (
        !commercialReduced(count(), count('HIDE'), count('USEFUL')) ||
        (Math.floor(+now / DAY) + post.id.charCodeAt(25)) % 4 === 0
      );
    });
    const items: ContentFeedItemDto[] = [],
      seen = new Set(used.map((d) => d.orgId));
    let since = browse.sinceCommercial,
      offered = browse.offeredCount;
    for (const item of feed.items) {
      items.push(item);
      since++;
      if (since < 8 || offered >= 3) continue;
      const post = candidates.find((r) => !seen.has(r.sponsorOrgId!));
      if (!post) continue;
      const org = orgs.find((o) => o.id === post.sponsorOrgId)!;
      const delivery = await tx.commercialDelivery.create({
        data: {
          id: ulid(),
          browseId: browse.id,
          userId: p.id,
          orgId: org.id,
          postId: post.id,
          day,
        },
      });
      seen.add(org.id);
      offered++;
      since = 0;
      const webHref = '/' + lang.toLowerCase() + '/orgs/' + org.slug;
      items.push({
        type: 'COMMERCIAL',
        id: post.id,
        title: post.title ?? contentExcerpt(post.body, 80),
        excerpt: contentExcerpt(post.body),
        cover: null,
        author: null,
        stats: { answers: 0, useful: post.usefulCount, views: null },
        topAnswer: null,
        webHref,
        learnHref: webHref,
        createdAt: post.createdAt.toISOString(),
        commercial: {
          kind: 'BRAND',
          orgName: resolveText(org.name, lang, locales).value,
          orgSlug: org.slug,
          deliveryId: delivery.id,
        },
      });
    }
    await tx.commercialBrowse.update({
      where: { id: browse.id },
      data: {
        organicCount: { increment: feed.items.length },
        sinceCommercial: Math.min(since, 10),
        offeredCount: offered,
        nextCursor: feed.nextCursor,
      },
    });
    return { ...feed, items, browseId: browse.id };
  }
  feedback(p: Principal, id: string, input: CommercialFeedbackDto) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const user = await tx.user.findUniqueOrThrow({ where: { id: p.id } });
      if (policyMinor(user)) throw new BizException('FORBIDDEN');
      const d = await tx.commercialDelivery.findFirst({ where: { id, userId: p.id } });
      if (!d) throw new BizException('NOT_FOUND');
      const now = new Date();
      if (input.action === 'IMPRESSION') {
        // Late telemetry cannot turn an old reservation into a new cohort exposure.
        if (!d.shownAt && +now - +d.offeredAt <= DAY)
          await tx.commercialDelivery.update({ where: { id }, data: { shownAt: now } });
      } else {
        if (!d.shownAt)
          throw new BizException('VALIDATION_FAILED', 400, { reason: 'IMPRESSION_REQUIRED' });
        if (d.feedback !== 'HIDE')
          await tx.commercialDelivery.update({
            where: { id },
            data: { feedback: input.action, feedbackAt: now },
          });
      }
      return { ok: true };
    });
  }
}
