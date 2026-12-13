import { parseTimeline, type TimelineQuizCue, type TimelineV1 } from '@xmarching/timeline';
import { ApiError } from '@xmarching/api-types';
import type { PracticeTarget } from './review-timing';

/** Only checked choices count. Keep the server's published order, including unanswered slots. */
export function checkedAnswers(cues: readonly TimelineQuizCue[], checked: Record<string, number>) {
  const answers = cues.map((cue) => checked[cue.id] ?? -1);
  const solved = new Set(
    cues.filter((q, index) => answers[index] === q.correctIndex).map((q) => q.id),
  );
  return { answers, solved };
}

/** The final video frame may be slightly shorter than the rounded lesson duration. */
export function cueClock(positionMs: number, durationMs: number) {
  return durationMs > 0 && positionMs >= durationMs ? Infinity : Math.round(positionMs);
}

/** Only lessons without a media clock finish by answering the final question. */
export function answerPosition(
  positionMs: number,
  durationMs: number,
  quizOnly: boolean,
  allCorrect: boolean,
) {
  if (quizOnly) return allCorrect ? Math.ceil(durationMs / 1000) : 0;
  return positionMs >= durationMs ? Math.ceil(durationMs / 1000) : positionMs / 1000;
}

/** A revision can change while the learner stays on the same page. For video the media duration wins. */
export function playbackRevision(
  usesTimeline: boolean,
  lessonSeconds: number,
  published?: { durationSec: number; version: number },
) {
  const durationSec = usesTimeline
    ? published?.durationSec || lessonSeconds
    : lessonSeconds || published?.durationSec || 0;
  return { durationSec, timelineVersion: published?.version };
}

/** A successful HTTP response with completed=false is expected before the end or with wrong answers. */
export function completionExpected(
  request: { positionSec: number; durationSec?: number; quizAnswers?: number[] },
  quizzes: readonly TimelineQuizCue[],
) {
  const { positionSec, durationSec, quizAnswers } = request;
  return (
    !!durationSec &&
    positionSec >= durationSec &&
    quizzes.every((q, index) => quizAnswers?.[index] === q.correctIndex)
  );
}

/** Never fall back to the original assignment when the server invalidates its target. */
export function lessonPracticeTarget(
  task: {
    lesson: { targetAvailable?: boolean; accessAllowed?: boolean } | null;
    practiceTarget?: PracticeTarget;
  } | null,
  point?: { set?: string; count?: number },
) {
  const unavailable = task?.lesson?.targetAvailable === false;
  const original =
    task?.lesson && !unavailable && task.lesson.accessAllowed !== false
      ? task.practiceTarget
      : undefined;
  const reviewTarget = reviewedTarget(point, original);
  return { unavailable, target: reviewTarget ?? original, reviewTarget };
}

/** A comment can only refer to a beat in this exact assignment, never to the upload's media time. */
export function reviewedTarget(
  point: { set?: string; count?: number } | undefined,
  target?: PracticeTarget,
): PracticeTarget | null {
  const count = point?.count;
  if (!point?.set?.trim() || count == null || !Number.isInteger(count) || count < 1) return null;
  if (!target || target.set !== point.set || count < target.fromCount || count > target.toCount)
    return null;
  return { ...target, targetCount: count };
}

export function assignmentAtBeat(data: unknown, beat: number) {
  if (!Number.isInteger(beat) || beat < 0) return null;
  try {
    const { segments } = parseTimeline(data);
    const segment = segments.find((s) => s.from <= beat && beat < s.to);
    const id = segment?.id;
    if (!segment || !id || id.trim() !== id || segments.filter((s) => s.id === id).length !== 1)
      return null;
    return { set: id, count: beat - segment.from + 1 };
  } catch {
    return null;
  }
}

type TimelineReceipt = {
  id: string;
  lessonId: string;
  status: string;
  version: number;
  checksum: string;
};

