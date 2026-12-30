import { Injectable, OnModuleInit } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { resolveText } from '../../common/i18n';
import { ResultsInquiry } from '../../generated/prisma/client';
import { Providers } from '../../infra/providers';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import { GraphAccess, GraphTx, graphText } from './graph-access';
import { EcosystemPolicies, policyMinor } from './policies';
import { EcosystemOperations } from './operations';
import { advanceOpenTaskVersions } from './task-versions';
import { activeRoles } from './identity';
import { communityText } from './community-rules';
import { schoolNotice } from './school-access';
import { inquiryTransition, resultsWindow } from './results-rules';
import {
  ResultsInquiryInputDto,
  InquiryQueryDto,
  InquiryAnswerInputDto,
  InquiryActionDto,
  InquiryPublicationDto,
  ResultsSettingsInputDto,
} from './season.dto';

@Injectable()
export class Inquiries implements OnModuleInit {
  constructor(
    readonly graph: GraphAccess,
    private readonly policies: EcosystemPolicies,
    private readonly ops: EcosystemOperations,
    private readonly files: Files,
    private readonly providers: Providers,
  ) {}
  onModuleInit() {
    this.ops.register('INQUIRY', 'RESULTS_INQUIRY', {
      permission: 'ecosystem_season:write',
      actions: ['DONE'],
      apply: async (tx, task, input, actor) => {
        const row = await tx.resultsInquiry.findUniqueOrThrow({ where: { id: task.refId } });
        if (input.decision === 'REJECT')
          await this.actionTx(
            tx,
            row,
            { action: 'REJECT', reason: input.reason, version: row.version },
            actor,
            false,
          );
        else if (input.decision === 'APPROVE')
          await this.answerTx(
            tx,
            row,
            { answer: input.reason, publishAnonymized: false, version: row.version },
            actor,
            false,
          );
        else throw new BizException('VALIDATION_FAILED');
      },
    });
  }
  run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.graph.run(p, fn, 'ecosystem_season', write, 'season');
  }
  private async event(tx: GraphTx, id: string, publicOnly = false) {
    const event = await tx.event.findFirst({
      where: {
        id,
        deletedAt: null,
        ...(publicOnly
          ? { status: { in: ['PUBLISHED', 'ARCHIVED'] }, publishedAt: { lte: new Date() } }
          : {}),
      },
    });
    if (!event) throw new BizException('NOT_FOUND');
    if (
      publicOnly &&
      !(await tx.season.count({
        where: { id: event.seasonId, status: 'PUBLISHED', deletedAt: null },
      }))
    )
      throw new BizException('NOT_FOUND');
    return event;
  }
  private async config(tx: GraphTx, eventId: string) {
    const v = (
      await this.policies.forScope(tx, 'results.inquiry', { scopeType: 'EVENT', scopeId: eventId })
    ).value;
    const f = Object.fromEntries((v.fields ?? []).map((x) => [x.key, x.value]));
    return {
      enabled: f.enabled === 'true',
      submitDays: Number(f.submitDays),
      answerDays: Number(f.answerDays),
    };
  }
  private async leaderTeams(tx: GraphTx, userId: string) {
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (policyMinor(user)) return [];
    const roles = await tx.scopeRole.findMany({
      where: { ...activeRoles(), userId, scopeType: 'TEAM', role: 'TEAM_ADMIN' },
    });
    const proofs = await tx.verification.findMany({
      where: {
        applicantId: userId,
        type: 'TEAM_OFFICIAL',
        subjectType: 'TEAM',
        subjectId: { in: roles.map((r) => r.scopeId) },
        status: 'APPROVED',
        OR: [{ validTo: null }, { validTo: { gt: new Date() } }],
      },
    });
    const ids = proofs.map((p) => p.subjectId);
    const teams = await tx.team.findMany({
      where: { id: { in: ids }, deletedAt: null, mergedIntoId: null },
    });
    const active: string[] = [];
    for (const team of teams)
      if (
        !team.schoolId ||
        (await tx.school.count({
          where: { id: team.schoolId, status: 'ACTIVE', mergedIntoId: null },
        }))
      )
        active.push(team.id);
    return active;
  }
  private view(row: ResultsInquiry) {
    return {
      id: row.id,
      eventId: row.eventId,
      teamId: row.teamId,
      registrationId: row.registrationId,
      submittedBy: row.submittedBy,
      item: row.item,
      question: row.question,
      evidenceFileIds: row.evidenceFileIds,
      status: row.status,
      ...(row.answer ? { answer: row.answer } : {}),
      ...(row.answeredAt ? { answeredAt: row.answeredAt.toISOString() } : {}),
      createdAt: row.createdAt.toISOString(),
      answerDueAt: row.answerDueAt.toISOString(),
      overdue: ['SUBMITTED', 'ACCEPTED'].includes(row.status) && row.answerDueAt < new Date(),
      publishAnonymized: row.publishAnonymized,
      ...(row.publicSummary ? { publicSummary: row.publicSummary } : {}),
      version: row.version,
    };
  }
  private async row(tx: GraphTx, p: Principal, id: string) {
    const row = await tx.resultsInquiry.findUnique({ where: { id } });
    if (!row || (p.typ !== 'admin' && !(await this.leaderTeams(tx, p.id)).includes(row.teamId)))
      throw new BizException('NOT_FOUND');
    return row;
  }
  list(p: Principal, q: InquiryQueryDto) {
    return this.run(p, false, async (tx) => {
      const where = {
        ...(q.eventId ? { eventId: q.eventId } : {}),
        ...(q.status ? { status: q.status } : {}),
        ...(p.typ === 'user' ? { teamId: { in: await this.leaderTeams(tx, p.id) } } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.resultsInquiry.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.resultsInquiry.count({ where }),
      ]);
      return pageResult(
        rows.map((r) => this.view(r)),
        total,
        q,
      );
    });
  }
  get(p: Principal, id: string) {
    return this.run(p, false, async (tx) => this.view(await this.row(tx, p, id)));
  }
  create(p: Principal, eventId: string, input: ResultsInquiryInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'user' || !(await this.leaderTeams(tx, p.id)).includes(input.teamId))
        throw new BizException('FORBIDDEN');
      await tx.$queryRaw`SELECT id FROM events WHERE id=${eventId} FOR UPDATE`;
      const event = await this.event(tx, eventId, true),
        config = await this.config(tx, eventId),
        now = new Date();
      const window = resultsWindow(event.resultsPublishedAt, 0, config.submitDays, now);
      if (!config.enabled || !window.submissionOpen)
        throw new BizException('POLICY_DENIED', 403, { reason: 'INQUIRY_WINDOW_CLOSED' });
      const registration = await tx.registration.findFirst({
        where: {
          id: input.registrationId,
          targetType: 'EVENT',
          targetId: eventId,
          teamId: input.teamId,
          status: 'CONFIRMED',
        },
      });
      if (
        !registration ||
        !(await tx.eventResult.count({ where: { eventId, teamId: input.teamId, published: true } }))
      )
        throw new BizException('FORBIDDEN', 403, { reason: 'PARTICIPATION_REQUIRED' });
      const ids = [...new Set(input.evidenceFileIds)];
      for (const fileId of ids) {
        const document = await tx.registrationDocument.findFirst({
          where: { registrationId: registration.id, fileId },
        });
        const file = document
          ? await tx.file.findFirst({
              where: { id: fileId, purpose: 'REGISTRATION_DOCUMENT', status: 'READY' },
            })
          : await this.files.reference(tx, p, fileId, ['REGISTRATION_ATTACHMENT']);
        if (!file || file.bucket !== 'PRIVATE') throw new BizException('FILE_NOT_READY');
      }
      const row = await tx.resultsInquiry.create({
        data: {
          id: ulid(),
          eventId,
          teamId: input.teamId,
          registrationId: registration.id,
          submittedBy: p.id,
          item: communityText(input.item, 200),
          question: communityText(input.question),
          evidenceFileIds: ids,
          answerDueAt: new Date(+now + config.answerDays * 86400000),
        },
      });
      await this.ops.enqueue(tx, {
        source: 'INQUIRY',
        refType: 'RESULTS_INQUIRY',
        refId: row.id,
        title: '成绩问询',
        priority: 2,
        slaDueAt: row.answerDueAt.toISOString(),
        ownerScopeType: 'PLATFORM',
        ownerScopeId: 'PLATFORM',
      });
      await this.graph.log(tx, p, actor, 'inquiry.submit', 'RESULTS_INQUIRY', row.id, undefined, {
        eventId,
        teamId: row.teamId,
      });
      return this.view(row);
    });
  }
  async answerTx(
    tx: GraphTx,
    row: ResultsInquiry,
    input: InquiryAnswerInputDto,
    actor: AuditActor,
    complete = true,
  ) {
    if (input.version !== row.version) throw new BizException('VERSION_CONFLICT');
    inquiryTransition(row.status, 'ANSWER');
    const summary = input.publishAnonymized ? communityText(input.publicSummary ?? '', 4000) : null;
    const next = await tx.resultsInquiry.update({
      where: { id: row.id },
      data: {
        answer: communityText(input.answer),
        status: 'ANSWERED',
        answeredBy: actor.adminId,
        answeredAt: new Date(),
        publishAnonymized: input.publishAnonymized,
        publicSummary: summary,
        version: { increment: 1 },
      },
    });
    await schoolNotice(
      tx,
      row.submittedBy,
      'inquiry_result',
      '成绩问询已答复',
      '请在成绩问询中查看联盟答复。',
      '/learn/events',
    );
    if (complete)
      await this.ops.completeFromDomain(
        tx,
        'INQUIRY',
        'RESULTS_INQUIRY',
        row.id,
        actor,
        '问询已答复',
      );
    return next;
  }
  answer(p: Principal, id: string, input: InquiryAnswerInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = await this.row(tx, p, id),
        next = await this.answerTx(tx, old, input, actor);
      await this.graph.log(
        tx,
        p,
        actor,
        'inquiry.answer',
        'RESULTS_INQUIRY',
        id,
        { status: old.status },
        { status: next.status, publishAnonymized: next.publishAnonymized },
      );
      return this.view(next);
    });
  }
  private async actionTx(
    tx: GraphTx,
    row: ResultsInquiry,
    input: InquiryActionDto,
    actor: AuditActor,
    complete = true,
  ) {
    if (input.version !== row.version) throw new BizException('VERSION_CONFLICT');
    const status = inquiryTransition(row.status, input.action),
      reason = communityText(input.reason, 2000);
    if (status === 'ACCEPTED')
      await advanceOpenTaskVersions(tx, 'INQUIRY', 'RESULTS_INQUIRY', [row.id]);
    const next = await tx.resultsInquiry.update({
      where: { id: row.id },
      data: {
        status,
        version: { increment: 1 },
        ...(input.action === 'REJECT'
          ? { answer: reason, answeredAt: new Date(), answeredBy: actor.adminId }
          : {}),
      },
    });
    if (input.action === 'REJECT')
      await schoolNotice(
        tx,
        row.submittedBy,
        'inquiry_result',
        '成绩问询处理结果',
        '请查看问询处理说明。',
        '/learn/events',
      );
    if (complete && ['CLOSED', 'REJECTED'].includes(status))
      await this.ops.completeFromDomain(
        tx,
        'INQUIRY',
        'RESULTS_INQUIRY',
        row.id,
        actor,
        status === 'REJECTED' ? '问询已驳回' : '问询已关闭',
      );
    return next;
  }
  action(p: Principal, id: string, input: InquiryActionDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = await this.row(tx, p, id),
        next = await this.actionTx(tx, old, input, actor);
      await this.graph.log(
        tx,
        p,
        actor,
        'inquiry.' + input.action.toLowerCase(),
        'RESULTS_INQUIRY',
        id,
        { status: old.status, version: old.version },
        { status: next.status, version: next.version },
      );
      return this.view(next);
    });
  }
  file(p: Principal, id: string, fileId: string) {
    return this.run(p, false, async (tx) => {
      const row = await this.row(tx, p, id);
      if (!(row.evidenceFileIds as string[]).includes(fileId)) throw new BizException('NOT_FOUND');
      const file = await tx.file.findFirst({
        where: {
          id: fileId,
          bucket: 'PRIVATE',
          status: 'READY',
          purpose: { in: ['REGISTRATION_ATTACHMENT', 'REGISTRATION_DOCUMENT'] },
        },
      });
      if (!file) throw new BizException('NOT_FOUND');
      return {
        url: await this.providers.storage.signGetUrl('PRIVATE', file.objectKey, 300),
        expiresAt: new Date(Date.now() + 300000).toISOString(),
      };
    });
  }
  settings(p: Principal, id: string, input?: ResultsSettingsInputDto, actor?: AuditActor) {
    return this.run(p, !!input, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      await tx.$queryRaw`SELECT id FROM events WHERE id=${id} FOR UPDATE`;
      let event = await this.event(tx, id);
      if (input) {
        if (input.version !== event.version) throw new BizException('VERSION_CONFLICT');
        const data = {
          judgeNames: [...new Set(input.judgeNames.map((n) => communityText(n, 100)))],
          scoringExplanation: graphText(input.scoringExplanation, false),
        };
        event = await tx.event.update({
          where: { id },
          data: { ...data, version: { increment: 1 }, updatedBy: p.id },
        });
        await this.graph.log(tx, p, actor!, 'results.settings', 'EVENT', id, undefined, data);
      }
      return {
        eventId: id,
        judgeNames: event.judgeNames ?? [],
        scoringExplanation: event.scoringExplanation ?? {},
        resultsPublishedAt: event.resultsPublishedAt?.toISOString() ?? null,
        version: event.version,
      };
    });
  }
  publication(p: Principal, id: string, input: InquiryPublicationDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const row = await this.row(tx, p, id);
      if (row.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (!['ANSWERED', 'CLOSED'].includes(row.status))
        throw new BizException('INVALID_STATE_TRANSITION');
      const next = await tx.resultsInquiry.update({
        where: { id },
        data: {
          publishAnonymized: input.publishAnonymized,
          publicSummary: input.publishAnonymized
            ? communityText(input.publicSummary ?? '', 4000)
            : null,
          version: { increment: 1 },
        },
      });
      await this.graph.log(
        tx,
        p,
        actor,
        'inquiry.publication',
        'RESULTS_INQUIRY',
        id,
        { publishAnonymized: row.publishAnonymized },
        { publishAnonymized: next.publishAnonymized },
      );
      return this.view(next);
    });
  }
  discussion(id: string, lang: string) {
    return this.graph.db.client.$transaction(async (tx) => {
      await this.graph.feature(tx, 'season');
      const event = await this.event(tx, id, true),
        config = await this.config(tx, id);
      const published = !!(await tx.eventResult.count({ where: { eventId: id, published: true } }));
      const hours = (
        await this.policies.forScope(tx, 'results.cooldownHours', {
          scopeType: 'EVENT',
          scopeId: id,
        })
      ).value.number!;
      const rule = (
        await this.policies.forScope(tx, 'results.cooldownPosters', {
          scopeType: 'EVENT',
          scopeId: id,
        })
      ).value.choice!;
      const window = resultsWindow(
        published ? event.resultsPublishedAt : null,
        hours,
        config.submitDays,
      );
      const text = resolveText(event.scoringExplanation ?? {}, lang, await tx.locale.findMany());
      return {
        eventId: id,
        resultsPublishedAt: published ? (event.resultsPublishedAt?.toISOString() ?? null) : null,
        cooldownActive: window.cooldownActive,
        cooldownUntil: window.cooldownUntil,
        postingRule: rule,
        inquiryEnabled: config.enabled && window.submissionOpen,
        submitUntil: window.submitUntil,
        answerDays: config.answerDays,
        judgeNames: event.judgeNames ?? [],
        scoringExplanation: text.value,
        locale: text.locale ?? lang,
        isFallback: !!text.locale && text.locale !== lang,
      };
    });
  }
  summary(id: string) {
    return this.graph.db.client.$transaction(async (tx) => {
      await this.graph.feature(tx, 'season');
      const event = await this.event(tx, id, true),
        season = await tx.season.findUniqueOrThrow({ where: { id: event.seasonId } });
      const enabled = (
        await this.policies.forScope(tx, 'results.inquirySummaryPublic', {
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
        })
      ).value.boolean;
      const unfinished = await tx.event.count({
        where: {
          seasonId: event.seasonId,
          deletedAt: null,
          status: { in: ['PUBLISHED', 'ARCHIVED'] },
          endAt: { gt: new Date() },
        },
      });
      if (!enabled || season.isCurrent || unfinished)
        return { eventId: id, total: 0, answered: 0, items: [], published: false };
      const rows = await tx.resultsInquiry.findMany({
        where: {
          eventId: id,
          publishAnonymized: true,
          status: { in: ['ANSWERED', 'CLOSED'] },
          publicSummary: { not: null },
        },
        orderBy: { createdAt: 'asc' },
        select: { publicSummary: true },
      });
      return {
        eventId: id,
        total: rows.length,
        answered: rows.length,
        items: rows.map((r) => r.publicSummary!),
        published: true,
      };
    });
  }
  seasonSummary(year: number, lang: string) {
    return this.graph.db.client.$transaction(async (tx) => {
      await this.graph.feature(tx, 'season');
      const season = await tx.season.findFirst({
        where: { year, status: 'PUBLISHED', deletedAt: null },
      });
      if (!season) throw new BizException('NOT_FOUND');
      const events = await tx.event.findMany({
        where: {
          seasonId: season.id,
          deletedAt: null,
          status: { in: ['PUBLISHED', 'ARCHIVED'] },
          publishedAt: { lte: new Date() },
        },
        orderBy: [{ startAt: 'asc' }, { id: 'asc' }],
      });
      const enabled = (
        await this.policies.forScope(tx, 'results.inquirySummaryPublic', {
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
        })
      ).value.boolean;
      if (!enabled || season.isCurrent || events.some((e) => e.endAt > new Date()))
        return { year, published: false, events: [] };
      const rows = await tx.resultsInquiry.findMany({
        where: {
          eventId: { in: events.map((e) => e.id) },
          publishAnonymized: true,
          status: { in: ['ANSWERED', 'CLOSED'] },
          publicSummary: { not: null },
        },
        select: { eventId: true, publicSummary: true },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      const locales = await tx.locale.findMany();
      return {
        year,
        published: true,
        events: events.map((e) => {
          const items = rows.filter((r) => r.eventId === e.id).map((r) => r.publicSummary!);
          return {
            eventId: e.id,
            eventName: resolveText(e.name, lang, locales).value,
            total: items.length,
            answered: items.length,
            items,
            published: true,
          };
        }),
      };
    });
  }
}
