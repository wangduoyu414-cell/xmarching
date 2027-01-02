import { liveAudience } from '../ecosystem/live-access';
import { effectiveLearning } from './learning-grants';
import { Course, Lesson, Prisma } from '../../generated/prisma/client';
import { StoredVideo } from '../review/review.dto';
import { videoKind, visibleCues } from './lesson-interactions';
export type CurriculumTx = Prisma.TransactionClient;
export const publishedCourse = (): Prisma.CourseWhereInput => ({
  status: 'PUBLISHED',
  deletedAt: null,
  publishedAt: { lte: new Date() },
});
export const learningEnabled = async (tx: CurriculumTx) =>
  !!(await tx.featureFlag.findUnique({ where: { key: 'learning' } }))?.enabled;
export async function learningVisibility(tx: CurriculumTx): Promise<Prisma.CourseWhereInput> {
  return (await learningEnabled(tx)) ? {} : { learnAccess: null };
}
export async function courseLearning(tx: CurriculumTx, c: Course) {
  if (!c.learnAccess) return undefined;
  return {
    courseId: c.id,
    access: c.learnAccess,
    system: c.learningSystem,
    ...(c.priceRef ? { priceRef: c.priceRef } : {}),
    ...(c.avatarId ? { avatarId: c.avatarId } : {}),
    skillNodeIds: c.skillNodeIds as string[],
    stageIds: (
      await tx.courseStage.findMany({
        where: { courseId: c.id },
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      })
    ).map((s) => s.id),
    version: c.version,
  };
}
export async function readyLessonIds(tx: CurriculumTx, lessons: Lesson[], provider: string) {
  const ids = new Set<string>();
  const links = new Map<string, string>();
  for (const l of lessons) {
    if (l.deletedAt) continue;
    if (videoKind(l.kind)) {
      const v = l.video as unknown as StoredVideo;
      if (v?.status === 'READY' && v.provider === provider && v.videoId) ids.add(l.id);
    } else if (l.timelineId) links.set(l.id, l.timelineId);
  }
  if (links.size) {
    const where = { id: { in: [...links.values()] }, status: 'PUBLISHED', durationSec: { gt: 0 } };
    // Only fetch cue payloads for legacy cue-only lessons, never the full 3D data in a list.
    const published = await tx.lessonTimeline.findMany({
      where: { ...where, data: { not: Prisma.AnyNull } },
      select: { id: true, lessonId: true },
    });
    for (const t of published) if (links.get(t.lessonId) === t.id) ids.add(t.lessonId);
    if (published.length < links.size) {
      const simple = await tx.lessonTimeline.findMany({
        where: { ...where, data: { equals: Prisma.AnyNull } },
        select: { id: true, lessonId: true, cues: true },
      });
      for (const t of simple)
        if (links.get(t.lessonId) === t.id && visibleCues(t.cues)) ids.add(t.lessonId);
    }
  }
  return ids;
}
export async function lessonReady(tx: CurriculumTx, l: Lesson, provider: string) {
  return (await readyLessonIds(tx, [l], provider)).has(l.id);
}
export async function stageAllowed(tx: CurriculumTx, stageId: string, userId?: string) {
  const s = await tx.courseStage.findUnique({ where: { id: stageId } });
  if (!s) return false;
  if (s.unlockRule === 'OPEN') return true;
  if (
    userId &&
    (await tx.stageUnlock.findUnique({ where: { userId_stageId: { userId, stageId } } }))
  )
    return true;
  const before = await tx.courseStage.findFirst({
    where: {
      courseId: s.courseId,
      OR: [{ sort: { lt: s.sort } }, { sort: s.sort, id: { lt: s.id } }],
    },
    orderBy: [{ sort: 'desc' }, { id: 'desc' }],
  });
  if (!before) return true;
  if (!userId) return false;
  const lessons = await tx.lesson.findMany({
    where: { courseId: s.courseId, stageId: before.id, deletedAt: null },
    select: { id: true },
  });
  if (!lessons.length) return false;
  return (
    (await tx.lessonProgress.count({
      where: { userId, lessonId: { in: lessons.map((l) => l.id) }, completed: true },
    })) === lessons.length
  );
}
async function activeMembers(tx: CurriculumTx, ids: string[]) {
  const now = new Date();
  const memberships = await tx.membership.findMany({
    where: {
      userId: { in: ids },
      status: 'APPROVED',
      validFrom: { lte: now },
      OR: [{ validTo: null }, { validTo: { gt: now } }],
    },
    select: { userId: true },
  });
  return new Set(memberships.map((m) => m.userId));
}

