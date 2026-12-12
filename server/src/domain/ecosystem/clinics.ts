import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Env } from '../../config/env';
import { ClinicSession, ClinicSubmission, Prisma, Space } from '../../generated/prisma/client';
import { CommunityProviders } from '../../infra/community-providers';
import { ClinicDraftError } from '../../infra/dashscope-clinic';
import { Providers } from '../../infra/providers';
import { Principal } from '../auth/sessions';
import { StoredVideo } from '../review/review.dto';
import { publishedWork } from '../review/public-review';
import { CommunityAccess } from './community-access';
import { communityAnchor, communityText } from './community-rules';
import { certifiedCommunityUser, spaceMembership } from './community-scope';
import { clinicRoomCompatible } from './clinic-live';
import {
  ClinicDraftDto,
  ClinicPublishDto,
  ClinicQueryDto,
  ClinicSessionInputDto,
  ClinicSessionPatchDto,
  ClinicSubmissionDecisionDto,
  ClinicSubmissionInputDto,
  CommunityCommentInputDto,
} from './community.dto';
import { GraphTx } from './graph-access';
import { schoolNotice, schoolRecord } from './school-access';
import { PlanAnchorDto, PlanListQueryDto, PlanVersionDto } from './shared.dto';

type Submission = ClinicSubmission & { session: ClinicSession };

