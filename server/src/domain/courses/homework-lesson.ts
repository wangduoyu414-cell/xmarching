import type {
  Course,
  Lesson,
  Homework,
  HomeworkExpiredAttempt,
  HomeworkSubmission,
} from '../../generated/prisma/client';
import type { GraphTx } from '../ecosystem/graph-access';
import { activeRoles } from '../ecosystem/identity';
import type { HomeworkPracticeTargetDto } from '../ecosystem/learning.dto';
import type { HomeworkLessonQueryDto, HomeworkSegmentDto } from './homework.dto';
import { groupEligible } from './learning-grants';
import { lessonReady, publishedCourse } from './curriculum-access';
import { videoKind } from './lesson-interactions';
import { beijingDay } from './checkin-rules';

export async function homeworkLesson(tx: GraphTx, id: string, provider: string) {
  const lesson = await tx.lesson.findFirst({ where: { id, deletedAt: null } });
  if (!lesson || !(await lessonReady(tx, lesson, provider))) return null;
  const course = await tx.course.findFirst({
    where: { id: lesson.courseId, ...publishedCourse() },
  });
  return course ? { lesson, course } : null;
}

/** Match only explicit, unambiguous segment IDs. Formation names and absolute counts differ. */
export function practiceSegments(data: unknown): HomeworkSegmentDto[] {
  const timeline = data as { bpm: number; segments?: { id?: string; from: number; to: number }[] };
  if (
    !Array.isArray(timeline?.segments) ||
    !Number.isFinite(timeline.bpm) ||
    !(timeline.bpm >= 20 && timeline.bpm <= 300)
  )
    return [];
  const { bpm, segments } = timeline;
  const unique = new Map<string, HomeworkSegmentDto | null>();
  let previous = 0;
  for (const segment of segments) {
    if (!segment) return [];
    const { id, from, to } = segment;
    if (!Number.isInteger(from) || from < previous || !Number.isInteger(to) || to <= from)
      return [];
    previous = to;
    if (typeof id !== 'string' || !id || id.trim() !== id) continue;
    unique.set(id, unique.has(id) ? null : { id, counts: to - from, bpm });
  }
  return [...unique.values()].filter((row) => row !== null);
}

export type TargetSnapshot = { timelineId: string; timelineChecksum: string };

export async function lessonSegments(
  tx: GraphTx,
  lesson: Lesson,
): Promise<{ segments: HomeworkSegmentDto[]; snapshot?: TargetSnapshot; updatedAt?: Date }> {
  if (!lesson.timelineId || videoKind(lesson.kind)) return { segments: [] };
  const row = await tx.lessonTimeline.findFirst({
    where: {
      id: lesson.timelineId,
      lessonId: lesson.id,
      status: 'PUBLISHED',
      durationSec: { gt: 0 },
    },
    select: { data: true, checksum: true, updatedAt: true },
  });
  return row
    ? {
        segments: practiceSegments(row.data),
        updatedAt: row.updatedAt,
        snapshot: { timelineId: lesson.timelineId, timelineChecksum: row.checksum },
      }
    : { segments: [] };
}

export function targetAvailable(
  current: Awaited<ReturnType<typeof lessonSegments>>,
  target: HomeworkPracticeTargetDto & Partial<TargetSnapshot>,
  assignedAt: Date,
) {
  if (!matchesSegment(current.segments, target)) return false;
  // A legacy assignment has no checksum. It can only be located confidently
  // when its timeline has not been edited since the task was issued.
  if (!target.timelineId) return !!current.updatedAt && current.updatedAt <= assignedAt;
  return (
    current.snapshot?.timelineId === target.timelineId &&
    current.snapshot.timelineChecksum === target.timelineChecksum
  );
}

/** Daily attendance and lesson completion are independent. A new completion after
 * return may reuse today's attendance but never an earlier attempt's progress. */
