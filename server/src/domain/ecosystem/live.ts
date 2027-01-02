import { summarizeLive } from './live-summary';
import { Admission, AdmissionResult, LiveBatches } from './live-admissions';
import {
  lockAdmissionAccounts,
  lockLiveRoom,
  occupiesSeat,
  recordAdmissions,
  recordHeartbeats,
} from './live-admission-records';
import { messageAccess, MessageRequest, saveMessages, studentFirstPages } from './live-messages';
import { LiveParticipants } from './live-participants';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { monotonicFactory, ulid } from 'ulid';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { LiveAttendance, LiveSession, Prisma } from '../../generated/prisma/client';
import { Jobs } from '../../jobs/jobs';
import { LiveProviders, LiveRole } from '../../infra/live-provider';
import { CommunityProviders } from '../../infra/community-providers';
import { Providers } from '../../infra/providers';
import { Env } from '../../config/env';
import { Principal } from '../auth/sessions';
import { CheckIns } from '../courses/checkins';
import { courseMembers, curriculumAccess } from '../courses/curriculum-access';
import { lockConfiguration, lockConfigurationForRead } from '../site/configuration';
import { GraphAccess, GraphTx } from './graph-access';
import { activeRoles, parseInstant } from './identity';
import { EcosystemPolicies, policyMinor } from './policies';
import { liveDisplayName, schoolName, schoolRecord } from './school-access';
import { liveAnswers, planProgress, saveProgress, type ProgressRequest } from './live-progress';
import { analyticsEnabled, recordActivity, recordAttendanceEvents } from './activity-facts';
import { liveAudience, liveAudienceMembers, liveAudienceWhere, LiveScope } from './live-access';
import { assertLiveTicket, liveSeconds, liveWindow } from './live-rules';
import {
  LiveSessionInputDto,
  LiveSessionPatchDto,
  LiveQuizInputDto,
  LiveQueryDto,
  LiveListQueryDto,
  LiveAttendanceInputDto,
  LiveJoinQueryDto,
  LiveJoinDto,
  LiveMicInputDto,
  LivePresentationInputDto,
  LiveModerationDto,
  LiveMessageDto,
  LivePersonDto,
} from './live.dto';
import { PlanVersionDto } from './shared.dto';
import { clinicLiveAudience, clinicLiveStaff, clinicRoomCompatible } from './clinic-live';
import { LiveRecordings, RecordingEvent } from './live-recordings';
import { recordingRobot } from '../../infra/trtc-recording';
export interface LiveNameUser {
  id: string;
  nickname: string;
  birthDate: Date | null;
  isMinor: boolean;
  status?: string;
}
export { liveDisplayName };
function readPresentation(value: Prisma.JsonValue) {
  if (
    value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof value.kind === 'string' &&
    ['NONE', 'DEMO', 'TIMELINE', 'LESSON'].includes(value.kind) &&
    typeof value.positionSeconds === 'number' &&
    value.positionSeconds >= 0 &&
    value.positionSeconds <= 86400 &&
    typeof value.playing === 'boolean'
  )
    return value;
  return { kind: 'NONE', positionSeconds: 0, playing: false };
}
export function livePerson(
  userId: string,
  users: ReadonlyMap<string, LiveNameUser>,
): LivePersonDto {
  return { userId, name: liveDisplayName(users.get(userId)) };
}
/** Batch-load the ACTIVE users needed for display names; callers pass every id on the page so list views query once. */
export async function loadLiveUsers(
  tx: GraphTx,
  ids: Iterable<string>,
): Promise<Map<string, LiveNameUser>> {
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return new Map();
  const rows = await tx.user.findMany({
    where: { id: { in: unique }, status: 'ACTIVE' },
    select: { id: true, nickname: true, birthDate: true, isMinor: true },
  });
  return new Map(rows.map((u) => [u.id, u]));
}
async function messagePage(
  tx: GraphTx,
  id: string,
  q: LiveQueryDto,
  viewer: { id: string; staff: boolean },
) {
  const where: Prisma.LiveMessageWhereInput = {
    sessionId: id,
    ...(viewer.staff
      ? q.status
        ? { status: q.status }
        : {}
      : { OR: [{ status: 'APPROVED' }, { userId: viewer.id }] }),
  };
  const [rows, total] = await Promise.all([
    tx.liveMessage.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
    tx.liveMessage.count({ where }),
  ]);
  return pageResult(
    rows.map(({ safety: _safety, reviewedBy: _by, userId, ...m }) => ({
      ...m,
      ...(viewer.staff || userId === viewer.id ? { userId } : {}),
      createdAt: m.createdAt.toISOString(),
    })),
    total,
    q,
  );
}
const attendanceView = (r: LiveAttendance, users: ReadonlyMap<string, LiveNameUser>) => ({
  id: r.id,
  sessionId: r.sessionId,
  userId: r.userId,
  userName: liveDisplayName(users.get(r.userId)),
  joinedAt: r.joinedAt.toISOString(),
  lastSeenAt: r.lastSeenAt.toISOString(),
  presentSeconds: r.presentSeconds,
  checkedIn: r.checkedIn,
  micStatus: r.micStatus,
  quizResults: r.quizResults,
  ...(r.followAlongCompletion != null ? { followAlongCompletion: r.followAlongCompletion } : {}),
});
@Injectable()
export class Live implements OnApplicationBootstrap {
  // Keep admission bursts outside the ten-connection pool until a transaction can start.
  private readonly participants = new LiveParticipants(6, 250, 25_000);
  private readonly inspections = new LiveParticipants(6, 250, 25_000);
  private readonly messageId = monotonicFactory();
  private readonly posts = new LiveBatches<MessageRequest, LiveMessageDto>(
    this.participants,
    (id, group) => this.writeMessages(id, group),
    24,
    250,
    25000,
  );
  private readonly inspectionAccess = new LiveBatches<{ principal: Principal }, true>(
    this.participants,
    (id, group) => this.checkMessages(id, group),
    24,
    250,
    25000,
  );
  private readonly admissions = new LiveBatches<Admission, LiveJoinDto>(
    this.participants,
    (id, batch) => this.admit(id, batch),
    24,
    250,
    25_000,
  );

  private readonly heartbeats = new LiveBatches<
    Principal,
    ReturnType<typeof attendanceView> | null
  >(this.participants, (id, group) => this.syncHeartbeats(id, group), 24, 250, 25000);

  private readonly progress = new LiveBatches<
    ProgressRequest,
    ReturnType<typeof attendanceView> | null
  >(this.participants, (id, group) => this.syncProgress(id, group), 24, 250, 25000);

  private readonly details = new LiveBatches<Principal, Awaited<ReturnType<Live['roomView']>>>(
    this.participants,
    (id, group) => this.readDetails(id, group),
    24,
    250,
    25000,
  );
  private readonly feeds = new LiveBatches<
    { principal: Principal; query: LiveQueryDto },
    Awaited<ReturnType<typeof messagePage>>
  >(this.participants, (id, requests) => this.readFeeds(id, requests), 24, 250, 25000);

