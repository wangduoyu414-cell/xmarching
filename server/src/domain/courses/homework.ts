import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { decrypt, encrypt } from '../../common/crypto';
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
  HomeworkPatchDto,
  HomeworkSubmissionInputDto,
} from '../ecosystem/learning.dto';
import { EcosystemPolicies } from '../ecosystem/policies';
import { schoolNotice, schoolRecord } from '../ecosystem/school-access';
import { Files } from '../files/files';
import { beijingDay } from './checkin-rules';
import { homeworkAnchor, homeworkExpiry } from './homework-rules';
import {
  HomeworkQueryDto,
  HomeworkReturnInputDto,
  HomeworkReviewInputDto,
  HomeworkSubmissionQueryDto,
} from './homework.dto';

const submissionView = (s: HomeworkSubmission, userName?: string, homeworkTitle?: string) => ({
  id: s.id,
  homeworkId: s.homeworkId,
  attempt: s.attempt,
  ...(s.previousSubmissionId ? { previousSubmissionId: s.previousSubmissionId } : {}),
  ...(s.returnReason ? { returnReason: s.returnReason } : {}),
  userId: s.userId,
  userName,
  homeworkTitle,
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
    private readonly policies: EcosystemPolicies,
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
  private async rules(tx: GraphTx, h: Pick<Homework, 'scopeType' | 'scopeId'>) {
    const policy = await this.policies.forScope(
      tx,
      'homework.video',
      h.scopeType === 'CAMP'
        ? { scopeType: 'PLATFORM', scopeId: 'PLATFORM' }
        : { scopeType: 'TEAM', scopeId: h.scopeId },
    );
    const values = Object.fromEntries(policy.value.fields!.map((r) => [r.key, r.value]));
    return {
      enabled: values.enabled === 'true',
      retentionDays: Number(values.retentionDays),
      viewers: String(values.viewers),
    };
  }
  private async managed(tx: GraphTx, p: Principal, h: Pick<Homework, 'scopeType' | 'scopeId'>) {
    if (h.scopeType === 'CAMP') return this.access.campAllowed(tx, p, h.scopeId);
    return this.access.teamAllowed(tx, p, h.scopeId);
  }
  private async requireTeacher(
    tx: GraphTx,
    p: Principal,
    h: Pick<Homework, 'scopeType' | 'scopeId'>,
  ) {
    if (!(await this.managed(tx, p, h))) throw new BizException('FORBIDDEN');
  }
  private async member(tx: GraphTx, userId: string, h: Homework) {
    if (h.scopeType === 'CAMP') return this.access.campMember(tx, userId, h.scopeId);
    const team = await this.access.team(tx, h.scopeId);
    if (
      team.schoolId &&
      !(await tx.school.count({ where: { id: team.schoolId, status: 'ACTIVE' } }))
    )
      return false;
    return !!(await tx.teamMember.count({
      where: {
        ...currentMemberWhere(userId),
        teamId: h.scopeId,
        ...(h.scopeType === 'SECTION' ? { sectionCode: h.sectionCode } : {}),
      },
    }));
  }
  private async row(tx: GraphTx, id: string) {
    const h = await tx.homework.findUnique({ where: { id } });
    if (!h) throw new BizException('NOT_FOUND');
    return h;
  }
  private async view(tx: GraphTx, h: Homework, userId?: string, lang = 'zh-CN') {
    const team =
      h.scopeType === 'CAMP' ? null : await tx.team.findUnique({ where: { id: h.scopeId } });
    const camp = h.scopeType === 'CAMP' ? await this.access.camp(tx, h.scopeId) : null;
    const locales = await tx.locale.findMany();
    const lesson = h.lessonId
      ? await tx.lesson.findFirst({ where: { id: h.lessonId, deletedAt: null } })
      : null;
    const course = lesson
      ? await tx.course.findFirst({
          where: {
            id: lesson.courseId,
            deletedAt: null,
            status: 'PUBLISHED',
            publishedAt: { lte: new Date() },
          },
        })
      : null;
    const s = userId
      ? await tx.homeworkSubmission.findFirst({
          where: { homeworkId: h.id, userId },
          orderBy: { attempt: 'desc' },
        })
      : null;
    return {
      ...schoolRecord(h),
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
      lesson:
        lesson && course
          ? {
              id: lesson.id,
              title: resolveText(lesson.title, lang, locales).value,
              courseSlug: course.slug,
            }
          : null,
      ...(camp ? { campId: camp.id, campTitle: camp.title } : {}),
      ...(s && s.retainUntil > new Date()
        ? { submissionId: s.id, submissionStatus: s.status }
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
    const members = await tx.teamMember.findMany({ where: currentMemberWhere(p.id) });
    const scopes: Prisma.HomeworkWhereInput[] = [];
    for (const m of members) {
      const h = { scopeType: 'TEAM', scopeId: m.teamId } as Homework;
      try {
        if (!(await this.member(tx, p.id, h))) continue;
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
      const h = await this.row(tx, id);
      if (
        !(await this.managed(tx, p, h)) &&
        !(p.typ === 'user' && (await this.member(tx, p.id, h)))
      )
        throw new BizException('NOT_FOUND');
      return this.view(tx, h, p.typ === 'user' ? p.id : undefined, lang);
    });
  }
  private async validate(tx: GraphTx, input: HomeworkInputDto, requireFuture = true) {
    if (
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
    if (input.scopeType === 'SECTION') {
      if (
        !input.sectionCode ||
        !(await tx.expertSpecialty.count({
          where: { code: input.sectionCode, enabled: true, track: true },
        }))
      )
        throw new BizException('VALIDATION_FAILED');
    } else if (input.sectionCode) throw new BizException('VALIDATION_FAILED');
    if (
      input.lessonId &&
      !(await tx.lesson.count({ where: { id: input.lessonId, deletedAt: null } }))
    )
      throw new BizException('NOT_FOUND');
  }
  async create(p: Principal, input: HomeworkInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      await this.requireTeacher(tx, p, input);
      await this.validate(tx, input);
      const h = await tx.homework.create({
        data: {
          ...input,
          title: input.title.trim(),
          instructions: input.instructions.trim(),
          id: ulid(),
          dueAt: new Date(input.dueAt),
          createdBy: p.id,
          creatorType: p.typ,
        },
      });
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
      const old = await this.row(tx, id);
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
      await this.validate(
        tx,
        merged,
        input.dueAt !== undefined || (input.status === 'OPEN' && old.status !== 'OPEN'),
      );
      if (
        (await tx.homeworkSubmission.count({ where: { homeworkId: id } })) &&
        ['scopeType', 'scopeId', 'sectionCode', 'kind', 'lessonId'].some(
          (key) =>
            input[key as keyof HomeworkPatchDto] !== undefined &&
            input[key as keyof HomeworkPatchDto] !== old[key as keyof Homework],
        )
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      const { version: _version, ...patch } = input;
      const h = await tx.homework.update({
        where: { id },
        data: {
          ...patch,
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
  async submit(p: Principal, id: string, input: HomeworkSubmissionInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const h = await this.row(tx, id);
      if (p.typ !== 'user' || !(await this.member(tx, p.id, h)))
        throw new BizException('FORBIDDEN');
      if (h.scopeType === 'CAMP' && !(await this.access.campMember(tx, p.id, h.scopeId, true)))
        throw new BizException('FORBIDDEN');
      if (h.status !== 'OPEN' || h.dueAt <= new Date())
        throw new BizException('INVALID_STATE_TRANSITION');
      const rules = await this.rules(tx, h);
      if (!rules.enabled) throw new BizException('FORBIDDEN');
      await tx.$queryRaw`SELECT id FROM homework WHERE id=${id} FOR UPDATE`;
      const prior = await tx.homeworkSubmission.findFirst({
        where: { homeworkId: id, userId: p.id },
        orderBy: { attempt: 'desc' },
      });
      if (prior) {
        if (
          prior.status === 'RETURNED' &&
          (prior.fileId ?? undefined) === input.fileId &&
          (prior.checkInId ?? undefined) === input.checkInId
        )
          throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'SAME_AS_RETURNED' });
        if (
          (prior.fileId ?? undefined) === input.fileId &&
          (prior.checkInId ?? undefined) === input.checkInId &&
          (prior.note ?? '') === (input.note?.trim() ?? '')
        )
          return submissionView(prior, undefined, h.title);
        if (prior.status !== 'RETURNED' || prior.attempt >= 2)
          throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'ALREADY_SUBMITTED' });
      }
      if (h.kind === 'CHECKIN') {
        if (input.fileId || !input.checkInId) throw new BizException('VALIDATION_FAILED');
        const check = await tx.checkIn.findFirst({
          where: {
            id: input.checkInId,
            userId: p.id,
            ...(h.scopeType === 'CAMP' ? { campId: h.scopeId } : { teamId: h.scopeId }),
            ...(h.sectionCode ? { sectionCode: h.sectionCode } : {}),
            ...(h.lessonId ? { lessonId: h.lessonId } : {}),
            date: { gte: beijingDay(h.createdAt), lte: beijingDay() },
          },
        });
        if (!check) throw new BizException('NOT_FOUND');
      } else {
        if (!input.fileId || input.checkInId) throw new BizException('VALIDATION_FAILED');
        await tx.$queryRaw`SELECT id FROM files WHERE id=${input.fileId} FOR UPDATE`;
        const file = await this.files.reference(tx, p, input.fileId, ['HOMEWORK_MEDIA']);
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
          attempt: (prior?.attempt ?? 0) + 1,
          previousSubmissionId: prior?.id,
          fileId: input.fileId,
          checkInId: input.checkInId,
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
      return submissionView(s, undefined, h.title);
    });
  }
  async submission(tx: GraphTx, p: Principal, id: string, teacher = false) {
    await tx.$queryRaw`SELECT id FROM homework_submissions WHERE id=${id} FOR UPDATE`;
    const s = await tx.homeworkSubmission.findUnique({ where: { id } });
    if (!s || s.retainUntil <= new Date()) throw new BizException('NOT_FOUND');
    const h = await this.row(tx, s.homeworkId),
      rules = await this.rules(tx, h);
    const owns = p.typ === 'user' && s.userId === p.id;
    if (p.typ !== 'admin' && !owns && (rules.viewers === 'PRIVATE' || !rules.enabled))
      throw new BizException('NOT_FOUND');
    const manages = await this.managed(tx, p, h);
    if (
      teacher
        ? !manages
        : !(
            owns ||
            manages ||
            (p.typ === 'user' && rules.viewers === 'TEAM' && (await this.member(tx, p.id, h)))
          )
    )
      throw new BizException('NOT_FOUND');
    if (teacher && owns) throw new BizException('FORBIDDEN');
    return { s, h };
  }
  async getSubmission(p: Principal, id: string) {
    return this.run(p, false, async (tx) => {
      const { s, h } = await this.submission(tx, p, id);
      const named = p.typ === 'admin' || p.id === s.userId || (await this.managed(tx, p, h));
      return submissionView(
        s,
        named ? (await tx.user.findUnique({ where: { id: s.userId } }))?.nickname : '学员',
        h.title,
      );
    });
  }
  async submissions(p: Principal, q: HomeworkSubmissionQueryDto) {
    return this.run(p, false, async (tx) => {
      const homework = await tx.homework.findMany({
        where: { AND: [await this.where(tx, p, true)], id: q.homeworkId },
        select: { id: true, scopeType: true, scopeId: true, title: true },
      });
      const ids: string[] = [];
      const allowed = new Map<string, boolean>();
      for (const h of homework) {
        if (p.typ === 'admin') {
          ids.push(h.id);
          continue;
        }
        const key = h.scopeType + ':' + h.scopeId;
        if (!allowed.has(key)) {
          const r = await this.rules(tx, h);
          allowed.set(key, r.enabled && r.viewers !== 'PRIVATE');
        }
        if (allowed.get(key)) ids.push(h.id);
      }
      const where = { homeworkId: { in: ids }, status: q.status, retainUntil: { gt: new Date() } };
      const [rows, total] = await Promise.all([
        tx.homeworkSubmission.findMany({
          where,
          take: q.pageSize,
          skip: (q.page - 1) * q.pageSize,
          orderBy: { submittedAt: 'desc' },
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
            homework.find((h) => h.id === s.homeworkId)?.title,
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
      if (s.status === 'RETURNED') throw new BizException('INVALID_STATE_TRANSITION');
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
      return submissionView(row, undefined, h.title);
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
      const row = await tx.homeworkSubmission.update({
        where: { id },
        data: {
          status: 'RETURNED',
          returnReason: input.reason.trim(),
          version: { increment: 1 },
        },
      });
      await schoolNotice(
        tx,
        s.userId,
        'homework_feedback',
        '作业需要重交',
        '老师已退回作业，请在截止前查看反馈并重交一次。',
        '/learn/homework/' + h.id,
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
      return submissionView(row, undefined, h.title);
    });
  }
  async review(p: Principal, id: string, input: HomeworkReviewInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const { s, h } = await this.submission(tx, p, id, true);
      if (!input.body.trim() && !input.audioFileId) throw new BizException('VALIDATION_FAILED');
      homeworkAnchor(input.anchor, s.vodProvider === 'MOCK' ? null : s.durationSec);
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
        '/learn/homework/' + h.id,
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
          orderBy: { createdAt: 'asc' },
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
          s.retainUntil <= new Date() ||
          s.vodProvider !== this.env.get('VOD_PROVIDER') ||
          s.mediaStatus !== 'PENDING'
        )
          return null;
        const file = await tx.file.findFirst({
          where: { id: s.fileId!, status: 'READY', bucket: 'PRIVATE' },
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
              !(await this.member(tx, userId, current)) ||
              (await tx.homeworkSubmission.count({ where: { homeworkId: h.id, userId } }))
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