export async function checkInEvidence(
  tx: GraphTx,
  homework: Homework,
  userId: string,
  latest: HomeworkSubmission | HomeworkExpiredAttempt | null,
  lesson?: Lesson,
  checkInId?: string,
) {
  const returnedAt =
    latest?.status === 'RETURNED'
      ? 'updatedAt' in latest
        ? latest.updatedAt
        : latest.returnedAt
      : undefined;
  if (latest?.status === 'RETURNED' && !returnedAt) return {};
  const assigned = homework.evidenceSince ?? homework.createdAt;
  const after = returnedAt && returnedAt > assigned ? returnedAt : assigned;
  let proof: { lessonPassedAt: Date; lessonTimelineVersion: number | null } | undefined;
  if (homework.lessonId) {
    if (!lesson || lesson.id.toUpperCase() !== homework.lessonId.toUpperCase()) return {};
    const progress = await tx.lessonProgress.findUnique({
      where: { userId_lessonId: { userId, lessonId: lesson.id } },
      select: { completed: true, passedAt: true, passedTimelineVersion: true },
    });
    if (!progress?.completed || !progress.passedAt || progress.passedAt <= after) return {};
    const timeline = lesson.timelineId
      ? await tx.lessonTimeline.findFirst({
          where: { id: lesson.timelineId, lessonId: lesson.id, status: 'PUBLISHED' },
          select: { version: true },
        })
      : null;
    if (
      (lesson.timelineId && !timeline) ||
      progress.passedTimelineVersion !== (timeline?.version ?? null)
    )
      return {};
    proof = {
      lessonPassedAt: progress.passedAt,
      lessonTimelineVersion: progress.passedTimelineVersion,
    };
  }
  const check = await tx.checkIn.findFirst({
    where: {
      id: checkInId,
      userId,
      ...(homework.scopeType === 'CAMP'
        ? { campId: homework.scopeId }
        : { teamId: homework.scopeId }),
      date: proof
        ? beijingDay(proof.lessonPassedAt)
        : { gte: beijingDay(after), lte: beijingDay() },
      OR:
        proof && !homework.sectionCode
          ? undefined
          : [
              {
                ...(homework.sectionCode ? { sectionCode: homework.sectionCode } : {}),
                ...(proof ? {} : { createdAt: { gt: after } }),
              },
              {
                ...(homework.sectionCode ? { practiceSectionCode: homework.sectionCode } : {}),
                practicedAt: proof ? { not: null } : { gt: after },
              },
            ],
    },
    select: { id: true, date: true },
    orderBy: [{ date: 'desc' }, { id: 'desc' }],
  });
  return { check: check ?? undefined, proof };
}

export function matchesSegment(segments: HomeworkSegmentDto[], target: HomeworkPracticeTargetDto) {
  const { set, fromCount, targetCount, toCount } = target;
  return (
    [fromCount, targetCount, toCount].every(Number.isInteger) &&
    fromCount > 0 &&
    fromCount <= targetCount &&
    targetCount <= toCount &&
    segments.some((segment) => segment.id === set && toCount <= segment.counts)
  );
}

/** Same prerequisites as stageAllowed, with one progress query for the whole roster. */
async function stageOpen(tx: GraphTx, stageId: string, ids: string[]) {
  const stage = await tx.courseStage.findUnique({ where: { id: stageId } });
  if (!stage) return false;
  if (stage.unlockRule === 'OPEN') return true;
  const before = await tx.courseStage.findFirst({
    where: {
      courseId: stage.courseId,
      OR: [{ sort: { lt: stage.sort } }, { sort: stage.sort, id: { lt: stage.id } }],
    },
    orderBy: [{ sort: 'desc' }, { id: 'desc' }],
  });
  if (!before) return true;
  const unlocks = await tx.stageUnlock.findMany({
    where: { userId: { in: ids }, stageId },
    select: { userId: true },
  });
  const unlocked = new Set(unlocks.map((u) => u.userId));
  const pending = ids.filter((id) => !unlocked.has(id));
  if (!pending.length) return true;
  const lessons = await tx.lesson.findMany({
    where: { courseId: stage.courseId, stageId: before.id, deletedAt: null },
    select: { id: true },
  });
  return (
    !!lessons.length &&
    (await tx.lessonProgress.count({
      where: {
        userId: { in: pending },
        lessonId: { in: lessons.map((l) => l.id) },
        completed: true,
      },
    })) ===
      lessons.length * pending.length
  );
}

