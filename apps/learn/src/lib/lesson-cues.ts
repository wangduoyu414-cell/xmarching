import { parseTimeline, type TimelineV1 } from '@xmarching/timeline';
import { ApiError } from '@xmarching/api-types';
import type { PracticeTarget } from './review-timing';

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