/** A cached payload is never enough after an authorization/read failure. */
export function lessonCueContext(input: {
  lessonId: string;
  timelineId?: string;
  actorId?: string;
  accessAllowed: boolean;
  playSucceeded: boolean;
  timelineSucceeded: boolean;
  receipt?: TimelineReceipt;
}) {
  const r = input.receipt;
  if (
    !input.accessAllowed ||
    !input.playSucceeded ||
    !input.timelineSucceeded ||
    !r ||
    r.lessonId !== input.lessonId ||
    (input.timelineId != null && r.id !== input.timelineId) ||
    r.status !== 'PUBLISHED'
  )
    return null;
  return JSON.stringify([input.actorId ?? null, input.lessonId, r.id, r.version, r.checksum]);
}

/** Read only IDs already present in the authorized timeline, never a membership directory. */
export function lessonCueSeats(timeline: TimelineV1) {
  const ids = timeline.performers.map((performer) => performer.id);
  if (!ids.length || !timeline.sets.length) return [];
  if (ids.some((id) => !id.trim()) || new Set(ids).size !== ids.length) return [];
  if (new Set(timeline.sets.map((s) => s.id)).size !== timeline.sets.length) return [];
  return timeline.performers
    .filter((p) => timeline.sets.some((s) => Object.hasOwn(p.positions, s.id)))
    .map((p) => p.id);
}

/** Only the published segment ID anchors a task. A formation name or BPM alone is insufficient. */
export function lessonTargetBeat(data: unknown, target: PracticeTarget) {
  const { set, fromCount, targetCount, toCount } = target;
  if (
    !set.trim() ||
    ![fromCount, targetCount, toCount].every(Number.isInteger) ||
    fromCount < 1 ||
    fromCount > targetCount ||
    targetCount > toCount
  )
    return null;
  try {
    const matches = parseTimeline(data).segments.filter((s) => s.id === set);
    if (matches.length !== 1 || toCount > matches[0].to - matches[0].from) return null;
    return matches[0].from + targetCount - 1;
  } catch {
    return null;
  }
}

/** The last frame belongs to the last beat, even at a 32-beat page boundary. */
export function lessonCuePage(beat: number, total: number) {
  const index = Math.max(0, Math.min(total - 1, Math.floor(beat)));
  return { count: index + 1, from: Math.floor(index / 32) * 32 };
}

/** 课时进度以原速秒数记录。核实过的作业拍优先，片尾或越界的旧进度从头开始。 */
export function lessonStartBeat(
  timeline: Pick<TimelineV1, 'bpm' | 'totalBeats'>,
  resumeAt = 0,
  targetBeat?: number | null,
) {
  if (
    targetBeat != null &&
    Number.isInteger(targetBeat) &&
    targetBeat >= 0 &&
    targetBeat < timeline.totalBeats
  )
    return targetBeat;
  const beat = (resumeAt * timeline.bpm) / 60;
  return beat > 0 && beat < timeline.totalBeats - 0.05 ? beat : 0;
}

export function playbackDenial(error: unknown) {
  if (!(error instanceof ApiError)) return null;
  if (error.code === 'PLAYBACK_TAKEN_OVER')
    return '此账号已在其他窗口或设备播放，或播放凭证已过期。重新播放会停止另一处播放。';
  if (error.status === 401) return '登录已失效，请重新登录后再播放。';
  if (error.status === 404 || error.status === 410) return '这节课已下线或暂不可用。';
  if (
    error.status === 403 ||
    error.code === 'MEMBERSHIP_REQUIRED' ||
    error.code === 'FEATURE_DISABLED'
  )
    return '当前账号的学习权限已变更，请回到课程页核对。';
  return null;
}

export type LessonCueSelection = { context: string; id: string; from: number };
export function currentLessonSeat(
  selection: LessonCueSelection | null,
  context: string,
  seats: string[],
) {
  return selection?.context === context && seats.includes(selection.id) ? selection : null;
}
