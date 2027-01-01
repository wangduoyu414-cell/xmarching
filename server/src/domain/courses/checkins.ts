import { ContentPresentation } from '../content/presentation';
import { TaggedCache } from '../../common/redis-tools';
import { Camps } from './camps';
import type { Lesson, LessonProgress } from '../../generated/prisma/client';
import { hasQuestions, lessonSeconds } from './lesson-interactions';
import { resolveText } from '../../common/i18n';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { CheckIn, LeaveRequest, Prisma, StampDef } from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { GraphAccess, GraphTx } from '../ecosystem/graph-access';
import { schoolRecord, schoolNotice } from '../ecosystem/school-access';
import { EcosystemPolicies } from '../ecosystem/policies';
import { EcosystemOperations } from '../ecosystem/operations';
import { analyticsEnabled, currentMemberWhere, recordActivity } from '../ecosystem/activity-facts';
import { PlanDecisionDto, PlanListQueryDto } from '../ecosystem/shared.dto';
import {
  CheckInDto,
  CheckInInputDto,
  LeaveRequestInputDto,
  StampDefinitionInputDto,
  StampDefinitionPatchDto,
} from '../ecosystem/learning.dto';
import {
  CheckInWallQueryDto,
  CheckInQueryDto,
  MyCheckInQueryDto,
  TeamAttendanceDto,
} from './checkins.dto';
import {
  attendanceDays,
  attendanceRate,
  beijingDay,
  checkInDate,
  dayNumber,
  dayString,
} from './checkin-rules';
import { curriculumAccess, lessonReady } from './curriculum-access';
import { liveDays, writeLiveDays } from './live-checkins';
import { Env } from '../../config/env';
const serverDuration = (lesson: Lesson | null) => {
  const value = lesson ? lessonSeconds(lesson) : null;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
};
const checkView = (r: CheckIn): CheckInDto => ({
  id: r.id,
  userId: r.userId,
  date: r.date,
  method: r.method,
  completion: r.completion,
  proof: r.proof,
  stampCodes: r.stampCodes as string[],
  ...(r.lessonId ? { lessonId: r.lessonId } : {}),
  ...(r.teamId ? { teamId: r.teamId } : {}),
  ...(r.sectionCode ? { sectionCode: r.sectionCode } : {}),
  ...(r.campId ? { campId: r.campId } : {}),
  ...(r.challengeId ? { challengeId: r.challengeId } : {}),
});
const leaveView = (r: LeaveRequest) => ({
  ...schoolRecord(r),
  userId: r.userId,
  teamId: r.teamId,
  from: r.fromDate,
  to: r.toDate,
  reason: r.reason,
  status: r.status,
  ...(r.approvedBy ? { approvedBy: r.approvedBy } : {}),
  ...(r.reviewReason ? { reviewReason: r.reviewReason } : {}),
});
const stampView = (r: StampDef) => ({
  ...schoolRecord(r),
  code: r.code,
  name: r.name,
  checkInDays: r.checkInDays,
  enabled: r.enabled,
  ...(r.artFileId ? { artFileId: r.artFileId } : {}),
});
@Injectable()
export class CheckIns implements OnModuleInit {
  constructor(
    private readonly access: GraphAccess,
    private readonly presentation: ContentPresentation,
    private readonly cache: TaggedCache,
    private readonly camps: Camps,
    private readonly policies: EcosystemPolicies,
    private readonly ops: EcosystemOperations,
    private readonly env: Env,
  ) {}
  onModuleInit() {
    this.ops.register('SYSTEM', 'LEAVE_REQUEST', {
      permission: 'ecosystem_learning:write',
      actions: ['DONE'],
      apply: async (tx, task, input, actor) => {
        if (!input.decision || input.decision === 'HIDE')
          throw new BizException('VALIDATION_FAILED');
        const row = await tx.leaveRequest.findUniqueOrThrow({ where: { id: task.refId } });
        await this.reviewTx(
          tx,
          { typ: 'admin', id: actor.adminId } as Principal,
          row.id,
          { version: row.version, decision: input.decision, reason: input.reason },
          actor,
          false,
        );
      },
    });
  }
  private run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.access.run(p, fn, 'ecosystem_learning', write, 'learning');
  }
  private async rules(tx: GraphTx, teamId?: string) {
    const policy = await this.policies.forScope(
      tx,
      'learning.attendance',
      teamId
        ? { scopeType: 'TEAM', scopeId: teamId }
        : { scopeType: 'PLATFORM', scopeId: 'PLATFORM' },
    );
    const values = Object.fromEntries(policy.value.fields!.map((v) => [v.key, v.value]));
    return {
      completionPercent: Number(values.completionPercent),
      makeupDays: Number(values.makeupDays),
      trainingDays: values.trainingDays,
    };
  }

  private async member(tx: GraphTx, userId: string, teamId: string, date = beijingDay()) {
    await this.access.team(tx, teamId);
    const at = new Date(date + 'T23:59:59.999+08:00');
    const member = await tx.teamMember.findFirst({
      where: {
        teamId,
        ...currentMemberWhere(userId, at),
        role: { in: ['MEMBER', 'SECTION_LEADER', 'LEADER'] },
      },
    });
    if (!member) throw new BizException('FORBIDDEN');
    return member;
  }
  async create(p: Principal, input: CheckInInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const videoId = input.practiceVideoId;
      if (videoId && (input.method !== 'MANUAL' || input.lessonId || input.challengeId))
        throw new BizException('VALIDATION_FAILED');
      const result = await this.createTx(tx, p.id, input);
      if (videoId) {
        const bound = await tx.file.updateMany({
          where: {
            id: videoId,
            ownerType: 'USER',
            ownerId: p.id,
            purpose: 'PRACTICE_VIDEO',
            status: 'READY',
            bucket: 'PRIVATE',
            OR: [{ checkInId: null }, { checkInId: result.id }],
          },
          data: { checkInId: result.id },
        });
        if (!bound.count) throw new BizException('FILE_NOT_READY');
        result.practiceVideoIds = [videoId];
      }
      await this.access.log(tx, p, actor, 'checkin.create', 'check_ins', result.id, null, {
        id: result.id,
        date: result.date,
      });
      return result;
    });
  }
  private async createTx(
    tx: GraphTx,
    userId: string,
    input: CheckInInputDto,
    trustedLesson:
      | {
          lesson: Lesson;
          progress: LessonProgress;
          policy: { completionPercent: number; makeupDays: number };
        }
      | undefined = undefined,
    trustedLive = false,
  ) {
    if (input.teamId && input.campId) throw new BizException('VALIDATION_FAILED');
    input = await this.camps.checkInScope(tx, userId, input);
    const rules = trustedLesson?.policy ?? (await this.rules(tx, input.teamId)),
      date = checkInDate(input.date ?? beijingDay(), rules.makeupDays);
    const member = input.teamId ? await this.member(tx, userId, input.teamId, date) : null;
    if (
      input.sectionCode &&
      (!input.campId || input.campId === 'SELF_STUDY') &&
      input.sectionCode !== member?.sectionCode
    )
      throw new BizException('FORBIDDEN');
    let completion = input.completion,
      proof = 'SELF_REPORTED';
    if (input.method === 'LIVE' && !trustedLive)
      throw new BizException('INVALID_STATE_TRANSITION', 422, {
        reason: 'LIVE_ATTENDANCE_REQUIRED',
      });
    if (trustedLive) {
      completion = 100;
      proof = 'LIVE_ATTENDANCE';
    }
    if (input.lessonId) {
      const lesson =
        trustedLesson?.lesson ??
        (await tx.lesson.findFirst({ where: { id: input.lessonId, deletedAt: null } }));
      const course =
        lesson &&
        (await tx.course.findFirst({
          where: {
            id: lesson.courseId,
            deletedAt: null,
            status: 'PUBLISHED',
            publishedAt: { lte: new Date() },
          },
        }));
      if (!lesson || !course || !(await lessonReady(tx, lesson, this.env.get('VOD_PROVIDER'))))
        throw new BizException('NOT_FOUND');
      const access = await curriculumAccess(tx, course, userId, lesson);
      if (access !== 'OK') throw new BizException('FORBIDDEN', 403, { reason: access });
      if (input.method === 'VIDEO' || trustedLesson) {
        const progress =
          trustedLesson?.progress ??
          (await tx.lessonProgress.findUnique({
            where: { userId_lessonId: { userId, lessonId: lesson.id } },
          }));
        if (!progress || beijingDay(progress.updatedAt) !== date)
          throw new BizException('INVALID_STATE_TRANSITION', 422, {
            reason: 'LESSON_PROGRESS_REQUIRED',
          });
        if (lesson.timelineId) {
          const published = await tx.lessonTimeline.findFirst({
            where: { id: lesson.timelineId, lessonId: lesson.id, status: 'PUBLISHED' },
            select: { version: true, cues: true },
          });
          if (
            !published ||
            (hasQuestions(published) &&
              (!progress.passedAt ||
                beijingDay(progress.passedAt) !== date ||
                progress.passedTimelineVersion !== published.version))
          )
            throw new BizException('INVALID_STATE_TRANSITION', 422, {
              reason: 'LESSON_COMPLETION_REQUIRED',
            });
        }
        const duration = serverDuration(lesson);
        if (!duration)
          throw new BizException('INVALID_STATE_TRANSITION', 422, {
            reason: 'SERVER_DURATION_REQUIRED',
          });
        completion = duration ? Math.min(100, (progress.positionSec / duration) * 100) : 0;
        proof = 'LESSON_PROGRESS';
      }
    } else if (input.method === 'VIDEO') throw new BizException('VALIDATION_FAILED');
    if (completion < rules.completionPercent)
      throw new BizException('INVALID_STATE_TRANSITION', 422, {
        reason: 'CHECKIN_THRESHOLD_NOT_MET',
        required: rules.completionPercent,
      });
    const scopeKey = input.challengeId
      ? 'CHALLENGE:' + input.challengeId
      : input.teamId
        ? 'TEAM:' + input.teamId
        : input.campId && input.campId !== 'SELF_STUDY'
          ? 'CAMP:' + input.campId
          : 'SELF:' + userId;
    const existing = await tx.checkIn.findUnique({
      where: { userId_date_scopeKey: { userId, date, scopeKey } },
    });
    if (existing) {
      if (trustedLesson || trustedLive || date !== beijingDay()) return checkView(existing);
      // Preserve the original attendance and stamp history when a learner practises again.
      return checkView(
        await tx.checkIn.update({
          where: { id: existing.id },
          data: {
            practicedAt: new Date(),
            practiceSectionCode: member?.sectionCode ?? input.sectionCode ?? null,
          },
        }),
      );
    }
    const row = await tx.checkIn.create({
      data: {
        id: ulid(),
        userId,
        date,
        scopeKey,
        teamId: input.teamId,
        sectionCode: member?.sectionCode ?? input.sectionCode,
        campId: input.teamId ? null : (input.campId ?? 'SELF_STUDY'),
        challengeId: input.challengeId,
        lessonId: input.lessonId,
        method: input.method,
        completion,
        proof,
        stampCodes: [],
      },
    });
    const days = await tx.checkIn.findMany({
      where: { userId },
      distinct: ['date'],
      select: { date: true },
    });
    const definitions = await tx.stampDef.findMany({
      where: { enabled: true, checkInDays: { lte: days.length } },
    });
    const awarded = await tx.stampAward.findMany({
      where: { userId },
      select: { stampCode: true },
    });
    const newCodes = definitions
      .filter((d) => !awarded.some((a) => a.stampCode === d.code))
      .map((d) => d.code);
    if (newCodes.length) {
      await tx.stampAward.createMany({
        data: newCodes.map((stampCode) => ({ userId, stampCode })),
        skipDuplicates: true,
      });
      await tx.checkIn.update({ where: { id: row.id }, data: { stampCodes: newCodes } });
    }
    if (await analyticsEnabled(tx))
      await recordActivity(tx, {
        type: 'checkin',
        userId,
        teamId: input.teamId,
        targetType: 'CHECK_IN',
        targetId: row.id,
        dedupeKey: row.id,
        context: { surface: 'LEARN' },
      });
    return checkView({ ...row, stampCodes: newCodes });
  }
  async onAssessment(
    tx: GraphTx,
    userId: string,
    lessonId: string,
    kind: string,
    completion: number,
  ) {
    const members = await tx.teamMember.findMany({
      where: {
        ...currentMemberWhere(userId),
        role: { in: ['MEMBER', 'SECTION_LEADER', 'LEADER'] },
      },
      select: { teamId: true },
    });
    const teams = await tx.team.findMany({
      where: { id: { in: members.map((m) => m.teamId) }, deletedAt: null, mergedIntoId: null },
      select: { id: true },
    });
    const scopes: (string | undefined)[] = teams.length ? teams.map((t) => t.id) : [undefined];
    const ids: string[] = [];
    for (const teamId of scopes) {
      if (completion < (await this.rules(tx, teamId)).completionPercent) continue;
      const check = await this.createTx(tx, userId, {
        lessonId,
        teamId,
        method: kind === 'POSE' ? 'FOLLOW_ALONG' : 'AUDIO',
        completion,
      });
      ids.push(check.id);
    }
    return ids;
  }
  async onLiveGroup(tx: GraphTx, userIds: string[], teamId: string | undefined, at: Date) {
    if (!(await tx.featureFlag.findUnique({ where: { key: 'learning' } }))?.enabled)
      return { individual: new Set<string>(), created: [] };
    const { days, individual } = await liveDays(tx, userIds, teamId, at);
    const date = beijingDay(at);
    for (const team of new Set(days.map((d) => d.teamId))) {
      const rules = await this.rules(tx, team);
      checkInDate(date, rules.makeupDays, date);
      if (rules.completionPercent > 100)
        throw new BizException('INVALID_STATE_TRANSITION', 422, {
          reason: 'CHECKIN_THRESHOLD_NOT_MET',
          required: rules.completionPercent,
        });
    }
    return { individual, created: await writeLiveDays(tx, days, date) };
  }
  async onLiveAttendance(tx: GraphTx, userId: string, scope: { teamId?: string; campId?: string }) {
    if (!(await tx.featureFlag.findUnique({ where: { key: 'learning' } }))?.enabled) return;
    // A scope manager can host without being a student member; award their personal day.
    const teamId =
      scope.teamId &&
      (await tx.teamMember.count({
        where: { ...currentMemberWhere(userId), teamId: scope.teamId },
      }))
        ? scope.teamId
        : undefined;
    const campId =
      scope.campId &&
      (await tx.campEnrollment.count({
        where: { campId: scope.campId, userId, status: 'ENROLLED' },
      }))
        ? scope.campId
        : undefined;
    return this.createTx(
      tx,
      userId,
      { teamId, campId, method: 'LIVE', completion: 100 },
      undefined,
      true,
    );
  }
  async onLessonCompleted(tx: GraphTx, lesson: Lesson, progress: LessonProgress) {
    const { userId, lessonId } = progress;
    if (lesson.id !== lessonId || !progress.completed)
      throw new BizException('INVALID_STATE_TRANSITION');
    if (!(await tx.featureFlag.findUnique({ where: { key: 'learning' } }))?.enabled) return;
    const members = await tx.teamMember.findMany({
      where: {
        ...currentMemberWhere(userId),
        role: { in: ['MEMBER', 'SECTION_LEADER', 'LEADER'] },
      },
      select: { teamId: true },
    });
    const teams = await tx.team.findMany({
      where: { id: { in: members.map((m) => m.teamId) }, deletedAt: null },
      select: { id: true },
    });
    const duration = serverDuration(lesson);
    const completion = duration ? Math.min(100, (progress.positionSec / duration) * 100) : 0;
    const scopes: { teamId?: string; policy: { completionPercent: number; makeupDays: number } }[] =
      [];
    for (const team of teams) {
      try {
        scopes.push({
          teamId: team.id,
          policy: await this.rules(tx, team.id),
        });
      } catch (error) {
        if (!(error instanceof BizException) || error.code !== 'NOT_FOUND') throw error;
      }
    }
    if (!scopes.length) scopes.push({ policy: await this.rules(tx) });
    for (const { teamId, policy } of scopes) {
      if (completion < policy.completionPercent) continue;
      await this.createTx(
        tx,
        userId,
        {
          lessonId,
          teamId,
          method:
            lesson.kind === 'VIDEO' || lesson.kind === 'LIVE_REPLAY' ? 'VIDEO' : 'FOLLOW_ALONG',
          completion,
        },
        { lesson, progress, policy },
      );
    }
  }
  async mine(p: Principal, q: MyCheckInQueryDto) {
    return this.run(p, false, async (tx) => {
      const videos: Prisma.FileWhereInput = {
        purpose: 'PRACTICE_VIDEO',
        ownerId: p.id,
        ownerType: 'USER',
        status: 'READY',
        bucket: 'PRIVATE',
      };
      const where = {
        userId: p.id,
        ...(q.date ? { date: checkInDate(q.date, 36500) } : {}),
        ...(q.practiceOnly ? { practiceVideos: { some: videos } } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.checkIn.findMany({
          where,
          include: {
            practiceVideos: { where: videos, orderBy: { id: 'desc' }, select: { id: true } },
          },
          orderBy: [{ date: 'desc' }, { id: 'desc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.checkIn.count({ where }),
      ]);
      return pageResult(
        rows.map((row) => ({
          ...checkView(row),
          ...(row.practiceVideos.length
            ? { practiceVideoIds: row.practiceVideos.map((v) => v.id) }
            : {}),
        })),
        total,
        q,
      );
    });
  }
  async stamps(p: Principal, lang = 'zh-CN') {
    return this.run(p, false, async (tx) => {
      const awards = await tx.stampAward.findMany({
        where: { userId: p.id },
        orderBy: { awardedAt: 'asc' },
      });
      const defs = await tx.stampDef.findMany({
        where: { code: { in: awards.map((a) => a.stampCode) } },
      });
      const locales = await tx.locale.findMany();
      return (
        await Promise.all(
          awards.map(async (a) => {
            const d = defs.find((d) => d.code === a.stampCode);
            return d
              ? [
                  {
                    code: d.code,
                    name: d.name,
                    art: await this.presentation.image(d.artFileId, lang, locales, tx),
                    awardedAt: a.awardedAt.toISOString(),
                  },
                ]
              : [];
          }),
        )
      ).flat();
    });
  }
  async wall(p: Principal, q: CheckInWallQueryDto) {
    return this.run(p, false, async (tx) => {
      const date = checkInDate(q.date ?? beijingDay(), 36500),
        teamId = q.scopeType === 'TEAM' ? q.scopeId : undefined;
      if (q.scopeType && !['TEAM', 'SELF', 'CAMP'].includes(q.scopeType))
        throw new BizException('VALIDATION_FAILED');
      if ((q.scopeType === 'TEAM' && !teamId) || (q.scopeType === 'CAMP' && !q.scopeId))
        throw new BizException('NOT_FOUND');
      if (q.scopeType === 'CAMP' && q.scopeId !== 'SELF_STUDY') {
        const campId = q.scopeId!;
        const teacher = await this.access.campAllowed(tx, p, campId);
        if (!teacher && !(await this.access.campMember(tx, p.id, campId)))
          throw new BizException('FORBIDDEN');
        const enrollments = await tx.campEnrollment.findMany({
          where: {
            campId,
            status: { in: ['ENROLLED', 'COMPLETED'] },
            joinedAt: { lte: new Date(date + 'T23:59:59.999+08:00') },
          },
        });
        const users = await tx.user.findMany({
          where: { id: { in: enrollments.map((e) => e.userId) }, status: 'ACTIVE' },
          select: { id: true },
        });
        const rows = await tx.checkIn.findMany({
          where: { campId, date, userId: { in: users.map((u) => u.id) } },
          orderBy: { createdAt: 'asc' },
        });
        const daily = [...new Map(rows.map((r) => [r.userId, r])).values()];
        return {
          date,
          scopeType: 'CAMP',
          scopeId: campId,
          expected: users.length,
          checkedIn: daily.length,
          leaveCount: 0,
          entries: rows.filter((r) => teacher || r.userId === p.id).map(checkView),
          points: daily.map((r) => ({ id: r.id })),
        };
      }
      if (!teamId) {
        const rows = await tx.checkIn.findMany({
          where: { userId: p.id, date, campId: 'SELF_STUDY' },
        });
        return {
          date,
          scopeType: 'CAMP',
          scopeId: 'SELF_STUDY',
          expected: 1,
          checkedIn: rows.length ? 1 : 0,
          leaveCount: 0,
          entries: rows.map(checkView),
          points: rows.slice(0, 1).map((r) => ({ id: r.id })),
        };
      }
      const teacher = await this.access.teamAllowed(tx, p, teamId);
      if (!teacher) await this.member(tx, p.id, teamId);
      const members = await this.roster(tx, teamId, q.sectionCode);
      const ids = members.map((m) => m.userId!);
      const [rows, leaves] = await Promise.all([
        tx.checkIn.findMany({
          where: { teamId, date, userId: { in: ids } },
          orderBy: { createdAt: 'asc' },
        }),
        tx.leaveRequest.findMany({
          where: {
            teamId,
            userId: { in: ids },
            status: 'APPROVED',
            fromDate: { lte: date },
            toDate: { gte: date },
          },
        }),
      ]);
      const daily = [...new Map(rows.map((r) => [r.userId, r])).values()];
      const visibility = await this.policies.rosterVisibility(
        tx,
        teamId,
        daily.map((r) => r.userId),
      );
      const names = new Map(members.map((m) => [m.userId, m.nickname]));
      const points = daily.map((r) => {
        const nickname = visibility.get(r.userId)?.showName ? names.get(r.userId) : undefined;
        return { id: r.id, ...(nickname ? { displayName: nickname } : {}) };
      });
      const checked = new Set(daily.map((r) => r.userId));
      return {
        date,
        scopeType: 'TEAM',
        scopeId: teamId,
        expected: ids.length,
        checkedIn: daily.length,
        leaveCount: new Set(leaves.filter((l) => !checked.has(l.userId)).map((l) => l.userId)).size,
        entries: rows.filter((r) => teacher || r.userId === p.id).map(checkView),
        points,
      };
    });
  }
  private async roster(tx: GraphTx, teamId: string, sectionCode?: string) {
    const rows = await tx.teamMember.findMany({
      where: {
        teamId,
        status: 'CONFIRMED',
        graduatedAt: null,
        role: { in: ['MEMBER', 'SECTION_LEADER', 'LEADER'] },
        userId: { not: null },
        ...(sectionCode ? { sectionCode } : {}),
        AND: [
          { OR: [{ fromYear: null }, { fromYear: { lte: Number(beijingDay().slice(0, 4)) } }] },
          { OR: [{ toYear: null }, { toYear: { gte: Number(beijingDay().slice(0, 4)) } }] },
        ],
      },
    });
    const users = await tx.user.findMany({
      where: { id: { in: rows.map((r) => r.userId!) }, status: 'ACTIVE' },
      select: { id: true, nickname: true },
    });
    const names = new Map(users.map((u) => [u.id, u.nickname]));
    return [
      ...new Map(
        rows
          .filter((r) => names.has(r.userId!))
          .map((r) => [r.userId, { ...r, nickname: names.get(r.userId!)! }]),
      ).values(),
    ];
  }
  async attendance(p: Principal, teamId: string, q: CheckInQueryDto): Promise<TeamAttendanceDto> {
    return this.run(p, false, async (tx) => {
      await this.access.team(tx, teamId);
      const teacher = await this.access.teamAllowed(tx, p, teamId);
      if (!teacher) await this.member(tx, p.id, teamId);
      const summary = await this.summary(tx, teamId, q);
      const visibility = await this.policies.rosterVisibility(
        tx,
        teamId,
        summary.members.map((m) => m.userId),
      );
      const ranking = summary.members.filter((m) => visibility.get(m.userId)?.ranked);
      ranking.sort(
        (a, b) => b.attendanceRate - a.attendanceRate || a.nickname.localeCompare(b.nickname),
      );
      return {
        ...summary,
        members: teacher ? summary.members : [],
        ranking: ranking.map((m, i) => ({
          name: m.nickname,
          rank: i + 1,
          attendanceRate: m.attendanceRate,
        })),
      };
    });
  }
  private async summary(tx: GraphTx, teamId: string, q: CheckInQueryDto) {
    const roster = await this.roster(tx, teamId, q.sectionCode);
    const day = checkInDate(q.date ?? beijingDay(), 36500),
      n = dayNumber(day),
      monday = n - ((new Date(n * 86400000).getUTCDay() + 6) % 7),
      weekStart = dayString(monday),
      weekEnd = dayString(monday + 6);
    const rules = await this.rules(tx, teamId);
    const dates = attendanceDays(day, rules.trainingDays);
    const [checks, leaves] = await Promise.all([
      tx.checkIn.findMany({ where: { teamId, date: { in: dates } } }),
      tx.leaveRequest.findMany({
        where: {
          teamId,
          status: 'APPROVED',
          fromDate: { lte: weekEnd },
          toDate: { gte: weekStart },
        },
      }),
    ]);
    const present = new Set(checks.map((c) => c.userId + ':' + c.date));
    const absences = new Map<string, LeaveRequest[]>();
    for (const item of leaves) {
      const rows = absences.get(item.userId) ?? [];
      rows.push(item);
      absences.set(item.userId, rows);
    }
    const members = roster.map((m) => {
      const ownDates = dates.filter((d) => d >= beijingDay(m.createdAt));
      const attended = ownDates.filter((d) => present.has(m.userId + ':' + d));
      const leave = ownDates.filter(
        (d) =>
          !attended.includes(d) &&
          absences.get(m.userId!)?.some((l) => l.fromDate <= d && l.toDate >= d),
      );
      return {
        userId: m.userId!,
        nickname: m.nickname ?? '',
        ...(m.sectionCode ? { sectionCode: m.sectionCode } : {}),
        expected: ownDates.length,
        checkedIn: attended.length,
        leaveCount: leave.length,
        ...attendanceRate(ownDates.length, attended.length, leave.length),
      };
    });
    const expected = members.reduce((n, m) => n + m.expected, 0),
      checkedIn = members.reduce((n, m) => n + m.checkedIn, 0),
      leaveCount = members.reduce((n, m) => n + m.leaveCount, 0);
    return {
      teamId,
      weekStart,
      weekEnd,
      trainingDates: dates,
      expected,
      checkedIn,
      leaveCount,
      ...attendanceRate(expected, checkedIn, leaveCount),
      members,
    };
  }
  async teamRanking(q: CheckInQueryDto, lang: string) {
    const tx = this.access.db.client;
    await this.access.feature(tx, 'learning');
    await this.access.feature(tx, 'graph');
    const date = checkInDate(q.date ?? beijingDay(), 36500);
    const cached = await this.cache.remember(
      'learning/team-rankings',
      { date },
      lang,
      ['teams', 'policies'],
      180,
      async () => {
        const teams = await tx.team.findMany({
          where: { status: 'PUBLISHED', deletedAt: null },
          select: { id: true, name: true },
        });
        const locales = await tx.locale.findMany({ where: { enabled: true } });
        const rows = [];
        for (const team of teams) {
          let summary;
          try {
            summary = await this.summary(tx, team.id, { ...q, date });
          } catch (error) {
            if (error instanceof BizException && error.code === 'NOT_FOUND') continue;
            throw error;
          }
          if (summary.required > 0)
            rows.push({
              teamId: team.id,
              name: resolveText(team.name, lang, locales).value,
              weekStart: summary.weekStart,
              weekEnd: summary.weekEnd,
              attendanceRate: summary.attendanceRate,
            });
        }
        rows.sort(
          (a, b) => b.attendanceRate - a.attendanceRate || a.teamId.localeCompare(b.teamId),
        );
        return rows;
      },
    );
    const visible = new Set(
      (
        await tx.team.findMany({
          where: { id: { in: cached.map((r) => r.teamId) }, status: 'PUBLISHED', deletedAt: null },
          select: { id: true },
        })
      ).map((r) => r.id),
    );
    const rows = cached.filter((r) => visible.has(r.teamId));
    return pageResult(
      rows
        .slice((q.page - 1) * q.pageSize, q.page * q.pageSize)
        .map((r, i) => ({ ...r, rank: (q.page - 1) * q.pageSize + i + 1 })),
      rows.length,
      q,
    );
  }

  async leave(p: Principal, input: LeaveRequestInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const from = dayNumber(input.from),
        to = dayNumber(input.to),
        rules = await this.rules(tx, input.teamId);
      if (
        to < from ||
        to - from > 365 ||
        from < dayNumber(beijingDay()) - rules.makeupDays ||
        !input.reason.trim()
      )
        throw new BizException('VALIDATION_FAILED');
      await this.member(tx, p.id, input.teamId);
      if (
        await tx.leaveRequest.count({
          where: {
            userId: p.id,
            teamId: input.teamId,
            status: { in: ['PENDING', 'APPROVED'] },
            fromDate: { lte: input.to },
            toDate: { gte: input.from },
          },
        })
      )
        throw new BizException('INVALID_STATE_TRANSITION', 422, { reason: 'LEAVE_OVERLAP' });
      const row = await tx.leaveRequest.create({
        data: {
          id: ulid(),
          userId: p.id,
          teamId: input.teamId,
          fromDate: input.from,
          toDate: input.to,
          reason: input.reason.trim(),
        },
      });
      await this.ops.enqueue(tx, {
        source: 'SYSTEM',
        refType: 'LEAVE_REQUEST',
        refId: row.id,
        title: '乐团请假待审核',
        priority: 1,
        ownerScopeType: 'TEAM',
        ownerScopeId: input.teamId,
      });
      await this.access.log(tx, p, actor, 'leave.create', 'leave_requests', row.id, null, {
        id: row.id,
        teamId: row.teamId,
      });
      return leaveView(row);
    });
  }
  async leaves(p: Principal, q: PlanListQueryDto, id?: string, lang = 'zh-CN') {
    return this.run(p, false, async (tx) => {
      if (p.typ === 'user' && q.scopeId) await this.access.manageTeam(tx, p, q.scopeId);
      const where: Prisma.LeaveRequestWhereInput = {
        ...(id ? { id } : {}),
        ...(q.status ? { status: q.status } : {}),
        ...(q.scopeId ? { teamId: q.scopeId } : {}),
        ...(p.typ === 'user' && !q.scopeId ? { userId: p.id } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.leaveRequest.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.leaveRequest.count({ where }),
      ]);
      if (id && !rows[0]) throw new BizException('NOT_FOUND');
      const [teams, users] = await Promise.all([
        tx.team.findMany({
          where: { id: { in: rows.map((r) => r.teamId) } },
          select: { id: true, name: true },
        }),
        tx.user.findMany({
          where: { id: { in: rows.map((r) => r.userId) } },
          select: { id: true, nickname: true },
        }),
      ]);
      const locales = await tx.locale.findMany();
      const names = new Map(teams.map((r) => [r.id, resolveText(r.name, lang, locales).value])),
        applicants = new Map(users.map((r) => [r.id, r.nickname]));
      const views = rows.map((r) => ({
        ...leaveView(r),
        teamName: names.get(r.teamId),
        userName: applicants.get(r.userId),
      }));
      return id ? views[0] : pageResult(views, total, q);
    });
  }
  async review(p: Principal, id: string, input: PlanDecisionDto, actor: AuditActor) {
    return this.run(p, true, (tx) => this.reviewTx(tx, p, id, input, actor));
  }
  private async reviewTx(
    tx: GraphTx,
    p: Principal,
    id: string,
    input: PlanDecisionDto,
    actor: AuditActor,
    close = true,
  ) {
    const old = await tx.leaveRequest.findUnique({ where: { id } });
    if (!old) throw new BizException('NOT_FOUND');
    await this.access.manageTeam(tx, p, old.teamId);
    if (p.typ === 'user' && p.id === old.userId) throw new BizException('FORBIDDEN');
    if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
    if (old.status !== 'PENDING') throw new BizException('INVALID_STATE_TRANSITION');
    if (input.decision === 'REJECT' && !input.reason?.trim())
      throw new BizException('VALIDATION_FAILED');
    const row = await tx.leaveRequest.update({
      where: { id },
      data: {
        status: input.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        approvedBy: p.id,
        reviewerType: p.typ,
        reviewReason: input.reason?.trim().slice(0, 500),
        version: { increment: 1 },
      },
    });
    await this.access.log(
      tx,
      p,
      actor,
      'leave.review',
      'leave_requests',
      id,
      { status: old.status, version: old.version },
      { status: row.status, version: row.version },
    );
    await schoolNotice(
      tx,
      row.userId,
      'leave_result',
      '请假审核结果',
      row.status === 'APPROVED'
        ? '你的请假已获批准，将从应出勤天数中扣除。'
        : '你的请假未通过，请在请假记录中查看原因。',
      '/learn/checkin',
    );
    if (close)
      await this.ops.completeFromDomain(
        tx,
        'SYSTEM',
        'LEAVE_REQUEST',
        id,
        { ...actor, adminId: p.typ === 'admin' ? p.id : null },
        '请假已审核',
      );
    return leaveView(row);
  }
  async definitions(p: Principal, q: PlanListQueryDto, id?: string) {
    return this.run(p, false, async (tx) => {
      const where = { ...(id ? { id } : {}), ...(q.q ? { name: { contains: q.q } } : {}) };
      const [rows, total] = await Promise.all([
        tx.stampDef.findMany({
          where,
          orderBy: [{ checkInDays: 'asc' }, { code: 'asc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.stampDef.count({ where }),
      ]);
      if (id) {
        if (!rows[0]) throw new BizException('NOT_FOUND');
        return stampView(rows[0]);
      }
      return pageResult(rows.map(stampView), total, q);
    });
  }
  async saveDefinition(
    p: Principal,
    input: StampDefinitionInputDto | StampDefinitionPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.run(p, true, async (tx) => {
      const old = id ? await tx.stampDef.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && old.version !== (input as StampDefinitionPatchDto).version)
        throw new BizException('VERSION_CONFLICT');
      const code = input.code ?? old?.code ?? '',
        name = input.name?.trim() ?? old?.name ?? '',
        days = input.checkInDays ?? old?.checkInDays ?? 0;
      if (
        !/^[A-Z][A-Z0-9_]{0,63}$/.test(code) ||
        !name ||
        days < 1 ||
        days > 36500 ||
        (old && old.code !== code)
      )
        throw new BizException('VALIDATION_FAILED');
      if (await tx.stampDef.count({ where: { code, ...(old ? { id: { not: old.id } } : {}) } }))
        throw new BizException('VALIDATION_FAILED');
      const art = input.artFileId !== undefined ? input.artFileId : old?.artFileId;
      if (
        art &&
        !(await tx.file.findFirst({
          where: {
            id: art,
            status: 'READY',
            ownerType: 'ADMIN',
            bucket: 'PUBLIC',
            mime: { startsWith: 'image/' },
          },
        }))
      )
        throw new BizException('NOT_FOUND', 404, { field: 'artFileId' });
      const data = {
        code,
        name,
        artFileId: art,
        checkInDays: days,
        enabled: input.enabled ?? old?.enabled ?? true,
      };
      const row = old
        ? await tx.stampDef.update({ where: { id }, data: { ...data, version: { increment: 1 } } })
        : await tx.stampDef.create({ data: { id: ulid(), ...data } });
      await this.access.log(
        tx,
        p,
        actor,
        old ? 'stamp.update' : 'stamp.create',
        'stamp_defs',
        row.id,
        old,
        row,
      );
      return stampView(row);
    });
  }
}
