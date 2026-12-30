import { Injectable, OnApplicationBootstrap, OnModuleInit } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { PaginationDto, pageResult } from '../../common/pagination';
import { resolveText } from '../../common/i18n';
import { ContentPack } from '../../generated/prisma/client';
import { Jobs } from '../../jobs/jobs';
import { ContentPackProviders, CONTENT_PACK_LANGUAGES } from '../../infra/content-pack-provider';
import { Principal } from '../auth/sessions';
import { lockConfiguration } from '../site/configuration';
import { ContentPresentation } from '../content/presentation';
import { GraphAccess, GraphTx } from './graph-access';
import { EcosystemOperations } from './operations';
import { advanceOpenTaskVersions } from './task-versions';
import { EcosystemPolicies } from './policies';
import { schoolNotice } from './school-access';
import { communityText } from './community-rules';
import {
  contentPackEvent,
  contentPackSources,
  eventShows,
  participationView,
} from './content-pack-sources';
import {
  ContentPackInputDto,
  ContentPackItemDto,
  ContentPackQueryDto,
  ParticipationPrivacyDto,
} from './season.dto';

export function contentPackItems(input: ContentPackItemDto[], available: ContentPackItemDto[]) {
  const keys = new Set<string>();
  return [...input]
    .sort((a, b) => a.sort - b.sort)
    .map((item, sort) => {
      const key = item.type + ':' + item.targetId,
        source = available.find((s) => s.type === item.type && s.targetId === item.targetId);
      if (keys.has(key) || !source)
        throw new BizException('VALIDATION_FAILED', 400, { reason: 'INVALID_CONTENT_PACK_SOURCE' });
      keys.add(key);
      return { type: item.type, targetId: item.targetId, title: source.title.slice(0, 200), sort };
    });
}
@Injectable()
export class ContentPacks implements OnApplicationBootstrap, OnModuleInit {
  constructor(
    readonly graph: GraphAccess,
    private readonly jobs: Jobs,
    private readonly ops: EcosystemOperations,
    private readonly policies: EcosystemPolicies,
    private readonly presentation: ContentPresentation,
    private readonly provider: ContentPackProviders,
  ) {
    jobs.register('content-packs.generate', () => this.generateDue());
  }
  onModuleInit() {
    this.ops.register('CONTENT', 'CONTENT_PACK', {
      permission: 'ecosystem_season:write',
      actions: ['DONE'],
      apply: async (tx, task, input, actor) => {
        if (input.decision !== 'APPROVE') throw new BizException('VALIDATION_FAILED');
        const row = await tx.contentPack.findUniqueOrThrow({ where: { eventId: task.refId } });
        await this.publishTx(tx, row, row.version, actor, false);
      },
    });
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('content-packs.generate', 300000);
  }
  run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.graph.run(p, fn, 'ecosystem_season', write, 'season');
  }
  private async event(tx: GraphTx, eventId: string) {
    const c = await contentPackEvent(tx, eventId);
    if (!c) throw new BizException('NOT_FOUND');
    return c.event;
  }
  private async view(tx: GraphTx, row: ContentPack, candidates = true) {
    const event = await this.event(tx, row.eventId),
      locales = await tx.locale.findMany();
    return {
      id: row.eventId,
      eventId: row.eventId,
      eventName: resolveText(event.name, 'zh-CN', locales).value,
      status: row.status,
      items: row.items,
      newsDrafts: row.newsDrafts,
      provider: row.provider,
      aiGenerated: row.aiGenerated,
      dueAt: new Date(+event.endAt + 48 * 3600000).toISOString(),
      candidates: candidates
        ? (await contentPackSources(tx, row.eventId, 'zh-CN', this.graph, this.presentation)).map(
            ({ type, targetId, title, sort }) => ({ type, targetId, title, sort }),
          )
        : [],
      ...(row.publishedAt ? { publishedAt: row.publishedAt.toISOString() } : {}),
      ...(row.publishedBy ? { publishedBy: row.publishedBy } : {}),
      version: row.version,
    };
  }
  list(p: Principal, q: ContentPackQueryDto) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const where = q.status ? { status: q.status } : {},
        [rows, total] = await Promise.all([
          tx.contentPack.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (q.page - 1) * q.pageSize,
            take: q.pageSize,
          }),
          tx.contentPack.count({ where }),
        ]);
      const events = await tx.event.findMany({ where: { id: { in: rows.map((r) => r.eventId) } } }),
        locales = await tx.locale.findMany();
      return pageResult(
        rows.map((r) => {
          const e = events.find((e) => e.id === r.eventId)!;
          return {
            id: r.eventId,
            eventId: r.eventId,
            eventName: resolveText(e.name, 'zh-CN', locales).value,
            status: r.status,
            dueAt: new Date(+e.endAt + 48 * 3600000).toISOString(),
            version: r.version,
          };
        }),
        total,
        q,
      );
    });
  }
  get(p: Principal, eventId: string) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const row = await tx.contentPack.findUnique({ where: { eventId } });
      if (!row) throw new BizException('NOT_FOUND');
      return this.view(tx, row);
    });
  }
  async generate(eventId: string, p?: Principal, actor?: AuditActor) {
    const read = async (tx: GraphTx) => {
      const event = await this.event(tx, eventId);
      if (event.endAt > new Date()) throw new BizException('INVALID_STATE_TRANSITION');
      const old = await tx.contentPack.findUnique({ where: { eventId } });
      if (old) return { event, old, items: [], facts: [], ai: false };
      const sources = await contentPackSources(tx, eventId, 'zh-CN', this.graph, this.presentation),
        policy = await this.policies.forScope(tx, 'ai.drafts', {
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
        });
      const items = sources.filter((s) => s.type !== 'NEWS').slice(0, 200);
      const results = await tx.eventResult.findMany({
        where: {
          id: { in: items.filter((s) => s.type === 'RESULT').map((s) => s.targetId) },
          published: true,
        },
        select: { id: true, place: true, totalScore: true },
      });
      return {
        event,
        old,
        items,
        facts: items
          .filter((s) => ['RESULT', 'WORK', 'GALLERY'].includes(s.type))
          .map((s) => {
            const result =
              s.type === 'RESULT' ? results.find((r) => r.id === s.targetId) : undefined;
            return {
              id: s.targetId,
              type: s.type,
              title: s.title,
              ...(result ? { place: result.place, score: result.totalScore.toString() } : {}),
            };
          }),
        ai:
          this.provider.enabled &&
          (policy.value.fields?.some((f) => f.key === 'news' && f.value === 'true') ?? false),
      };
    };
    const prepared = p
      ? await this.run(p, true, async (tx) => {
          if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
          return read(tx);
        })
      : await this.graph.db.client.$transaction(read, { timeout: 30000 });
    if (prepared.old) return prepared.old;
    const draft = prepared.ai
      ? await this.provider.news.draft({
          eventId,
          eventNames: prepared.event.name as Record<string, string>,
          results: prepared.items.filter((s) => s.type === 'RESULT').length,
          works: prepared.items.filter((s) => s.type === 'WORK').length,
          facts: prepared.facts,
        })
      : {
          provider: 'MANUAL',
          newsDrafts: Object.fromEntries(CONTENT_PACK_LANGUAGES.map((l) => [l, ''])),
        };
    const save = async (tx: GraphTx) => {
      const old = await tx.contentPack.findUnique({ where: { eventId } });
      if (old) return old;
      const event = await this.event(tx, eventId);
      if (event.endAt > new Date()) throw new BizException('INVALID_STATE_TRANSITION');
      const available = await contentPackSources(
          tx,
          eventId,
          'zh-CN',
          this.graph,
          this.presentation,
        ),
        items = prepared.items.filter((i) =>
          available.some((s) => s.type === i.type && s.targetId === i.targetId),
        );
      if (
        draft.provider === 'DASHSCOPE' &&
        prepared.facts.some((f) => !available.some((s) => s.type === f.type && s.targetId === f.id))
      )
        throw new BizException('VERSION_CONFLICT');
      const row = await tx.contentPack.create({
        data: {
          eventId,
          items: contentPackItems(items, available),
          newsDrafts: draft.newsDrafts,
          provider: draft.provider,
          aiGenerated: prepared.ai,
        },
      });
      await this.ops.enqueue(tx, {
        source: 'CONTENT',
        refType: 'CONTENT_PACK',
        refId: eventId,
        title: '赛后 48 小时内容包',
        priority: 2,
        slaDueAt: new Date(+event.endAt + 48 * 3600000).toISOString(),
      });
      if (p && actor)
        await this.graph.log(tx, p, actor, 'content_pack.generate', 'CONTENT_PACK', eventId, null, {
          provider: row.provider,
        });
      return row;
    };
    return p
      ? this.run(p, true, save)
      : this.graph.db.client.$transaction(
          async (tx) => {
            await lockConfiguration(tx);
            await this.graph.feature(tx, 'season');
            return save(tx);
          },
          { timeout: 30000 },
        );
  }
  save(p: Principal, eventId: string, input: ContentPackInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = await tx.contentPack.findUnique({ where: { eventId } });
      if (!old) throw new BizException('NOT_FOUND');
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (old.status !== 'DRAFT') throw new BizException('INVALID_STATE_TRANSITION');
      if (
        Object.entries(input.newsDrafts).some(
          ([k, v]) =>
            !CONTENT_PACK_LANGUAGES.includes(k as (typeof CONTENT_PACK_LANGUAGES)[number]) ||
            typeof v !== 'string',
        )
      )
        throw new BizException('VALIDATION_FAILED');
      const newsDrafts = Object.fromEntries(
        CONTENT_PACK_LANGUAGES.map((lang) => [
          lang,
          input.newsDrafts[lang]?.trim() ? communityText(input.newsDrafts[lang], 20000) : '',
        ]),
      );
      const sources = await contentPackSources(tx, eventId, 'zh-CN', this.graph, this.presentation),
        items = contentPackItems(input.items, sources);
      await advanceOpenTaskVersions(tx, 'CONTENT', 'CONTENT_PACK', [eventId]);
      const row = await tx.contentPack.update({
        where: { eventId },
        data: { items, newsDrafts, version: { increment: 1 } },
      });
      await this.graph.log(
        tx,
        p,
        actor,
        'content_pack.save',
        'CONTENT_PACK',
        eventId,
        { version: old.version },
        { version: row.version, items: items.length },
      );
      return this.view(tx, row);
    });
  }
  private async issueCards(tx: GraphTx, eventId: string) {
    const shows = await eventShows(tx, eventId),
      credits = await tx.credit.findMany({
        where: {
          showId: { in: shows.map((s) => s.id) },
          subjectType: 'PERSON',
          status: 'CONFIRMED',
        },
      }),
      people = await tx.person.findMany({
        where: {
          id: { in: credits.map((c) => c.subjectId).filter((id): id is string => !!id) },
          deletedAt: null,
          mergedIntoId: null,
          userId: { not: null },
        },
      });
    const active = await tx.user.findMany({
        where: { id: { in: people.map((p) => p.userId!) }, status: 'ACTIVE' },
        select: { id: true },
      }),
      notify = new Set<string>();
    for (const c of credits) {
      const person = people.find((p) => p.id === c.subjectId),
        show = shows.find((s) => s.id === c.showId);
      if (!person?.userId || !show || !active.some((u) => u.id === person.userId)) continue;
      const key = { eventId, creditId: c.id };
      if (await tx.participationCard.findUnique({ where: { eventId_creditId: key } })) continue;
      await tx.participationCard.create({
        data: { id: ulid(), ...key, showId: show.id, teamId: show.teamId, userId: person.userId },
      });
      notify.add(person.userId);
    }
    for (const userId of notify)
      await schoolNotice(
        tx,
        userId,
        'participation_card',
        '参演卡已生成',
        '已根据确认署名生成参演卡，默认仅本人可见。',
        '/learn/me/resume',
      );
  }
  private async publishTx(
    tx: GraphTx,
    row: ContentPack,
    version: number,
    actor: AuditActor,
    complete = true,
  ) {
    if (row.version !== version) throw new BizException('VERSION_CONFLICT');
    if (row.status !== 'DRAFT') throw new BizException('INVALID_STATE_TRANSITION');
    const event = await this.event(tx, row.eventId);
    if (event.endAt > new Date()) throw new BizException('INVALID_STATE_TRANSITION');
    const news = row.newsDrafts as Record<string, string>;
    for (const lang of CONTENT_PACK_LANGUAGES) communityText(news[lang] ?? '', 20000);
    const available = await contentPackSources(
      tx,
      row.eventId,
      'zh-CN',
      this.graph,
      this.presentation,
    );
    contentPackItems(row.items as unknown as ContentPackItemDto[], available);
    const saved = await tx.contentPack.update({
      where: { eventId: row.eventId },
      data: {
        status: 'PUBLISHED',
        publishedAt: new Date(),
        publishedBy: actor.adminId,
        version: { increment: 1 },
      },
    });
    await this.issueCards(tx, row.eventId);
    if (complete)
      await this.ops.completeFromDomain(
        tx,
        'CONTENT',
        'CONTENT_PACK',
        row.eventId,
        actor,
        '人工审定并发布',
      );
    return saved;
  }
  async publish(p: Principal, eventId: string, version: number, actor: AuditActor) {
    const result = await this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const row = await tx.contentPack.findUnique({ where: { eventId } });
      if (!row) throw new BizException('NOT_FOUND');
      const saved = await this.publishTx(tx, row, version, actor);
      await this.graph.log(
        tx,
        p,
        actor,
        'content_pack.publish',
        'CONTENT_PACK',
        eventId,
        { version },
        { version: saved.version, humanReviewed: true },
      );
      return this.view(tx, saved);
    });
    await this.jobs.revalidate(['events', 'community']);
    return result;
  }
  async unpublish(p: Principal, eventId: string, version: number, actor: AuditActor) {
    const result = await this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const row = await tx.contentPack.findUnique({ where: { eventId } });
      if (!row) throw new BizException('NOT_FOUND');
      if (row.version !== version) throw new BizException('VERSION_CONFLICT');
      if (row.status !== 'PUBLISHED') throw new BizException('INVALID_STATE_TRANSITION');
      const saved = await tx.contentPack.update({
        where: { eventId },
        data: { status: 'DRAFT', publishedAt: null, publishedBy: null, version: { increment: 1 } },
      });
      await tx.opsTask.updateMany({
        where: { source: 'CONTENT', refType: 'CONTENT_PACK', refId: eventId },
        data: { status: 'OPEN', closedAt: null, version: { increment: 1 } },
      });
      await this.graph.log(
        tx,
        p,
        actor,
        'content_pack.unpublish',
        'CONTENT_PACK',
        eventId,
        { status: row.status },
        { status: 'DRAFT' },
      );
      return this.view(tx, saved);
    });
    await this.jobs.revalidate(['events', 'community']);
    return result;
  }
  public(eventId: string, lang: string) {
    return this.graph.db.client.$transaction(
      async (tx) => {
        await this.graph.feature(tx, 'season');
        const row = await tx.contentPack.findFirst({ where: { eventId, status: 'PUBLISHED' } });
        if (!row) throw new BizException('NOT_FOUND');
        await this.event(tx, eventId);
        const sources = await contentPackSources(tx, eventId, lang, this.graph, this.presentation),
          news = resolveText(row.newsDrafts, lang, await tx.locale.findMany());
        const selected = row.items as unknown as ContentPackItemDto[];
        // The stored narrative can still identify a team through a removed work or credit.
        let withdrawn = false;
        const items = [];
        for (const item of selected) {
          const current = sources.find((s) => s.type === item.type && s.targetId === item.targetId);
          if (current) items.push({ ...current, sort: items.length });
          else if (['RESULT', 'PARTICIPATION_CARD', 'WORK', 'CREDIT'].includes(item.type))
            withdrawn = true;
        }
        return {
          eventId,
          news: withdrawn ? '' : news.value,
          locale: news.locale ?? lang,
          isFallback: !!news.locale && news.locale !== lang,
          aiGenerated: row.aiGenerated,
          provider: row.provider,
          publishedAt: row.publishedAt!.toISOString(),
          items,
        };
      },
      { timeout: 30000 },
    );
  }
  cards(p: Principal, q: PaginationDto, lang: string, id?: string) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      if (id) {
        const card = await participationView(tx, id, p.id, lang);
        if (!card) throw new BizException('NOT_FOUND');
        return card;
      }
      const where = { userId: p.id },
        rows = await tx.participationCard.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        items = [];
      for (const r of rows) {
        const card = await participationView(tx, r.id, p.id, lang);
        if (card) items.push(card);
      }
      return pageResult(items, await tx.participationCard.count({ where }), q);
    });
  }
  privacy(p: Principal, id: string, input: ParticipationPrivacyDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const card = await participationView(tx, id, p.id);
      if (!card) throw new BizException('NOT_FOUND');
      if (card.version !== input.version) throw new BizException('VERSION_CONFLICT');
      const allowed =
          (await this.policies.forDomain(tx, 'resume.visibility', p.id)).value.choice ?? 'PRIVATE',
        levels = ['PRIVATE', 'TEAM', 'PUBLIC'];
      if (levels.indexOf(input.visibility) > levels.indexOf(allowed))
        throw new BizException('POLICY_DENIED', 403, { key: 'resume.visibility' });
      if (input.visibility === 'PUBLIC') {
        const person = await tx.person.findFirst({ where: { userId: p.id } });
        if (!person || !(await this.graph.personPublic(tx, person)))
          throw new BizException('POLICY_DENIED', 403, { reason: 'PERSON_NOT_PUBLIC' });
      }
      await tx.participationCard.update({
        where: { id },
        data: { visibility: input.visibility, version: { increment: 1 } },
      });
      await this.graph.log(
        tx,
        p,
        actor,
        'participation.privacy',
        'PARTICIPATION_CARD',
        id,
        { visibility: card.visibility },
        { visibility: input.visibility },
      );
      return participationView(tx, id, p.id);
    });
  }
  async generateDue() {
    const db = this.graph.db.client;
    if (!(await db.featureFlag.findUnique({ where: { key: 'season' } }))?.enabled) return;
    const since = new Date(Date.now() - 48 * 3600000),
      now = new Date();
    const events = await db.$queryRaw<
      { id: string }[]
    >`SELECT e.id FROM events e JOIN seasons s ON s.id=e.season_id WHERE e.deleted_at IS NULL AND e.status IN ('PUBLISHED','ARCHIVED') AND e.published_at<=${now} AND e.end_at BETWEEN ${since} AND ${now} AND s.deleted_at IS NULL AND s.status='PUBLISHED' AND NOT EXISTS (SELECT 1 FROM content_packs p WHERE p.event_id=e.id) ORDER BY e.end_at LIMIT 20`;
    for (const event of events) await this.generate(event.id);
  }
}