@Injectable()
export class Clinics {
  constructor(
    readonly access: CommunityAccess,
    private readonly providers: CommunityProviders,
    private readonly media: Providers,
    private readonly env: Env,
  ) {}
  private async expert(tx: GraphTx, p: Principal | undefined, s: ClinicSession) {
    if (p?.typ !== 'user' || !(await certifiedCommunityUser(tx, p.id, true))) return false;
    return !!(await tx.person.count({
      where: {
        id: { in: s.expertPersonIds as string[] },
        userId: p.id,
        deletedAt: null,
        mergedIntoId: null,
        isMinor: false,
      },
    }));
  }
  private async sessionVisible(tx: GraphTx, p: Principal | undefined, s: ClinicSession) {
    if (p?.typ === 'admin') return true;
    if (s.status === 'DRAFT') return false;
    return s.audience === 'PUBLIC' || !!(p && (await certifiedCommunityUser(tx, p.id)));
  }
  private async sessionView(tx: GraphTx, p: Principal | undefined, s: ClinicSession) {
    let ids = s.expertPersonIds as string[];
    if (p?.typ !== 'admin') {
      const people = await tx.person.findMany({ where: { id: { in: ids } } });
      ids = [];
      for (const person of people)
        if (await this.access.access.personPublic(tx, person)) ids.push(person.id);
    }
    return {
      ...schoolRecord(s),
      title: s.title,
      date: s.date.toISOString(),
      mode: s.mode,
      ...(s.liveSessionId ? { liveSessionId: s.liveSessionId } : {}),
      expertPersonIds: ids,
      audience: s.audience,
      status: s.status,
    };
  }
  sessions(p: Principal | undefined, q: PlanListQueryDto) {
    return this.access.run(p, false, async (tx) => {
      const rows = await tx.clinicSession.findMany({
        where: {
          ...(q.q ? { title: { contains: q.q } } : {}),
          ...(q.status ? { status: q.status } : {}),
        },
        orderBy: [{ date: 'desc' }, { id: 'desc' }],
      });
      const visible: ClinicSession[] = [];
      for (const r of rows) if (await this.sessionVisible(tx, p, r)) visible.push(r);
      return pageResult(
        await Promise.all(
          visible
            .slice((q.page - 1) * q.pageSize, q.page * q.pageSize)
            .map((s) => this.sessionView(tx, p, s)),
        ),
        visible.length,
        q,
      );
    });
  }
  session(p: Principal | undefined, id: string) {
    return this.access.run(p, false, async (tx) => {
      const s = await tx.clinicSession.findUnique({ where: { id } });
      if (!s || !(await this.sessionVisible(tx, p, s))) throw new BizException('NOT_FOUND');
      return this.sessionView(tx, p, s);
    });
  }
  saveSession(
    p: Principal,
    input: ClinicSessionInputDto | ClinicSessionPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = id ? await tx.clinicSession.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && old.version !== (input as ClinicSessionPatchDto).version)
        throw new BizException('VERSION_CONFLICT');
      const value = { ...old, ...input } as ClinicSessionInputDto & { status?: string };
      const ids = [...new Set(value.expertPersonIds)];
      for (const personId of ids) {
        const person = await tx.person.findFirst({
          where: { id: personId, deletedAt: null, mergedIntoId: null, isMinor: false },
        });
        if (!person?.userId || !(await certifiedCommunityUser(tx, person.userId, true)))
          throw new BizException('VALIDATION_FAILED');
      }
      const status = value.status ?? 'DRAFT';
      if (status !== 'DRAFT' && !ids.length) throw new BizException('VALIDATION_FAILED');
      if (
        old?.liveSessionId &&
        (value.liveSessionId !== old.liveSessionId || value.mode !== 'LIVE')
      )
        throw new BizException('INVALID_STATE_TRANSITION', 409, {
          reason: 'CLINIC_ROOM_BINDING_IMMUTABLE',
        });
      const live = value.liveSessionId
        ? await tx.liveSession.findUnique({ where: { id: value.liveSessionId } })
        : null;
      if (value.liveSessionId && !live) throw new BizException('NOT_FOUND');
      if (value.mode === 'ASYNC' && live) throw new BizException('VALIDATION_FAILED');
      if (value.mode === 'LIVE') {
        if (status !== 'DRAFT' && !live)
          throw new BizException('VALIDATION_FAILED', 400, { reason: 'CLINIC_ROOM_REQUIRED' });
        if (live) {
          await clinicRoomCompatible(tx, ids, live);
          if (
            !old?.liveSessionId &&
            (live.status !== 'SCHEDULED' ||
              (await tx.liveAttendance.count({ where: { sessionId: live.id } })))
          )
            throw new BizException('INVALID_STATE_TRANSITION');
          if (
            await tx.clinicSession.count({
              where: { liveSessionId: live.id, ...(id ? { id: { not: id } } : {}) },
            })
          )
            throw new BizException('VERSION_CONFLICT');
          if (
            old?.liveSessionId &&
            live.status !== 'SCHEDULED' &&
            (value.audience !== old.audience ||
              JSON.stringify(ids) !== JSON.stringify(old.expertPersonIds))
          )
            throw new BizException('INVALID_STATE_TRANSITION', 409, {
              reason: 'CLINIC_AUDIENCE_ALREADY_STARTED',
            });
          if (
            value.audience !== 'PUBLIC' &&
            (await tx.eventBroadcast.count({ where: { liveSessionId: live.id } }))
          )
            throw new BizException('VALIDATION_FAILED', 400, {
              reason: 'ROOM_ALREADY_PUBLIC_BROADCAST',
            });
        }
      }
      const data = {
        title: communityText(value.title, 200),
        date: live?.startAt ?? new Date(value.date),
        liveSessionId: live?.id ?? null,
        mode: value.mode,
        audience: value.audience,
        expertPersonIds: ids,
        status,
      };
      const row = old
        ? await tx.clinicSession.update({
            where: { id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.clinicSession.create({ data: { ...data, id: ulid() } });
      await this.access.access.log(
        tx,
        p,
        actor,
        'clinic.session_save',
        'clinic_sessions',
        row.id,
        old ? { version: old.version } : null,
        { version: row.version, status },
      );
      return this.sessionView(tx, p, row);
    });
  }
  removeSession(p: Principal, id: string, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const s = await tx.clinicSession.findUnique({ where: { id } });
      if (!s) throw new BizException('NOT_FOUND');
      if (s.status !== 'DRAFT' || (await tx.clinicSubmission.count({ where: { sessionId: id } })))
        throw new BizException('INVALID_STATE_TRANSITION');
      await tx.clinicSession.delete({ where: { id } });
      await this.access.access.log(
        tx,
        p,
        actor,
        'clinic.session_remove',
        'clinic_sessions',
        id,
        { version: s.version },
        null,
      );
      return { ok: true };
    });
  }
  async publicSubmission(tx: GraphTx, r: Submission) {
    if (
      r.status !== 'PUBLISHED' ||
      r.visibility !== 'PUBLIC' ||
      r.session.status !== 'PUBLISHED' ||
      r.session.audience !== 'PUBLIC'
    )
      return false;
    if (!(await tx.featureFlag.findUnique({ where: { key: 'graph' } }))?.enabled) return false;
    const work = await tx.work.findFirst({
      where: { ...publishedWork(), id: r.workId, teamId: r.teamId },
    });
    if (!work || work.showId !== r.showId) return false;
    if (r.showId) {
      const show = await tx.show.findFirst({
        where: {
          id: r.showId,
          teamId: r.teamId,
          deletedAt: null,
          mergedIntoId: null,
          status: 'PUBLISHED',
        },
      });
      if (
        !show ||
        !(await tx.season.count({
          where: { id: show.seasonId, status: 'PUBLISHED', deletedAt: null },
        }))
      )
        return false;
    }
    return !!(await tx.team.count({
      where: { id: r.teamId, deletedAt: null, mergedIntoId: null, status: 'PUBLISHED' },
    }));
  }
  private async manager(tx: GraphTx, p: Principal | undefined, r: ClinicSubmission) {
    return p?.typ === 'user' && (await this.access.access.teamAllowed(tx, p, r.teamId));
  }
  async allowed(tx: GraphTx, p: Principal | undefined, r: Submission) {
    if (p?.typ === 'admin') return true;
    if (
      r.session.status === 'DRAFT' ||
      !(await tx.user.count({ where: { id: r.submittedBy, status: 'ACTIVE' } }))
    )
      return false;
    const work = await tx.work.findFirst({
      where: {
        id: r.workId,
        teamId: r.teamId,
        showId: r.showId,
        deletedAt: null,
        status: { not: 'OFFLINE' },
      },
    });
    const team = await tx.team.findFirst({
      where: { id: r.teamId, deletedAt: null, mergedIntoId: null },
    });
    if (
      !work ||
      !team ||
      (team.schoolId &&
        !(await tx.school.count({
          where: { id: team.schoolId, status: 'ACTIVE', mergedIntoId: null },
        })))
    )
      return false;
    if ((await this.expert(tx, p, r.session)) || (await this.manager(tx, p, r))) return true;
    if (r.status === 'DECLINED') return false;
    if (
      p &&
      r.visibility === 'TEAM' &&
      (await spaceMembership(
        tx,
        { id: '', scopeType: 'TEAM', scopeId: r.teamId, kind: 'TEAM' } as Space,
        p.id,
      ))
    )
      return true;
    return this.publicSubmission(tx, r);
  }
  async context(tx: GraphTx, p: Principal | undefined, sessionId: string, workId: string) {
    const r = await tx.clinicSubmission.findUnique({
      where: { sessionId_workId: { sessionId, workId } },
      include: { session: true },
    });
    if (!r || !(await this.allowed(tx, p, r))) throw new BizException('NOT_FOUND');
    return r;
  }
  private async row(tx: GraphTx, p: Principal | undefined, id: string) {
    const r = await tx.clinicSubmission.findUnique({ where: { id }, include: { session: true } });
    if (!r || !(await this.allowed(tx, p, r))) throw new BizException('NOT_FOUND');
    return r;
  }
  async matchesSection(tx: GraphTx, p: Principal | undefined, sessionId: string, skills: string[]) {
    if (!skills.length) return false;
    const matching = await tx.comment.findMany({
      where: {
        clinicSessionId: sessionId,
        targetType: 'WORK',
        status: 'PUBLISHED',
        OR: skills.map((code) => ({ skillTags: { array_contains: [code] } })),
      },
      select: { targetId: true },
      distinct: ['targetId'],
    });
    if (!matching.length) return false;
    const rows = await tx.clinicSubmission.findMany({
      where: { sessionId, status: 'PUBLISHED', workId: { in: matching.map((c) => c.targetId) } },
      include: { session: true },
    });
    for (const row of rows)
      if (await this.allowed(tx, p, row))
        if (
          (await this.comments(tx, row)).some((c) =>
            (c.skillTags as string[]).some((code) => skills.includes(code)),
          )
        )
          return true;
    return false;
  }
  private async comments(tx: GraphTx, r: ClinicSubmission) {
    const comments = await tx.comment.findMany({
      where: {
        targetType: 'WORK',
        targetId: r.workId,
        clinicSessionId: r.sessionId,
        status: 'PUBLISHED',
      },
    });
    const active = new Set(
      (
        await tx.user.findMany({
          where: {
            id: { in: comments.flatMap((c) => (c.authorUserId ? [c.authorUserId] : [])) },
            status: 'ACTIVE',
          },
          select: { id: true },
        })
      ).map((u) => u.id),
    );
    return comments.filter((c) => c.authorUserId && active.has(c.authorUserId));
  }
  private async view(tx: GraphTx, p: Principal | undefined, r: Submission) {
    const comments = await this.comments(tx, r),
      summary = new Map<string, number>();
    for (const c of comments)
      for (const tag of c.skillTags as string[]) summary.set(tag, (summary.get(tag) ?? 0) + 1);
    return {
      ...schoolRecord(r),
      sessionId: r.sessionId,
      workId: r.workId,
      ...(r.showId ? { showId: r.showId } : {}),
      teamId: r.teamId,
      submittedBy: r.submittedBy,
      questions: r.questions,
      anchors: r.anchors,
      status: r.status,
      visibility: r.visibility,
      reviewCount: comments.filter((c) => !c.parentId).length,
      skillSummary: [...summary].map(([code, count]) => ({ code, count })),
      canReview: await this.expert(tx, p, r.session),
      canPublish: !!(
        (await this.manager(tx, p, r)) &&
        p &&
        (await certifiedCommunityUser(tx, p.id))
      ),
      ...(r.publishedAt ? { publishedAt: r.publishedAt.toISOString() } : {}),
    };
  }
  submissions(p: Principal | undefined, q: ClinicQueryDto) {
    return this.access.run(p, false, async (tx) => {
      const rows = await tx.clinicSubmission.findMany({
        where: {
          ...(q.sessionId ? { sessionId: q.sessionId } : {}),
          ...(q.showId ? { showId: q.showId } : {}),
          ...(q.status ? { status: q.status } : {}),
          ...(!p ? { visibility: 'PUBLIC', status: 'PUBLISHED' } : {}),
        },
        include: { session: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      const visible: Submission[] = [];
      for (const r of rows)
        if (
          (await this.allowed(tx, p, r)) &&
          (!q.skillTag ||
            (await this.comments(tx, r)).some((c) =>
              (c.skillTags as string[]).includes(q.skillTag!),
            ))
        )
          visible.push(r);
      return pageResult(
        await Promise.all(
          visible
            .slice((q.page - 1) * q.pageSize, q.page * q.pageSize)
            .map((r) => this.view(tx, p, r)),
        ),
        visible.length,
        q,
      );
    });
  }
  submission(p: Principal | undefined, id: string) {
    return this.access.run(p, false, async (tx) => this.view(tx, p, await this.row(tx, p, id)));
  }
  submit(p: Principal, sessionId: string, input: ClinicSubmissionInputDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'user' || !(await certifiedCommunityUser(tx, p.id)))
        throw new BizException('FORBIDDEN');
      await this.access.unsanctioned(tx, p.id);
      const session = await tx.clinicSession.findUnique({ where: { id: sessionId } });
      if (!session || session.status !== 'OPEN') throw new BizException('INVALID_STATE_TRANSITION');
      const work = await tx.work.findFirst({
        where: { id: input.workId, deletedAt: null, status: { not: 'OFFLINE' } },
      });
      if (!work?.teamId || (input.showId !== undefined && input.showId !== work.showId))
        throw new BizException('NOT_FOUND');
      await this.access.access.manageTeam(tx, p, work.teamId);
      const video = work.video as unknown as StoredVideo;
      if (video.status !== 'READY' || video.provider !== this.env.get('VOD_PROVIDER'))
        throw new BizException('INVALID_STATE_TRANSITION');
      const anchors = input.anchors ?? [];
      for (const a of anchors)
        communityAnchor(a, video.durationSec === undefined ? undefined : video.durationSec * 1000);
      if (await tx.clinicSubmission.count({ where: { sessionId, workId: work.id } }))
        throw new BizException('INVALID_STATE_TRANSITION');
      const r = await tx.clinicSubmission.create({
        data: {
          id: ulid(),
          sessionId,
          workId: work.id,
          showId: work.showId,
          teamId: work.teamId,
          submittedBy: p.id,
          questions: communityText(input.questions),
          anchors: anchors as unknown as Prisma.InputJsonArray,
          visibility: input.visibility,
        },
        include: { session: true },
      });
      await this.access.access.log(
        tx,
        p,
        actor,
        'clinic.submit',
        'clinic_submissions',
        r.id,
        null,
        { version: r.version, status: r.status },
      );
      return this.view(tx, p, r);
    });
  }
  decide(p: Principal, id: string, input: ClinicSubmissionDecisionDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const r = await this.row(tx, p, id);
      if (r.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (r.status !== 'SUBMITTED') throw new BizException('INVALID_STATE_TRANSITION');
      const next = await tx.clinicSubmission.update({
        where: { id },
        data: { status: input.status, version: { increment: 1 } },
        include: { session: true },
      });
      await schoolNotice(
        tx,
        r.submittedBy,
        'clinic_update',
        '看片会投稿已处理',
        input.status === 'ACCEPTED'
          ? '投稿已接收，可等待专家点评。'
          : '本次投稿未接收，请联系活动负责人。',
        '/learn/clinics/' + r.sessionId,
      );
      await this.access.access.log(
        tx,
        p,
        actor,
        'clinic.decide',
        'clinic_submissions',
        id,
        { status: r.status },
        { status: next.status },
      );
      return this.view(tx, p, next);
    });
  }
  async commentTarget(tx: GraphTx, p: Principal, input: CommunityCommentInputDto) {
    if (input.targetType !== 'WORK' || !input.clinicSessionId || input.visibility !== 'TEAM')
      throw new BizException('VALIDATION_FAILED');
    const r = await this.context(tx, p, input.clinicSessionId, input.targetId);
    if (!['ACCEPTED', 'REVIEWED', 'PUBLISHED'].includes(r.status))
      throw new BizException('INVALID_STATE_TRANSITION');
    const expert = await this.expert(tx, p, r.session);
    if (!expert && !((await this.manager(tx, p, r)) && (await certifiedCommunityUser(tx, p.id))))
      throw new BizException('FORBIDDEN');
    if ((!expert && !input.parentId) || (!input.parentId && !input.anchor))
      throw new BizException('VALIDATION_FAILED');
    const work = await tx.work.findUniqueOrThrow({ where: { id: r.workId } });
    const video = work.video as unknown as StoredVideo;
    communityAnchor(
      input.anchor,
      video.durationSec === undefined ? undefined : video.durationSec * 1000,
    );
    return {
      authorUserId: r.submittedBy,
      teamId: r.teamId,
      visibility: 'TEAM',
      version: r.version,
      status: r.status,
    };
  }
  complete(p: Principal, id: string, input: PlanVersionDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      const r = await this.row(tx, p, id);
      if (!(await this.expert(tx, p, r.session))) throw new BizException('FORBIDDEN');
      await this.access.unsanctioned(tx, p.id);
      if (r.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (
        r.status !== 'ACCEPTED' ||
        !(await this.comments(tx, r)).some(
          (c) => !c.parentId && c.authorUserId === p.id && c.anchor,
        )
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      const next = await tx.clinicSubmission.update({
        where: { id },
        data: { status: 'REVIEWED', version: { increment: 1 } },
        include: { session: true },
      });
      await schoolNotice(
        tx,
        r.submittedBy,
        'clinic_update',
        '看片会点评已完成',
        '专家已完成点评，可查看时间点、追问并选择可见范围。',
        '/learn/clinics/' + r.sessionId,
      );
      await this.access.access.log(
        tx,
        p,
        actor,
        'clinic.complete',
        'clinic_submissions',
        id,
        { status: r.status },
        { status: next.status },
      );
      return this.view(tx, p, next);
    });
  }
  publish(p: Principal, id: string, input: ClinicPublishDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      const r = await this.row(tx, p, id);
      if (!(await this.manager(tx, p, r)) || !(await certifiedCommunityUser(tx, p.id)))
        throw new BizException('FORBIDDEN');
      await this.access.unsanctioned(tx, p.id);
      if (r.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (!['REVIEWED', 'PUBLISHED'].includes(r.status))
        throw new BizException('INVALID_STATE_TRANSITION');
      const status = input.visibility === 'PUBLIC' ? 'PUBLISHED' : 'REVIEWED';
      if (
        status === 'PUBLISHED' &&
        !(await this.publicSubmission(tx, { ...r, status, visibility: 'PUBLIC' }))
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      const next = await tx.clinicSubmission.update({
        where: { id },
        data: {
          status,
          visibility: input.visibility,
          publishedAt: status === 'PUBLISHED' ? new Date() : null,
          version: { increment: 1 },
        },
        include: { session: true },
      });
      await this.access.access.log(
        tx,
        p,
        actor,
        'clinic.visibility',
        'clinic_submissions',
        id,
        { visibility: r.visibility, status: r.status },
        { visibility: next.visibility, status },
      );
      return this.view(tx, p, next);
    });
  }
  private async draftAccess(tx: GraphTx, p: Principal, id: string) {
    const r = await this.row(tx, p, id);
    if (!(await this.expert(tx, p, r.session))) throw new BizException('FORBIDDEN');
    const enabled =
      (
        await this.access.policies.forScope(tx, 'ai.drafts', {
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
        })
      ).value.fields?.find((f) => f.key === 'grading')?.value === 'true';
    if (!enabled) throw new BizException('POLICY_DENIED', 403, { key: 'ai.drafts' });
    return r;
  }
  async draft(p: Principal, id: string, actor?: AuditActor) {
    const requestId = ulid(),
      mode = this.env.get('CLINIC_AI_MODE');
    const prepared = await this.access.run(p, !!actor, async (tx) => {
      await tx.$queryRaw`SELECT id FROM clinic_submissions WHERE id=${id} FOR UPDATE`;
      const r = await this.draftAccess(tx, p, id);
      const work = await tx.work.findUniqueOrThrow({ where: { id: r.workId } });
      const video = work.video as unknown as StoredVideo;
      const existing = r.aiDraft as unknown as
        | (ClinicDraftDto & {
            state?: string;
            requestId?: string;
            startedAt?: string;
            sourceVideoId?: string;
          })
        | null;
      if (existing?.state) {
        // A lost response must never trigger another paid inference on a browser/job retry.
        const state =
          existing.state === 'PROCESSING' &&
          Date.now() - Date.parse(existing.startedAt ?? '') >= 90000
            ? 'UNCERTAIN'
            : existing.state;
        throw new BizException('UPSTREAM_UNAVAILABLE', 503, {
          reason: 'CLINIC_AI_' + state,
          requestId: existing.requestId,
        });
      }
      if (existing && (!existing.sourceVideoId || existing.sourceVideoId === video.videoId))
        return {
          value: {
            provider: existing.provider,
            generatedAt: existing.generatedAt,
            points: existing.points,
          },
        };
      if (!actor) throw new BizException('NOT_FOUND');
      if (mode === 'OFF')
        throw new BizException('FEATURE_DISABLED', 503, { key: 'CLINIC_AI_MODE' });
      if (
        !['ACCEPTED', 'REVIEWED', 'PUBLISHED'].includes(r.status) ||
        video.status !== 'READY' ||
        video.provider !== this.env.get('VOD_PROVIDER')
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      if (mode === 'DASHSCOPE' && (!this.media.vod.signAnalysisUrl || video.provider !== 'ALIYUN'))
        throw new BizException('FEATURE_DISABLED', 503, {
          reason: 'CLINIC_VIDEO_PROVIDER_REQUIRED',
        });
      await tx.clinicSubmission.update({
        where: { id },
        data: {
          aiDraft: {
            state: 'PROCESSING',
            provider: mode || 'MOCK',
            requestId,
            startedAt: new Date().toISOString(),
            sourceVideoId: video.videoId,
          },
        },
      });
      return {
        input: {
          requestId,
          workId: r.workId,
          questions: r.questions,
          anchors: r.anchors as unknown as PlanAnchorDto[],
        },
        videoId: video.videoId,
        source: JSON.stringify(work.video),
        version: r.version,
      };
    });
    if (prepared.value) return prepared.value;
    let modelStarted = false;
    try {
      // VOD and model requests run outside transactions; no original/private HLS is forwarded.
      const video =
        mode === 'DASHSCOPE' ? await this.media.vod.signAnalysisUrl!(prepared.videoId!) : undefined;
      if (video && video.expiresAt.getTime() < Date.now() + 60000)
        throw new ClinicDraftError(false, 'CLINIC_VIDEO_URL_EXPIRED');
      await this.access.run(p, false, async (tx) => {
        const row = await this.draftAccess(tx, p, id),
          work = await tx.work.findUniqueOrThrow({ where: { id: prepared.input!.workId } });
        if (row.version !== prepared.version || JSON.stringify(work.video) !== prepared.source)
          throw new BizException('VERSION_CONFLICT');
      });
      modelStarted = true;
      const value = await this.providers.clinic.draft({
        ...prepared.input!,
        ...(video ? { video: { url: video.url, durationSec: video.durationSec } } : {}),
      });
      return await this.access.run(p, true, async (tx) => {
        await tx.$queryRaw`SELECT id FROM clinic_submissions WHERE id=${id} FOR UPDATE`;
        const r = await this.draftAccess(tx, p, id),
          work = await tx.work.findUniqueOrThrow({ where: { id: r.workId } });
        if (
          r.version !== prepared.version ||
          JSON.stringify(work.video) !== prepared.source ||
          (r.aiDraft as { requestId?: string } | null)?.requestId !== requestId
        )
          throw new BizException('VERSION_CONFLICT');
        await tx.clinicSubmission.update({
          where: { id },
          data: {
            aiDraft: {
              ...value,
              sourceVideoId: prepared.videoId,
            } as unknown as Prisma.InputJsonObject,
          },
        });
        await this.access.access.log(
          tx,
          p,
          actor!,
          'clinic.ai_draft',
          'clinic_submissions',
          id,
          null,
          { provider: value.provider, requestId },
        );
        return value;
      });
    } catch (error) {
      // Explicit pre-send/client failures can be corrected; unknown paid results remain blocked.
      const uncertain = modelStarted && !(error instanceof ClinicDraftError && !error.uncertain);
      await this.access.access.db.client.clinicSubmission.updateMany({
        where: { id, aiDraft: { path: '$.requestId', equals: requestId } },
        data: {
          aiDraft: uncertain
            ? {
                state: 'UNCERTAIN',
                provider: mode || 'MOCK',
                requestId,
                sourceVideoId: prepared.videoId,
                startedAt: new Date().toISOString(),
              }
            : Prisma.DbNull,
        },
      });
      throw error;
    }
  }
  playback(p: Principal | undefined, id: string) {
    return this.access.run(p, false, async (tx) => {
      const r = await this.row(tx, p, id);
      await tx.$queryRaw`SELECT id FROM works WHERE id=${r.workId} FOR UPDATE`;
      await this.row(tx, p, id);
      const work = await tx.work.findUniqueOrThrow({ where: { id: r.workId } });
      const v = work.video as unknown as StoredVideo;
      if (v.status !== 'READY' || v.provider !== this.env.get('VOD_PROVIDER'))
        throw new BizException('INVALID_STATE_TRANSITION');
      const play = await this.media.vod.signPlayUrl(v.videoId, 300);
      return { url: play.hlsUrl, expiresAt: play.expiresAt.toISOString() };
    });
  }
}
