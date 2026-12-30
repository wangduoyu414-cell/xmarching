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
  RECORDING_DISABLED: '当前禁止布置录像或录音作业。请改用打卡，已填内容和配图会保留。',
  EMPTY_SCOPE: '这个范围还没有有效学员，请核对成员或更换范围。',
  CAMP_CLOSED: '学习营尚未开放或已结束，请更换学习营。',
  CAMP_WINDOW: '截止时间须在结营前或结营时。打卡作业的截止时间须晚于开营时间。',
  SCOPE_LOCKED: '部分学员尚无权限或未解锁这节课。可调整范围、选择其他课时或取消关联。',
} as const;

export function checkInHref(task: Pick<Homework, 'id' | 'scopeType' | 'scopeId' | 'teamId'>) {
  const search = new URLSearchParams();
  if (task.scopeType === 'CAMP') search.set('camp', task.scopeId);
  else search.set('team', task.teamId ?? task.scopeId);
  search.set('homework', task.id);
  return '/checkin?' + search;
}

export function returnToHomework(
  id: string | string[] | undefined,
  taskScope: string | undefined,
  scope: string | null,
) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,26}$/.test(id)) return;
  return scope && scope === taskScope && scope !== 'INVALID'
    ? '/homework/' + id + '#submit-practice'
    : undefined;
}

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
