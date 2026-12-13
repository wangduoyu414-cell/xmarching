/** 作业要求和两份媒体的实际定位独立。所有位置都是片内时间，不乘播放器的慢放倍速。 */
export type PracticeTarget = {
  set: string;
  fromCount: number;
  toCount: number;
  targetCount: number;
  bpm?: number;
};
export type Timing = { firstBeatMs: number; bpm: number };
export type ReviewPoint = { set?: string; count?: number; startMs: number };
export type TimingFields = { first: string; speed: string };
export const emptyTiming = { first: '', speed: '' };
export const outcomeLabels = {
  IMPROVED: '落点改善',
  NEEDS_PRACTICE: '仍需练习',
  UNDETERMINED: '无法判断',
} as const;
export const followUpLabels = {
  SECTION: '待分排',
  IN_PERSON: '待当面核对',
  DONE: '跟进已完成',
} as const;

export const emptyTarget = { set: '', from: '1', to: '8', target: '', speed: '' };
export function validCount(n: number) {
  return Number.isInteger(n) && n >= 1 && n <= 100000;
}
function positiveTempo(text: string) {
  if (!/^\d+(?:\.\d+)?$/.test(text.trim())) return null;
  const bpm = Number(text);
  return bpm >= 20 && bpm <= 300 ? bpm : null;
}
export function parseTarget(fields: typeof emptyTarget): PracticeTarget | null {
  const set = fields.set.trim();
  const fromCount = Number(fields.from);
  const toCount = Number(fields.to);
  const targetCount = Number(fields.target);
  const bpm = positiveTempo(fields.speed);
  if (!set || set.length > 200 || (fields.speed.trim() && !bpm)) return null;
  if (
    ![fromCount, targetCount, toCount].every(validCount) ||
    fromCount > targetCount ||
    targetCount > toCount
  )
    return null;
  return { set, fromCount, toCount, targetCount, ...(bpm ? { bpm } : {}) };
}
export function targetText(target: PracticeTarget) {
  return [
    target.set,
    '第 ' + target.fromCount + '–' + target.toCount + ' 拍',
    '重点第 ' + target.targetCount + ' 拍',
    target.bpm ? target.bpm + ' BPM' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}
export function seconds(ms: number) {
  return (ms / 1000).toFixed(ms % 10 === 0 ? 2 : 3);
}
export function pointText(point: ReviewPoint) {
  return [
    point.set,
    point.count ? '第 ' + point.count + ' 拍' : null,
    seconds(point.startMs) + ' 秒',
  ]
    .filter(Boolean)
    .join(' · ');
}
export function secondsToMs(value: string) {
  const text = value.trim();
  if (!/^(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(text)) return null;
  const ms = Math.round(Number(text) * 1000);
  return Number.isSafeInteger(ms) ? ms : null;
}
export function parseTiming({ first, speed }: TimingFields): Timing | null {
  const firstBeatMs = secondsToMs(first);
  const bpm = positiveTempo(speed);
  return firstBeatMs !== null && bpm ? { firstBeatMs, bpm } : null;
}

/** 第 1 拍从所标段落起算，即使只布置其中几拍也不能减去作业起始拍。 */
export function beatMs(timing: Timing, count: number) {
  return Math.round(timing.firstBeatMs + ((count - 1) * 60000) / timing.bpm);
}

export function timedPoint(
  point: ReviewPoint | undefined,
  timing?: Timing,
): point is Required<ReviewPoint> {
  return Boolean(
    point?.set?.trim() &&
    point.count &&
    validCount(point.count) &&
    timing &&
    Number.isSafeInteger(timing.firstBeatMs) &&
    timing.firstBeatMs >= 0 &&
    timing.bpm >= 20 &&
    timing.bpm <= 300 &&
    Math.abs(beatMs(timing, point.count) - point.startMs) <= 80,
  );
}

/** 第 1 拍之前也可能有预备音。靠近片头时只回到片头，不虚构完整一拍。 */
export function leadIn(point: ReviewPoint, timing?: Timing) {
  if (!timing || !timedPoint(point, timing)) return { ms: point.startMs, label: '从点评位置播放' };
  const ms = beatMs(timing, point.count - 1);
  return {
    ms: Math.max(0, ms),
    label:
      ms < 0
        ? '从片头播放'
        : point.count > 1
          ? '从第 ' + (point.count - 1) + ' 拍预备'
          : '提前一拍播放',
  };
}

/** 元数据未知时省略结束时间，片尾保留可点击的单点，已知空文件不接受时间点评。 */
export function commentWindow(at: number, durationMs: number | undefined) {
  if (!Number.isFinite(at) || at < 0 || durationMs === 0) return null;
  const startMs = Math.round(at);
  if (durationMs == null || !Number.isFinite(durationMs) || durationMs < 0) return { startMs };
  const end = Math.floor(durationMs);
  if (startMs > Math.ceil(durationMs) || end <= 0) return null;
  if (startMs >= end) return { startMs: end };
  return { startMs, endMs: Math.min(startMs + 2000, end) };
}
export function inClip(at: number | null | undefined, durationMs?: number): at is number {
  return (
    at != null &&
    Number.isSafeInteger(at) &&
    at >= 0 &&
    durationMs != null &&
    Number.isFinite(durationMs) &&
    durationMs > 0 &&
    at <= durationMs
  );
}

type ReviewMarker = { startMs: number; endMs?: number };

/** 同一刻可以有多条点评，但只停一次。只有明确且片内的结束时间才用于自动暂停。 */
export function reviewMarkers(reviews: readonly { anchor?: ReviewMarker }[], durationMs: number) {
  const markers = new Map<number, ReviewMarker>();
  for (const { anchor } of reviews) {
    if (!anchor || !inClip(anchor.startMs, durationMs)) continue;
    const { startMs, endMs } = anchor;
    const existing = markers.get(startMs);
    if (!existing) markers.set(startMs, { startMs });
    if (inClip(endMs, durationMs) && endMs > (existing?.endMs ?? startMs))
      markers.set(startMs, { startMs, endMs });
  }
  return [...markers.values()].sort((a, b) => a.startMs - b.startMs);
}

export function reviewCursor(markers: readonly ReviewMarker[], ms: number) {
  const after = markers.findIndex((point) => point.startMs > ms);
  const index = after < 0 ? markers.length - 1 : after - 1;
  return {
    previous: markers[index - 1],
    replay: markers[Math.max(index, 0)],
    next: markers[after],
  };
}

type AlignmentInput = {
  mode: 'BEAT' | 'MANUAL';
  point?: ReviewPoint;
  originalTiming?: Timing;
  sameSection: boolean;
  timing: TimingFields;
  originalSeconds: string;
  currentSeconds: string;
  oldDuration?: number;
  newDuration?: number;
};
/** 手动定位不能借用首交秒数。只有老师确认同一段且两次都有稳定速度，才按拍换算。 */
export function comparisonPoints(input: AlignmentInput) {
  const { mode, point, originalTiming, oldDuration, newDuration } = input;
  if (mode === 'MANUAL') {
    const originalMs = secondsToMs(input.originalSeconds);
    const currentMs = secondsToMs(input.currentSeconds);
    return inClip(originalMs, oldDuration) && inClip(currentMs, newDuration)
      ? { mode, originalMs, currentMs }
      : null;
  }
  const timing = parseTiming(input.timing);
  if (!timing || !input.sameSection || !timedPoint(point, originalTiming)) return null;
  const currentMs = beatMs(timing, point.count);
  return inClip(point.startMs, oldDuration) && inClip(currentMs, newDuration)
    ? { mode, currentMs, ...timing }
    : null;
}

/** 已存结果再次按两段当前可播放的时长核验，手动定位缺一处就不联动。 */
export function replayPositions(
  alignment:
    | {
        mode: 'BEAT' | 'MANUAL';
        originalMs?: number;
        currentMs: number;
        firstBeatMs?: number;
        bpm?: number;
      }
    | undefined,
  point: ReviewPoint | undefined,
  originalTiming: Timing | undefined,
  oldDuration?: number,
  newDuration?: number,
) {
  if (!alignment || !inClip(alignment.currentMs, newDuration)) return null;
  const { mode, currentMs, originalMs, firstBeatMs, bpm } = alignment;
  if (mode === 'MANUAL') {
    if (originalMs == null || !inClip(originalMs, oldDuration)) return null;
    return { originalMs, currentMs };
  }
  if (
    !timedPoint(point, originalTiming) ||
    !inClip(point.startMs, oldDuration) ||
    firstBeatMs == null ||
    bpm == null ||
    !timedPoint({ ...point, startMs: currentMs }, { firstBeatMs, bpm })
  )
    return null;
  return { originalMs: point.startMs, currentMs };
}

/** 通知里的两个参数仅用于核对本次作业，不能指定任意媒体或把首交标注投到新片。 */
export function notificationMatches(
  submission: { id: string; primaryCommentId?: string },
  notice?: { submissionId?: string; commentId?: string },
) {
  return Boolean(
    notice?.submissionId &&
    notice.commentId &&
    notice.submissionId === submission.id &&
    notice.commentId === submission.primaryCommentId,
  );
}
