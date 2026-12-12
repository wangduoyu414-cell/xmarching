import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { BizException } from '../../common/errors/biz.exception';
import { sha256 } from '../../common/crypto';
import { AuditActor } from '../../common/audit';
import { pageResult } from '../../common/pagination';
import { AiSource, CompanionProviders } from '../../infra/companion-provider';
import { CommunityProviders } from '../../infra/community-providers';
import { Jobs } from '../../jobs/jobs';
import {
  CompanionSession,
  CompanionTurn,
  CompanionHandoff,
  Prisma,
} from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { lockConfiguration } from '../site/configuration';
import { GraphAccess, GraphTx } from './graph-access';
import { EcosystemPolicies, policyMinor } from './policies';
import { CompanionSources } from './companion-sources';
import { companionPlain, companionTerms, companionScore, companionDay } from './companion-rules';
import { activeRoles } from './identity';
import { liveScopes } from './live-access';
import { analyticsEnabled, recordActivity } from './activity-facts';
import { certifiedCommunityUser } from './community-scope';
import { handoffScope, sameSelection, shareableTurn } from './companion-handoff';
import { schoolRecord } from './school-access';
import { CompanionMessageInputDto, CompanionHandoffInputDto } from './live.dto';
import {
  KnowledgeAskDto,
  CompanionQueryDto,
  CompanionAssignDto,
  CompanionReplyDto,
} from './companion.dto';
@Injectable()
export class Companion implements OnApplicationBootstrap {
  constructor(
    readonly graph: GraphAccess,
    private readonly policies: EcosystemPolicies,
    readonly sources: CompanionSources,
    private readonly providers: CompanionProviders,
    private readonly safety: CommunityProviders,
    private readonly jobs: Jobs,
  ) {
    jobs.register('companion.expire', () => this.expire());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('companion.expire', 3600000);
  }
  run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.graph.run(p, fn, 'ecosystem_companion', write, 'companion');
  }
  async config(tx: GraphTx, userId?: string) {
    const resolved = userId
      ? await this.policies.forDomain(tx, 'ai.usage', userId)
      : await this.policies.forScope(tx, 'ai.usage', {
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
        });
    return Object.fromEntries(
      (resolved.value.fields ?? []).map((f) => [f.key, Number(f.value)]),
    ) as { dailyMessages: number; retentionDays: number; maxInputChars: number };
  }
  private async policy(tx: GraphTx, userId: string, mode: string) {
    const value = (await this.policies.forDomain(tx, 'ai.companion', userId)).value.choice;
    if (value === 'OFF' || (mode === 'KNOWLEDGE' && value === 'COURSE_ONLY'))
      throw new BizException('POLICY_DENIED', 403, { key: 'ai.companion' });
    return value;
  }
  private async session(tx: GraphTx, p: Principal, id: string, owner = true) {
    const s = await tx.companionSession.findUnique({ where: { id } });
    if (!s || s.expiresAt <= new Date()) throw new BizException('NOT_FOUND');
    if (owner && (p.typ !== 'user' || s.userId !== p.id)) throw new BizException('FORBIDDEN');
    await this.policy(tx, s.userId, s.mode);
    const lesson = s.lessonId ? await this.sources.lesson(tx, s.userId, s.lessonId) : undefined;
    return { s, lesson };
  }
  private async viewTurn(
    tx: GraphTx,
    m: CompanionTurn,
    s: CompanionSession,
    lesson?: Awaited<ReturnType<CompanionSources['lesson']>>,
  ) {
    const citations = m.citations as unknown as AiSource[],
      u = await tx.user.findUniqueOrThrow({ where: { id: s.userId } });
    let valid = true;
    for (const source of citations)
      if (!(await this.sources.current(tx, source, lesson, u.locale))) valid = false;
    return {
      id: m.id,
      sessionId: s.id,
      question: m.question,
      answer: valid ? m.answer : '引用资料已变更，请重新提问。',
      citations: valid ? citations : [],
      provider: m.provider,
      label: 'AI' as const,
      status: valid ? m.status : 'NO_EVIDENCE',
      canHandoff: s.mode === 'LESSON' && shareableTurn(m.status),
      createdAt: m.createdAt.toISOString(),
    };
  }
  async usage(p: Principal) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const config = await this.config(tx, p.id),
        day = companionDay(),
        used = await tx.companionTurn.count({ where: { userId: p.id, createdAt: { gte: day } } });
      return {
        used,
        dailyLimit: config.dailyMessages,
        remaining: Math.max(0, config.dailyMessages - used),
        resetsAt: new Date(+day + 86400000).toISOString(),
      };
    });
  }
  async answer(
    p: Principal,
    input: CompanionMessageInputDto | KnowledgeAskDto,
    requestKey: string,
  ) {
    if (p.typ !== 'user') throw new BizException('FORBIDDEN');
    const mode = 'lessonId' in input ? 'LESSON' : 'KNOWLEDGE',
      requestHash = sha256(JSON.stringify(input));
    const prepared = await this.run(p, true, async (tx) => {
      const policy = await this.policy(tx, p.id, mode),
        config = await this.config(tx, p.id),
        question = companionPlain(input.message);
      if (!question || question.length > config.maxInputChars)
        throw new BizException('VALIDATION_FAILED');
      const old = await tx.companionTurn.findUnique({
        where: { userId_requestKey: { userId: p.id, requestKey } },
      });
      if (old) {
        if (old.requestHash !== requestHash) throw new BizException('INVALID_STATE_TRANSITION');
        const ctx = await this.session(tx, p, old.sessionId);
        if (old.status === 'GENERATING')
          throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'GENERATION_PENDING' });
        return { existing: await this.viewTurn(tx, old, ctx.s, ctx.lesson) };
      }
      const lesson =
        mode === 'LESSON'
          ? await this.sources.lesson(tx, p.id, (input as CompanionMessageInputDto).lessonId)
          : undefined;
      let session = input.sessionId ? (await this.session(tx, p, input.sessionId)).s : undefined;
      if (
        session &&
        (session.status !== 'ACTIVE' ||
          session.mode !== mode ||
          session.lessonId !== (lesson?.lesson.id ?? null))
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      if (
        (await tx.companionTurn.count({
          where: { userId: p.id, createdAt: { gte: companionDay() } },
        })) >= config.dailyMessages
      )
        throw new BizException('RATE_LIMITED', 429, { reason: 'AI_DAILY_LIMIT' });
      if (!session)
        session = await tx.companionSession.create({
          data: {
            id: ulid(),
            userId: p.id,
            lessonId: lesson?.lesson.id,
            mode,
            expiresAt: new Date(Date.now() + config.retentionDays * 86400000),
          },
        });
      const u = await tx.user.findUniqueOrThrow({ where: { id: p.id } }),
        source = lesson
          ? await this.sources.lessonSource(tx, lesson.lesson, lesson.course, u.locale)
          : null;
      const terms = companionTerms(question),
        matched =
          source &&
          source.excerpt &&
          companionScore(source.title + ' ' + source.excerpt, terms) > 0;
      const sources: AiSource[] = matched ? [source!] : [];
      sources.push(
        ...(await this.sources.retrieve(
          tx,
          question,
          lesson && policy === 'COURSE_ONLY' ? lesson.course.id : undefined,
        )),
      );
      const row = await tx.companionTurn.create({
        data: {
          id: ulid(),
          sessionId: session.id,
          userId: p.id,
          requestKey,
          requestHash,
          question,
          answer: '',
          citations: [],
        },
      });
      await tx.companionSession.update({
        where: { id: session.id },
        data: { version: { increment: 1 } },
      });
      if (await analyticsEnabled(tx))
        await recordActivity(tx, {
          type: 'companion_asked',
          userId: p.id,
          targetType: 'COMPANION',
          targetId: row.id,
          dedupeKey: row.id,
          context: { surface: 'LEARN', ...(lesson ? { courseId: lesson.course.id } : {}) },
        });
      return {
        row,
        sources: sources.slice(0, 3),
        courseOnly: policy === 'COURSE_ONLY',
        scopeMatched: !!matched || sources.some((s) => s.type === 'CARD'),
        session,
      };
    });
    if (prepared.existing) return prepared.existing;
    const { row, sources, courseOnly, scopeMatched } = prepared;
    try {
      const safety = await this.safety.safety.inspect({
        requestId: row.id,
        text: row.question,
        imageIds: [],
      });
      const answer =
        safety.verdict === 'PASS'
          ? await this.providers.model.generate({
              question: row.question,
              sources,
              courseOnly,
              scopeMatched,
            })
          : {
              provider: safety.provider,
              answer: '该问题暂时无法自动处理，请转交老师。',
              sourceIds: [] as string[],
              status: 'CONTENT_REJECTED',
            };
      const selected = sources.filter((s) => answer.sourceIds.includes(s.id));
      const validAnswer =
        answer.answer.length <= 4000 &&
        answer.sourceIds.every((id) => sources.some((s) => s.id === id)) &&
        (answer.status !== 'ANSWERED' || selected.length > 0);
      const output = await this.safety.safety.inspect({
        requestId: row.id + ':answer',
        text: answer.answer,
        imageIds: [],
      });
      return await this.run(p, true, async (tx) => {
        const ctx = await this.session(tx, p, row.sessionId),
          data =
            validAnswer && output.verdict === 'PASS'
              ? answer
              : {
                  provider: answer.provider,
                  answer: '不知道。回答未通过资料或内容核对，请转交老师。',
                  sourceIds: [],
                  status: 'NO_EVIDENCE',
                };
        const current = await tx.companionTurn.update({
          where: { id: row.id },
          data: {
            answer: data.answer,
            provider: data.provider,
            status: data.status,
            citations: JSON.parse(JSON.stringify(data.sourceIds.length ? selected : [])),
          },
        });
        return this.viewTurn(tx, current, ctx.s, ctx.lesson);
      });
    } catch (error) {
      await this.graph.db.client.companionTurn.updateMany({
        where: { id: row.id, status: 'GENERATING' },
        data: { status: 'FAILED', answer: '暂时无法生成回答，请稍后重试或转交老师。' },
      });
      throw error;
    }
  }
  async replay(p: Principal, sessionId: string, turnId: string) {
    return this.run(p, false, async (tx) => {
      const ctx = await this.session(tx, p, sessionId),
        m = await tx.companionTurn.findFirst({ where: { id: turnId, sessionId } });
      if (!m) throw new BizException('NOT_FOUND');
      return this.viewTurn(tx, m, ctx.s, ctx.lesson);
    });
  }
  async history(p: Principal, id?: string, q = new CompanionQueryDto()) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const rows = id
        ? [(await this.session(tx, p, id)).s]
        : await tx.companionSession.findMany({
            where: { userId: p.id, expiresAt: { gt: new Date() } },
            orderBy: { updatedAt: 'desc' },
            skip: (q.page - 1) * q.pageSize,
            take: q.pageSize,
          });
      const items = [];
      for (const s of rows) {
        const ctx = await this.session(tx, p, s.id);
        const turns = id
          ? await tx.companionTurn.findMany({
              where: { sessionId: s.id },
              orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
              take: 100,
            })
          : [];
        items.push({
          ...schoolRecord(s),
          ...(id && s.mode === 'LESSON'
            ? {
                handoffRecipients: await this.teachers(tx, s),
                alreadyHandedOff: Boolean(
                  await tx.companionHandoff.findUnique({
                    where: { sessionId: s.id },
                    select: { id: true },
                  }),
                ),
              }
            : {}),
          ...(s.lessonId ? { lessonId: s.lessonId } : {}),
          mode: s.mode,
          status: s.status,
          expiresAt: s.expiresAt.toISOString(),
          turns: await Promise.all(turns.reverse().map((m) => this.viewTurn(tx, m, s, ctx.lesson))),
        });
      }
      return id
        ? items[0]
        : pageResult(
            items,
            await tx.companionSession.count({
              where: { userId: p.id, expiresAt: { gt: new Date() } },
            }),
            q,
          );
    });
  }
  private async teachers(tx: GraphTx, s: CompanionSession) {
    if (!s.lessonId) return [];
    const { course } = await this.sources.lesson(tx, s.userId, s.lessonId),
      scopes = await liveScopes(tx, s.userId),
      roles = await tx.scopeRole.findMany({
        where: {
          ...activeRoles(),
          scopeType: 'TEAM',
          scopeId: { in: scopes.teams },
          role: { in: ['TEAM_ADMIN', 'TEAM_COACH'] },
        },
      }),
      author = course.teacherId
        ? await tx.person.findFirst({
            where: { expertId: course.teacherId, deletedAt: null, mergedIntoId: null },
          })
        : null;
    const ids = [
        ...new Set([
          ...roles.flatMap((r) => (r.userId ? [r.userId] : [])),
          ...(author?.userId ? [author.userId] : []),
        ]),
      ],
      result = [];
    for (const id of ids) {
      if (id === s.userId || !(await certifiedCommunityUser(tx, id))) continue;
      const u = await tx.user.findUniqueOrThrow({ where: { id } });
      result.push({ id, displayName: u.nickname });
    }
    return result;
  }
  async handoff(p: Principal, input: CompanionHandoffInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const { s } = await this.session(tx, p, input.sessionId);
      if (s.mode !== 'LESSON') throw new BizException('INVALID_STATE_TRANSITION');
      const old = await tx.companionHandoff.findUnique({ where: { sessionId: s.id } });
      const reason = companionPlain(input.reason);
      if (!reason) throw new BizException('VALIDATION_FAILED');
      if (old) {
        const scope = handoffScope(old);
        if (
          !scope ||
          old.reason !== reason ||
          !sameSelection(scope.turns, input.turnIds) ||
          !sameSelection(scope.recipients, input.teacherUserIds)
        )
          throw new BizException('VERSION_CONFLICT');
        return {
          taskId: old.id,
          sessionId: s.id,
          status: old.status,
          version: old.version,
          ...(old.teacherUserId ? { teacherUserId: old.teacherUserId } : {}),
        };
      }
      const turns = await tx.companionTurn.findMany({
        where: { sessionId: s.id, userId: s.userId, id: { in: input.turnIds } },
        select: { id: true, status: true },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      if (
        !turns.length ||
        turns.length !== input.turnIds.length ||
        turns.some((t) => !shareableTurn(t.status))
      )
        throw new BizException('VALIDATION_FAILED');
      const eligible = new Set((await this.teachers(tx, s)).map((t) => t.id));
      if (!input.teacherUserIds.length || input.teacherUserIds.some((id) => !eligible.has(id)))
        throw new BizException('FORBIDDEN');
      const teacherUserId = input.teacherUserIds[0];
      const row = await tx.companionHandoff.create({
        data: {
          id: ulid(),
          sessionId: s.id,
          userId: s.userId,
          reason,
          teacherUserId,
          sharedTurnIds: turns.map((t) => t.id),
          recipientIds: input.teacherUserIds,
          status: 'ASSIGNED',
        },
      });
      await this.graph.log(tx, p, actor, 'companion.handoff', 'companion_handoffs', row.id, null, {
        sessionId: s.id,
        status: row.status,
      });
      return {
        taskId: row.id,
        sessionId: s.id,
        status: row.status,
        version: row.version,
        ...(teacherUserId ? { teacherUserId } : {}),
      };
    });
  }
  private async task(tx: GraphTx, p: Principal, id: string, loaded?: CompanionHandoff) {
    const r = loaded ?? (await tx.companionHandoff.findUnique({ where: { id } }));
    if (!r) throw new BizException('NOT_FOUND');
    const scope = handoffScope(r);
    if (!scope || r.status === 'CANCELLED') throw new BizException('NOT_FOUND');
    const ctx = await this.session(tx, p, r.sessionId, false);
    if (ctx.s.userId !== r.userId || ctx.s.mode !== 'LESSON') throw new BizException('NOT_FOUND');
    if (
      p.typ !== 'admin' &&
      p.id !== r.userId &&
      (!scope.recipients.includes(p.id) ||
        p.id !== r.teacherUserId ||
        !(await this.teachers(tx, ctx.s)).some((t) => t.id === p.id))
    )
      throw new BizException('FORBIDDEN');
    return { r, scope, ...ctx };
  }
  private async taskView(tx: GraphTx, r: CompanionHandoff) {
    const u = await tx.user.findUniqueOrThrow({ where: { id: r.userId } }),
      teacher = r.teacherUserId && (await tx.user.findUnique({ where: { id: r.teacherUserId } }));
    return {
      ...schoolRecord(r),
      sessionId: r.sessionId,
      studentName: policyMinor(u) ? u.nickname.slice(0, 1) + '**' : u.nickname,
      ...(teacher ? { teacherUserId: teacher.id, teacherName: teacher.nickname } : {}),
      reason: r.reason,
      ...(r.reply ? { reply: r.reply } : {}),
      status: r.status,
    };
  }
  async tasks(p: Principal, q: CompanionQueryDto, id?: string) {
    return this.run(p, false, async (tx) => {
      if (id) {
        const ctx = await this.task(tx, p, id),
          turns = await tx.companionTurn.findMany({
            where: { sessionId: ctx.s.id, userId: ctx.r.userId, id: { in: ctx.scope.turns } },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          });
        if (turns.length !== ctx.scope.turns.length || turns.some((t) => !shareableTurn(t.status)))
          throw new BizException('NOT_FOUND');
        return {
          ...(await this.taskView(tx, ctx.r)),
          turns: await Promise.all(turns.map((m) => this.viewTurn(tx, m, ctx.s, ctx.lesson))),
        };
      }
      const where = {
          sharedTurnIds: { not: Prisma.DbNull },
          recipientIds: { not: Prisma.DbNull },
          ...(q.status ? { status: q.status } : {}),
          ...(p.typ === 'user' ? { OR: [{ userId: p.id }, { teacherUserId: p.id }] } : {}),
        },
        rows = await tx.companionHandoff.findMany({ where, orderBy: { createdAt: 'desc' } }),
        visible = [];
      for (const r of rows)
        try {
          await this.task(tx, p, r.id, r);
          visible.push(r);
        } catch (e) {
          if (
            !(e instanceof BizException) ||
            !['FORBIDDEN', 'NOT_FOUND', 'POLICY_DENIED'].includes(e.code)
          )
            throw e;
        }
      return pageResult(
        await Promise.all(
          visible
            .slice((q.page - 1) * q.pageSize, q.page * q.pageSize)
            .map((r) => this.taskView(tx, r)),
        ),
        visible.length,
        q,
      );
    });
  }
  async assignees(p: Principal, id: string) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const { s, scope } = await this.task(tx, p, id);
      return (await this.teachers(tx, s)).filter((t) => scope.recipients.includes(t.id));
    });
  }
  async assign(p: Principal, id: string, input: CompanionAssignDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const { r, s, scope } = await this.task(tx, p, id);
      if (r.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (
        !scope.recipients.includes(input.teacherUserId) ||
        !['PENDING', 'ASSIGNED'].includes(r.status) ||
        !(await this.teachers(tx, s)).some((t) => t.id === input.teacherUserId)
      )
        throw new BizException('FORBIDDEN');
      const row = await tx.companionHandoff.update({
        where: { id, version: input.version },
        data: { teacherUserId: input.teacherUserId, status: 'ASSIGNED', version: { increment: 1 } },
      });
      await this.graph.log(
        tx,
        p,
        actor,
        'companion.assign',
        'companion_handoffs',
        id,
        { teacherUserId: r.teacherUserId },
        { teacherUserId: row.teacherUserId },
      );
      return this.taskView(tx, row);
    });
  }
  async reply(p: Principal, id: string, input: CompanionReplyDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const { r } = await this.task(tx, p, id);
      if (p.typ !== 'user' || r.teacherUserId !== p.id || r.status !== 'ASSIGNED')
        throw new BizException('FORBIDDEN');
      if (r.version !== input.version) throw new BizException('VERSION_CONFLICT');
      const text = companionPlain(input.text);
      if (
        !text ||
        (await this.safety.safety.inspect({ requestId: ulid(), text, imageIds: [] })).verdict !==
          'PASS'
      )
        throw new BizException('POLICY_DENIED', 403, { reason: 'CONTENT_REVIEW_FAILED' });
      const row = await tx.companionHandoff.update({
        where: { id, version: input.version, teacherUserId: p.id },
        data: { reply: text, status: 'RESOLVED', version: { increment: 1 } },
      });
      await this.graph.log(
        tx,
        p,
        actor,
        'companion.reply',
        'companion_handoffs',
        id,
        { status: r.status },
        { status: row.status },
      );
      return this.taskView(tx, row);
    });
  }
  async publicCard(slug: string, lang?: string) {
    return this.graph.db.client.$transaction(async (tx) => {
      await this.graph.feature(tx, 'knowledge');
      return this.sources.card(tx, slug, lang);
    });
  }
  async expire() {
    return this.graph.db.client.$transaction(
      async (tx) => {
        await lockConfiguration(tx);
        const rows = await tx.companionSession.findMany({
            where: { expiresAt: { lte: new Date() } },
            select: { id: true },
            take: 200,
          }),
          ids = rows.map((r) => r.id);
        await tx.companionHandoff.deleteMany({ where: { sessionId: { in: ids } } });
        await tx.companionTurn.deleteMany({ where: { sessionId: { in: ids } } });
        await tx.companionSession.deleteMany({ where: { id: { in: ids } } });
        await tx.companionTurn.updateMany({
          where: { status: 'GENERATING', createdAt: { lt: new Date(Date.now() - 300000) } },
          data: { status: 'FAILED', answer: '生成已中断，请重新提问。' },
        });
        return { sessions: ids.length };
      },
      { timeout: 30000 },
    );
  }
}