  summary(p: Principal, id: string) {
    return this.run(p, false, async (tx) => {
      const live = await this.host(tx, p, id);
      const rows = await tx.liveAttendance.findMany({
        where: {
          sessionId: id,
          userId: { notIn: [live.hostUserId, ...(live.assistantIds as string[])] },
        },
        select: { checkedIn: true, followAlongCompletion: true, quizResults: true },
      });
      return summarizeLive(id, rows, live.quizzes as unknown as LiveQuizInputDto[]);
    });
  }
  constructor(
    private readonly access: GraphAccess,
    private readonly policies: EcosystemPolicies,
    private readonly providers: LiveProviders,
    private readonly safety: CommunityProviders,
    private readonly media: Providers,
    private readonly env: Env,
    private readonly checkins: CheckIns,
    private readonly jobs: Jobs,
    private readonly recordings: LiveRecordings,
  ) {
    jobs.register('live.reconcile', () => this.reconcile());
    jobs.register('live.rtcSync', async (data) => {
      const task = data as { sessionId: string; userId?: string; screen?: boolean };
      return task.userId
        ? this.syncParticipant(task.sessionId, task.userId, task.screen)
        : this.syncRoom(task.sessionId);
    });
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true') await this.jobs.schedule('live.reconcile', 60000);
  }
  private run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    if (!write && p.typ === 'user') return this.participant(p, fn);
    return this.access.run(p, fn, 'ecosystem_live', write, 'live');
  }
  private async manager(tx: GraphTx, userId: string, scope: LiveScope) {
    const u = await tx.user.findFirst({ where: { id: userId, status: 'ACTIVE' } });
    if (!u || policyMinor(u)) return false;
    const p: Principal = { typ: 'user', id: userId } as Principal;
    if (scope.scopeType === 'TEAM') return this.access.teamAllowed(tx, p, scope.scopeId);
    if (scope.scopeType === 'CAMP') return this.access.campAllowed(tx, p, scope.scopeId);
    if (scope.scopeType === 'SCHOOL')
      return !!(await tx.scopeRole.count({
        where: {
          ...activeRoles(),
          userId,
          scopeType: 'SCHOOL',
          scopeId: scope.scopeId,
          role: 'SCHOOL_ADMIN',
        },
      }));
    // Platform-wide sessions can only be created by a backend administrator.
    return false;
  }
  private async staff(tx: GraphTx, p: Principal, r: LiveSession) {
    if (p.typ === 'admin') return true;
    if (r.hostUserId !== p.id && !(r.assistantIds as string[]).includes(p.id)) return false;
    if (!(await clinicLiveStaff(tx, r.id, p.id))) return false;
    if (!(await liveAudience(tx, r, p.id))) return false;
    if (r.hostUserId === p.id) return r.scopeType === 'PLATFORM' || this.manager(tx, p.id, r);
    const u = await tx.user.findFirst({ where: { id: p.id, status: 'ACTIVE' } });
    return !!u && !policyMinor(u) && (r.assistantIds as string[]).includes(p.id);
  }
  private async readable(tx: GraphTx, p: Principal, id: string) {
    const r = await tx.liveSession.findUnique({ where: { id } });
    if (!r) throw new BizException('NOT_FOUND');
    if (p.typ !== 'admin') {
      if (!(await liveAudience(tx, r, p.id))) throw new BizException('FORBIDDEN');
      if (r.courseId && !(await this.staff(tx, p, r))) {
        const c = await tx.course.findFirst({
          where: {
            id: r.courseId,
            deletedAt: null,
            status: 'PUBLISHED',
            publishedAt: { lte: new Date() },
          },
        });
        if (!c || (await curriculumAccess(tx, c, p.id)) !== 'OK')
          throw new BizException('FORBIDDEN');
      }
    }
    return r;
  }
  private async host(tx: GraphTx, p: Principal, id: string) {
    const r = await this.readable(tx, p, id);
    if (!(await this.staff(tx, p, r))) throw new BizException('FORBIDDEN');
    return r;
  }
  private active(r: LiveSession) {
    if (r.status !== 'LIVE' || r.endAt <= new Date())
      throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'LIVE_NOT_ACTIVE' });
  }
  private version(r: LiveSession, v: number) {
    if (r.version !== v) throw new BizException('VERSION_CONFLICT');
  }
  private async view(
    tx: GraphTx,
    p: Principal,
    r: LiveSession,
    users?: ReadonlyMap<string, LiveNameUser>,
    now = new Date(),
  ) {
    const staff = await this.staff(tx, p, r);
    const course = r.courseId
      ? await tx.course.findFirst({
          where: {
            id: r.courseId,
            deletedAt: null,
            status: 'PUBLISHED',
            publishedAt: { lte: new Date() },
          },
        })
      : null;
    const contentAllowed =
      !r.courseId || staff || (!!course && (await curriculumAccess(tx, course, p.id)) === 'OK');
    return this.roomView(tx, r, staff, contentAllowed, users, now);
  }
  private async interaction(tx: GraphTx, room: LiveSession) {
    const policy = await this.policies.forScope(tx, 'live.interaction', {
      scopeType: 'LIVE',
      scopeId: room.id,
    });
    const fields = policy.value.fields ?? [];
    const values = Object.fromEntries(fields.map((f) => [f.key, f.value === 'true']));
    return {
      allowBulletComments: room.allowBulletComments && values.bulletComments !== false,
      inviteOnlyMic: room.inviteOnlyMic || values.micInviteOnly !== false,
      preReview: fields.find((f) => f.key === 'preReview')?.value !== 'false',
    };
  }
  private async roomView(
    tx: GraphTx,
    r: LiveSession,
    staff: boolean,
    contentAllowed: boolean,
    users: ReadonlyMap<string, LiveNameUser> | undefined,
    now: Date,
  ) {
    const names =
      users ?? (await loadLiveUsers(tx, [r.hostUserId, ...(r.assistantIds as string[])]));
    const { allowBulletComments, inviteOnlyMic } = await this.interaction(tx, r);
    const recording = staff
      ? await tx.liveRecording.findUnique({
          where: { sessionId: r.id },
          include: { parts: { select: { status: true } } },
        })
      : null;
    return {
      ...schoolRecord(r),
      canManage: staff,
      title: r.title,
      hostUserId: r.hostUserId,
      host: livePerson(r.hostUserId, names),
      assistantIds: r.assistantIds,
      assistants: (r.assistantIds as string[]).map((userId) => livePerson(userId, names)),
      audienceScope: { scopeType: r.scopeType, scopeId: r.scopeId },
      startAt: r.startAt.toISOString(),
      endAt: r.endAt.toISOString(),
      allowBulletComments,
      inviteOnlyMic,
      replayDownload:
        r.replayDownload &&
        (
          await this.policies.forScope(tx, 'live.replayDownload', {
            scopeType: 'LIVE',
            scopeId: r.id,
          })
        ).value.boolean === true,
      trtcRoomId: r.id,
      status: r.status === 'SCHEDULED' && r.endAt <= now ? 'MISSED' : r.status,
      ...(recording
        ? {
            recording: {
              status: recording.status,
              partsTotal: recording.parts.length,
              partsReady: recording.parts.filter((v) => v.status === 'READY').length,
              ...(recording.errorCode ? { errorCode: recording.errorCode } : {}),
            },
          }
        : {}),
      ...(r.courseId ? { courseId: r.courseId } : {}),
      ...(r.replayLessonId && contentAllowed ? { replayLessonId: r.replayLessonId } : {}),
      presentation: readPresentation(contentAllowed ? r.presentation : null),
      quizzes: (contentAllowed ? (r.quizzes as unknown as LiveQuizInputDto[]) : []).map(
        ({ correctIndex, ...q }) => ({ ...q, ...(staff ? { correctIndex } : {}) }),
      ),
    };
  }
  private readDetails(id: string, group: Principal[]) {
    return this.runBatch(
      id,
      group.map((principal) => ({ principal })),
      async (tx, { accounts, room, staff, allowed }) => {
        const now = new Date();
        const names = allowed.size
          ? await loadLiveUsers(tx, [room.hostUserId, ...(room.assistantIds as string[])])
          : undefined;
        const views = new Map<boolean, ReturnType<Live['roomView']>>();
        const results = await Promise.all(
          group.map(async (p, i) => {
            const valid = accounts[i];
            if (valid instanceof BizException) return valid;
            const teacher = staff.has(p.id);
            let view = views.get(teacher);
            if (!view) {
              view = this.roomView(tx, room, teacher, true, names, now);
              views.set(teacher, view);
            }
            const result = await view;
            return valid <= new Date() ? new BizException('UNAUTHENTICATED') : result;
          }),
        );
        return results;
      },
    );
  }
  async list(p: Principal, q: LiveQueryDto | LiveListQueryDto, id?: string) {
    if (!!q.scopeType !== !!q.scopeId) throw new BizException('VALIDATION_FAILED');
    if (id && p.typ === 'user' && p.sessionId) return this.details.submit(id, p);
    return this.run(p, false, async (tx) => {
      if (id) return this.view(tx, p, await this.readable(tx, p, id));
      const now = new Date();
      const status: Prisma.LiveSessionWhereInput =
        q.status === 'MISSED'
          ? { status: 'SCHEDULED', endAt: { lte: now } }
          : q.status === 'SCHEDULED'
            ? { status: 'SCHEDULED', endAt: { gt: now } }
            : q.status
              ? { status: q.status }
              : {};
      const where: Prisma.LiveSessionWhereInput = {
        AND: [
          p.typ === 'admin' ? {} : await liveAudienceWhere(tx, p.id),
          q.q ? { title: { contains: q.q } } : {},
          status,
          q.scopeType && q.scopeId ? { scopeType: q.scopeType, scopeId: q.scopeId } : {},
        ],
      };
      const [rows, total] = await Promise.all([
        tx.liveSession.findMany({
          where,
          orderBy: [{ startAt: 'desc' }, { id: 'desc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.liveSession.count({ where }),
      ]);
      const users = await loadLiveUsers(
        tx,
        rows.flatMap((r) => [r.hostUserId, ...(r.assistantIds as string[])]),
      );
      return pageResult(
        await Promise.all(rows.map((r) => this.view(tx, p, r, users, now))),
        total,
        q,
      );
    });
  }
  async save(
    p: Principal,
    input: LiveSessionInputDto | LiveSessionPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.run(p, true, async (tx) => {
      const old = id ? await this.host(tx, p, id) : null;
      if (old) {
        this.version(old, (input as LiveSessionPatchDto).version);
        if (old.status !== 'SCHEDULED') throw new BizException('INVALID_STATE_TRANSITION');
      }
      const v = {
        ...old,
        audienceScope: old ? { scopeType: old.scopeType, scopeId: old.scopeId } : undefined,
        ...input,
      } as LiveSessionInputDto;
      const scope = { scopeType: v.audienceScope.scopeType, scopeId: v.audienceScope.scopeId };
      if (!['PLATFORM', 'SCHOOL', 'TEAM', 'CAMP'].includes(scope.scopeType))
        throw new BizException('VALIDATION_FAILED');
      if (scope.scopeType === 'CAMP') {
        const c = await this.access.camp(tx, scope.scopeId);
        if (c.status !== 'OPEN') throw new BizException('INVALID_STATE_TRANSITION');
      } else
        await this.policies.scopeChain(tx, {
          scopeType: scope.scopeType,
          scopeId: scope.scopeId,
        } as Parameters<EcosystemPolicies['scopeChain']>[1]);
      if (p.typ !== 'admin' && (v.hostUserId !== p.id || !(await this.manager(tx, p.id, scope))))
        throw new BizException('FORBIDDEN');
      const host = await tx.user.findFirst({ where: { id: v.hostUserId, status: 'ACTIVE' } });
      if (
        !host ||
        policyMinor(host) ||
        (scope.scopeType !== 'PLATFORM' && !(await this.manager(tx, host.id, scope)))
      )
        throw new BizException('FORBIDDEN');
      const assistantIds = [...new Set(v.assistantIds)].filter((u) => u !== v.hostUserId);
      if (assistantIds.length > 10) throw new BizException('VALIDATION_FAILED');
      for (const userId of assistantIds) {
        const u = await tx.user.findFirst({ where: { id: userId, status: 'ACTIVE' } });
        if (!u || policyMinor(u) || !(await liveAudience(tx, scope, userId)))
          throw new BizException('FORBIDDEN');
      }
      const startAt = input.startAt ? parseInstant(input.startAt) : old!.startAt,
        endAt = input.endAt ? parseInstant(input.endAt) : old!.endAt;
      liveWindow(startAt, endAt);
      if (endAt <= new Date()) throw new BizException('VALIDATION_FAILED');
      if (v.courseId) {
        const c = await tx.course.findFirst({ where: { id: v.courseId, deletedAt: null } });
        if (!c) throw new BizException('NOT_FOUND');
        if (
          p.typ !== 'admin' &&
          (!c.teacherId ||
            !(await tx.person.count({
              where: { userId: p.id, expertId: c.teacherId, deletedAt: null, mergedIntoId: null },
            })))
        )
          throw new BizException('FORBIDDEN');
      }
      const quizzes = v.quizzes ?? [];
      const skillCodes = [...new Set(quizzes.flatMap((q) => (q.skillCode ? [q.skillCode] : [])))];
      if (skillCodes.length !== (await tx.skillNode.count({ where: { code: { in: skillCodes } } })))
        throw new BizException('VALIDATION_FAILED', 400, { field: 'quizzes.skillCode' });
      if (
        new Set(quizzes.map((q) => q.id)).size !== quizzes.length ||
        quizzes.some(
          (q) => !q.id.trim() || !q.question.trim() || q.correctIndex >= q.options.length,
        )
      )
        throw new BizException('VALIDATION_FAILED');
      const data = {
        title: schoolName(v.title),
        hostUserId: v.hostUserId,
        assistantIds,
        ...scope,
        courseId: v.courseId || null,
        startAt,
        endAt,
        allowBulletComments: v.allowBulletComments,
        inviteOnlyMic: v.inviteOnlyMic,
        replayDownload: v.replayDownload,
        quizzes: quizzes as unknown as Prisma.InputJsonValue,
      };
      const clinic = old
        ? await tx.clinicSession.findUnique({ where: { liveSessionId: old.id } })
        : null;
      if (clinic) {
        await clinicRoomCompatible(tx, clinic.expertPersonIds as string[], data);
        await tx.clinicSession.update({
          where: { id: clinic.id },
          data: { date: startAt, version: { increment: 1 } },
        });
      }
      const r = old
        ? await tx.liveSession.update({
            where: { id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.liveSession.create({
            data: {
              id: ulid(),
              ...data,
              createdBy: p.id,
              presentation: { kind: 'NONE', positionSeconds: 0, playing: false },
            },
          });
      await this.access.log(
        tx,
        p,
        actor,
        old ? 'live.update' : 'live.create',
        'live_sessions',
        r.id,
        old,
        r,
      );
      return this.view(tx, p, r);
    });
  }
  async transition(
    p: Principal,
    id: string,
    action: 'start' | 'end' | 'cancel',
    input: PlanVersionDto,
    actor: AuditActor,
  ) {
    const result = await this.run(p, true, async (tx) => {
      const r = await this.host(tx, p, id);
      this.version(r, input.version);
      const now = new Date();
      if (
        action === 'start' &&
        (!(await clinicLiveAudience(tx, id, r.hostUserId)) ||
          !(await clinicLiveStaff(tx, id, r.hostUserId)))
      )
        throw new BizException('FORBIDDEN');
      if (
        (action === 'start' && (r.status !== 'SCHEDULED' || r.startAt > now || r.endAt <= now)) ||
        (action === 'end' && r.status !== 'LIVE') ||
        (action === 'cancel' && r.status !== 'SCHEDULED')
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      const row = await tx.liveSession.update({
        where: { id },
        data: {
          status: action === 'start' ? 'LIVE' : action === 'end' ? 'ENDED' : 'CANCELLED',
          ...(action === 'start' ? { startedAt: now } : { endedAt: now }),
          version: { increment: 1 },
        },
      });
      if (action !== 'start')
        await tx.liveAttendance.updateMany({
          where: { sessionId: id },
          data: { micStatus: 'OFF', version: { increment: 1 } },
        });
      await this.access.log(
        tx,
        p,
        actor,
        'live.' + action,
        'live_sessions',
        id,
        { status: r.status },
        { status: row.status },
      );
      return this.view(tx, p, row);
    });
    if (action !== 'start') await this.applyRtc({ sessionId: id });
    return result;
  }
  private participant<T>(p: Principal, fn: (tx: GraphTx) => Promise<T>) {
    return this.participants.run(() =>
      this.access.db.client.$transaction(
        async (tx) => {
          await lockConfigurationForRead(tx);
          await this.access.authorizeUser(tx, p, 'live');
          return fn(tx);
        },
        { isolationLevel: 'ReadCommitted', timeout: 30000, maxWait: 10000 },
      ),
    );
  }
  private async reserveSeat(
    tx: GraphTx,
    r: LiveSession,
    old: LiveAttendance | null,
    staff: boolean,
  ) {
    const limits = staff ? undefined : await this.limits(tx, r.id);
    await lockLiveRoom(tx, r.id, true);
    const cutoff = new Date(Date.now() - 90000);
    if (!limits || occupiesSeat(old, cutoff)) return limits;
    const occupied = await tx.liveAttendance.count({
      where: { sessionId: r.id, leftAt: null, lastSeenAt: { gte: cutoff } },
    });
    if (occupied >= limits.capacity)
      throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'LIVE_CAPACITY' });
    return limits;
  }
  join(p: Principal, id: string, mode?: LiveJoinQueryDto['mode']) {
    if (p.typ !== 'user') throw new BizException('FORBIDDEN');
    if (!p.id || !p.sessionId) throw new BizException('UNAUTHENTICATED');
    return this.admissions.submit(id, { principal: p, mode });
  }
  private async runBatch<Value>(
    id: string,
    requests: { principal: Principal }[],
    handle: (
      tx: GraphTx,
      context: Awaited<ReturnType<Live['batchContext']>>,
    ) => Promise<Array<Value | BizException>>,
  ) {
    let checked: (Date | BizException)[] = [];
    try {
      return await this.access.db.client.$transaction(
        async (tx) => {
          await lockConfigurationForRead(tx);
          checked = await lockAdmissionAccounts(tx, requests);
          const context = await this.batchContext(tx, id, requests, checked);
          checked = context.accounts;
          if (!context.allowed.size)
            return checked.map((x) =>
              x instanceof BizException ? x : new BizException('FORBIDDEN'),
            );
          return handle(tx, context);
        },
        { isolationLevel: 'ReadCommitted', timeout: 30000, maxWait: 10000 },
      );
    } catch (error) {
      // Roll back the whole transaction before reporting each participant's prior rejection.
      if (!(error instanceof BizException) || checked.length !== requests.length) throw error;
      return checked.map((entry) => {
        if (entry instanceof BizException) return entry;
        return entry <= new Date() ? new BizException('UNAUTHENTICATED') : error;
      });
    }
  }
  private async batchContext(
    tx: GraphTx,
    id: string,
    requests: { principal: Principal }[],
    accounts: (Date | BizException)[],
  ) {
    await this.access.feature(tx, 'live');
    const room = await tx.liveSession.findUnique({ where: { id } });
    if (!room) throw new BizException('NOT_FOUND');
    const ids = [
      ...new Set(
        requests.flatMap(({ principal }, i) =>
          accounts[i] instanceof BizException ? [] : [principal.id],
        ),
      ),
    ];
    const allowed = await liveAudienceMembers(tx, room, ids);
    const staff = new Set<string>();
    const denied = new Map<string, BizException>();
    const course = room.courseId
      ? await tx.course.findFirst({
          where: {
            id: room.courseId,
            deletedAt: null,
            status: 'PUBLISHED',
            publishedAt: { lte: new Date() },
          },
        })
      : null;
    const members = course ? await courseMembers(tx, course, [...allowed]) : undefined;
    for (const userId of allowed) {
      try {
        if (room.hostUserId === userId || (room.assistantIds as string[]).includes(userId)) {
          const request = requests.find((x) => x.principal.id === userId)!;
          if (await this.staff(tx, request.principal, room)) {
            staff.add(userId);
            continue;
          }
        }
        if (
          room.courseId &&
          (!course ||
            (members
              ? !members.has(userId)
              : (await curriculumAccess(tx, course, userId)) !== 'OK'))
        )
          allowed.delete(userId);
      } catch (error) {
        if (!(error instanceof BizException)) throw error;
        denied.set(userId, error);
        allowed.delete(userId);
      }
    }
    const eligibility = accounts.map((account, i) => {
      const userId = requests[i].principal.id;
      if (account instanceof BizException || allowed.has(userId)) return account;
      return denied.get(userId) ?? new BizException('FORBIDDEN');
    });
    return { accounts: eligibility, room, allowed, staff };
  }
  private async attendanceMap(tx: GraphTx, room: LiveSession, allowed: Set<string>) {
    this.active(room);
    const rows = await tx.liveAttendance.findMany({
      where: { sessionId: room.id, userId: { in: [...allowed] } },
    });
    return new Map(rows.map((row) => [row.userId, row]));
  }
  private async syncHeartbeats(id: string, group: Principal[]) {
    return this.runBatch(
      id,
      group.map((principal) => ({ principal })),
      async (tx, { accounts, room, allowed }) => {
        const previous = await this.attendanceMap(tx, room, allowed);
        const users = await loadLiveUsers(tx, [...allowed]);
        const results = await recordHeartbeats(tx, id, group, accounts, previous);
        return results.map((row) =>
          !row || row instanceof BizException ? row : attendanceView(row, users),
        );
      },
    );
  }
  private async syncProgress(id: string, group: ProgressRequest[]) {
    return this.runBatch<ReturnType<typeof attendanceView> | null>(
      id,
      group,
      async (tx, { accounts, room, allowed, staff }) => {
        const previous = await this.attendanceMap(tx, room, allowed);
        const users = await loadLiveUsers(tx, [...allowed]);
        const { first, results, now, endAt } = await planProgress(
          tx,
          room,
          group,
          accounts,
          previous,
          staff,
          () => this.limits(tx, id),
        );
        if (first.length) {
          const teamId = room.scopeType === 'TEAM' ? room.scopeId : undefined;
          const { individual, created } = await this.checkins.onLiveGroup(tx, first, teamId, now);
          for (const [i, row] of results.entries()) {
            if (row && !(row instanceof BizException) && individual.has(row.userId))
              results[i] = null;
          }
          if (await analyticsEnabled(tx))
            await recordAttendanceEvents(tx, now, [
              ...created.map((c) => ({
                type: 'checkin' as const,
                userId: c.userId,
                teamId: c.teamId,
                targetType: 'CHECK_IN',
                targetId: c.id,
                dedupeKey: c.id,
                context: { surface: 'LEARN' as const },
              })),
              ...first
                .filter((userId) => !individual.has(userId))
                .map((userId) => ({
                  type: 'live_attended' as const,
                  userId,
                  teamId,
                  targetType: 'LIVE',
                  targetId: id,
                  dedupeKey: id + ':' + userId,
                  context: { surface: 'LEARN' as const },
                })),
            ]);
        }
        const updates = results.filter(
          (row): row is LiveAttendance => !!row && !(row instanceof BizException),
        );
        await saveProgress(tx, id, updates, now);
        if (endAt <= new Date())
          throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'LIVE_NOT_ACTIVE' });
        return results.map((row) =>
          !row || row instanceof BizException ? row : attendanceView(row, users),
        );
      },
    );
  }
  private async admit(id: string, requests: Admission[]) {
    return this.runBatch(id, requests, async (tx, { accounts, room, allowed, staff }) => {
      const previous = await this.attendanceMap(tx, room, allowed);
      const limits = allowed.size > staff.size ? await this.limits(tx, id) : undefined;
      const prepared: AdmissionResult[] = [];
      for (const [i, request] of requests.entries()) {
        const userId = request.principal.id;
        const eligibility = accounts[i];
        if (eligibility instanceof BizException) {
          prepared.push(eligibility);
          continue;
        }
        try {
          prepared.push(
            await this.prepareAdmission(
              room,
              request,
              previous.get(userId),
              staff.has(userId),
              limits?.attendanceSeconds,
            ),
          );
        } catch (error) {
          if (!(error instanceof BizException)) throw error;
          prepared.push(error);
        }
      }
      if (prepared.every((row) => row instanceof BizException)) return prepared;
      return recordAdmissions(tx, id, prepared, accounts, previous, limits?.capacity ?? 0);
    });
  }
  private async prepareAdmission(
    room: LiveSession,
    request: Admission,
    old: LiveAttendance | undefined,
    staff: boolean,
    attendanceSeconds: number | undefined,
  ) {
    const {
      principal: { id: userId },
      mode,
    } = request;
    if (old?.micStatus === 'REMOVED') throw new BizException('FORBIDDEN');
    if (mode === 'RTC' && this.providers.rtc.provider === 'OFF')
      throw new BizException('UPSTREAM_UNAVAILABLE', 503, { reason: 'RTC_OFF' });
    const media = mode !== 'COURSEWARE' && this.providers.rtc.provider !== 'OFF';
    const role: LiveRole = staff
      ? room.hostUserId === userId
        ? 'HOST'
        : 'ASSISTANT'
      : media && old?.micStatus === 'ON'
        ? 'GUEST'
        : 'VIEWER';
    const admission = { sessionId: room.id, userId, role };
    const ticket = media
      ? await this.providers.rtc.credentials({
          ...admission,
          ttlSeconds: Math.max(1, Math.min(300, Math.floor((+room.endAt - Date.now()) / 1000))),
        })
      : null;
    if (media) assertLiveTicket(ticket, this.providers.rtc.provider, room.id);
    return {
      ...admission,
      ...(ticket ?? { provider: 'OFF' as const }),
      ...(!staff ? { attendanceSeconds } : {}),
      attendance: {
        presentSeconds: old?.presentSeconds ?? 0,
        checkedIn: old?.checkedIn ?? false,
        micStatus: old?.micStatus ?? 'OFF',
      },
    };
  }

  private async limits(tx: GraphTx, id: string) {
    const r = await this.policies.forScope(tx, 'live.limits', { scopeType: 'LIVE', scopeId: id });
    return Object.fromEntries((r.value.fields ?? []).map((f) => [f.key, Number(f.value)])) as {
      capacity: number;
      attendanceSeconds: number;
    };
  }
  async attendance(
    p: Principal,
    id: string,
    mode: 'heartbeat' | 'check-in' | 'leave',
    input: LiveAttendanceInputDto = {},
  ) {
    if (p.typ === 'user' && p.sessionId && mode !== 'leave') {
      const plain =
        mode === 'heartbeat' &&
        input.followAlongCompletion === undefined &&
        !input.quizAnswers?.length;
      if (plain) {
        const beat = await this.heartbeats.submit(id, p);
        if (beat) return beat;
      }
      const synced = await this.progress.submitProgress(id, p.id, {
        principal: p,
        input,
        checkIn: mode === 'check-in',
      });
      if (synced) return synced;
    }
    const record = async (tx: GraphTx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const r = await this.readable(tx, p, id);
      this.active(r);
      const old = await tx.liveAttendance.findUnique({
        where: { sessionId_userId: { sessionId: id, userId: p.id } },
      });
      if (!old || old.leftAt || old.micStatus === 'REMOVED')
        throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'JOIN_REQUIRED' });
      if (mode !== 'leave') {
        if (+old.lastSeenAt < Date.now() - 90000) {
          await this.reserveSeat(tx, r, old, await this.staff(tx, p, r));
        } else {
          await lockLiveRoom(tx, id, false);
          if (+old.lastSeenAt < Date.now() - 90000)
            throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'JOIN_REQUIRED' });
        }
      }
      const now = new Date(),
        seconds = old.presentSeconds + liveSeconds(old.lastSeenAt, now);
      const results = liveAnswers(r, old, input);
      if (mode === 'check-in' && !old.checkedIn) {
        if (seconds < (await this.limits(tx, id)).attendanceSeconds)
          throw new BizException('INVALID_STATE_TRANSITION', 409, {
            reason: 'LIVE_ATTENDANCE_REQUIRED',
          });
        await this.checkins.onLiveAttendance(tx, p.id, {
          ...(r.scopeType === 'TEAM' ? { teamId: r.scopeId } : {}),
          ...(r.scopeType === 'CAMP' ? { campId: r.scopeId } : {}),
        });
        if (await analyticsEnabled(tx))
          await recordActivity(tx, {
            type: 'live_attended',
            userId: p.id,
            ...(r.scopeType === 'TEAM' ? { teamId: r.scopeId } : {}),
            targetType: 'LIVE',
            targetId: id,
            dedupeKey: id + ':' + p.id,
            context: { surface: 'LEARN' },
          });
      }
      const row = await tx.liveAttendance.update({
        where: { id: old.id },
        data: {
          presentSeconds: seconds,
          lastSeenAt: now,
          checkedIn: old.checkedIn || mode === 'check-in',
          followAlongCompletion: input.followAlongCompletion,
          quizResults: results,
          ...(mode === 'leave' ? { leftAt: now, micStatus: 'OFF' } : {}),
          version: { increment: 1 },
        },
      });
      return attendanceView(row, await loadLiveUsers(tx, [row.userId]));
    };
    return this.participant(p, record);
  }
  async attendanceList(p: Principal, id: string, q: LiveQueryDto) {
    return this.run(p, false, async (tx) => {
      const r = await this.readable(tx, p, id),
        staff = await this.staff(tx, p, r);
      const where = { sessionId: id, ...(staff ? {} : { userId: p.id }) };
      const [rows, total] = await Promise.all([
        tx.liveAttendance.findMany({
          where,
          orderBy: [{ joinedAt: 'asc' }, { id: 'asc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.liveAttendance.count({ where }),
      ]);
      const users = await loadLiveUsers(
        tx,
        rows.map((r) => r.userId),
      );
      const now = new Date();
      const cutoff = new Date(+now - 90000);
      const active = r.status === 'LIVE' && r.endAt > now;
      return pageResult(
        rows.map((row) => ({
          ...attendanceView(row, users),
          isPresent: active && row.micStatus !== 'REMOVED' && occupiesSeat(row, cutoff),
        })),
        total,
        q,
      );
    });
  }
  async mic(p: Principal, id: string, input: LiveMicInputDto, actor: AuditActor) {
    const result = await this.run(p, true, async (tx) => {
      const r = await this.readable(tx, p, id);
      this.active(r);
      if (
        this.providers.rtc.provider === 'OFF' &&
        ['REQUEST', 'INVITE', 'ACCEPT'].includes(input.action)
      )
        throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'RTC_OFF' });
      const who = input.userId ?? p.id,
        staff = await this.staff(tx, p, r);
      if ((who !== p.id || ['INVITE', 'REMOVE', 'RESTORE'].includes(input.action)) && !staff)
        throw new BizException('FORBIDDEN');
      if (input.action === 'ACCEPT' && who !== p.id) throw new BizException('FORBIDDEN');
      if (input.action !== 'REMOVE' && !(await liveAudience(tx, r, who)))
        throw new BizException('FORBIDDEN');
      if (
        input.action === 'REMOVE' &&
        [r.hostUserId, ...(r.assistantIds as string[])].includes(who)
      )
        throw new BizException('FORBIDDEN');
      const a = await tx.liveAttendance.findUnique({
        where: { sessionId_userId: { sessionId: id, userId: who } },
      });
      if (
        !a ||
        (!['REMOVE', 'RESTORE'].includes(input.action) &&
          (a.micStatus === 'REMOVED' || a.leftAt || +a.lastSeenAt < Date.now() - 90000))
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      if (input.action === 'RESTORE' && a.micStatus !== 'REMOVED')
        throw new BizException('INVALID_STATE_TRANSITION');
      if (
        input.action === 'ACCEPT' &&
        a.micStatus !== 'INVITED' &&
        (await this.view(tx, p, r)).inviteOnlyMic
      )
        throw new BizException('FORBIDDEN');
      const row = await tx.liveAttendance.update({
        where: { id: a.id },
        data: {
          micStatus: {
            REQUEST: 'REQUESTED',
            INVITE: 'INVITED',
            ACCEPT: 'ON',
            STOP: 'OFF',
            REMOVE: 'REMOVED',
            RESTORE: 'OFF',
          }[input.action],
          ...(input.action === 'REMOVE' ? { leftAt: new Date() } : {}),
          version: { increment: 1 },
        },
      });
      await this.access.log(
        tx,
        p,
        actor,
        'live.mic',
        'live_attendance',
        row.id,
        { micStatus: a.micStatus },
        { micStatus: row.micStatus, userId: who },
      );
      return attendanceView(row, await loadLiveUsers(tx, [row.userId]));
    });
    if (['STOP', 'ACCEPT', 'REMOVE'].includes(input.action))
      await this.applyRtc({ sessionId: id, userId: result.userId });
    return result;
  }
  async presentation(p: Principal, id: string, input: LivePresentationInputDto) {
    return this.run(p, true, async (tx) => {
      const r = await this.host(tx, p, id);
      this.active(r);
      this.version(r, input.version);
      if (input.kind === 'DEMO' && input.resourceId != null)
        throw new BizException('VALIDATION_FAILED');
      const bound = input.kind === 'TIMELINE' || input.kind === 'LESSON';
      if (bound) {
        const timeline =
          input.kind === 'TIMELINE'
            ? await tx.lessonTimeline.findFirst({
                where: { id: input.resourceId, status: 'PUBLISHED' },
              })
            : null;
        const lesson = await tx.lesson.findFirst({
          where: {
            id: input.kind === 'LESSON' ? input.resourceId : (timeline?.lessonId ?? ''),
            deletedAt: null,
          },
        });
        if (!input.resourceId || !lesson || lesson.courseId !== r.courseId)
          throw new BizException('NOT_FOUND');
      }
      const presentation = {
        kind: input.kind,
        ...(bound ? { resourceId: input.resourceId } : {}),
        positionSeconds: input.positionSeconds,
        playing: input.playing,
        serverAt: new Date().toISOString(),
      };
      return this.view(
        tx,
        p,
        await tx.liveSession.update({
          where: { id },
          data: { presentation, version: { increment: 1 } },
        }),
      );
    });
  }
  private readFeeds(id: string, requests: { principal: Principal; query: LiveQueryDto }[]) {
    return this.runBatch(id, requests, async (tx, { accounts, allowed, staff }) => {
      const first = requests.filter(
        ({ principal: p, query }) => query.page === 1 && allowed.has(p.id) && !staff.has(p.id),
      );
      const studentPage = await studentFirstPages(
        tx,
        id,
        [...new Set(first.map(({ principal }) => principal.id))],
        Math.max(0, ...first.map(({ query }) => query.pageSize)),
      );
      return Promise.all(
        requests.map(async ({ principal: p, query }, i) => {
          const valid = accounts[i];
          if (valid instanceof BizException) return valid;
          const isStaff = staff.has(p.id);
          const result =
            !isStaff && query.page === 1
              ? studentPage(p.id, query)
              : await messagePage(tx, id, query, { id: p.id, staff: isStaff });
          return valid <= new Date() ? new BizException('UNAUTHENTICATED') : result;
        }),
      );
    });
  }
  async messages(p: Principal, id: string, q: LiveQueryDto) {
    if (p.typ === 'user' && p.sessionId) return this.feeds.submit(id, { principal: p, query: q });
    return this.run(p, false, async (tx) => {
      const r = await this.readable(tx, p, id);
      return messagePage(tx, id, q, { id: p.id, staff: await this.staff(tx, p, r) });
    });
  }
  private async messageContext(tx: GraphTx, room: LiveSession, allowed: Set<string>) {
    await lockLiveRoom(tx, room.id, false);
    const current = await tx.liveSession.findUniqueOrThrow({ where: { id: room.id } });
    if (!current.allowBulletComments) throw new BizException('FORBIDDEN');
    if (current.version !== room.version) throw new BizException('VERSION_CONFLICT');
    const policy = await this.interaction(tx, current);
    if (!policy.allowBulletComments) throw new BizException('FORBIDDEN');
    const attendance = await this.attendanceMap(tx, current, allowed);
    return { current, attendance, preReview: policy.preReview };
  }
  private checkMessages(id: string, requests: { principal: Principal }[]) {
    return this.runBatch<true>(id, requests, async (tx, { accounts, room, allowed }) => {
      const { attendance } = await this.messageContext(tx, room, allowed);
      const now = new Date();
      return requests.map(
        ({ principal }, i) => messageAccess(accounts[i], attendance.get(principal.id), now) ?? true,
      );
    });
  }
  private writeMessages(id: string, requests: MessageRequest[]) {
    return this.runBatch<LiveMessageDto>(id, requests, async (tx, { accounts, room, allowed }) => {
      const { current, attendance, preReview } = await this.messageContext(tx, room, allowed);
      const saved = await saveMessages(tx, id, requests, accounts, attendance, preReview);
      this.active(current);
      return saved;
    });
  }
  async postMessage(p: Principal, id: string, text: string) {
    if (p.typ !== 'user' || !text.trim()) throw new BizException('FORBIDDEN');
    if (!p.id || !p.sessionId) throw new BizException('UNAUTHENTICATED');
    const messageId = this.messageId();
    const inspect = () => this.safety.safety.inspect({ requestId: messageId, text, imageIds: [] });
    // External inspection must not retain a DB connection or outlive the author's permission.
    const safety =
      this.env.get('CONTENT_SAFETY_MODE') === 'ALIYUN'
        ? await this.inspections.run(async () => {
            await this.inspectionAccess.submit(id, { principal: p });
            return inspect();
          })
        : await inspect();
    return this.posts.submit(id, { principal: p, id: messageId, text: text.trim(), safety });
  }
  async moderate(
    p: Principal,
    id: string,
    messageId: string,
    input: LiveModerationDto,
    actor: AuditActor,
  ) {
    return this.run(p, true, async (tx) => {
      await this.host(tx, p, id);
      const m = await tx.liveMessage.findFirst({ where: { id: messageId, sessionId: id } });
      if (!m) throw new BizException('NOT_FOUND');
      if (m.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (m.status === 'BLOCKED' && input.status === 'APPROVED')
        throw new BizException('FORBIDDEN');
      const row = await tx.liveMessage.update({
        where: { id: m.id },
        data: { status: input.status, reviewedBy: p.id, version: { increment: 1 } },
      });
      await this.access.log(
        tx,
        p,
        actor,
        'live.message.review',
        'live_messages',
        m.id,
        { status: m.status },
        { status: row.status },
      );
      return {
        id: row.id,
        sessionId: id,
        ...(row.userId ? { userId: row.userId } : {}),
        text: row.text,
        status: row.status,
        version: row.version,
        createdAt: row.createdAt.toISOString(),
      };
    });
  }
  async reconcile() {
    if (this.providers.rtc.provider === 'TRTC') {
      const rooms = await this.access.db.client.liveSession.findMany({
        where: {
          OR: [
            { status: 'LIVE' },
            { status: 'ENDED', endedAt: { gte: new Date(Date.now() - 600000) } },
            {
              recording: {
                status: {
                  in: [
                    'STARTING',
                    'RECORDING',
                    'STOPPING',
                    'PROCESSING',
                    'TRANSFERRING',
                    'UNCERTAIN',
                  ],
                },
              },
            },
          ],
        },
        select: { id: true },
      });
      for (const room of rooms) await this.syncRoom(room.id);
    }
    let cursor: string | undefined,
      inspected = 0;
    while (true) {
      const ids = await this.access.db.client.liveSession.findMany({
        where: {
          ...(cursor ? { id: { gt: cursor } } : {}),
          OR: [
            { status: 'LIVE', endAt: { lte: new Date() } },
            ...(this.providers.rtc.provider === 'OFF'
              ? []
              : [{ status: 'ENDED', courseId: { not: null }, replayLessonId: null }]),
          ],
        },
        orderBy: { id: 'asc' },
        take: 100,
        select: { id: true },
      });
      if (!ids.length) break;
      cursor = ids[ids.length - 1].id;
      inspected += ids.length;
      for (const { id } of ids) {
        const snapshot = await this.access.db.client.liveSession.findUnique({ where: { id } });
        const videos: {
          videoId: string;
          info: Awaited<ReturnType<Providers['vod']['getVideoInfo']>>;
        }[] = [];
        if (
          this.providers.rtc.provider !== 'OFF' &&
          snapshot?.status === 'ENDED' &&
          snapshot.courseId &&
          !snapshot.replayLessonId &&
          (await this.access.db.client.featureFlag.findUnique({ where: { key: 'live' } }))?.enabled
        ) {
          let videoIds: string[] = [];
          if (this.providers.rtc.provider === 'TRTC') videoIds = await this.recordings.ready(id);
          else {
            const recording = await this.providers.rtc.recording({
              sessionId: id,
              hostsOnly: true,
            });
            if (
              recording.status === 'READY' &&
              recording.videoId &&
              (recording.provider !== 'MOCK' || this.env.get('VOD_PROVIDER') === 'MOCK')
            )
              videoIds = [recording.videoId];
          }
          for (const videoId of videoIds)
            videos.push({ videoId, info: await this.media.vod.getVideoInfo(videoId) });
        }
        await this.access.db.client.$transaction(
          async (tx) => {
            await lockConfiguration(tx);
            if (!(await tx.featureFlag.findUnique({ where: { key: 'live' } }))?.enabled) return;
            let row = await tx.liveSession.findUnique({ where: { id } });
            if (!row) return;
            if (row.status === 'LIVE' && row.endAt <= new Date()) {
              row = await tx.liveSession.update({
                where: { id },
                data: { status: 'ENDED', endedAt: row.endAt, version: { increment: 1 } },
              });
              await tx.liveAttendance.updateMany({
                where: { sessionId: id },
                data: { micStatus: 'OFF', version: { increment: 1 } },
              });
            }
            if (row.status !== 'ENDED' || !row.courseId || row.replayLessonId) return;
            const course = await tx.course.findFirst({
              where: { id: row.courseId, deletedAt: null },
            });
            if (!course) return;
            if (
              !videos.length ||
              videos.some((v) => v.info.status !== 'READY') ||
              row.courseId !== snapshot?.courseId
            )
              return;
            const maxSort =
              (
                await tx.lesson.aggregate({
                  where: { courseId: row.courseId },
                  _max: { sort: true },
                })
              )._max.sort ?? 0;
            let firstLesson = '';
            for (const [index, { videoId, info }] of videos.entries()) {
              const lesson = await tx.lesson.create({
                data: {
                  id: ulid(),
                  courseId: row.courseId,
                  title: {
                    'zh-CN':
                      row.title +
                      ' · 回放' +
                      (videos.length > 1 ? ` ${index + 1}/${videos.length}` : ''),
                  },
                  sort: maxSort + index + 1,
                  kind: 'LIVE_REPLAY',
                  liveSessionId: id,
                  durationSec: info.durationSec,
                  video: {
                    provider: this.env.get('VOD_PROVIDER'),
                    videoId,
                    uploadStartedAt: new Date().toISOString(),
                    ...info,
                  },
                  tips: [],
                  mistakes: [],
                },
              });
              firstLesson ||= lesson.id;
            }
            await tx.liveSession.update({
              where: { id },
              data: {
                replayLessonId: firstLesson,
                replayVideoId: videos[0].videoId,
                status: 'REPLAY_READY',
                version: { increment: 1 },
              },
            });
          },
          { timeout: 30000, isolationLevel: 'ReadCommitted' },
        );
      }
    }
    return { inspected };
  }
  private async applyRtc(task: { sessionId: string; userId?: string }) {
    if (this.providers.rtc.provider !== 'TRTC') return;
    // Retry only idempotent room controls. Worker reads current permissions, not stale intent.
    try {
      if (task.userId) await this.syncParticipant(task.sessionId, task.userId);
      else await this.syncRoom(task.sessionId);
    } catch (error) {
      await this.jobs.kick('live.rtcSync', task);
      throw error;
    }
  }
  async syncParticipant(sessionId: string, userId: string, screen = false) {
    if (this.providers.rtc.provider !== 'TRTC') return;
    const mode = await this.access.db.client.$transaction(async (tx) => {
      const room = await tx.liveSession.findUnique({ where: { id: sessionId } });
      if (!room) return null;
      const a = await tx.liveAttendance.findUnique({
        where: { sessionId_userId: { sessionId, userId } },
      });
      if (
        !a ||
        a.leftAt ||
        a.micStatus === 'REMOVED' ||
        room.status !== 'LIVE' ||
        room.endAt <= new Date() ||
        !(await tx.featureFlag.findUnique({ where: { key: 'live' } }))?.enabled ||
        !(await tx.user.count({ where: { id: userId, status: 'ACTIVE' } }))
      )
        return 'REMOVE' as const;
      const p = { typ: 'user', id: userId } as Principal;
      try {
        await this.readable(tx, p, sessionId);
      } catch (error) {
        if (error instanceof BizException) return 'REMOVE' as const;
        throw error;
      }
      const staff = await this.staff(tx, p, room);
      if (screen && !staff) return 'REMOVE' as const;
      return staff || a.micStatus === 'ON' ? ('PUBLISH' as const) : ('LISTEN' as const);
    });
    if (mode) await this.providers.rtc.control({ sessionId, userId, mode });
    if (mode === 'PUBLISH') await this.syncRecording(sessionId);
  }
  private async syncRecording(sessionId: string) {
    const hosts = await this.access.db.client.$transaction(async (tx) => {
      const room = await tx.liveSession.findUnique({ where: { id: sessionId } });
      if (!room) return [];
      const allowed: string[] = [];
      for (const id of [room.hostUserId, ...(room.assistantIds as string[])])
        if (await this.staff(tx, { typ: 'user', id } as Principal, room)) allowed.push(id);
      return allowed;
    });
    await this.recordings.sync(sessionId, hosts);
  }
  async syncRoom(sessionId: string) {
    if (this.providers.rtc.provider !== 'TRTC') return;
    const room = await this.access.db.client.liveSession.findUnique({ where: { id: sessionId } });
    if (!room) return;
    const enabled = (await this.access.db.client.featureFlag.findUnique({ where: { key: 'live' } }))
      ?.enabled;
    if (!enabled || room.status !== 'LIVE' || room.endAt <= new Date()) {
      await this.providers.rtc.control({ sessionId, mode: 'END' });
      await this.syncRecording(sessionId);
      return;
    }
    const audience = await this.access.db.client.liveAttendance.findMany({
      where: {
        sessionId,
        OR: [{ leftAt: null }, { leftAt: { gte: new Date(Date.now() - 300000) } }],
      },
      select: { userId: true },
    });
    for (const person of audience) await this.syncParticipant(sessionId, person.userId);
    await this.syncRecording(sessionId);
  }
  async trtcCallback(raw: string, signature: string, appId: string) {
    if (this.providers.rtc.provider !== 'TRTC') throw new BizException('NOT_FOUND');
    const expected = createHmac('sha256', this.env.get('TRTC_CALLBACK_KEY')).update(raw).digest();
    const supplied = Buffer.from(signature, 'base64');
    if (
      Buffer.byteLength(raw) > 65536 ||
      appId !== this.env.get('TRTC_SDK_APP_ID') ||
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected)
    )
      throw new BizException('FORBIDDEN');
    let event: {
      EventType?: number;
      EventGroupId?: number;
      CallbackTs?: number;
      EventInfo?: RecordingEvent['EventInfo'];
    };
    try {
      event = JSON.parse(raw);
    } catch {
      throw new BizException('VALIDATION_FAILED');
    }
    if (
      !event ||
      typeof event.CallbackTs !== 'number' ||
      !Number.isFinite(event.CallbackTs) ||
      Math.abs(Date.now() - event.CallbackTs) > 300000
    )
      throw new BizException('FORBIDDEN');
    if (event.EventGroupId === 3 && [301, 310].includes(event.EventType ?? 0)) {
      await this.recordings.accept(event);
      return { code: 0 };
    }
    if (
      [1, 2].includes(event.EventGroupId ?? 0) &&
      [103, 105, 201, 203, 205].includes(event.EventType ?? 0)
    ) {
      const id = event.EventInfo?.RoomId,
        user = event.EventInfo?.UserId;
      if (
        typeof id !== 'string' ||
        !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(id) ||
        typeof user !== 'string' ||
        (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(user) && user !== recordingRobot(id))
      )
        throw new BizException('VALIDATION_FAILED');
      if (user === recordingRobot(id) && (await this.recordings.robotAllowed(id, user)))
        return { code: 0 };
      await this.jobs.kick('live.rtcSync', {
        sessionId: id,
        userId: user,
        screen: event.EventType === 205,
      });
    }
    return { code: 0 };
  }
}