export async function courseMembers(tx: CurriculumTx, c: Course, ids: string[]) {
  if ((c.learnAccess ?? c.access) !== 'MEMBER') return undefined;
  if (c.learnAccess && !(await learningEnabled(tx))) return new Set<string>();
  return activeMembers(tx, ids);
}

export async function curriculumAccess(tx: CurriculumTx, c: Course, userId?: string, l?: Lesson) {
  if (l?.liveSessionId) {
    if (!userId) return 'LOGIN_REQUIRED';
    const live = await tx.liveSession.findUnique({ where: { id: l.liveSessionId } });
    if (
      !live ||
      live.status !== 'REPLAY_READY' ||
      !(await tx.featureFlag.findUnique({ where: { key: 'live' } }))?.enabled ||
      !(await liveAudience(tx, live, userId))
    )
      return 'ENTITLEMENT_REQUIRED';
  }
  if (c.learnAccess && !(await learningEnabled(tx))) return 'FEATURE_DISABLED';
  const mode = c.learnAccess ?? c.access;
  if (!userId && mode !== 'FREE') return 'LOGIN_REQUIRED';
  if (l?.freePreview) return 'OK';
  if (mode === 'MEMBER' && (!userId || !(await activeMembers(tx, [userId])).has(userId)))
    return 'MEMBERSHIP_REQUIRED';
  if (mode === 'PAID' || mode === 'GROUP') {
    const grants = userId ? await effectiveLearning(tx, userId) : [];
    if (
      !grants.some(
        (e) =>
          (e.resourceType === 'COURSE' && e.resourceId === c.id) ||
          (l?.stageId && e.resourceType === 'STAGE' && e.resourceId === l.stageId),
      )
    )
      return 'ENTITLEMENT_REQUIRED';
  }
  if (l?.stageId && !(await stageAllowed(tx, l.stageId, userId))) return 'STAGE_LOCKED';
  return 'OK';
}
export async function recordSkillProgress(tx: CurriculumTx, lesson: Lesson, userId: string) {
  const c = await tx.course.findUnique({ where: { id: lesson.courseId } });
  if (!c?.learnAccess || !(await learningEnabled(tx))) return;
  const ids = c.skillNodeIds as string[];
  if (!ids.length) return;
  const lessons = await tx.lesson.findMany({
    where: { courseId: c.id, deletedAt: null },
    select: { id: true },
  });
  const done = await tx.lessonProgress.count({
    where: { userId, lessonId: { in: lessons.map((l) => l.id) }, completed: true },
  });
  const skills = await tx.skillNode.findMany({ where: { id: { in: ids } } });
  const completed = new Set(
    (await tx.skillProgress.findMany({ where: { userId, status: 'COMPLETED' } })).map(
      (p) => p.skillCode,
    ),
  );
  if (done === lessons.length) {
    let advanced: boolean;
    do {
      advanced = false;
      for (const skill of skills)
        if (
          !completed.has(skill.code) &&
          (skill.prerequisites as string[]).every((p) => completed.has(p))
        ) {
          completed.add(skill.code);
          advanced = true;
        }
    } while (advanced);
  }
  for (const skill of skills) {
    const status = completed.has(skill.code) ? 'COMPLETED' : 'IN_PROGRESS';
    const old = await tx.skillProgress.findUnique({
      where: { userId_skillCode: { userId, skillCode: skill.code } },
    });
    if (old?.status === 'COMPLETED') continue;
    await tx.skillProgress.upsert({
      where: { userId_skillCode: { userId, skillCode: skill.code } },
      create: {
        userId,
        skillCode: skill.code,
        status,
        evidence: { source: 'COURSE_PROGRESS', courseId: c.id },
      },
      update: {
        status,
        evidence: { source: 'COURSE_PROGRESS', courseId: c.id },
        version: { increment: 1 },
      },
    });
    if (status === 'COMPLETED') completed.add(skill.code);
  }
}
