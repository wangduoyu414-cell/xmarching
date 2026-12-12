import type { TimelineV1 } from '@xmarching/timeline';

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
  return ids;
}

export type LessonCueSelection = { context: string; id: string; from: number };
export function currentLessonSeat(
  selection: LessonCueSelection | null,
  context: string,
  seats: string[],
) {
  return selection?.context === context && seats.includes(selection.id) ? selection : null;
}