/** A seat alone does not confer access after leaving the purchasing group. */
async function granted(tx: GraphTx, course: Course, lesson: Lesson, ids: string[]) {
  const now = new Date();
  const grants = await tx.entitlement.findMany({
    where: {
      userId: { in: ids },
      status: 'ACTIVE',
      validFrom: { lte: now },
      validTo: { gt: now },
      OR: [
        { resourceType: 'COURSE', resourceId: course.id },
        ...(lesson.stageId ? [{ resourceType: 'STAGE', resourceId: lesson.stageId }] : []),
      ],
    },
    select: { userId: true, source: true, sourceId: true },
  });
  const allowed = new Set(grants.filter((g) => g.source !== 'GROUP').map((g) => g.userId));
  if (allowed.size === ids.length) return true;
  const seats = grants.filter((g) => g.source === 'GROUP' && !allowed.has(g.userId));
  if (!seats.length) return false;
  const groups = await tx.groupActivation.findMany({
    where: {
      id: { in: [...new Set(seats.map((g) => g.sourceId))] },
      status: 'ACTIVE',
      validFrom: { lte: now },
      validTo: { gt: now },
    },
  });
  for (const group of groups) {
    const eligible = new Set(await groupEligible(tx, group));
    for (const seat of seats) {
      if (seat.sourceId === group.id && eligible.has(seat.userId)) allowed.add(seat.userId);
    }
  }
  return allowed.size === ids.length;
}

/** Check one chosen lesson in batches. No student identities or purchase records leave the service. */
export async function scopeCanStudy(
  tx: GraphTx,
  course: Course,
  lesson: Lesson,
  scope: HomeworkLessonQueryDto,
  ids: string[],
) {
  if (!ids.length) return false;
  if (lesson.liveSessionId) {
    const room = await tx.liveSession.findUnique({ where: { id: lesson.liveSessionId } });
    const scopeType = scope.scopeType === 'SECTION' ? 'TEAM' : scope.scopeType;
    if (
      !room ||
      room.status !== 'REPLAY_READY' ||
      !(await tx.featureFlag.findUnique({ where: { key: 'live' } }))?.enabled
    )
      return false;
    if (room.scopeType === 'SCHOOL') {
      // A team can have guests who do not belong to the school's live audience.
      const school = await tx.school.findFirst({
        where: { id: room.scopeId, status: 'ACTIVE', mergedIntoId: null },
        select: { id: true },
      });
      if (!school) return false;
      const members = await tx.schoolAffiliation.findMany({
        where: { schoolId: school.id, userId: { in: ids }, status: 'APPROVED' },
        select: { userId: true },
      });
      const managers = await tx.scopeRole.findMany({
        where: {
          ...activeRoles(),
          scopeType: 'SCHOOL',
          scopeId: school.id,
          role: 'SCHOOL_ADMIN',
          userId: { in: ids },
        },
        select: { userId: true },
      });
      if (new Set([...members, ...managers].map((m) => m.userId)).size !== ids.length) return false;
    } else if (
      !(room.scopeType === 'PLATFORM' && room.scopeId === 'PLATFORM') &&
      !(room.scopeType === scopeType && room.scopeId === scope.scopeId)
    )
      return false;
    const clinic = await tx.clinicSession.findUnique({
      where: { liveSessionId: lesson.liveSessionId },
    });
    if (
      clinic &&
      (clinic.audience !== 'PUBLIC' ||
        !['OPEN', 'PUBLISHED'].includes(clinic.status) ||
        !(await tx.featureFlag.findUnique({ where: { key: 'community' } }))?.enabled)
    )
      return false;
  }
  if (lesson.freePreview) return true;
  const mode = course.learnAccess ?? course.access;
  if (mode === 'MEMBER') {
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
    if (new Set(memberships.map((m) => m.userId)).size !== ids.length) return false;
  }
  if ((mode === 'PAID' || mode === 'GROUP') && !(await granted(tx, course, lesson, ids)))
    return false;
  return !lesson.stageId || stageOpen(tx, lesson.stageId, ids);
}
