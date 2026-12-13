import { currentMemberWhere } from '../ecosystem/activity-facts';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { TaggedCache } from '../../common/redis-tools';
import { Env } from '../../config/env';
import { LessonTimeline, Prisma } from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { resolveText } from '../../common/i18n';
import { GraphAccess, GraphTx, graphText } from '../ecosystem/graph-access';
import { schoolRecord } from '../ecosystem/school-access';
import { PlanListQueryDto } from '../ecosystem/shared.dto';
import {
  CourseStageInputDto,
  CourseStagePatchDto,
  SkillNodeInputDto,
  SkillNodePatchDto,
  LessonTimelineInputDto,
  LessonTimelinePatchDto,
  TimelineCueDto,
  StageUnlockInputDto,
} from '../ecosystem/learning.dto';
import { LearnCourseConfigInputDto } from '../ecosystem/course-config.dto';
import { courseLearning, curriculumAccess, lessonReady, stageAllowed } from './curriculum-access';
import { assertSkillGraph, timelineContent } from './timeline';
import { LessonLearningInputDto } from './curriculum.dto';
const json = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value));
const clean = (value: string) => {
  const s = value.trim();
  if (!s) throw new BizException('VALIDATION_FAILED');
  return s;
};
type Kind = 'stages' | 'skills' | 'timelines';
type TimelineDraft = Pick<
  LessonTimeline,
  'format' | 'cues' | 'data' | 'checksum' | 'durationSec' | 'version'
> & {
  updatedAt: string;
};

