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
        !(await this.recording.member(tx, input.userId, h)) ||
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
      select: { id: true, nickname: true },
      orderBy: [{ nickname: 'asc' }, { id: 'asc' }],
    });
  }

  private async roster(tx: GraphTx, h: Homework, canView: boolean) {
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
              .filter((s) => !done.has(userKey(h.id, s.id)))
              .map((s) => ({ userId: s.id, userName: s.nickname })),
          }
        : {}),
      ...(h.requiresRecordingConsent ? { offlineStudents } : {}),
    };
  }

  private async view(tx: GraphTx, h: Homework, userId?: string, lang = 'zh-CN', detail = false) {
    const team =
      h.scopeType === 'CAMP' ? null : await tx.team.findUnique({ where: { id: h.scopeId } });
    const camp = h.scopeType === 'CAMP' ? await this.access.camp(tx, h.scopeId) : null;
    const locales = await tx.locale.findMany();
    const linked = h.lessonId
      ? await homeworkLesson(tx, h.lessonId, this.env.get('VOD_PROVIDER'))
      : null;
    const allowed =
      detail && linked && userId
        ? (await curriculumAccess(tx, linked.course, userId, linked.lesson)) === 'OK'
        : undefined;
    const s = userId
      ? await tx.homeworkSubmission.findFirst({
          where: { homeworkId: h.id, userId },
          orderBy: { attempt: 'desc' },
        })
      : null;
    const expired =
      userId && (!s || s.attempt === 1)
        ? await this.recording.expiredAttempt(tx, h.id, userId)
        : null;
    const latest = expired && (!s || expired.attempt > s.attempt) ? expired : s;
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
                    h.createdAt,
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
      return pageResult(
        await Promise.all(
          rows.map((h) => this.view(tx, h, !managed && p.typ === 'user' ? p.id : undefined, lang)),
        ),
        total,
        q,
      );
    });
  }
  async get(p: Principal, id: string, lang = 'zh-CN') {
    return this.run(p, false, async (tx) => {
      const h = await this.recording.row(tx, id);
      const manages = await this.recording.managed(tx, p, h);
      if (!manages && !(p.typ === 'user' && (await this.recording.member(tx, p.id, h))))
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
          ? await this.roster(tx, h, canView)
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

  async lessonOptions(p: Principal, query: HomeworkLessonQueryDto) {
    return this.run(p, false, async (tx) => {
      await this.requireTeacher(tx, p, query);
      await this.validateSection(tx, query);
      const { state, segments } = await this.options(tx, p, query);
      return { state, segments };
    });
  }

  private async validateSection(
    tx: GraphTx,
    input: Pick<HomeworkInputDto, 'scopeType' | 'sectionCode'>,
  ) {
    if (input.scopeType === 'SECTION') {
      if (
        !input.sectionCode ||
        !(await tx.expertSpecialty.count({
          where: { code: input.sectionCode, enabled: true, track: true },
        }))
      )
        throw new BizException('VALIDATION_FAILED');
    } else if (input.sectionCode) throw new BizException('VALIDATION_FAILED');
  }

  private async validate(
    tx: GraphTx,
    p: Principal,
    input: HomeworkInputDto,
    requireFuture = true,
    checkLesson = true,
  ) {
    if (
      (input.kind === 'CHECKIN' && input.requiresRecordingConsent) ||
      !input.title.trim() ||
      !input.instructions.trim() ||
      (requireFuture && new Date(input.dueAt) <= new Date())
    )
      throw new BizException('VALIDATION_FAILED');
    if (
      input.scopeType === 'CAMP' &&
      new Date(input.dueAt) > (await this.access.camp(tx, input.scopeId)).endAt
    )
      throw new BizException('VALIDATION_FAILED');
    await this.validateSection(tx, input);
    if (!checkLesson || input.lessonId == null) return;
    const options = await this.options(tx, p, { ...input, lessonId: input.lessonId });
    if (options.state === 'UNAVAILABLE') throw new BizException('NOT_FOUND');
    if (options.state !== 'OK')
      throw new BizException('VALIDATION_FAILED', 400, {
        field: 'lessonId',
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
      const snapshot = await this.validate(tx, p, input);
      const target = homeworkTarget(input.practiceTarget);
      const { imageFileIds, ...assignment } = input;
      const h = await tx.homework.create({
        data: {
          ...assignment,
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
      if (imageFileIds?.length) {
        if (p.typ !== 'user') throw new BizException('FORBIDDEN');
        const attached = await tx.file.updateMany({
          where: {
            id: { in: imageFileIds },
            ownerType: 'USER',
            ownerId: p.id,
            homeworkId: null,
            purpose: 'HOMEWORK_IMAGE',
            bucket: 'PRIVATE',
            status: 'READY',
          },
          data: { homeworkId: h.id },
        });
        if (attached.count !== imageFileIds.length) throw new BizException('FILE_NOT_READY');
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
      const merged = {
        ...old,
        ...input,
        sectionCode: input.sectionCode ?? old.sectionCode ?? undefined,
        lessonId: input.lessonId ?? old.lessonId ?? undefined,
        dueAt: input.dueAt ?? old.dueAt.toISOString(),
      } as HomeworkInputDto;
      await this.requireTeacher(tx, p, merged);
      const snapshot = await this.validate(
        tx,
        p,
        merged,
        input.dueAt !== undefined || (input.status === 'OPEN' && old.status !== 'OPEN'),
        // Unavailable content must not prevent closing an existing assignment.
        (input.status ?? old.status) === 'OPEN' ||
          ['scopeType', 'scopeId', 'sectionCode', 'lessonId', 'practiceTarget'].some(
            (field) => input[field as keyof HomeworkPatchDto] !== undefined,
          ),
      );
      // This field cannot be switched off after assignment to bypass the family decision.
      if (
        input.requiresRecordingConsent !== undefined &&
        input.requiresRecordingConsent !== old.requiresRecordingConsent
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      const targetChanged =
        input.practiceTarget !== undefined ||
        (input.lessonId !== undefined && input.lessonId !== old.lessonId);
      const target = homeworkTarget(merged.practiceTarget);
      const practiceTarget = target ? { ...target, ...snapshot } : undefined;
      if (
        ((await tx.homeworkSubmission.count({ where: { homeworkId: id } })) ||
          (await tx.homeworkExpiredAttempt.count({ where: { homeworkId: id } })) ||
          (old.requiresRecordingConsent &&
            (await tx.homeworkOfflineDemo.count({ where: { homeworkId: id } })))) &&
        ((targetChanged && !isDeepStrictEqual(practiceTarget ?? null, old.practiceTarget)) ||
          ['scopeType', 'scopeId', 'sectionCode', 'kind', 'lessonId'].some(
            (key) =>
              input[key as keyof HomeworkPatchDto] !== undefined &&
              input[key as keyof HomeworkPatchDto] !== old[key as keyof Homework],
          ))
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      if (old.requiresRecordingConsent)
        await this.recording.invalidateRecordingRequests(tx, old.id);
      const { version: _version, ...patch } = input;
      const h = await tx.homework.update({
        where: { id },
        data: {
          ...patch,
          practiceTarget: !targetChanged ? undefined : (practiceTarget ?? Prisma.DbNull),
          ...(input.dueAt ? { dueAt: new Date(input.dueAt), remindedAt: null } : {}),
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
        if (!linkedCheckIn && expired.sourceKey === sourceKey(id, input))
          throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'SAME_AS_RETURNED' });
      }
      const sameSource =
        prior &&
        (prior.fileId ?? undefined) === input.fileId &&
        (prior.checkInId ?? undefined) === input.checkInId;
      const replay =
        prior &&
        prior.status !== 'RETURNED' &&
        sameSource &&
        !prior.recordingRevokedAt &&
        prior.retainUntil > new Date() &&
        (prior.note ?? '') === (input.note?.trim() ?? '');
      if (prior) {
        if (!linkedCheckIn && prior.status === 'RETURNED' && sameSource)
          throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'SAME_AS_RETURNED' });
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
        if (!result.check || result.check.id !== input.checkInId)
          throw new BizException('NOT_FOUND');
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
    return { s, h };
  }
  async getSubmission(p: Principal, id: string) {
    return this.run(p, false, async (tx) => {
      const { s, h } = await this.submission(tx, p, id);
      const named =
        p.typ === 'admin' || p.id === s.userId || (await this.recording.managed(tx, p, h));
      return submissionView(
        s,
        named ? (await tx.user.findUnique({ where: { id: s.userId } }))?.nickname : '学员',
        h,
        named,
      );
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
      return pageResult(
        rows.map((s) =>
          submissionView(
            s,
            users.find((u) => u.id === s.userId)?.nickname,
            homework.find((h) => h.id === s.homeworkId),
          ),
        ),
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
        h.dueAt <= new Date()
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
        await this.files.reference(tx, p, input.audioFileId, ['HOMEWORK_FEEDBACK']);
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
          { timeout: 30000, isolationLevel: 'ReadCommitted' },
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
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM files WHERE id=${file.id} FOR UPDATE`;
        if (
          !(await tx.homeworkSubmission.count({ where: { fileId: file.id } })) &&
          !(await tx.comment.count({ where: { audioFileId: file.id } }))
        )
          await tx.file.updateMany({ where: { id: file.id }, data: { status: 'DELETED' } });
      });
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
    const due = await db.homework.findMany({
      where: {
        status: 'OPEN',
        remindedAt: null,
        dueAt: { gt: new Date(), lte: new Date(Date.now() + 86400000) },
      },
      take: 50,
    });
    for (const h of due)
      await db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM homework WHERE id=${h.id} FOR UPDATE`;
          const current = await tx.homework.findUniqueOrThrow({ where: { id: h.id } });
          if (
            current.remindedAt ||
            current.status !== 'OPEN' ||
            current.dueAt <= new Date() ||
            +current.dueAt > Date.now() + 86400000
          )
            return;
          const members =
            current.scopeType === 'CAMP'
              ? await tx.campEnrollment.findMany({
                  where: { campId: current.scopeId, status: 'ENROLLED' },
                  select: { userId: true },
                })
              : await tx.teamMember.findMany({
                  where: {
                    teamId: current.scopeId,
                    role: { in: homeworkLearners },
                    status: 'CONFIRMED',
                    graduatedAt: null,
                    ...(current.sectionCode ? { sectionCode: current.sectionCode } : {}),
                  },
                  select: { userId: true },
                });
          for (const userId of [
            ...new Set(members.map((r) => r.userId).filter((id): id is string => !!id)),
          ]) {
            if (
              !(await this.recording.member(tx, userId, current)) ||
              (await tx.homeworkSubmission.count({ where: { homeworkId: h.id, userId } })) ||
              (await this.recording.expiredAttempt(tx, h.id, userId)) ||
              (current.requiresRecordingConsent &&
                (await this.recording.offlineDemo(tx, h.id, userId)))
            )
              continue;
            await schoolNotice(
              tx,
              userId,
              'homework_deadline',
              '作业即将截止',
              '你有练习将在一天内截止，请在学堂查看。',
              '/learn/homework/' + h.id,
            );
          }
          await tx.homework.update({ where: { id: h.id }, data: { remindedAt: new Date() } });
        },
        { timeout: 30000, isolationLevel: 'ReadCommitted' },
      );
  }
}
