import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { isDeepStrictEqual } from 'node:util';
import { AuditActor } from '../../common/audit';
import { decrypt, encrypt, sha256 } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import { resolveText } from '../../common/i18n';
import { pageResult, PaginationDto } from '../../common/pagination';
import { Env } from '../../config/env';
import { Homework, HomeworkSubmission, Prisma } from '../../generated/prisma/client';
import { Providers } from '../../infra/providers';
import { Jobs } from '../../jobs/jobs';
import { Principal } from '../auth/sessions';
import { analyticsEnabled, currentMemberWhere, recordActivity } from '../ecosystem/activity-facts';
import { GraphAccess, GraphTx } from '../ecosystem/graph-access';
import { activeRoles, EcosystemIdentity } from '../ecosystem/identity';
import { policyMinor } from '../ecosystem/policies';
import {
  HomeworkGradeInputDto,
  HomeworkInputDto,
  HomeworkPracticeTargetDto,
  HomeworkPatchDto,
  HomeworkSubmissionInputDto,
  HomeworkTimingDto,
} from '../ecosystem/learning.dto';
import { HomeworkRecordingAccess, homeworkLearners, userKey } from './homework-recording-access';
import { schoolNotice, schoolRecord } from '../ecosystem/school-access';
import { Files } from '../files/files';
import { curriculumAccess } from './curriculum-access';
import { lessonSeconds } from './lesson-interactions';
import {
  checkInEvidence,
  homeworkLesson,
  lessonSegments,
  matchesSegment,
  scopeCanStudy,
  targetAvailable,
  type TargetSnapshot,
} from './homework-lesson';
import {
  homeworkAlignment,
  homeworkAnchor,
  homeworkExpiry,
  homeworkFollowUp,
  homeworkOriginalTiming,
  homeworkTarget,
} from './homework-rules';
import { PlanAnchorDto, PlanVersionDto } from '../ecosystem/shared.dto';
import {
  HomeworkConfirmOfflineInputDto,
  HomeworkAudienceQueryDto,
  HomeworkQueryDto,
  HomeworkLessonQueryDto,
  HomeworkLessonOptionsDto,
  HomeworkReturnInputDto,
  HomeworkRecheckInputDto,
  HomeworkFollowUpInputDto,
  HomeworkReviewInputDto,
  HomeworkSubmissionQueryDto,
} from './homework.dto';

const sourceKey = (homeworkId: string, s: { fileId?: string | null; checkInId?: string | null }) =>
  sha256([homeworkId, s.fileId ?? '', s.checkInId ?? ''].join(':'));
const duration = (s: HomeworkSubmission) => (s.vodProvider === 'MOCK' ? null : s.durationSec);
const submissionLink = (h: Homework, s: HomeworkSubmission, commentId?: string | null) =>
  '/learn/homework/' +
  h.id +
  '?submissionId=' +
  s.id +
  (commentId ? '&commentId=' + commentId : '');
const submissionView = (
  s: HomeworkSubmission,
  userName?: string,
  homework?: Pick<Homework, 'scopeId' | 'scopeType' | 'title' | 'sectionCode'>,
  showReview = true,
) => ({
  id: s.id,
  homeworkId: s.homeworkId,
  attempt: s.attempt,
  ...(s.previousSubmissionId ? { previousSubmissionId: s.previousSubmissionId } : {}),
  ...(s.returnReason ? { returnReason: s.returnReason } : {}),
  userId: s.userId,
  userName,
  homeworkTitle: homework?.title,
  scopeId: homework?.scopeId,
  scopeType: homework?.scopeType,
  ...(homework?.sectionCode ? { sectionCode: homework.sectionCode } : {}),
  ...(showReview && s.primaryCommentId && s.attempt === 1
    ? { primaryCommentId: s.primaryCommentId }
    : {}),
  ...(showReview && s.originalTiming ? { originalTiming: s.originalTiming } : {}),
  ...(showReview && s.outcome ? { outcome: s.outcome } : {}),
  ...(showReview && s.followUp ? { followUp: s.followUp } : {}),
  ...(showReview && s.recheckedAt ? { recheckedAt: s.recheckedAt.toISOString() } : {}),
  ...(showReview && s.resolvedAt ? { resolvedAt: s.resolvedAt.toISOString() } : {}),
  ...(showReview && s.lessonPassedAt ? { lessonPassedAt: s.lessonPassedAt.toISOString() } : {}),
  ...(showReview && s.lessonTimelineVersion != null
    ? { lessonTimelineVersion: s.lessonTimelineVersion }
    : {}),
  version: s.version,
  status: s.status,
  mediaStatus: s.retainUntil <= new Date() ? 'EXPIRED' : s.mediaStatus,
  ...(s.fileId ? { fileId: s.fileId } : {}),
  ...(s.checkInId ? { checkInId: s.checkInId } : {}),
  ...(s.note ? { note: s.note } : {}),
  ...(s.grade != null ? { grade: s.grade } : {}),
  ...(s.feedback != null ? { feedback: s.feedback } : {}),
  retainUntil: s.retainUntil.toISOString(),
  submittedAt: s.submittedAt.toISOString(),
});