// Only the workshop reads this overlay. The original columns, including the
// public revision and timestamp, stay intact until approval.
function workshopTimeline(row: LessonTimeline) {
  if (!row.draft) return row;
  const draft = row.draft as unknown as TimelineDraft;
  return { ...row, ...draft, status: 'DRAFT', updatedAt: new Date(draft.updatedAt) };
}
@Injectable()
export class Curriculum {
  constructor(
    private readonly access: GraphAccess,
    private readonly cache: TaggedCache,
    private readonly env: Env,
  ) {}
  private run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.access.run(p, fn, 'ecosystem_learning', write, 'learning');
  }
  private async course(tx: GraphTx, id: string, lock = false) {
    if (lock) await tx.$queryRaw`SELECT id FROM courses WHERE id=${id} FOR UPDATE`;
    const c = await tx.course.findFirst({ where: { id, deletedAt: null } });
    if (!c) throw new BizException('NOT_FOUND');
    return c;
  }
  private async lesson(tx: GraphTx, id: string, lock = false) {
    if (lock) await tx.$queryRaw`SELECT id FROM lessons WHERE id=${id} FOR UPDATE`;
    const l = await tx.lesson.findFirst({ where: { id, deletedAt: null } });
    if (!l) throw new BizException('NOT_FOUND');
    await this.course(tx, l.courseId);
    return l;
  }
  private async configured(tx: GraphTx, id: string) {
    const c = await this.course(tx, id);
    if (!c.learnAccess)
      throw new BizException('INVALID_STATE_TRANSITION', 422, { reason: 'CONFIGURE_COURSE_FIRST' });
    return c;
  }
  private version(old: { version: number } | null, version?: number) {
    if (!old) throw new BizException('NOT_FOUND');
    if (old.version !== version) throw new BizException('VERSION_CONFLICT');
  }
  async config(p: Principal, id: string) {
    return this.run(p, false, async (tx) => {
      const c = await this.course(tx, id);
      return (
        (await courseLearning(tx, c)) ?? {
          courseId: id,
          access: c.access,
          system: '',
          skillNodeIds: [],
          stageIds: [],
          version: c.version,
        }
      );
    });
  }
  async configure(p: Principal, id: string, input: LearnCourseConfigInputDto, actor: AuditActor) {
    const result = await this.run(p, true, async (tx) => {
      const old = await this.course(tx, id, true);
      this.version(old, input.version);
      const skills = [...new Set(input.skillNodeIds)];
      if ((await tx.skillNode.count({ where: { id: { in: skills } } })) !== skills.length)
        throw new BizException('NOT_FOUND', 404, { field: 'skillNodeIds' });
      if (['PAID', 'GROUP'].includes(input.access) && !input.priceRef?.trim())
        throw new BizException('VALIDATION_FAILED', 400, { field: 'priceRef' });
      const c = await tx.course.update({
        where: { id },
        data: {
          learnAccess: input.access,
          learningSystem: clean(input.system),
          skillNodeIds: skills,
          priceRef: input.priceRef?.trim() || null,
          avatarId: input.avatarId?.trim() || null,
          version: { increment: 1 },
        },
      });
      await this.access.log(
        tx,
        p,
        actor,
        'course.learning.configure',
        'courses',
        id,
        await courseLearning(tx, old),
        await courseLearning(tx, c),
      );
      return (await courseLearning(tx, c))!;
    });
    await this.cache.invalidate(['courses']);
    return result;
  }
  async configureLesson(
    p: Principal,
    id: string,
    input: LessonLearningInputDto,
    actor: AuditActor,
  ) {
    const result = await this.run(p, true, async (tx) => {
      const l = await this.lesson(tx, id, true);
      this.version(l, input.version);
      await this.configured(tx, l.courseId);
      const stage = input.stageId
        ? await tx.courseStage.findUnique({ where: { id: input.stageId } })
        : null;
      if (input.stageId && stage?.courseId !== l.courseId)
        throw new BizException('VALIDATION_FAILED', 400, { field: 'stageId' });
      const t = l.timelineId
        ? await tx.lessonTimeline.findUnique({ where: { id: l.timelineId } })
        : null;
      const row = await tx.lesson.update({
        where: { id },
        data: {
          stageId: input.stageId || null,
          kind: input.kind,
          ...(input.summary !== undefined
            ? { summary: input.summary === null ? Prisma.DbNull : graphText(input.summary, false) }
            : {}),
          ...(input.tips ? { tips: input.tips.map((s) => s.trim()).filter(Boolean) } : {}),
          ...(input.mistakes
            ? { mistakes: input.mistakes.map((s) => s.trim()).filter(Boolean) }
            : {}),
          durationSec: t?.status === 'PUBLISHED' ? t.durationSec : (input.durationSec ?? null),
          version: { increment: 1 },
        },
      });
      await this.access.log(
        tx,
        p,
        actor,
        'lesson.learning.configure',
        'lessons',
        id,
        {
          kind: l.kind,
          stageId: l.stageId,
          summary: l.summary,
          tips: l.tips,
          mistakes: l.mistakes,
        },
        {
          kind: row.kind,
          stageId: row.stageId,
          summary: row.summary,
          tips: row.tips,
          mistakes: row.mistakes,
        },
      );
      return {
        id: row.id,
        kind: row.kind,
        summary: row.summary,
        tips: row.tips,
        mistakes: row.mistakes,
        stageId: row.stageId,
        durationSec: row.durationSec,
        version: row.version,
      };
    });
    await this.cache.invalidate(['courses']);
    return result;
  }
  async lessonConfig(p: Principal, id: string) {
    return this.run(p, false, async (tx) => {
      const l = await this.lesson(tx, id);
      return {
        id: l.id,
        kind: l.kind,
        summary: l.summary,
        tips: l.tips,
        mistakes: l.mistakes,
        stageId: l.stageId,
        durationSec: l.durationSec,
        version: l.version,
      };
    });
  }
  private stageView(r: Awaited<ReturnType<GraphTx['courseStage']['findUniqueOrThrow']>>) {
    return {
      ...schoolRecord(r),
      courseId: r.courseId,
      title: r.title,
      sort: r.sort,
      unlockRule: r.unlockRule,
    };
  }
  private skillView(r: Awaited<ReturnType<GraphTx['skillNode']['findUniqueOrThrow']>>) {
    return {
      ...schoolRecord(r),
      code: r.code,
      name: r.name,
      level: r.level,
      sectionCode: r.sectionCode,
      prerequisites: r.prerequisites,
    };
  }
  private timelineView(r: Omit<LessonTimeline, 'draft'>) {
    return {
      ...schoolRecord(r),
      lessonId: r.lessonId,
      format: r.format,
      cues: r.cues,
      ...(r.data ? { data: r.data } : {}),
      durationSec: r.durationSec,
      checksum: r.checksum,
      status: r.status,
    };
  }
  private workshopView(row: LessonTimeline) {
    return {
      ...this.timelineView(workshopTimeline(row)),
      ...(row.status === 'PUBLISHED' ? { publishedVersion: row.version } : {}),
    };
  }
  async list(p: Principal, kind: Kind, q: PlanListQueryDto) {
    return this.run(p, false, async (tx) => {
      const page = { skip: (q.page - 1) * q.pageSize, take: q.pageSize };
      if (kind === 'stages') {
        const where = {
          ...(q.targetId ? { courseId: q.targetId } : {}),
          ...(q.q ? { title: { contains: q.q } } : {}),
        };
        const [r, n] = await Promise.all([
          tx.courseStage.findMany({ where, ...page, orderBy: [{ sort: 'asc' }, { id: 'asc' }] }),
          tx.courseStage.count({ where }),
        ]);
        return pageResult(
          r.map((x) => this.stageView(x)),
          n,
          q,
        );
      }
      if (kind === 'skills') {
        const where = {
          ...(q.category ? { sectionCode: q.category } : {}),
          ...(q.q ? { OR: [{ name: { contains: q.q } }, { code: { contains: q.q } }] } : {}),
        };
        const [r, n] = await Promise.all([
          tx.skillNode.findMany({ where, ...page, orderBy: { code: 'asc' } }),
          tx.skillNode.count({ where }),
        ]);
        return pageResult(
          r.map((x) => this.skillView(x)),
          n,
          q,
        );
      }
      const where: Prisma.LessonTimelineWhereInput = {
        ...(q.targetId ? { lessonId: q.targetId } : {}),
        ...(q.status === 'DRAFT'
          ? { OR: [{ status: 'DRAFT' }, { draft: { not: Prisma.DbNull } }] }
          : q.status
            ? { status: q.status, draft: { equals: Prisma.DbNull } }
            : {}),
      };
      const [r, n] = await Promise.all([
        tx.lessonTimeline.findMany({ where, ...page, orderBy: { updatedAt: 'desc' } }),
        tx.lessonTimeline.count({ where }),
      ]);
      return pageResult(
        r.map((x) => this.workshopView(x)),
        n,
        q,
      );
    });
  }
  async detail(p: Principal, kind: Kind, id: string) {
    return this.run(p, false, async (tx) => {
      if (kind === 'stages') {
        const r = await tx.courseStage.findUnique({ where: { id } });
        if (!r) throw new BizException('NOT_FOUND');
        return this.stageView(r);
      }
      if (kind === 'skills') {
        const r = await tx.skillNode.findUnique({ where: { id } });
        if (!r) throw new BizException('NOT_FOUND');
        return this.skillView(r);
      }
      const r = await tx.lessonTimeline.findUnique({ where: { id } });
      if (!r) throw new BizException('NOT_FOUND');
      return this.workshopView(r);
    });
  }
  async stage(
    p: Principal,
    input: CourseStageInputDto | CourseStagePatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    const result = await this.run(p, true, async (tx) => {
      const old = id ? await tx.courseStage.findUnique({ where: { id } }) : null;
      if (id) this.version(old, (input as CourseStagePatchDto).version);
      const courseId = input.courseId ?? old!.courseId;
      await this.configured(tx, courseId);
      if (old && old.courseId !== courseId)
        throw new BizException('VALIDATION_FAILED', 400, { field: 'courseId' });
      const data = {
        courseId,
        title: clean(input.title ?? old!.title),
        sort: input.sort ?? old!.sort,
        unlockRule: input.unlockRule ?? old!.unlockRule,
      };
      const row = old
        ? await tx.courseStage.update({
            where: { id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.courseStage.create({ data: { id: ulid(), ...data } });
      await this.access.log(tx, p, actor, 'course.stage.save', 'course_stages', row.id, old, row);
      return this.stageView(row);
    });
    await this.cache.invalidate(['courses']);
    return result;
  }
  async skill(
    p: Principal,
    input: SkillNodeInputDto | SkillNodePatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.run(p, true, async (tx) => {
      const old = id ? await tx.skillNode.findUnique({ where: { id } }) : null;
      if (id) this.version(old, (input as SkillNodePatchDto).version);
      const code = clean(input.code ?? old!.code),
        sectionCode = clean(input.sectionCode ?? old!.sectionCode);
      if (!/^[A-Za-z][A-Za-z0-9._-]{0,199}$/.test(code) || (old && old.code !== code))
        throw new BizException('VALIDATION_FAILED', 400, { field: 'code' });
      if (!(await tx.expertSpecialty.findFirst({ where: { code: sectionCode, enabled: true } })))
        throw new BizException('NOT_FOUND', 404, { field: 'sectionCode' });
      if (await tx.skillNode.findFirst({ where: { code, ...(id ? { id: { not: id } } : {}) } }))
        throw new BizException('VALIDATION_FAILED', 400, {
          field: 'code',
          message: 'Code already exists',
        });
      const prerequisites = [...new Set(input.prerequisites ?? (old!.prerequisites as string[]))];
      const graph = await tx.skillNode.findMany({ where: id ? { id: { not: id } } : {} });
      assertSkillGraph([
        ...graph.map((s) => ({ code: s.code, prerequisites: s.prerequisites as string[] })),
        { code, prerequisites },
      ]);
      const data = {
        code,
        sectionCode,
        name: clean(input.name ?? old!.name),
        level: input.level ?? old!.level,
        prerequisites,
      };
      const row = old
        ? await tx.skillNode.update({ where: { id }, data: { ...data, version: { increment: 1 } } })
        : await tx.skillNode.create({ data: { id: ulid(), ...data } });
      await this.access.log(tx, p, actor, 'skill.save', 'skill_nodes', row.id, old, row);
      return this.skillView(row);
    });
  }
  private async lockTimeline(tx: GraphTx, id: string, version: number) {
    await tx.$queryRaw`SELECT id FROM lesson_timelines WHERE id=${id} FOR UPDATE`;
    const row = await tx.lessonTimeline.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    const current = workshopTimeline(row);
    this.version(current, version);
    return { row, current };
  }
  async timeline(
    p: Principal,
    input: LessonTimelineInputDto | LessonTimelinePatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    const result = await this.run(p, true, async (tx) => {
      const locked = id
        ? await this.lockTimeline(tx, id, (input as LessonTimelinePatchDto).version)
        : null;
      const old = locked?.current;
      const lessonId = input.lessonId ?? old!.lessonId;
      if (old && old.lessonId !== lessonId)
        throw new BizException('VALIDATION_FAILED', 400, { field: 'lessonId' });
      const l = await this.lesson(tx, lessonId, true);
      await this.configured(tx, l.courseId);
      if (!old && (await tx.lessonTimeline.findUnique({ where: { lessonId } })))
        throw new BizException('INVALID_STATE_TRANSITION');
      const cues = input.cues ?? (old!.cues as unknown as TimelineCueDto[]),
        data =
          input.data !== undefined
            ? input.data
            : (old?.data as Record<string, unknown> | undefined);
      const meta = timelineContent(cues, data);
      const files = [...new Set(cues.flatMap((c) => (c.fileId ? [c.fileId] : [])))];
      if (
        files.length !==
        (await tx.file.count({
          where: {
            id: { in: files },
            status: 'READY',
            ownerType: 'ADMIN',
            purpose: { in: ['CONTENT_IMAGE', 'DOCUMENT'] },
            bucket: 'PUBLIC',
          },
        }))
      )
        throw new BizException('VALIDATION_FAILED', 400, { field: 'fileId' });
      const content = {
        format: input.format ?? old!.format,
        cues: json(cues),
        ...meta,
      };
      const values = {
        ...content,
        lessonId,
        data: data ? json(data) : Prisma.DbNull,
        status: 'DRAFT',
      };
      const row = old
        ? await tx.lessonTimeline.update({
            where: { id },
            data:
              locked?.row.status === 'PUBLISHED'
                ? {
                    draft: json({
                      ...content,
                      data: data ?? null,
                      version: old.version + 1,
                      updatedAt: new Date(),
                    }),
                    updatedAt: locked.row.updatedAt,
                  }
                : { ...values, version: { increment: 1 } },
          })
        : await tx.lessonTimeline.create({ data: { id: ulid(), ...values } });
      const saved = this.workshopView(row);
      await this.access.log(
        tx,
        p,
        actor,
        'timeline.save',
        'lesson_timelines',
        row.id,
        old ? { version: old.version, checksum: old.checksum } : null,
        { version: saved.version, checksum: saved.checksum },
      );
      return saved;
    });
    await this.cache.invalidate(['courses']);
    return result;
  }
  async publishTimeline(p: Principal, id: string, version: number, actor: AuditActor) {
    const result = await this.run(p, true, async (tx) => {
      const { current: old } = await this.lockTimeline(tx, id, version);
      if (old.status !== 'DRAFT') throw new BizException('INVALID_STATE_TRANSITION');
      if (!old.durationSec)
        throw new BizException('VALIDATION_FAILED', 400, {
          field: 'timeline',
          message: 'A non-empty timeline is required',
        });
      const l = await this.lesson(tx, old.lessonId, true);
      await this.configured(tx, l.courseId);
      const row = await tx.lessonTimeline.update({
        where: { id },
        data: {
          format: old.format,
          cues: json(old.cues),
          data: old.data === null ? Prisma.DbNull : json(old.data),
          checksum: old.checksum,
          durationSec: old.durationSec,
          draft: Prisma.DbNull,
          status: 'PUBLISHED',
          version: old.version + 1,
        },
      });
      await tx.lesson.update({
        where: { id: l.id },
        data: { timelineId: id, durationSec: row.durationSec, version: { increment: 1 } },
      });
      await this.access.log(
        tx,
        p,
        actor,
        'timeline.publish',
        'lesson_timelines',
        id,
        { version: old.version, status: old.status },
        { version: row.version, status: row.status, checksum: row.checksum },
      );
      return this.workshopView(row);
    });
    await this.cache.invalidate(['courses']);
    return result;
  }
  async publicLesson(id: string, userId?: string, lang = 'zh-CN', timeline = false) {
    return this.access.db.client.$transaction(async (tx) => {
      await this.access.feature(tx, 'learning');
      const l = await this.lesson(tx, id),
        c = await this.course(tx, l.courseId);
      if (
        c.status !== 'PUBLISHED' ||
        !c.publishedAt ||
        c.publishedAt > new Date() ||
        !(await lessonReady(tx, l, this.env.get('VOD_PROVIDER')))
      )
        throw new BizException('NOT_FOUND');
      const reason = await curriculumAccess(tx, c, userId, l);
      if (timeline) {
        if (reason !== 'OK')
          throw new BizException(
            reason === 'LOGIN_REQUIRED' ? 'UNAUTHENTICATED' : 'FORBIDDEN',
            undefined,
            { reason },
          );
        const t = l.timelineId
          ? await tx.lessonTimeline.findFirst({
              where: { id: l.timelineId, lessonId: l.id, status: 'PUBLISHED' },
              omit: { draft: true },
            })
          : null;
        if (!t) throw new BizException('NOT_FOUND');
        return this.timelineView(t);
      }
      const locales = await tx.locale.findMany();
      return {
        id: l.id,
        courseId: l.courseId,
        course: { slug: c.slug, title: resolveText(c.title, lang, locales).value },
        summary: resolveText(l.summary, lang, locales).value,
        tips: reason === 'OK' ? l.tips : [],
        mistakes: reason === 'OK' ? l.mistakes : [],
        ...(l.stageId ? { stageId: l.stageId } : {}),
        title: resolveText(l.title, lang, locales).value,
        kind: l.kind,
        durationSec: l.durationSec ?? (l.video as { durationSec?: number })?.durationSec ?? 0,
        freePreview: l.freePreview,
        ...(l.timelineId ? { timelineId: l.timelineId } : {}),
        accessAllowed: reason === 'OK',
        ...(reason !== 'OK' ? { accessReason: reason } : {}),
      };
    });
  }
  async publicStages(courseId: string, userId?: string) {
    return this.access.db.client.$transaction(async (tx) => {
      await this.access.feature(tx, 'learning');
      const c = await this.course(tx, courseId);
      if (c.status !== 'PUBLISHED' || !c.publishedAt || c.publishedAt > new Date())
        throw new BizException('NOT_FOUND');
      const rows = await tx.courseStage.findMany({
        where: { courseId },
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      });
      return Promise.all(
        rows.map(async (r) => ({
          ...this.stageView(r),
          unlocked: await stageAllowed(tx, r.id, userId),
        })),
      );
    });
  }
  async publicSkills(p: Principal, progress = false) {
    return this.run(p, false, async (tx) =>
      progress
        ? (
            await tx.skillProgress.findMany({
              where: { userId: p.id },
              orderBy: { skillCode: 'asc' },
            })
          ).map((r) => ({
            userId: r.userId,
            skillCode: r.skillCode,
            status: r.status,
            evidence: r.evidence,
            updatedAt: r.updatedAt.toISOString(),
          }))
        : (await tx.skillNode.findMany({ orderBy: { code: 'asc' } })).map((r) => this.skillView(r)),
    );
  }
  async unlock(p: Principal, stageId: string, input: StageUnlockInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (
        !(await tx.courseStage.findUnique({ where: { id: stageId } })) ||
        !(await tx.user.findFirst({ where: { id: input.userId, status: 'ACTIVE' } }))
      )
        throw new BizException('NOT_FOUND');
      if (p.typ === 'user') {
        if (!input.teamId) throw new BizException('FORBIDDEN');
        await this.access.manageTeam(tx, p, input.teamId);
        if (
          !(await tx.teamMember.count({
            where: { teamId: input.teamId, ...currentMemberWhere(input.userId) },
          }))
        )
          throw new BizException('FORBIDDEN');
      }
      const reason = clean(input.reason);
      await tx.stageUnlock.upsert({
        where: { userId_stageId: { userId: input.userId, stageId } },
        create: { userId: input.userId, stageId, grantedBy: p.id, reason },
        update: { grantedBy: p.id, reason },
      });
      await this.access.log(tx, p, actor, 'stage.unlock', 'course_stages', stageId, null, {
        userId: input.userId,
        reason,
      });
      return { ok: true };
    });
  }
}
