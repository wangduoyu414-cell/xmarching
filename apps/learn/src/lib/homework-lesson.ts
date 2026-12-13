import { beijingToday } from './checkin';
import type { Homework, Review } from './homework';
import { reviewedTarget } from './lesson-cues';
import { emptyTarget, parseTarget } from './review-timing';

type Segment = { id: string; counts: number; bpm: number };
export type LessonPreset = { course: string; lesson: string; set?: string; count?: string };

export function lessonPreset(params: Partial<Record<keyof LessonPreset, string | string[]>>) {
  const { course, lesson, set, count } = params;
  if (typeof course !== 'string' || !course.trim() || typeof lesson !== 'string' || !lesson.trim())
    return;
  return {
    course,
    lesson,
    ...(typeof set === 'string' && set ? { set } : {}),
    ...(typeof count === 'string' ? { count } : {}),
  };
}

export function segmentFields(segment: Segment, count = '1') {
  return {
    set: segment.id,
    from: '1',
    to: String(segment.counts),
    target: count,
    speed: String(segment.bpm),
  };
}

export function segmentTarget(fields: typeof emptyTarget, segments?: Segment[]) {
  const target = parseTarget(fields);
  if (
    !target ||
    (segments && !segments.some((s) => s.id === target.set && s.counts >= target.toCount))
  )
    return null;
  return target;
}

export const assignmentBlock = {
  UNAVAILABLE: '课时未发布或素材尚未就绪，请换一节课。',
  LOCKED: '当前账号还不能学习这节课，请检查课程权限和解锁进度。',
  EMPTY_SCOPE: '这个范围还没有有效学员，请核对成员或更换范围。',
  SCOPE_LOCKED: '部分学员尚无权限或未解锁这节课。可调整范围、选择其他课时或取消关联。',
} as const;

export function practiceHref(task: Pick<Homework, 'id' | 'lesson'>, comment?: string) {
  const { lesson } = task;
  if (!lesson || lesson.accessAllowed === false) return;
  const search = new URLSearchParams({ course: lesson.courseSlug, homework: task.id });
  if (comment) search.set('comment', comment);
  return '/lessons/' + encodeURIComponent(lesson.id) + '?' + search;
}

/** A media offset describes the student's recording only. Rehearsal uses the segment and local beat. */
export function practiceReviews(
  task: Pick<Homework, 'lesson' | 'practiceTarget'>,
  reviews: Pick<Review, 'id' | 'anchor'>[],
) {
  const target = task.practiceTarget;
  if (
    !target ||
    !task.lesson ||
    task.lesson.accessAllowed === false ||
    task.lesson.targetAvailable === false
  )
    return [];
  return reviews.flatMap(({ id, anchor }) => {
    const point = reviewedTarget(anchor, target);
    return point ? [{ id, count: point.targetCount }] : [];
  });
}

export function canSyncLesson(
  task: Pick<Homework, 'eligibleCheckIn' | 'lesson'>,
  now = Date.now(),
) {
  const at = Date.parse(task.lesson?.passedAt ?? '');
  return (
    !task.eligibleCheckIn &&
    task.lesson?.accessAllowed === true &&
    Number.isFinite(at) &&
    beijingToday(at) === beijingToday(now)
  );
}
