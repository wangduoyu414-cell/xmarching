import { BizException } from '../../common/errors/biz.exception';
import { PlanAnchorDto } from '../ecosystem/shared.dto';
import type {
  HomeworkAlignmentDto,
  HomeworkPracticeTargetDto,
  HomeworkTimingDto,
} from '../ecosystem/learning.dto';

const invalid = (field: string): never => {
  throw new BizException('VALIDATION_FAILED', 400, { field });
};

export function homeworkTarget(target?: HomeworkPracticeTargetDto | null) {
  if (!target) return;
  if (
    !target.set.trim() ||
    target.targetCount < target.fromCount ||
    target.targetCount > target.toCount
  )
    invalid('practiceTarget');
  return {
    set: target.set.trim(),
    fromCount: target.fromCount,
    toCount: target.toCount,
    targetCount: target.targetCount,
    ...(target.bpm != null ? { bpm: target.bpm } : {}),
  };
}

// Count is relative to the first beat of this set, never the beginning of a selected excerpt.
export function homeworkBeatMs(count: number, timing: HomeworkTimingDto) {
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > 100000 ||
    !Number.isSafeInteger(timing.firstBeatMs) ||
    timing.firstBeatMs < 0 ||
    !Number.isFinite(timing.bpm) ||
    timing.bpm < 20 ||
    timing.bpm > 300
  )
    return invalid('timing');
  const ms = Math.round(timing.firstBeatMs + ((count - 1) * 60000) / timing.bpm);
  if (!Number.isSafeInteger(ms)) return invalid('timing');
  return ms;
}

export function homeworkOriginalTiming(
  anchor: PlanAnchorDto | undefined,
  timing: HomeworkTimingDto,
  durationSec?: number | null,
) {
  if (!anchor?.set?.trim() || !anchor.count) return invalid('originalTiming');
  const ms = homeworkBeatMs(anchor.count, timing);
  // Allow a small difference between a teacher's tap and the calculated beat, not a whole beat.
  if (Math.abs(anchor.startMs - ms) > 80) return invalid('originalTiming');
  homeworkAnchor({ startMs: ms }, durationSec);
  return { firstBeatMs: timing.firstBeatMs, bpm: timing.bpm };
}

export function homeworkAlignment(
  alignment: HomeworkAlignmentDto,
  anchor: PlanAnchorDto | undefined,
  originalTiming: HomeworkTimingDto | undefined,
  previousDuration?: number | null,
  currentDuration?: number | null,
) {
  const { mode, currentMs, originalMs, firstBeatMs, bpm } = alignment;
  homeworkAnchor({ startMs: currentMs }, currentDuration);
  if (mode === 'MANUAL') {
    if (firstBeatMs != null || bpm != null) return invalid('alignment');
    if (originalMs != null) homeworkAnchor({ startMs: originalMs }, previousDuration);
    return { mode, currentMs, ...(originalMs != null ? { originalMs } : {}) };
  }
  if (
    mode !== 'BEAT' ||
    !anchor?.count ||
    !originalTiming ||
    firstBeatMs == null ||
    bpm == null ||
    originalMs != null
  )
    return invalid('alignment');
  homeworkOriginalTiming(anchor, originalTiming, previousDuration);
  if (homeworkBeatMs(anchor.count, { firstBeatMs, bpm }) !== currentMs)
    return invalid('alignment.currentMs');
  return { mode, currentMs, firstBeatMs, bpm };
}

export function homeworkFollowUp(outcome: 'IMPROVED' | 'NEEDS_PRACTICE' | 'UNDETERMINED') {
  return outcome === 'NEEDS_PRACTICE' ? 'SECTION' : outcome === 'UNDETERMINED' ? 'IN_PERSON' : null;
}
export function homeworkAnchor(anchor?: PlanAnchorDto, durationSec?: number | null) {
  if (!anchor) return;
  if (
    !Number.isSafeInteger(anchor.startMs) ||
    anchor.startMs < 0 ||
    (anchor.endMs !== undefined &&
      (!Number.isSafeInteger(anchor.endMs) || anchor.endMs < anchor.startMs)) ||
    (durationSec != null && (anchor.endMs ?? anchor.startMs) > durationSec * 1000)
  )
    throw new BizException('VALIDATION_FAILED', 400, { field: 'anchor' });
}
export const homeworkExpiry = (submittedAt: Date, retentionDays: number) =>
  new Date(+submittedAt + retentionDays * 86400000);