@Injectable()
export class HomeworkService implements OnApplicationBootstrap {
  constructor(
    private readonly access: GraphAccess,
    private readonly recording: HomeworkRecordingAccess,
    private readonly files: Files,
    private readonly providers: Providers,
    private readonly jobs: Jobs,
    private readonly identity: EcosystemIdentity,
    private readonly env: Env,
  ) {
    jobs.register('homework.maintenance', () => this.maintenance());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('homework.maintenance', 60000);
  }
  private run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.access.run(p, fn, 'ecosystem_learning', write, 'learning');
  }
  private async requireTeacher(
    tx: GraphTx,
    p: Principal,
    h: Pick<Homework, 'scopeType' | 'scopeId'>,
  ) {
    if (!(await this.recording.managed(tx, p, h))) throw new BizException('FORBIDDEN');
  }
  async requestOffline(p: Principal, id: string, input: PlanVersionDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const { h } = await this.recording.recordingTarget(tx, p.id, id, input.version, 'OFFLINE');
      await this.recording.chooseOffline(tx, h, p.id);
      await this.access.log(tx, p, actor, 'homework.request_offline', 'homework', id, null, {
        version: h.version,
      });
      return { ok: true };
    });
  }

  async confirmOffline(
    p: Principal,
    id: string,
    input: HomeworkConfirmOfflineInputDto,
    actor: AuditActor,
  ) {
    return this.run(p, true, async (tx) => {
      await tx.$queryRaw`SELECT id FROM homework WHERE id=${id} FOR UPDATE`;
      const h = await this.recording.row(tx, id);
      await this.requireTeacher(tx, p, h);
      if (h.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (p.id === input.userId) throw new BizException('FORBIDDEN');
      if (
        !h.requiresRecordingConsent ||
        !(await this.recording.member(tx, input.userId, h, true)) ||
        !(await tx.user.count({ where: { id: input.userId, status: 'ACTIVE' } }))
      )
        throw new BizException('NOT_FOUND');
      const demo = await this.recording.offlineDemo(tx, h.id, input.userId);
      if (!demo) throw new BizException('NOT_FOUND');
      if (demo.confirmedAt) throw new BizException('INVALID_STATE_TRANSITION');
      await tx.homeworkOfflineDemo.update({
        where: { homeworkId_userKey: { homeworkId: id, userKey: demo.userKey } },
        data: { confirmedAt: new Date() },
      });
      await schoolNotice(
        tx,
        input.userId,
        'homework_offline',
        '线下示范已核对',
        '本次线下示范已由老师核对，无需上传录音或视频。',
        '/learn/homework/' + id,
      );
      await this.access.log(tx, p, actor, 'homework.confirm_offline', 'homework', id, null, {
        version: h.version,
        userKey: demo.userKey,
      });
      return { ok: true };
    });
  }

  private async activeStudents(
    tx: GraphTx,
    h: Pick<Homework, 'scopeType' | 'scopeId' | 'sectionCode'>,
    history = false,
  ) {
    const members =
      h.scopeType === 'CAMP'
        ? await tx.campEnrollment.findMany({
            where: {
              campId: h.scopeId,
              status: history ? { in: ['ENROLLED', 'COMPLETED'] } : 'ENROLLED',
            },
            select: { userId: true },
          })
        : await tx.teamMember.findMany({
            where: {
              ...currentMemberWhere(''),
              ...(history ? {} : { role: { in: homeworkLearners } }),
              userId: { not: null },
              teamId: h.scopeId,
              ...(h.scopeType === 'SECTION' ? { sectionCode: h.sectionCode } : {}),
            },
            select: { userId: true },
          });
    return tx.user.findMany({
      where: { id: { in: members.flatMap((m) => (m.userId ? [m.userId] : [])) }, status: 'ACTIVE' },
      select: { id: true, nickname: true, isMinor: true, birthDate: true },
      orderBy: [{ nickname: 'asc' }, { id: 'asc' }],
    });
  }

  private async roster(tx: GraphTx, h: Homework, canView: boolean, offlineOnly: boolean) {
    const [students, submitted, expired, demos] = await Promise.all([
      this.activeStudents(tx, h),
      tx.homeworkSubmission.findMany({ where: { homeworkId: h.id }, select: { userId: true } }),
      tx.homeworkExpiredAttempt.findMany({
        where: { homeworkId: h.id },
        select: { userKey: true },
      }),
      h.requiresRecordingConsent
        ? tx.homeworkOfflineDemo.findMany({ where: { homeworkId: h.id } })
        : [],
    ]);
    const offline = new Map(demos.map((d) => [d.userKey, d]));
    const done = new Set([
      ...offline.keys(),
      ...expired.map((s) => s.userKey),
      ...submitted.map((s) => userKey(h.id, s.userId)),
    ]);
    const offlineStudents = students.flatMap((s) => {
      const demo = offline.get(userKey(h.id, s.id));
      return demo
        ? [
            {
              userId: s.id,
              userName: s.nickname,
              ...(demo.confirmedAt ? { confirmedAt: demo.confirmedAt.toISOString() } : {}),
            },
          ]
        : [];
    });
    return {
      ...(canView
        ? {
            missingStudents: students
              .filter((s) => !offlineOnly || (h.requiresRecordingConsent && policyMinor(s)))
              .filter((s) => !done.has(userKey(h.id, s.id)))
              .map((s) => ({ userId: s.id, userName: s.nickname })),
          }
        : {}),
      ...(h.requiresRecordingConsent ? { offlineStudents } : {}),
    };
  }

  private async pageData(tx: GraphTx, rows: Homework[], userId: string | undefined) {
    const teams = new Set<string>();
    const camps = new Set<string>();
    const lessons = new Set<string>();
    for (const h of rows) {
      if (h.scopeType === 'CAMP') camps.add(h.scopeId.toUpperCase());
      else teams.add(h.scopeId.toUpperCase());
      if (h.lessonId) lessons.add(h.lessonId.toUpperCase());
    }
    const ids = rows.map((h) => h.id);
    const [locales, teamRows, campRows, linked, submitted, expired] = await Promise.all([
      tx.locale.findMany(),
      teams.size
        ? tx.team.findMany({ where: { id: { in: [...teams] } }, select: { id: true, name: true } })
        : [],
      camps.size
        ? tx.camp.findMany({ where: { id: { in: [...camps] } }, select: { id: true, title: true } })
        : [],
      Promise.all([...lessons].map((id) => homeworkLesson(tx, id, this.env.get('VOD_PROVIDER')))),
      userId
        ? tx.homeworkSubmission.findMany({
            where: { homeworkId: { in: ids }, userId },
            orderBy: { attempt: 'asc' },
          })
        : [],
      userId
        ? tx.homeworkExpiredAttempt.findMany({
            where: {
              OR: ids.map((homeworkId) => ({ homeworkId, userKey: userKey(homeworkId, userId) })),
            },
            orderBy: { attempt: 'asc' },
          })
        : [],
    ]);
    if (campRows.length !== camps.size) throw new BizException('NOT_FOUND');
    return {
      locales,
      teams: new Map(teamRows.map((r) => [r.id.toUpperCase(), r])),
      camps: new Map(campRows.map((r) => [r.id.toUpperCase(), r])),
      lessons: new Map(linked.filter((r) => r !== null).map((r) => [r.lesson.id.toUpperCase(), r])),
      submitted: new Map(submitted.map((r) => [r.homeworkId, r])),
      expired: new Map(expired.map((r) => [r.homeworkId, r])),
    };
  }
  private async view(
    tx: GraphTx,
    h: Homework,
    userId?: string,
    lang = 'zh-CN',
    detail = false,
    loaded?: Awaited<ReturnType<HomeworkService['pageData']>>,
  ) {
    const data = loaded ?? (await this.pageData(tx, [h], userId));
    const team = h.scopeType === 'CAMP' ? null : data.teams.get(h.scopeId.toUpperCase());
    const camp = h.scopeType === 'CAMP' ? data.camps.get(h.scopeId.toUpperCase()) : null;
    const { locales } = data;
    const linked = h.lessonId ? data.lessons.get(h.lessonId.toUpperCase()) : null;
    const allowed =
      detail && linked && userId
        ? (await curriculumAccess(tx, linked.course, userId, linked.lesson)) === 'OK'
        : undefined;
    const s = data.submitted.get(h.id);
    const expired = data.expired.get(h.id);
    const latest = expired && (!s || expired.attempt > s.attempt) ? expired : (s ?? null);
    const evidence =
      detail && userId && h.kind === 'CHECKIN' && (!latest || latest.status === 'RETURNED')
        ? await checkInEvidence(tx, h, userId, latest, allowed ? linked?.lesson : undefined)
        : undefined;
    return {
      ...schoolRecord(h),
      requiresRecordingConsent: h.requiresRecordingConsent,
      ...(userId && h.requiresRecordingConsent
        ? { recordingConsent: (await this.recording.recordingChoice(tx, h, userId)).status }
        : {}),
      ...(evidence?.check ? { eligibleCheckIn: evidence.check } : {}),
      ...(h.practiceTarget
        ? {
            practiceTarget: homeworkTarget(
              h.practiceTarget as unknown as HomeworkPracticeTargetDto,
            ),
          }
        : {}),
      scopeType: h.scopeType,
      scopeId: h.scopeId,
      ...(h.sectionCode ? { sectionCode: h.sectionCode } : {}),
      ...(h.lessonId ? { lessonId: h.lessonId } : {}),
      title: h.title,
      instructions: h.instructions,
      kind: h.kind,
      dueAt: h.dueAt.toISOString(),
      createdBy: h.createdBy,
      status: h.status,
      ...(team ? { teamId: team.id, teamName: resolveText(team.name, lang, locales).value } : {}),
      lesson: linked
        ? {
            id: linked.lesson.id,
            title: resolveText(linked.lesson.title, lang, locales).value,
            courseSlug: linked.course.slug,
            accessAllowed: allowed,
            ...(evidence?.proof ? { passedAt: evidence.proof.lessonPassedAt.toISOString() } : {}),
            ...(allowed && h.practiceTarget
              ? {
                  targetAvailable: targetAvailable(
                    await lessonSegments(tx, linked.lesson),
                    h.practiceTarget as unknown as HomeworkPracticeTargetDto,
                    h.evidenceSince ?? h.createdAt,
                  ),
                }
              : {}),
          }
        : null,
      ...(camp ? { campId: camp.id, campTitle: camp.title } : {}),
      ...(latest
        ? {
            submissionStatus: latest.status,
            ...(latest === s && s && s.retainUntil > new Date()
              ? { submissionId: s.id }
              : { submissionExpired: true }),
          }
        : {}),
    };
  }
  private async where(
    tx: GraphTx,
    p: Principal,
    managed: boolean,
  ): Promise<Prisma.HomeworkWhereInput> {
    if (p.typ === 'admin') return {};
    if (managed) {
      const roles = await tx.scopeRole.findMany({
        where: {
          userId: p.id,
          ...activeRoles(),
          role: { in: ['TEAM_ADMIN', 'TEAM_COACH', 'SCHOOL_ADMIN', 'CAMP_HEAD'] },
        },
      });
      const teams = await tx.team.findMany({
        where: {
          deletedAt: null,
          OR: [
            { id: { in: roles.filter((r) => r.scopeType === 'TEAM').map((r) => r.scopeId) } },
            {
              schoolId: { in: roles.filter((r) => r.scopeType === 'SCHOOL').map((r) => r.scopeId) },
            },
          ],
        },
      });
      const ids: string[] = [];
      for (const t of teams) if (await this.access.teamAllowed(tx, p, t.id)) ids.push(t.id);
      const camps: string[] = [];
      for (const r of roles.filter((r) => r.scopeType === 'CAMP'))
        if (await this.access.campAllowed(tx, p, r.scopeId)) camps.push(r.scopeId);
      return {
        OR: [
          { scopeType: { in: ['TEAM', 'SECTION'] }, scopeId: { in: ids } },
          { scopeType: 'CAMP', scopeId: { in: camps } },
        ],
      };
    }
    const members = await tx.teamMember.findMany({
      where: { ...currentMemberWhere(p.id), role: { in: homeworkLearners } },
    });
    const scopes: Prisma.HomeworkWhereInput[] = [];
    for (const m of members) {
      const h = { scopeType: 'TEAM', scopeId: m.teamId } as Homework;
      try {
        if (!(await this.recording.member(tx, p.id, h))) continue;
      } catch (e) {
        if (e instanceof BizException && e.code === 'NOT_FOUND') continue;
        throw e;
      }
      scopes.push({ scopeType: 'TEAM', scopeId: m.teamId });
      if (m.sectionCode)
        scopes.push({ scopeType: 'SECTION', scopeId: m.teamId, sectionCode: m.sectionCode });
    }
    const enrollments = await tx.campEnrollment.findMany({
      where: { userId: p.id, status: { in: ['ENROLLED', 'COMPLETED'] } },
    });
    for (const e of enrollments)
      if (await this.access.campMember(tx, p.id, e.campId))
        scopes.push({ scopeType: 'CAMP', scopeId: e.campId });
    return { OR: scopes };
  }
  async list(p: Principal, q: HomeworkQueryDto, managed = false, lang = 'zh-CN') {
    return this.run(p, false, async (tx) => {
      if (q.teamId && q.campId) throw new BizException('VALIDATION_FAILED');
      const where: Prisma.HomeworkWhereInput = {
        AND: [await this.where(tx, p, managed)],
        ...(q.lessonId ? { lessonId: q.lessonId } : {}),
        status: q.status,
        ...(q.teamId ? { scopeType: { in: ['TEAM', 'SECTION'] }, scopeId: q.teamId } : {}),
        ...(q.campId ? { scopeType: 'CAMP', scopeId: q.campId } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.homework.findMany({
          where,
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
          orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
        }),
        tx.homework.count({ where }),
      ]);
      if (!rows.length) return pageResult([], total, q);
      const userId = !managed && p.typ === 'user' ? p.id : undefined;
      const data = await this.pageData(tx, rows, userId);
      return pageResult(
        await Promise.all(rows.map((h) => this.view(tx, h, userId, lang, false, data))),
        total,
        q,
      );
    });
  }
  async get(p: Principal, id: string, lang = 'zh-CN') {
    return this.run(p, false, async (tx) => {
      const h = await this.recording.row(tx, id);
      const manages = await this.recording.managed(tx, p, h);
      if (!manages && !(p.typ === 'user' && (await this.recording.member(tx, p.id, h, true))))
        throw new BizException('NOT_FOUND');
      const images = await tx.file.findMany({
        where: { homeworkId: h.id, purpose: 'HOMEWORK_IMAGE', bucket: 'PRIVATE', status: 'READY' },
        orderBy: { id: 'asc' },
        select: { objectKey: true },
      });
      const imageUrls = await Promise.all(
        images.map(({ objectKey }) => this.providers.storage.signGetUrl('PRIVATE', objectKey, 300)),
      );
      const rules = await this.recording.rules(tx, h);
      const canView =
        p.typ === 'admin' ||
        (manages && (h.kind === 'CHECKIN' || (rules.enabled && rules.viewers !== 'PRIVATE')));
      return {
        ...(await this.view(tx, h, p.typ === 'user' ? p.id : undefined, lang, true)),
        ...(imageUrls.length ? { imageUrls } : {}),
        retentionDays: rules.retentionDays,
        viewers: rules.viewers,
        mediaEnabled: rules.enabled,
        ...(canView || (manages && h.requiresRecordingConsent)
          ? await this.roster(tx, h, canView, h.kind !== 'CHECKIN' && !rules.enabled)
          : {}),
      };
    });
  }
  private async options(
    tx: GraphTx,
    p: Principal,
    input: HomeworkLessonQueryDto,
  ): Promise<HomeworkLessonOptionsDto & { snapshot?: TargetSnapshot }> {
    const linked = await homeworkLesson(tx, input.lessonId, this.env.get('VOD_PROVIDER'));
    if (!linked) return { state: 'UNAVAILABLE', segments: [] };
    const { course, lesson } = linked;
    if (input.kind === 'CHECKIN' && !(Number(lessonSeconds(lesson)) > 0))
      return { state: 'UNAVAILABLE', segments: [] };
    if (p.typ === 'user' && (await curriculumAccess(tx, course, p.id, lesson)) !== 'OK')
      return { state: 'LOCKED', segments: [] };
    const students = await this.activeStudents(tx, {
      ...input,
      sectionCode: input.sectionCode ?? null,
    });
    if (!students.length) return { state: 'EMPTY_SCOPE', segments: [] };
    if (
      !(await scopeCanStudy(
        tx,
        course,
        lesson,
        input,
        students.map((s) => s.id),
      ))
    )
      return { state: 'SCOPE_LOCKED', segments: [] };
    return { state: 'OK', ...(await lessonSegments(tx, lesson)) };
  }

  private async audienceSnapshot(tx: GraphTx, query: HomeworkAudienceQueryDto) {
    this.validateSection(query);
    const { scopeType, scopeId, sectionCode = null } = query;
    const members = await this.activeStudents(tx, { scopeType, scopeId, sectionCode });
    const ids = members.map(({ id }) => id).sort();
    return {
      count: ids.length,
      revision: sha256(JSON.stringify([scopeType, scopeId, sectionCode, ids])),
    };
  }

  private async requireOpenCamp(tx: GraphTx, scopeId: string) {
    const camp = await this.access.camp(tx, scopeId);
    if (camp.status !== 'OPEN' || camp.endAt <= new Date())
      throw new BizException('VALIDATION_FAILED', 400, { field: 'scopeId', reason: 'CAMP_CLOSED' });
    return camp;
  }

  async audience(p: Principal, query: HomeworkAudienceQueryDto) {
    return this.run(p, p.typ === 'admin', async (tx) => {
      await this.requireTeacher(tx, p, query);
      if (query.scopeType === 'CAMP') await this.requireOpenCamp(tx, query.scopeId);
      return this.audienceSnapshot(tx, query);
    });
  }

  async lessonOptions(p: Principal, query: HomeworkLessonQueryDto) {
    return this.run(p, false, async (tx) => {
      await this.requireTeacher(tx, p, query);
      this.validateSection(query);
      const { state, segments } = await this.options(tx, p, query);
      return { state, segments };
    });
  }

  private validateSection(input: Pick<HomeworkInputDto, 'scopeType' | 'sectionCode'>) {
    if (
      input.scopeType === 'SECTION' ? !input.sectionCode?.trim() : input.sectionCode !== undefined
    )
      throw new BizException('VALIDATION_FAILED', 400, { field: 'sectionCode' });
  }

  private async validate(
    tx: GraphTx,
    p: Principal,
    input: HomeworkInputDto,
    requireFuture = true,
    checkTarget = true,
    requireAudience = false,
  ) {
    if (
      (input.kind === 'CHECKIN' && input.requiresRecordingConsent) ||
      !input.title.trim() ||
      !input.instructions.trim() ||
      (requireFuture && new Date(input.dueAt) <= new Date())
    )
      throw new BizException('VALIDATION_FAILED');
    this.validateSection(input);
    if (!checkTarget) return;
    if (input.scopeType === 'CAMP') {
      const camp = await this.requireOpenCamp(tx, input.scopeId);
      const deadline = new Date(input.dueAt);
      if (deadline > camp.endAt || (input.kind === 'CHECKIN' && deadline <= camp.startAt))
        throw new BizException('VALIDATION_FAILED', 400, { field: 'dueAt', reason: 'CAMP_WINDOW' });
    }
    const snapshot = await this.validateTarget(tx, p, input);
    const rules = await this.recording.rules(tx, input);
    const offlineOnly = input.kind !== 'CHECKIN' && !rules.enabled;
    if (
      offlineOnly ||
      (input.lessonId == null && (input.scopeType === 'SECTION' || requireAudience))
    ) {
      const students = await this.activeStudents(tx, {
        ...input,
        sectionCode: input.sectionCode ?? null,
      });
      if (!students.length)
        throw new BizException('VALIDATION_FAILED', 400, {
          field: input.scopeType === 'SECTION' ? 'sectionCode' : 'scopeId',
          reason: 'EMPTY_SCOPE',
        });
      if (
        offlineOnly &&
        (!input.requiresRecordingConsent || !students.every((s) => policyMinor(s)))
      )
        throw new BizException('VALIDATION_FAILED', 400, {
          field: 'kind',
          reason: 'RECORDING_DISABLED',
        });
    }
    return snapshot;
  }
  private async validateTarget(tx: GraphTx, p: Principal, input: HomeworkInputDto) {
    if (input.lessonId == null) return;
    const options = await this.options(tx, p, { ...input, lessonId: input.lessonId });
    if (options.state === 'UNAVAILABLE') throw new BizException('NOT_FOUND');
    if (options.state !== 'OK')
      throw new BizException('VALIDATION_FAILED', 400, {
        field:
          options.state === 'EMPTY_SCOPE' && input.scopeType === 'SECTION'
            ? 'sectionCode'
            : 'lessonId',
        reason: options.state,
      });
    const target = homeworkTarget(input.practiceTarget);
    if (target && !matchesSegment(options.segments, target))
      throw new BizException('VALIDATION_FAILED', 400, { field: 'practiceTarget' });
    return options.snapshot;
  }
  async create(p: Principal, input: HomeworkInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      await this.requireTeacher(tx, p, input);
      const { imageFileIds, audienceRevision, ...assignment } = input;
      const images = imageFileIds?.length
        ? ({
            id: { in: imageFileIds },
            ownerType: 'USER',
            ownerId: p.id,
            homeworkId: null,
            purpose: 'HOMEWORK_IMAGE',
            bucket: 'PRIVATE',
            status: 'READY',
          } satisfies Prisma.FileWhereInput)
        : undefined;
      if (images) {
        if (p.typ !== 'user') throw new BizException('FORBIDDEN');
        if ((await tx.file.count({ where: images })) !== images.id.in.length)
          throw new BizException('FILE_NOT_READY');
      }
      if (audienceRevision !== undefined) {
        const audience = await this.audienceSnapshot(tx, input);
        if (audience.revision !== audienceRevision)
          throw new BizException('VERSION_CONFLICT', 409, { reason: 'AUDIENCE_CHANGED' });
        if (!audience.count)
          throw new BizException('VALIDATION_FAILED', 400, {
            field: input.scopeType === 'SECTION' ? 'sectionCode' : 'scopeId',
            reason: 'EMPTY_SCOPE',
          });
      }
      const snapshot = await this.validate(
        tx,
        p,
        input,
        true,
        true,
        audienceRevision === undefined,
      );
      const target = homeworkTarget(input.practiceTarget);
      const h = await tx.homework.create({
        data: {
          ...assignment,
          lessonId: input.lessonId?.toUpperCase(),
          requiresRecordingConsent: input.requiresRecordingConsent ?? false,
          practiceTarget: target ? { ...target, ...snapshot } : undefined,
          title: input.title.trim(),
          instructions: input.instructions.trim(),
          id: ulid(),
          dueAt: new Date(input.dueAt),
          createdBy: p.id,
          creatorType: p.typ,
        },
      });
      if (images) {
        const attached = await tx.file.updateMany({ where: images, data: { homeworkId: h.id } });
        if (attached.count !== images.id.in.length) throw new BizException('FILE_NOT_READY');
      }
      await this.access.log(tx, p, actor, 'homework.create', 'homework', h.id, null, {
        id: h.id,
        scopeType: h.scopeType,
        scopeId: h.scopeId,
      });
      return this.view(tx, h);
    });
  }
  async update(p: Principal, id: string, input: HomeworkPatchDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      await tx.$queryRaw`SELECT id FROM homework WHERE id=${id} FOR UPDATE`;
      const old = await this.recording.row(tx, id);
      await this.requireTeacher(tx, p, old);
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (Object.values(input).some((field) => field === null))
        throw new BizException('VALIDATION_FAILED');
      const merged = {
        ...old,
        ...input,
        sectionCode:
          input.sectionCode === undefined ? (old.sectionCode ?? undefined) : input.sectionCode,
        lessonId: (input.lessonId ?? old.lessonId)?.toUpperCase(),
        dueAt: input.dueAt ?? old.dueAt.toISOString(),
      } as HomeworkInputDto;
      await this.requireTeacher(tx, p, merged);
      const reopening = input.status === 'OPEN' && old.status !== 'OPEN';
      const audienceChanged = (['scopeType', 'scopeId', 'sectionCode'] as const).some(
        (key) => input[key] !== undefined && input[key] !== old[key],
      );
      if (input.audienceRevision !== undefined) {
        const current = await this.audienceSnapshot(tx, merged);
        if (current.revision !== input.audienceRevision)
          throw new BizException('VERSION_CONFLICT', 409, { reason: 'AUDIENCE_CHANGED' });
      }
      const snapshot = await this.validate(
        tx,
        p,
        merged,
        input.dueAt !== undefined || reopening,
        // Unavailable content must not prevent closing an existing assignment.
        (input.status ?? old.status) === 'OPEN' ||
          (['scopeType', 'scopeId', 'sectionCode', 'lessonId', 'practiceTarget'] as const).some(
            (field) => input[field] !== undefined && !isDeepStrictEqual(input[field], old[field]),
          ),
        reopening || audienceChanged,
      );
      // This field cannot be switched off after assignment to bypass the family decision.
      if (
        input.requiresRecordingConsent !== undefined &&
        input.requiresRecordingConsent !== old.requiresRecordingConsent
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      const targetChanged =
        input.practiceTarget !== undefined ||
        (input.lessonId !== undefined && merged.lessonId !== old.lessonId?.toUpperCase());
      const target = homeworkTarget(merged.practiceTarget);
      const practiceTarget = target ? { ...target, ...snapshot } : undefined;
      const changedRequirement =
        audienceChanged ||
        merged.kind !== old.kind ||
        merged.lessonId !== old.lessonId?.toUpperCase() ||
        (targetChanged && !isDeepStrictEqual(practiceTarget ?? null, old.practiceTarget));
      if (
        changedRequirement &&
        ((await tx.homeworkSubmission.count({ where: { homeworkId: id } })) ||
          (await tx.homeworkExpiredAttempt.count({ where: { homeworkId: id } })) ||
          (old.requiresRecordingConsent &&
            (await tx.homeworkOfflineDemo.count({ where: { homeworkId: id } }))))
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      if (old.requiresRecordingConsent)
        await this.recording.invalidateRecordingRequests(tx, old.id);
      if (changedRequirement && old.kind !== 'CHECKIN') {
        // Invalidate both in-flight and completed uploads before the new audience can submit.
        await tx.file.updateMany({
          where: {
            homeworkId: id,
            purpose: 'HOMEWORK_MEDIA',
            status: { in: ['PENDING', 'READY'] },
          },
          data: { homeworkId: null },
        });
      }
      const deadlineChanged = new Date(merged.dueAt).getTime() !== old.dueAt.getTime();
      if (deadlineChanged)
        await tx.notification.updateMany({
          where: {
            key: 'homework_deadline',
            link: '/learn/homework/' + id,
            data: { equals: Prisma.AnyNull },
          },
          data: { data: { dueAt: old.dueAt.toISOString() } },
        });
      const { version: _version, audienceRevision: _audienceRevision, ...patch } = input;
      const h = await tx.homework.update({
        where: { id },
        data: {
          ...patch,
          lessonId: merged.lessonId,
          practiceTarget: !targetChanged ? undefined : (practiceTarget ?? Prisma.DbNull),
          ...(input.dueAt ? { dueAt: new Date(input.dueAt) } : {}),
          ...(changedRequirement ? { evidenceSince: new Date() } : {}),
          ...(audienceChanged || deadlineChanged ? { remindedAt: null } : {}),
          version: { increment: 1 },
        },
      });
      await this.access.log(
        tx,
        p,
        actor,
        'homework.update',
        'homework',
        id,
        { version: old.version },
        { version: h.version, status: h.status },
      );
      return this.view(tx, h);
    });
  }
  async submit(
    p: Principal,
    requestedId: string,
    input: HomeworkSubmissionInputDto,
    actor: AuditActor,
  ) {
    return this.run(p, true, async (tx) => {
      const h = await this.recording.submissionAccess(tx, p, requestedId);
      // Database lookups can match case variants. Attempt hashes and bindings need the stored ID.
      const id = h.id;
      const linkedCheckIn = h.kind === 'CHECKIN' && !!h.lessonId;
      const prior = await tx.homeworkSubmission.findFirst({
        where: { homeworkId: id, userId: p.id },
        orderBy: { attempt: 'desc' },
      });
      const expired =
        !prior || prior.attempt === 1 ? await this.recording.expiredAttempt(tx, id, p.id) : null;
      if (expired && (!prior || expired.attempt > prior.attempt)) {
        if (expired.status !== 'RETURNED' || expired.attempt !== 1)
          throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'ALREADY_SUBMITTED' });
      }
      const sameSource =
        prior &&
        (prior.fileId ?? undefined) === input.fileId &&
        (prior.checkInId ?? undefined) === input.checkInId;
      const returnedSource =
        (expired?.status === 'RETURNED' && expired.sourceKey === sourceKey(id, input)) ||
        (prior?.status === 'RETURNED' && sameSource);
      if (h.kind !== 'CHECKIN' && returnedSource)
        throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'SAME_AS_RETURNED' });
      const replay =
        prior &&
        prior.status !== 'RETURNED' &&
        sameSource &&
        !prior.recordingRevokedAt &&
        prior.retainUntil > new Date() &&
        (prior.note ?? '') === (input.note?.trim() ?? '');
      if (prior) {
        if (!replay && (prior.status !== 'RETURNED' || prior.attempt >= 2))
          throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'ALREADY_SUBMITTED' });
      }
      // Check-ins keep the configured retention period without requiring recording permission.
      const rules = await this.recording.rules(tx, h);
      const recordingConsentId =
        h.kind === 'CHECKIN' ? null : await this.recording.requireRecording(tx, h, p.id, rules);
      if (prior && replay) return submissionView(prior, undefined, h);
      let proof: Awaited<ReturnType<typeof checkInEvidence>>['proof'];
      if (h.kind === 'CHECKIN') {
        if (input.fileId || !input.checkInId) throw new BizException('VALIDATION_FAILED');
        const linked = h.lessonId
          ? await homeworkLesson(tx, h.lessonId, this.env.get('VOD_PROVIDER'))
          : null;
        if (
          h.lessonId &&
          (!linked || (await curriculumAccess(tx, linked.course, p.id, linked.lesson)) !== 'OK')
        )
          throw new BizException('FORBIDDEN');
        const result = await checkInEvidence(
          tx,
          h,
          p.id,
          prior ?? expired,
          linked?.lesson,
          input.checkInId,
        );
        proof = result.proof;
        if (linkedCheckIn && !proof)
          throw new BizException('INVALID_STATE_TRANSITION', 422, {
            reason: 'LESSON_COMPLETION_REQUIRED',
          });
        if (!result.check || result.check.id !== input.checkInId) {
          if (returnedSource)
            throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'SAME_AS_RETURNED' });
          throw new BizException('NOT_FOUND');
        }
      } else {
        if (!input.fileId || input.checkInId) throw new BizException('VALIDATION_FAILED');
        await tx.$queryRaw`SELECT id FROM files WHERE id=${input.fileId} FOR UPDATE`;
        const file = await this.files.reference(tx, p, input.fileId, ['HOMEWORK_MEDIA']);
        if (file.id !== input.fileId || file.homeworkId !== h.id)
          throw new BizException('FILE_NOT_READY');
        if (
          file.bucket !== 'PRIVATE' ||
          !file.mime.startsWith(h.kind === 'VIDEO' ? 'video/' : 'audio/')
        )
          throw new BizException('FILE_TYPE_NOT_ALLOWED');
        if (await tx.homeworkSubmission.count({ where: { fileId: file.id } }))
          throw new BizException('INVALID_STATE_TRANSITION');
      }
      const now = new Date();
      const s = await tx.homeworkSubmission.create({
        data: {
          id: ulid(),
          homeworkId: id,
          userId: p.id,
          recordingViewers: recordingConsentId ? rules.viewers : null,
          recordingConsentId,
          attempt: (prior?.attempt ?? expired?.attempt ?? 0) + 1,
          previousSubmissionId: prior?.id ?? expired?.submissionId,
          ...(prior && !prior.recordingRevokedAt && prior.retainUntil > now
            ? {
                primaryCommentId: prior.primaryCommentId,
                priorRequirement: prior.returnReason,
              }
            : {}),
          fileId: input.fileId,
          checkInId: input.checkInId,
          ...proof,
          note: input.note?.trim(),
          retainUntil: homeworkExpiry(now, rules.retentionDays),
          submittedAt: now,
          mediaStatus: h.kind === 'VIDEO' ? 'PENDING' : input.fileId ? 'READY' : 'NONE',
          vodProvider: h.kind === 'VIDEO' ? this.env.get('VOD_PROVIDER') : null,
        },
      });
      if (await analyticsEnabled(tx))
        await recordActivity(tx, {
          type: 'homework_submitted',
          userId: p.id,
          targetType: 'HOMEWORK',
          targetId: id,
          teamId: h.scopeType === 'CAMP' ? undefined : h.scopeId,
          dedupeKey: 'homework:' + s.id,
        });
      await this.access.log(tx, p, actor, 'homework.submit', 'homework_submissions', s.id, null, {
        homeworkId: id,
      });
      return submissionView(s, undefined, h);
    });
  }
  async submission(tx: GraphTx, p: Principal, id: string, teacher = false) {
    await tx.$queryRaw`SELECT id FROM homework_submissions WHERE id=${id} FOR UPDATE`;
    const s = await tx.homeworkSubmission.findUnique({ where: { id } });
    if (!s || s.recordingRevokedAt || s.retainUntil <= new Date())
      throw new BizException('NOT_FOUND');
    const h = await this.recording.row(tx, s.homeworkId);
    const owns = p.typ === 'user' && s.userId === p.id;
    const manages = await this.recording.managed(tx, p, h);
    if (
      p.typ === 'user' &&
      !owns &&
      (!(await this.recording.member(tx, s.userId, h)) ||
        !(await tx.user.count({ where: { id: s.userId, status: 'ACTIVE' } })))
    )
      throw new BizException('NOT_FOUND');
    const rules = h.kind === 'CHECKIN' ? null : await this.recording.rules(tx, h);
    if (p.typ !== 'admin' && !owns && rules && (rules.viewers === 'PRIVATE' || !rules.enabled))
      throw new BizException('NOT_FOUND');
    if (
      teacher
        ? !manages
        : !(
            owns ||
            manages ||
            (p.typ === 'user' &&
              rules?.viewers === 'TEAM' &&
              (s.recordingViewers === null || s.recordingViewers === 'TEAM') &&
              (await this.recording.member(tx, p.id, h)))
          )
    )
      throw new BizException('NOT_FOUND');
    if (teacher && owns) throw new BizException('FORBIDDEN');
    return { s, h, owns, manages };
  }
  async getSubmission(p: Principal, id: string) {
    return this.run(p, false, async (tx) => {
      const { s, h, owns, manages } = await this.submission(tx, p, id);
      const named = p.typ === 'admin' || owns || manages;
      return {
        ...submissionView(
          s,
          named ? (await tx.user.findUnique({ where: { id: s.userId } }))?.nickname : '学员',
          h,
          named,
        ),
        ...(p.typ === 'user' ? { canReview: manages && !owns } : {}),
      };
    });
  }
  async submissions(p: Principal, q: HomeworkSubmissionQueryDto) {
    return this.run(p, false, async (tx) => {
      if (q.campId && (q.teamId || q.sectionCode)) throw new BizException('VALIDATION_FAILED');
      const homework = await tx.homework.findMany({
        where: {
          AND: [await this.where(tx, p, true)],
          id: q.homeworkId,
          ...(q.teamId ? { scopeType: { in: ['TEAM', 'SECTION'] }, scopeId: q.teamId } : {}),
          ...(q.campId ? { scopeType: 'CAMP', scopeId: q.campId } : {}),
          ...(q.sectionCode ? { scopeType: 'SECTION', sectionCode: q.sectionCode } : {}),
        },
        select: {
          id: true,
          kind: true,
          scopeType: true,
          scopeId: true,
          sectionCode: true,
          title: true,
        },
      });
      // Apply current membership and visibility before counting or paginating. Group assignments
      // by scope so a team with many exercises only needs one current roster lookup.
      const scopes = new Map<string, { homeworkIds: string[]; students?: string[] }>();
      for (const h of homework) {
        const checkIn = h.kind === 'CHECKIN';
        const key =
          p.typ === 'admin' ? 'admin' : [h.scopeType, h.scopeId, h.sectionCode, checkIn].join(':');
        if (!scopes.has(key)) {
          if (p.typ === 'admin') scopes.set(key, { homeworkIds: [] });
          else {
            const r = checkIn ? null : await this.recording.rules(tx, h);
            const students =
              !r || (r.enabled && r.viewers !== 'PRIVATE')
                ? await this.activeStudents(tx, h, true)
                : [];
            scopes.set(key, { homeworkIds: [], students: students.map((u) => u.id) });
          }
        }
        scopes.get(key)!.homeworkIds.push(h.id);
      }
      const where: Prisma.HomeworkSubmissionWhereInput = {
        OR: [...scopes.values()].map((scope) => ({
          homeworkId: { in: scope.homeworkIds },
          ...(scope.students ? { userId: { in: scope.students, not: p.id } } : {}),
        })),
        status: q.status,
        followUp: q.followUp,
        retainUntil: { gt: new Date() },
        recordingRevokedAt: null,
      };
      const [rows, total] = await Promise.all([
        tx.homeworkSubmission.findMany({
          where,
          take: q.pageSize,
          skip: (q.page - 1) * q.pageSize,
          orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
        }),
        tx.homeworkSubmission.count({ where }),
      ]);
      const users = await tx.user.findMany({
        where: { id: { in: rows.map((r) => r.userId) } },
        select: { id: true, nickname: true },
      });
      const names = new Map(users.map((u) => [u.id, u.nickname]));
      const assignments = new Map(homework.map((h) => [h.id, h]));
      return pageResult(
        rows.map((s) => submissionView(s, names.get(s.userId), assignments.get(s.homeworkId))),
        total,
        q,
      );
    });
  }
  async grade(p: Principal, id: string, input: HomeworkGradeInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const { s, h } = await this.submission(tx, p, id, true);
      if (s.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (s.status === 'RETURNED' || s.outcome) throw new BizException('INVALID_STATE_TRANSITION');
      const row = await tx.homeworkSubmission.update({
        where: { id },
        data: {
          status: 'GRADED',
          grade: input.grade,
          feedback: input.feedback.trim(),
          gradedBy: p.id,
          version: { increment: 1 },
        },
      });
      await schoolNotice(
        tx,
        s.userId,
        'homework_feedback',
        '作业有新反馈',
        '老师已批改你的作业，请在学堂查看。',
        '/learn/homework/' + h.id,
      );
      if (await analyticsEnabled(tx))
        await recordActivity(tx, {
          type: 'homework_graded',
          userId: p.typ === 'user' ? p.id : undefined,
          targetType: 'HOMEWORK_SUBMISSION',
          targetId: id,
          teamId: h.scopeType === 'CAMP' ? undefined : h.scopeId,
          dedupeKey: 'homework-grade:' + id + ':' + row.version,
        });
      await this.access.log(
        tx,
        p,
        actor,
        'homework.grade',
        'homework_submissions',
        id,
        { version: s.version },
        { version: row.version },
      );
      return submissionView(row, undefined, h);
    });
  }
  async returnSubmission(
    p: Principal,
    id: string,
    input: HomeworkReturnInputDto,
    actor: AuditActor,
  ) {
    return this.run(p, true, async (tx) => {
      const { s, h } = await this.submission(tx, p, id, true);
      if (s.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (
        s.attempt !== 1 ||
        s.status === 'RETURNED' ||
        h.status !== 'OPEN' ||
        h.dueAt <= new Date() ||
        !(await this.recording.member(tx, s.userId, h, true)) ||
        !(await tx.user.count({ where: { id: s.userId, status: 'ACTIVE' } })) ||
        (h.scopeType === 'CAMP' && !(await this.access.campMember(tx, s.userId, h.scopeId, true)))
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      if (!input.reason.trim()) throw new BizException('VALIDATION_FAILED');
      const comment = input.primaryCommentId
        ? await this.primary(tx, id, input.primaryCommentId)
        : null;
      if (input.primaryCommentId && !comment) throw new BizException('NOT_FOUND');
      if (input.originalTiming && h.kind === 'CHECKIN') throw new BizException('VALIDATION_FAILED');
      const originalTiming = input.originalTiming
        ? homeworkOriginalTiming(
            comment?.anchor as unknown as PlanAnchorDto | undefined,
            input.originalTiming,
            duration(s),
          )
        : undefined;
      const row = await tx.homeworkSubmission.update({
        where: { id },
        data: {
          status: 'RETURNED',
          returnReason: input.reason.trim(),
          primaryCommentId: comment?.id,
          originalTiming,
          version: { increment: 1 },
        },
      });
      await schoolNotice(
        tx,
        s.userId,
        'homework_feedback',
        '作业需要重交',
        comment
          ? '请先看老师标出的主点评，在截止前重交一次。'
          : '老师已退回作业，请在截止前查看反馈并重交一次。',
        submissionLink(h, s, comment?.id),
      );
      await this.access.log(
        tx,
        p,
        actor,
        'homework.return',
        'homework_submissions',
        id,
        { version: s.version },
        { version: row.version },
      );
      return submissionView(row, undefined, h);
    });
  }
  private primary(tx: GraphTx, submissionId: string, commentId: string) {
    return tx.comment.findFirst({
      where: {
        id: commentId,
        targetType: 'HOMEWORK_SUBMISSION',
        targetId: submissionId,
        status: 'PUBLISHED',
      },
    });
  }

  private async pair(tx: GraphTx, p: Principal, id: string) {
    const { s, h } = await this.submission(tx, p, id, true);
    if (s.attempt !== 2 || !s.previousSubmissionId)
      throw new BizException('INVALID_STATE_TRANSITION');
    // Derive both IDs from the locked submission. Never take an arbitrary comparison ID
    // from the client, even when the teacher manages both classes.
    const old = await tx.homeworkSubmission.findUnique({ where: { id: s.previousSubmissionId } });
    if (
      old &&
      (old.homeworkId !== s.homeworkId ||
        old.userId !== s.userId ||
        old.attempt !== 1 ||
        old.status !== 'RETURNED')
    )
      throw new BizException('NOT_FOUND');
    const previous =
      old && !old.recordingRevokedAt && old.retainUntil > new Date()
        ? (await this.submission(tx, p, old.id, true)).s
        : null;
    const primary = previous?.primaryCommentId
      ? await this.primary(tx, previous.id, previous.primaryCommentId)
      : null;
    const expired = !old
      ? await tx.homeworkExpiredAttempt.findFirst({
          where: {
            homeworkId: s.homeworkId,
            userKey: userKey(h.id, s.userId),
            submissionId: s.previousSubmissionId,
          },
        })
      : null;
    return {
      s,
      h,
      previous,
      primary,
      previousWithdrawn: Boolean(old?.recordingRevokedAt || expired?.recordingRevokedAt),
    };
  }

  async comparison(p: Principal, id: string) {
    return this.run(p, false, async (tx) => {
      const { s, h, previous, primary, previousWithdrawn } = await this.pair(tx, p, id);
      const name = (await tx.user.findUnique({ where: { id: s.userId } }))?.nickname;
      const returnReason = previousWithdrawn
        ? null
        : (previous?.returnReason ?? s.priorRequirement);
      // Reuse /media per submission for signed playback so each read rechecks membership
      // and the two independent retention deadlines. Never copy annotations onto the retry.
      return {
        current: submissionView(s, name, h),
        previousExpired: !previous,
        ...(previous ? { previous: submissionView(previous, name, h) } : {}),
        ...(primary && previous
          ? { primaryComment: await this.reviewView(tx, primary, previous.retainUntil) }
          : {}),
        ...(returnReason ? { returnReason } : {}),
        ...(primary && previous?.originalTiming ? { originalTiming: previous.originalTiming } : {}),
        ...(s.alignment && !previousWithdrawn ? { alignment: s.alignment } : {}),
      };
    });
  }

  async recheck(p: Principal, id: string, input: HomeworkRecheckInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const { s, h, previous, primary } = await this.pair(tx, p, id);
      if (s.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (s.outcome || !['SUBMITTED', 'GRADED'].includes(s.status))
        throw new BizException('INVALID_STATE_TRANSITION');
      if (!input.feedback.trim())
        throw new BizException('VALIDATION_FAILED', 400, { field: 'feedback' });
      if (input.alignment && (!previous || h.kind === 'CHECKIN'))
        throw new BizException('VALIDATION_FAILED', 400, { field: 'alignment' });
      const alignment =
        input.alignment && previous
          ? homeworkAlignment(
              input.alignment,
              primary?.anchor as unknown as PlanAnchorDto | undefined,
              previous.originalTiming as unknown as HomeworkTimingDto | undefined,
              duration(previous),
              duration(s),
            )
          : undefined;
      if (input.outcome === 'UNDETERMINED' && input.grade != null)
        throw new BizException('VALIDATION_FAILED', 400, { field: 'grade' });
      const followUp = homeworkFollowUp(input.outcome);
      const row = await tx.homeworkSubmission.update({
        where: { id },
        data: {
          status: 'GRADED',
          gradedBy: p.id,
          feedback: input.feedback.trim(),
          outcome: input.outcome,
          grade: input.outcome === 'UNDETERMINED' ? null : (input.grade ?? undefined),
          recheckedAt: new Date(),
          followUp,
          alignment,
          version: { increment: 1 },
        },
      });
      const message = {
        IMPROVED: '老师已确认本次改进。',
        NEEDS_PRACTICE: '老师已将这次练习加入分排待办，无需再重交。',
        UNDETERMINED: '老师需要当面核对本次练习，无需再重交。',
      };
      await schoolNotice(
        tx,
        s.userId,
        'homework_feedback',
        '重交作业已复核',
        message[input.outcome],
        submissionLink(h, s),
      );
      if (await analyticsEnabled(tx))
        await recordActivity(tx, {
          type: 'homework_graded',
          userId: p.typ === 'user' ? p.id : undefined,
          targetType: 'HOMEWORK_SUBMISSION',
          targetId: id,
          teamId: h.scopeType === 'CAMP' ? undefined : h.scopeId,
          dedupeKey: 'homework-grade:' + id + ':' + row.version,
        });
      await this.access.log(
        tx,
        p,
        actor,
        'homework.recheck',
        'homework_submissions',
        id,
        { version: s.version },
        {
          version: row.version,
          outcome: row.outcome,
          followUp: row.followUp,
          primaryCommentId: s.primaryCommentId,
        },
      );
      return submissionView(row, undefined, h);
    });
  }

  async resolveFollowUp(
    p: Principal,
    id: string,
    input: HomeworkFollowUpInputDto,
    actor: AuditActor,
  ) {
    return this.run(p, true, async (tx) => {
      const { s, h } = await this.submission(tx, p, id, true);
      if (s.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (
        s.status !== 'GRADED' ||
        s.attempt !== 2 ||
        (s.followUp !== 'SECTION' && s.followUp !== 'IN_PERSON')
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      if (input.grade != null && (s.outcome !== 'UNDETERMINED' || s.followUp !== 'IN_PERSON'))
        throw new BizException('VALIDATION_FAILED', 400, { field: 'grade' });
      const row = await tx.homeworkSubmission.update({
        where: { id },
        data: {
          followUp: 'DONE',
          resolvedAt: new Date(),
          ...(input.grade != null ? { grade: input.grade, gradedBy: p.id } : {}),
          version: { increment: 1 },
        },
      });
      await this.access.log(
        tx,
        p,
        actor,
        'homework.follow_up.resolve',
        'homework_submissions',
        id,
        { version: s.version, followUp: s.followUp },
        { version: row.version, followUp: row.followUp },
      );
      await schoolNotice(
        tx,
        s.userId,
        'homework_feedback',
        '作业跟进已完成',
        '老师已完成本次作业的跟进，请查看复核结果。',
        submissionLink(h, s),
      );
      return submissionView(row, undefined, h);
    });
  }

  async review(p: Principal, id: string, input: HomeworkReviewInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const { s, h } = await this.submission(tx, p, id, true);
      if (!input.body.trim() && !input.audioFileId) throw new BizException('VALIDATION_FAILED');
      homeworkAnchor(input.anchor, duration(s));
      const tags = [...new Set(input.skillTags ?? [])];
      if (tags.length !== (await tx.skillNode.count({ where: { code: { in: tags } } })))
        throw new BizException('VALIDATION_FAILED');
      if (input.audioFileId) {
        await tx.$queryRaw`SELECT id FROM files WHERE id=${input.audioFileId} FOR UPDATE`;
        const audio = await this.files.reference(tx, p, input.audioFileId, ['HOMEWORK_FEEDBACK']);
        if (
          audio.id !== input.audioFileId ||
          audio.bucket !== 'PRIVATE' ||
          (p.typ === 'user' && audio.homeworkId !== h.id)
        )
          throw new BizException('FILE_NOT_READY');
        if (await tx.comment.count({ where: { audioFileId: input.audioFileId } }))
          throw new BizException('INVALID_STATE_TRANSITION');
      }
      const snapshot =
        p.typ === 'user'
          ? await this.identity.snapshot(p, tx)
          : { displayName: '平台老师', capturedAt: new Date().toISOString() };
      const c = await tx.comment.create({
        data: {
          id: ulid(),
          targetType: 'HOMEWORK_SUBMISSION',
          targetId: id,
          authorUserId: p.typ === 'user' ? p.id : null,
          authorAdminId: p.typ === 'admin' ? p.id : null,
          personaSnapshot: snapshot as unknown as Prisma.InputJsonObject,
          body: input.body.trim(),
          anchor: input.anchor as Prisma.InputJsonObject | undefined,
          skillTags: tags,
          audioFileId: input.audioFileId,
          visibility: 'TEAM',
        },
      });
      await schoolNotice(
        tx,
        s.userId,
        'homework_feedback',
        '作业有新点评',
        '老师添加了点评，请在学堂查看。',
        submissionLink(h, s, c.id),
      );
      await this.access.log(tx, p, actor, 'homework.review', 'comments', c.id, null, {
        targetId: id,
      });
      return this.reviewView(tx, c, s.retainUntil);
    });
  }
  private async reviewView(tx: GraphTx, c: Prisma.CommentGetPayload<object>, until: Date) {
    const file = c.audioFileId
      ? await tx.file.findFirst({
          where: { id: c.audioFileId, bucket: 'PRIVATE', status: 'READY' },
        })
      : null;
    const ttl = Math.max(1, Math.min(300, Math.floor((+until - Date.now()) / 1000)));
    return {
      ...schoolRecord(c),
      body: c.body,
      authorName: String((c.personaSnapshot as Record<string, unknown>).displayName ?? '老师'),
      ...(c.anchor ? { anchor: c.anchor } : {}),
      skillTags: c.skillTags,
      ...(file
        ? {
            audioFileId: file.id,
            audioUrl: await this.providers.storage.signGetUrl('PRIVATE', file.objectKey, ttl),
            expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
          }
        : {}),
    };
  }
  async reviews(p: Principal, id: string, q: PaginationDto) {
    return this.run(p, false, async (tx) => {
      const { s } = await this.submission(tx, p, id);
      const where = { targetType: 'HOMEWORK_SUBMISSION', targetId: id, status: 'PUBLISHED' };
      const [rows, total] = await Promise.all([
        tx.comment.findMany({
          where,
          take: q.pageSize,
          skip: (q.page - 1) * q.pageSize,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        }),
        tx.comment.count({ where }),
      ]);
      return pageResult(
        await Promise.all(rows.map((r) => this.reviewView(tx, r, s.retainUntil))),
        total,
        q,
      );
    });
  }
  async media(p: Principal, id: string) {
    return this.run(p, false, async (tx) => {
      const { s } = await this.submission(tx, p, id);
      const file = s.fileId
        ? await tx.file.findFirst({ where: { id: s.fileId, bucket: 'PRIVATE', status: 'READY' } })
        : null;
      const mock = s.vodProvider === 'MOCK';
      if (!file) return { status: s.mediaStatus, mock };
      const ttl = Math.max(1, Math.min(300, Math.floor((+s.retainUntil - Date.now()) / 1000)));
      const hls =
        s.videoId && s.mediaStatus === 'READY' && s.vodProvider === this.env.get('VOD_PROVIDER')
          ? await this.providers.vod.signPlayUrl(s.videoId, ttl)
          : null;
      return {
        status: s.mediaStatus,
        mock,
        mime: file.mime,
        url: await this.providers.storage.signGetUrl('PRIVATE', file.objectKey, ttl),
        ...(hls ? { hlsUrl: hls.hlsUrl } : {}),
        expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
      };
    });
  }
  private importRef(s: HomeworkSubmission) {
    return s.vodJobId
      ? { jobId: s.vodJobId }
      : { sourceUrl: decrypt(s.vodSourceCipher!, this.env) };
  }
  async processMedia(id: string) {
    const db = this.access.db.client;
    // Commit the reconciliation key before making the external write.
    const sourceUrl = await db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM homework_submissions WHERE id=${id} FOR UPDATE`;
        const s = await tx.homeworkSubmission.findUnique({ where: { id } });
        if (
          !s ||
          s.recordingRevokedAt ||
          s.retainUntil <= new Date() ||
          s.vodProvider !== this.env.get('VOD_PROVIDER') ||
          s.mediaStatus !== 'PENDING'
        )
          return null;
        // Orphaned legacy rows stay subject to cleanup but must never start a new import.
        if (
          !s.fileId ||
          !(await tx.homework.findUnique({ where: { id: s.homeworkId }, select: { id: true } }))
        ) {
          await tx.homeworkSubmission.update({ where: { id }, data: { mediaStatus: 'FAILED' } });
          return null;
        }
        const file = await tx.file.findFirst({
          where: { id: s.fileId, status: 'READY', bucket: 'PRIVATE' },
        });
        if (!file) return null;
        const url = await this.providers.storage.signGetUrl('PRIVATE', file.objectKey, 3600);
        await tx.homeworkSubmission.update({
          where: { id },
          data: { vodSourceCipher: encrypt(url, this.env), mediaStatus: 'IMPORTING' },
        });
        return url;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    if (sourceUrl) {
      let jobId: string;
      try {
        jobId = await this.providers.vod.importMedia({
          sourceUrl,
          title: 'Homework ' + id,
          requestId: id,
        });
      } catch {
        // Keep the encrypted lookup URL: a timed-out request may already have been accepted.
        await db.homeworkSubmission.updateMany({
          where: { id, vodJobId: null },
          data: { mediaStatus: 'UNKNOWN' },
        });
        return;
      }
      await db.homeworkSubmission.update({ where: { id }, data: { vodJobId: jobId } });
    }
    // Polling cannot roll back a previously recorded provider receipt.
    await db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM homework_submissions WHERE id=${id} FOR UPDATE`;
        let s = await tx.homeworkSubmission.findUnique({ where: { id } });
        if (!s || s.retainUntil <= new Date() || s.vodProvider !== this.env.get('VOD_PROVIDER'))
          return;
        if (['IMPORTING', 'UNKNOWN'].includes(s.mediaStatus) && (s.vodJobId || s.vodSourceCipher)) {
          const result = await this.providers.vod.importedMedia(this.importRef(s));
          if (result.status === 'MISSING' || result.status === 'PENDING') return;
          s = await tx.homeworkSubmission.update({
            where: { id },
            data: {
              vodJobId: result.jobId ?? s.vodJobId,
              videoId: result.videoId,
              mediaStatus: result.status === 'READY' ? 'TRANSCODING' : 'FAILED',
            },
          });
        }
        if (s.mediaStatus === 'TRANSCODING' && s.videoId) {
          const info = await this.providers.vod.getVideoInfo(s.videoId);
          await tx.homeworkSubmission.update({
            where: { id },
            data: {
              mediaStatus:
                info.status === 'READY'
                  ? 'READY'
                  : info.status === 'FAILED'
                    ? 'FAILED'
                    : 'TRANSCODING',
              durationSec: info.durationSec,
            },
          });
        }
      },
      { timeout: 30000, isolationLevel: 'ReadCommitted' },
    );
  }
  async cleanup() {
    const db = this.access.db.client;
    const last = await db.homeworkSubmission.findFirst({
      where: { retainUntil: { lte: new Date() } },
      orderBy: { id: 'desc' },
      select: { id: true },
    });
    let cursor = '';
    while (last) {
      const rows = await db.homeworkSubmission.findMany({
        where: { retainUntil: { lte: new Date() }, id: { gt: cursor, lte: last.id } },
        take: 100,
        orderBy: { id: 'asc' },
      });
      if (!rows.length) break;
      for (const row of rows) {
        await db.$transaction(
          async (tx) => {
            // Legacy submissions have no FK to homework. Lock the parent first, as for
            // submission writes. Orphaned media must be purged without an attempt marker.
            const parent = await tx.$queryRaw<
              { id: string }[]
            >`SELECT id FROM homework WHERE id=${row.homeworkId} FOR UPDATE`;
            await tx.$queryRaw`SELECT id FROM homework_submissions WHERE id=${row.id} FOR UPDATE`;
            const s = await tx.homeworkSubmission.findUnique({ where: { id: row.id } });
            if (!s || s.retainUntil > new Date()) return;
            const comments = await tx.comment.findMany({
              where: { targetType: 'HOMEWORK_SUBMISSION', targetId: s.id },
              select: { audioFileId: true },
            });
            await tx.file.updateMany({
              where: {
                id: {
                  in: [s.fileId, ...comments.map((c) => c.audioFileId)].filter(
                    (id): id is string => !!id,
                  ),
                },
              },
              data: { status: 'DELETED' },
            });
            if ((s.vodJobId || s.vodSourceCipher) && !s.videoId) {
              if (s.vodProvider !== this.env.get('VOD_PROVIDER')) return;
              const result = await this.providers.vod.importedMedia(this.importRef(s));
              if (result.status === 'PENDING' || result.status === 'MISSING') return;
              if (result.videoId) await this.providers.vod.deleteVideo(result.videoId);
            }
            if (s.videoId) {
              if (s.vodProvider !== this.env.get('VOD_PROVIDER')) return;
              await this.providers.vod.deleteVideo(s.videoId);
            }
            await tx.comment.deleteMany({
              where: { targetType: 'HOMEWORK_SUBMISSION', targetId: s.id },
            });
            // Keep only enough information to enforce one retry after a return. The row
            // disappears with the homework and cannot be used to retrieve expired media.
            if (parent[0] && s.homeworkId === row.homeworkId)
              await tx.homeworkExpiredAttempt.create({
                data: {
                  homeworkId: parent[0].id,
                  userKey: userKey(parent[0].id, s.userId),
                  submissionId: s.id,
                  attempt: s.attempt,
                  status: s.status,
                  sourceKey: sourceKey(parent[0].id, s),
                  returnedAt: s.status === 'RETURNED' ? s.updatedAt : null,
                  recordingConsentId: s.recordingConsentId,
                  recordingRevokedAt: s.recordingRevokedAt,
                },
              });
            await tx.homeworkSubmission.delete({ where: { id: s.id } });
          },
          { maxWait: 10000, timeout: 30000, isolationLevel: 'ReadCommitted' },
        );
      }
      cursor = rows[rows.length - 1].id;
    }
    // Unattached private recordings must not become permanent uploads.
    const cutoff = new Date(Date.now() - 86400000);
    const stale = await db.$queryRaw<{ id: string }[]>`SELECT f.id FROM files f
      WHERE f.purpose IN ('HOMEWORK_MEDIA','HOMEWORK_FEEDBACK') AND f.status='READY'
      AND f.created_at < ${cutoff}
      AND NOT EXISTS (SELECT 1 FROM homework_submissions s WHERE s.file_id=f.id)
      AND NOT EXISTS (SELECT 1 FROM comments c WHERE c.audio_file_id=f.id)
      ORDER BY f.created_at LIMIT 100`;
    for (const file of stale)
      await db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM files WHERE id=${file.id} FOR UPDATE`;
          if (
            !(await tx.homeworkSubmission.count({ where: { fileId: file.id } })) &&
            !(await tx.comment.count({ where: { audioFileId: file.id } }))
          )
            await tx.file.updateMany({ where: { id: file.id }, data: { status: 'DELETED' } });
        },
        { maxWait: 10000, timeout: 30000 },
      );
  }
  async maintenance() {
    await this.cleanup();
    const db = this.access.db.client;
    const rows = await db.homeworkSubmission.findMany({
      where: {
        mediaStatus: { in: ['PENDING', 'IMPORTING', 'UNKNOWN', 'TRANSCODING'] },
        retainUntil: { gt: new Date() },
        vodProvider: this.env.get('VOD_PROVIDER'),
      },
      take: 50,
      orderBy: { submittedAt: 'asc' },
    });
    for (const s of rows) await this.processMedia(s.id);
    if (!(await db.featureFlag.findUnique({ where: { key: 'learning' } }))?.enabled) return;
    const refreshBefore = new Date(Date.now() - 15 * 60_000);
    const due = await db.homework.findMany({
      where: {
        status: 'OPEN',
        OR: [{ remindedAt: null }, { remindedAt: { lte: refreshBefore } }],
        dueAt: { gt: new Date(), lte: new Date(Date.now() + 86400000) },
      },
      orderBy: [{ remindedAt: 'asc' }, { dueAt: 'asc' }, { id: 'asc' }],
      take: 50,
    });
    for (const h of due) {
      await db.$transaction((tx) => this.remind(tx, h, refreshBefore), {
        maxWait: 10000,
        timeout: 30000,
        isolationLevel: 'ReadCommitted',
      });
    }
  }

  private async remind(tx: GraphTx, h: Homework, refreshBefore: Date) {
    const { missingStudents } = await this.roster(tx, h, true, false);
    const candidates = (missingStudents ?? []).map((s) => s.userId);
    const link = '/learn/homework/' + h.id;
    const key = 'homework_deadline';
    const dueAt = h.dueAt.toISOString();
    const previous = candidates.length
      ? await tx.notification.findMany({
          where: { key, link, userId: { in: candidates } },
          select: { userId: true, data: true },
        })
      : [];
    const notified = new Set(
      previous
        .filter(
          (n) =>
            n.data === null ||
            (typeof n.data === 'object' && !Array.isArray(n.data) && n.data.dueAt === dueAt),
        )
        .map((n) => n.userId),
    );
    const pending = candidates.filter((id) => !notified.has(id));
    // Submissions lock the student before the assignment. Keep the same order here.
    const accounts = pending.length
      ? await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT id FROM users WHERE id IN (${Prisma.join(pending)}) AND status='ACTIVE' ORDER BY id FOR SHARE
    `)
      : [];
    await tx.$queryRaw`SELECT id FROM homework WHERE id=${h.id} FOR UPDATE`;
    const current = await tx.homework.findUnique({ where: { id: h.id } });
    if (
      !current ||
      current.version !== h.version ||
      (current.remindedAt && current.remindedAt > refreshBefore) ||
      current.status !== 'OPEN' ||
      current.dueAt <= new Date() ||
      current.dueAt.getTime() !== h.dueAt.getTime() ||
      +current.dueAt > Date.now() + 86400000
    )
      return;
    if (accounts.length && (await this.canRemind(tx, current))) {
      const active = await this.reminderAudience(tx, current);
      const data = accounts
        .filter((a) => active.has(a.id))
        .map(({ id: userId }) => ({
          id: ulid(),
          userId,
          key,
          link,
          title: '作业即将截止',
          body: '你有练习将在一天内截止，请在学堂查看。',
          data: { dueAt },
        }));
      if (data.length) await tx.notification.createMany({ data });
    }
    await tx.homework.update({ where: { id: h.id }, data: { remindedAt: new Date() } });
  }

  private async reminderAudience(tx: GraphTx, h: Homework) {
    let offline: boolean;
    try {
      const rules = await this.recording.rules(tx, h);
      offline = h.kind !== 'CHECKIN' && !rules.enabled;
    } catch (error) {
      if (error instanceof BizException && error.code === 'NOT_FOUND') return new Set<string>();
      throw error;
    }
    const { missingStudents } = await this.roster(tx, h, true, offline);
    return new Set(missingStudents?.map((s) => s.userId));
  }

  private async canRemind(tx: GraphTx, h: Homework) {
    if (h.scopeType === 'CAMP')
      return !!(await tx.camp.count({
        where: {
          id: h.scopeId,
          status: 'OPEN',
          endAt: { gt: new Date() },
          ...(h.kind === 'CHECKIN' ? { startAt: { lt: h.dueAt } } : {}),
        },
      }));
    const team = await tx.team.findFirst({
      where: { id: h.scopeId, deletedAt: null },
      select: { schoolId: true },
    });
    return (
      !!team &&
      (!team.schoolId ||
        !!(await tx.school.count({ where: { id: team.schoolId, status: 'ACTIVE' } })))
    );
  }
}
