import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { requestLocale, resolveText } from '../../common/i18n';
import { KnowledgeCard, KnowledgeTopic, Prisma } from '../../generated/prisma/client';
import { CompanionProviders } from '../../infra/companion-provider';
import { Jobs } from '../../jobs/jobs';
import { Principal } from '../auth/sessions';
import { publishedWork } from '../review/public-review';
import { CommunityAccess } from './community-access';
import { clinicLiveAudience } from './clinic-live';
import { communityAnchor, communityText } from './community-rules';
import { certifiedCommunityUser } from './community-scope';
import { CompanionSources } from './companion-sources';
import { GraphAccess, GraphTx } from './graph-access';
import {
  KnowledgeCardInputDto,
  KnowledgeCardPatchDto,
  KnowledgeDraftInputDto,
  KnowledgeReviewAssignDto,
  KnowledgeTopicInputDto,
  KnowledgeTopicPatchDto,
  TopicItemDto,
  TopicPublicItemDto,
} from './knowledge.dto';
import { EcosystemOperations } from './operations';
import { EcosystemPolicies } from './policies';
import { schoolNotice, schoolRecord } from './school-access';
import { PlanDecisionDto, PlanListQueryDto } from './shared.dto';

export function knowledgeSlug(s: string) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) || s.length > 200)
    throw new BizException('VALIDATION_FAILED');
  return s;
}
export function knowledgeItems(items: TopicItemDto[]) {
  if (items.length > 50) throw new BizException('VALIDATION_FAILED');
  const keys = items.map((i) => i.targetType + ':' + i.targetId);
  if (new Set(keys).size !== keys.length) throw new BizException('VALIDATION_FAILED');
  return items
    .map((i) => ({ targetType: i.targetType, targetId: i.targetId, sort: i.sort }))
    .sort((a, b) => a.sort - b.sort);
}
export function preseasonPublishAt(start: Date) {
  return new Date(+start - 42 * 86400000);
}
export const knowledgeCardView = (r: KnowledgeCard) => ({
  ...schoolRecord(r),
  slug: r.slug,
  title: r.title,
  summary: r.summary,
  keyPoints: r.keyPoints,
  mistakes: r.mistakes,
  demoAnchors: r.demoAnchors,
  sourcePostIds: r.sourcePostIds,
  authorPersonIds: r.authorPersonIds,
  skillTags: r.skillTags,
  gearIds: r.gearIds,
  courseIds: r.courseIds,
  status: r.status,
  ...(r.reviewerUserId ? { reviewerUserId: r.reviewerUserId } : {}),
  ...(r.aiProvider ? { aiProvider: r.aiProvider } : {}),
  ...(r.expertCheckedBy ? { expertCheckedBy: r.expertCheckedBy } : {}),
  ...(r.lastCheckedAt ? { lastCheckedAt: r.lastCheckedAt.toISOString() } : {}),
  ...(r.nextReviewAt ? { nextReviewAt: r.nextReviewAt.toISOString() } : {}),
});
const topicView = (r: KnowledgeTopic, items = r.items) => ({
  ...schoolRecord(r),
  slug: r.slug,
  title: r.title,
  intro: r.intro,
  items,
  kind: r.kind,
  status: r.status,
  ...(r.eventId ? { eventId: r.eventId } : {}),
  ...(r.publishAt ? { publishAt: r.publishAt.toISOString() } : {}),
});
@Injectable()
export class Knowledge implements OnApplicationBootstrap {
  constructor(
    readonly graph: GraphAccess,
    private readonly sources: CompanionSources,
    private readonly community: CommunityAccess,
    private readonly policies: EcosystemPolicies,
    private readonly providers: CompanionProviders,
    private readonly ops: EcosystemOperations,
    private readonly jobs: Jobs,
  ) {
    jobs.register('knowledge.review', () => this.remind());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('knowledge.review', 3600000);
  }
  run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.graph.run(p, fn, 'ecosystem_knowledge', write, 'knowledge');
  }
  relatedCards(postId: string, lang?: string) {
    return this.graph.db.client.$transaction(async (tx) => {
      await this.graph.feature(tx, 'knowledge');
      await this.graph.feature(tx, 'community');
      const post = await this.community.post(tx, undefined, postId);
      if (post.type !== 'QUESTION') throw new BizException('NOT_FOUND');
      const answers = await tx.communityPost.findMany({
        where: { parentId: post.id, type: 'ANSWER', status: 'PUBLISHED' },
        select: { id: true },
      });
      const rows = await tx.knowledgeCard.findMany({
        where: {
          status: 'PUBLISHED',
          OR: [post.id, ...answers.map((a) => a.id)].map((id) => ({
            sourcePostIds: { array_contains: id },
          })),
        },
        orderBy: [{ lastCheckedAt: 'desc' }, { id: 'desc' }],
        take: 30,
      });
      const cards = [];
      for (const row of rows) {
        if (await this.sources.cardSource(tx, row))
          cards.push(await this.sources.card(tx, row.slug, lang));
        if (cards.length === 6) break;
      }
      return cards;
    });
  }
  private version(r: { version: number }, v: number) {
    if (r.version !== v) throw new BizException('VERSION_CONFLICT');
  }
  private async expert(tx: GraphTx, id: string) {
    if (!(await certifiedCommunityUser(tx, id, true))) throw new BizException('FORBIDDEN');
  }
  reviewers(p: Principal, q: PlanListQueryDto) {
    return this.run(p, false, async (tx) => {
      const users = await tx.$queryRaw<
          { id: string; nickname: string }[]
        >`SELECT u.id,u.nickname FROM users u WHERE u.status='ACTIVE' AND u.is_minor=0 AND u.nickname LIKE ${'%' + (q.q ?? '') + '%'} AND EXISTS (SELECT 1 FROM user_personas p WHERE p.user_id=u.id AND p.status='VERIFIED' AND p.persona IN ('EXPERT','JUDGE')) ORDER BY u.id LIMIT 30`,
        rows = [];
      for (const u of users)
        if (await certifiedCommunityUser(tx, u.id, true))
          rows.push({ id: u.id, displayName: u.nickname });
      return rows;
    });
  }
  private async selected(tx: GraphTx, ids: string[]) {
    if (!ids.length || ids.length > 20 || new Set(ids).size !== ids.length)
      throw new BizException('VALIDATION_FAILED');
    await this.graph.feature(tx, 'community');
    const result = [];
    for (const id of ids) {
      const row = await tx.communityPost.findFirst({
          where: { AND: [await this.community.postWhere(tx), { id, status: 'PUBLISHED' }] },
        }),
        source = row && (await this.sources.postSource(tx, row));
      if (!row || !source)
        throw new BizException('VALIDATION_FAILED', 400, {
          reason: 'PUBLIC_SELECTED_ANSWER_REQUIRED',
        });
      result.push({ row, source });
    }
    return result;
  }
  private async validateCard(tx: GraphTx, input: KnowledgeCardInputDto) {
    const ids = [...new Set(input.authorPersonIds)];
    if (ids.length > 20) throw new BizException('VALIDATION_FAILED');
    const people = await tx.person.findMany({
      where: {
        id: { in: ids },
        status: 'PUBLISHED',
        visibility: 'PUBLIC',
        isMinor: false,
        deletedAt: null,
        mergedIntoId: null,
      },
    });
    if (people.length !== ids.length)
      throw new BizException('VALIDATION_FAILED', 400, { reason: 'PUBLIC_ADULT_AUTHOR_REQUIRED' });
    if (input.sourcePostIds.length) {
      const sources = await this.selected(tx, input.sourcePostIds);
      if (sources.some(({ row }) => !people.some((p) => p.userId === row.authorUserId)))
        throw new BizException('VALIDATION_FAILED', 400, {
          reason: 'SOURCE_AUTHOR_ATTRIBUTION_REQUIRED',
        });
    }
    if (
      input.gearIds.length &&
      (await tx.gearModel.count({
        where: { id: { in: input.gearIds }, status: 'PUBLISHED', deletedAt: null },
      })) !== new Set(input.gearIds).size
    )
      throw new BizException('VALIDATION_FAILED');
    if (
      input.courseIds.length &&
      (await tx.course.count({
        where: {
          id: { in: input.courseIds },
          status: 'PUBLISHED',
          deletedAt: null,
          publishedAt: { lte: new Date() },
        },
      })) !== new Set(input.courseIds).size
    )
      throw new BizException('VALIDATION_FAILED');
    if (input.nextReviewAt && new Date(input.nextReviewAt) <= new Date())
      throw new BizException('VALIDATION_FAILED');
    for (const anchor of input.demoAnchors) communityAnchor(anchor);
  }
  async card(tx: GraphTx, id: string) {
    const row = await tx.knowledgeCard.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  list(p: Principal, q: PlanListQueryDto, id?: string) {
    return this.run(p, false, async (tx) => {
      if (id) return knowledgeCardView(await this.card(tx, id));
      const where = {
          ...(q.status ? { status: q.status } : {}),
          ...(q.q ? { OR: [{ title: { contains: q.q } }, { summary: { contains: q.q } }] } : {}),
        },
        rows = await tx.knowledgeCard.findMany({
          where,
          orderBy: { id: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        });
      return pageResult(rows.map(knowledgeCardView), await tx.knowledgeCard.count({ where }), q);
    });
  }
  private async saveCardTx(
    tx: GraphTx,
    p: Principal,
    input: KnowledgeCardInputDto | KnowledgeCardPatchDto,
    actor: AuditActor,
    id?: string,
    aiProvider?: string,
  ) {
    const old = id ? await this.card(tx, id) : null;
    if (old) this.version(old, (input as KnowledgeCardPatchDto).version);
    const v = { ...(old ? knowledgeCardView(old) : {}), ...input } as KnowledgeCardInputDto;
    v.nextReviewAt = input.nextReviewAt;
    await this.validateCard(tx, v);
    if (
      await tx.knowledgeCard.count({ where: { slug: v.slug, ...(id ? { id: { not: id } } : {}) } })
    )
      throw new BizException('VERSION_CONFLICT');
    const data = {
      slug: knowledgeSlug(v.slug),
      title: communityText(v.title, 200),
      summary: communityText(v.summary, 20000),
      keyPoints: v.keyPoints.map((t) => communityText(t, 200)),
      mistakes: v.mistakes.map((t) => communityText(t, 200)),
      demoAnchors: v.demoAnchors as unknown as Prisma.InputJsonValue,
      sourcePostIds: [...new Set(v.sourcePostIds)],
      authorPersonIds: [...new Set(v.authorPersonIds)],
      skillTags: [...new Set(v.skillTags)],
      gearIds: [...new Set(v.gearIds)],
      courseIds: [...new Set(v.courseIds)],
      nextReviewAt: v.nextReviewAt ? new Date(v.nextReviewAt) : null,
      status: 'DRAFT',
      expertCheckedBy: null,
      lastCheckedAt: null,
    };
    const row = old
      ? await tx.knowledgeCard.update({
          where: { id: old.id },
          data: { ...data, version: { increment: 1 } },
        })
      : await tx.knowledgeCard.create({
          data: { id: ulid(), ...data, createdBy: p.id, aiProvider },
        });
    await this.graph.log(
      tx,
      p,
      actor,
      'knowledge.card.save',
      'knowledge_cards',
      row.id,
      old ? { version: old.version } : null,
      { version: row.version },
    );
    return knowledgeCardView(row);
  }
  save(
    p: Principal,
    input: KnowledgeCardInputDto | KnowledgeCardPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.run(p, true, (tx) => this.saveCardTx(tx, p, input, actor, id));
  }
  publish(p: Principal, id: string, version: number, actor: AuditActor, off = false) {
    return this.run(p, true, async (tx) => {
      const old = await this.card(tx, id);
      this.version(old, version);
      if (!off) {
        await this.validateCard(tx, knowledgeCardView(old) as unknown as KnowledgeCardInputDto);
        if (!(await this.sources.cardSource(tx, { ...old, status: 'PUBLISHED' })))
          throw new BizException('INVALID_STATE_TRANSITION', 422, {
            reason: 'CURRENT_EXPERT_REVIEW_REQUIRED',
          });
      }
      const row = await tx.knowledgeCard.update({
        where: { id },
        data: { status: off ? 'OFFLINE' : 'PUBLISHED', version: { increment: 1 } },
      });
      await this.graph.log(
        tx,
        p,
        actor,
        'knowledge.card.publish',
        'knowledge_cards',
        id,
        { status: old.status },
        { status: row.status },
      );
      return knowledgeCardView(row);
    });
  }
  assign(p: Principal, id: string, input: KnowledgeReviewAssignDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const old = await this.card(tx, id);
      this.version(old, input.version);
      await this.expert(tx, input.reviewerUserId);
      const row = await tx.knowledgeCard.update({
        where: { id },
        data: { reviewerUserId: input.reviewerUserId, version: { increment: 1 } },
      });
      await schoolNotice(
        tx,
        input.reviewerUserId,
        'knowledge_review',
        '知识卡待核对',
        old.title,
        '/cards/review/' + id,
      );
      await this.graph.log(tx, p, actor, 'knowledge.card.assign', 'knowledge_cards', id, null, {
        reviewerUserId: input.reviewerUserId,
      });
      return knowledgeCardView(row);
    });
  }
  private async assigned(tx: GraphTx, p: Principal, id: string) {
    if (p.typ !== 'user') throw new BizException('FORBIDDEN');
    await this.expert(tx, p.id);
    const row = await this.card(tx, id);
    if (row.reviewerUserId !== p.id) throw new BizException('NOT_FOUND');
    return row;
  }
  reviews(p: Principal, q: PlanListQueryDto, id?: string) {
    return this.run(p, false, async (tx) => {
      if (id) return knowledgeCardView(await this.assigned(tx, p, id));
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      await this.expert(tx, p.id);
      const where = { reviewerUserId: p.id, ...(q.status ? { status: q.status } : {}) },
        rows = await tx.knowledgeCard.findMany({
          where,
          orderBy: { updatedAt: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        });
      return pageResult(rows.map(knowledgeCardView), await tx.knowledgeCard.count({ where }), q);
    });
  }
  review(p: Principal, id: string, input: PlanDecisionDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const old = await this.assigned(tx, p, id);
      this.version(old, input.version);
      const approve = input.decision === 'APPROVE';
      if (approve) {
        await this.validateCard(
          tx,
          knowledgeCardView({ ...old, nextReviewAt: null }) as unknown as KnowledgeCardInputDto,
        );
        if (!(old.authorPersonIds as string[]).length) throw new BizException('VALIDATION_FAILED');
      }
      const policy = await this.policies.forScope(tx, 'knowledge.review', {
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
        }),
        days = Number(policy.value.fields!.find((f) => f.key === 'days')!.value),
        now = new Date();
      const row = await tx.knowledgeCard.update({
        where: { id },
        data: {
          status: approve ? old.status : 'DRAFT',
          expertCheckedBy: approve ? p.id : null,
          lastCheckedAt: approve ? now : null,
          nextReviewAt: approve
            ? old.nextReviewAt && old.nextReviewAt > now
              ? old.nextReviewAt
              : new Date(+now + days * 86400000)
            : null,
          version: { increment: 1 },
        },
      });
      await tx.opsTask.updateMany({
        where: {
          source: 'SYSTEM',
          refType: 'MANUAL',
          refId: { startsWith: 'knowledge:' + id + ':' },
          status: 'OPEN',
        },
        data: { status: 'DONE', closedAt: now, version: { increment: 1 } },
      });
      await this.graph.log(
        tx,
        p,
        actor,
        'knowledge.card.review',
        'knowledge_cards',
        id,
        { version: old.version },
        { decision: input.decision, reason: input.reason ?? '', version: row.version },
      );
      return knowledgeCardView(row);
    });
  }
  draft(p: Principal, input: KnowledgeDraftInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const policy = await this.policies.forScope(tx, 'ai.drafts', {
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
      });
      if (!policy.value.fields?.some((f) => f.key === 'cards' && f.value === 'true'))
        throw new BizException('POLICY_DENIED', 403, { key: 'ai.drafts' });
      const selected = await this.selected(tx, input.sourcePostIds),
        people = await tx.person.findMany({
          where: {
            userId: { in: selected.map((s) => s.row.authorUserId) },
            status: 'PUBLISHED',
            visibility: 'PUBLIC',
            isMinor: false,
            deletedAt: null,
            mergedIntoId: null,
          },
        });
      const result = await this.providers.cards.draft({ sources: selected.map((s) => s.source) });
      return this.saveCardTx(
        tx,
        p,
        {
          slug: input.slug,
          title: selected[0].source.title.slice(0, 200),
          summary: result.summary,
          keyPoints: result.keyPoints,
          mistakes: [],
          demoAnchors: [],
          sourcePostIds: input.sourcePostIds,
          authorPersonIds: people.map((p) => p.id),
          skillTags: [],
          gearIds: [],
          courseIds: [],
        },
        actor,
        undefined,
        result.provider,
      );
    });
  }
  private async topic(tx: GraphTx, id: string) {
    const row = await tx.knowledgeTopic.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  private async event(tx: GraphTx, id: string) {
    const row = await tx.event.findFirst({ where: { id, status: 'PUBLISHED', deletedAt: null } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  private async visibleItem(tx: GraphTx, item: TopicItemDto, respectFlags = true) {
    const flag = {
      CARD: 'knowledge',
      COURSE: 'learning',
      SHOW: 'graph',
      POST: 'community',
      WORK: null,
      OPPORTUNITY: 'matching',
      LIVE: 'live',
      CAMP: 'learning',
    }[item.targetType];
    if (
      respectFlags &&
      flag &&
      !(await tx.featureFlag.findUnique({ where: { key: flag } }))?.enabled
    )
      return false;
    const id = item.targetId;
    switch (item.targetType) {
      case 'CARD': {
        const r = await tx.knowledgeCard.findUnique({ where: { id } });
        return !!r && !!(await this.sources.cardSource(tx, r));
      }
      case 'COURSE':
        return !!(await tx.course.count({
          where: { id, status: 'PUBLISHED', deletedAt: null, publishedAt: { lte: new Date() } },
        }));
      case 'SHOW': {
        const row = await tx.show.findFirst({
          where: { id, status: 'PUBLISHED', deletedAt: null, mergedIntoId: null },
        });
        return (
          !!row &&
          !!(await tx.season.count({
            where: { id: row.seasonId, status: 'PUBLISHED', deletedAt: null },
          })) &&
          !!(await tx.team.count({
            where: { id: row.teamId, status: 'PUBLISHED', deletedAt: null, mergedIntoId: null },
          }))
        );
      }
      case 'POST':
        return !!(await tx.communityPost.count({
          where: {
            AND: [await this.community.postWhere(tx), { id, status: 'PUBLISHED', parentId: null }],
          },
        }));
      case 'WORK':
        return !!(await tx.work.count({ where: { id, ...publishedWork() } }));
      case 'OPPORTUNITY':
        return !!(await tx.opportunity.count({
          where: {
            id,
            status: 'OPEN',
            deadline: { gt: new Date() },
            type: { in: ['BAND_RECRUIT', 'AUDITION_CAMP'] },
          },
        }));
      case 'CAMP':
        return !!(await tx.camp.count({ where: { id, status: 'OPEN' } }));
      case 'LIVE':
        if (!(await clinicLiveAudience(tx, id))) return false;
        return !!(await tx.liveSession.count({
          where: {
            id,
            scopeType: 'PLATFORM',
            scopeId: 'PLATFORM',
            courseId: null,
            OR: [
              { status: 'REPLAY_READY' },
              { status: { in: ['SCHEDULED', 'LIVE'] }, endAt: { gt: new Date() } },
            ],
          },
        }));
    }
  }
  topics(p: Principal, q: PlanListQueryDto, id?: string) {
    return this.run(p, false, async (tx) => {
      if (id) return topicView(await this.topic(tx, id));
      const where = {
          ...(q.status ? { status: q.status } : {}),
          ...(q.category ? { kind: q.category } : {}),
          ...(q.q ? { title: { contains: q.q } } : {}),
        },
        rows = await tx.knowledgeTopic.findMany({
          where,
          orderBy: { id: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        });
      return pageResult(
        rows.map((r) => topicView(r)),
        await tx.knowledgeTopic.count({ where }),
        q,
      );
    });
  }
  saveTopic(
    p: Principal,
    input: KnowledgeTopicInputDto | KnowledgeTopicPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.run(p, true, async (tx) => {
      const old = id ? await this.topic(tx, id) : null;
      if (old) this.version(old, (input as KnowledgeTopicPatchDto).version);
      const v = { ...(old ? topicView(old) : {}), ...input } as KnowledgeTopicInputDto;
      const event = v.eventId ? await this.event(tx, v.eventId) : null,
        kind = v.kind ?? 'COLLECTION';
      if (kind === 'PRESEASON' && !event) throw new BizException('VALIDATION_FAILED');
      if (
        await tx.knowledgeTopic.count({
          where: { slug: v.slug, ...(id ? { id: { not: id } } : {}) },
        })
      )
        throw new BizException('VERSION_CONFLICT');
      const data = {
        slug: knowledgeSlug(v.slug),
        title: communityText(v.title, 200),
        intro: communityText(v.intro, 20000),
        items: knowledgeItems(v.items),
        kind,
        eventId: event?.id ?? null,
        publishAt: v.publishAt
          ? new Date(v.publishAt)
          : event && kind === 'PRESEASON'
            ? preseasonPublishAt(event.startAt)
            : null,
        status: 'DRAFT',
      };
      const row = old
        ? await tx.knowledgeTopic.update({
            where: { id: old.id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.knowledgeTopic.create({ data: { id: ulid(), ...data, createdBy: p.id } });
      await this.graph.log(
        tx,
        p,
        actor,
        'knowledge.topic.save',
        'knowledge_topics',
        row.id,
        old ? { version: old.version } : null,
        { version: row.version },
      );
      return topicView(row);
    });
  }
  publishTopic(p: Principal, id: string, version: number, actor: AuditActor, off = false) {
    return this.run(p, true, async (tx) => {
      const old = await this.topic(tx, id);
      this.version(old, version);
      if (!off) {
        if (old.eventId) await this.event(tx, old.eventId);
        const items = old.items as unknown as TopicItemDto[];
        if (!items.length) throw new BizException('VALIDATION_FAILED');
        for (const item of items)
          if (!(await this.visibleItem(tx, item, false)))
            throw new BizException('VALIDATION_FAILED', 400, {
              reason: 'TOPIC_SOURCE_NOT_PUBLIC',
              targetId: item.targetId,
            });
      }
      const row = await tx.knowledgeTopic.update({
        where: { id },
        data: { status: off ? 'OFFLINE' : 'PUBLISHED', version: { increment: 1 } },
      });
      await this.graph.log(
        tx,
        p,
        actor,
        'knowledge.topic.publish',
        'knowledge_topics',
        id,
        { status: old.status },
        { status: row.status },
      );
      return topicView(row);
    });
  }
  publicTopic(slug: string, lang?: string) {
    return this.graph.db.client.$transaction(async (tx) => {
      await this.graph.feature(tx, 'knowledge');
      const row = await tx.knowledgeTopic.findFirst({
        where: {
          slug,
          status: 'PUBLISHED',
          OR: [{ publishAt: null }, { publishAt: { lte: new Date() } }],
        },
      });
      if (!row) throw new BizException('NOT_FOUND');
      if (row.eventId) await this.event(tx, row.eventId);
      const locales = await tx.locale.findMany();
      lang = requestLocale(locales, lang);
      const items: TopicPublicItemDto[] = [];
      for (const item of row.items as unknown as TopicItemDto[]) {
        if (!(await this.visibleItem(tx, item))) continue;
        const where = { id: item.targetId };
        const select = { id: true, title: true } as const;
        const ref =
          item.targetType === 'CARD'
            ? await tx.knowledgeCard.findUnique({ where, select: { ...select, slug: true } })
            : item.targetType === 'COURSE'
              ? await tx.course.findUnique({ where, select: { ...select, slug: true } })
              : item.targetType === 'SHOW'
                ? await tx.show.findUnique({ where, select })
                : item.targetType === 'WORK'
                  ? await tx.work.findUnique({ where, select })
                  : item.targetType === 'POST'
                    ? await tx.communityPost.findUnique({ where, select })
                    : item.targetType === 'OPPORTUNITY'
                      ? await tx.opportunity.findUnique({ where, select })
                      : item.targetType === 'CAMP'
                        ? await tx.camp.findUnique({ where, select })
                        : await tx.liveSession.findUnique({ where, select });
        if (ref)
          items.push({
            ...item,
            slug: 'slug' in ref && typeof ref.slug === 'string' ? ref.slug : ref.id,
            title:
              typeof ref.title === 'string'
                ? ref.title
                : resolveText(ref.title, lang, locales).value,
          });
      }
      return topicView(row, items as unknown as Prisma.JsonValue);
    });
  }
  async remind() {
    await this.graph.db.client.$transaction(
      async (tx) => {
        if (!(await tx.featureFlag.findUnique({ where: { key: 'knowledge' } }))?.enabled) return;
        const rows = await tx.knowledgeCard.findMany({
          where: { status: 'PUBLISHED', nextReviewAt: { lte: new Date() } },
          take: 100,
          orderBy: { nextReviewAt: 'asc' },
        });
        for (const r of rows) {
          const refId = 'knowledge:' + r.id + ':' + (r.lastCheckedAt?.getTime() ?? 0);
          if (await tx.opsTask.count({ where: { source: 'SYSTEM', refType: 'MANUAL', refId } }))
            continue;
          await this.ops.enqueue(tx, {
            source: 'SYSTEM',
            refType: 'MANUAL',
            refId,
            title: ('知识卡到期复核 · ' + r.title).slice(0, 200),
            priority: 2,
            slaDueAt: r.nextReviewAt!.toISOString(),
          });
          if (r.reviewerUserId)
            await schoolNotice(
              tx,
              r.reviewerUserId,
              'knowledge_review',
              '知识卡到期复核',
              r.title,
              '/cards/review/' + r.id,
            );
        }
      },
      { timeout: 30000 },
    );
  }
}
