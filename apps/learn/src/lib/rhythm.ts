export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/** 中位绝对偏差（MAD），用于描述一串延迟测量的离散程度。 */
export function mad(values: readonly number[]): number | null {
  const center = median(values);
  if (center === null) return null;
  return median(values.map((value) => Math.abs(value - center)));
}

/** 平均值与样本标准差；不足两个样本时标准差为 0。 */
export function meanSd(values: readonly number[]): { mean: number | null; sd: number } {
  if (values.length === 0) return { mean: null, sd: 0 };
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  if (values.length < 2) return { mean, sd: 0 };
  const variance =
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1);
  return { mean, sd: Math.sqrt(variance) };
}

export function beatSchedule(startSec: number, intervalSec: number, count: number): number[] {
  return Array.from({ length: Math.max(0, count) }, (_, index) => startSec + index * intervalSec);
}

export type OnsetOptions = {
  minGapSec?: number;
  quietSec?: number;
  ratio?: number;
  minLevel?: number;
};

/**
 * 在整段收音中查找短促击打的起点，输入与输出时间均为秒。
 * 1 ms 末尾滑动窗的均方根用累加和计算；先测底噪，再同时检查绝对能量与 10 ms 突增量。
 */
export function detectOnsets(
  samples: ArrayLike<number>,
  sampleRate: number,
  { minGapSec = 0.15, quietSec, ratio = 6, minLevel = 0.01 }: OnsetOptions = {},
): number[] {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new RangeError('sampleRate must be positive');
  }
  const length = samples.length;
  if (length === 0) return [];

  const sums = new Float64Array(length + 1);
  for (let index = 0; index < length; index += 1) {
    const value = samples[index]!;
    sums[index + 1] = sums[index]! + value * value;
  }

  const windowFrames = Math.max(1, Math.round(sampleRate * 0.001));
  const envelope = new Float64Array(length);
  for (let index = 0; index < length; index += 1) {
    const end = index + 1;
    const start = Math.max(0, end - windowFrames);
    envelope[index] = Math.sqrt((sums[end]! - sums[start]!) / (end - start));
  }

  const quietFrames =
    quietSec === undefined
      ? length
      : Math.max(1, Math.min(length, Math.round(quietSec * sampleRate)));
  const noise = median(Array.from(envelope.subarray(0, quietFrames))) ?? 0;
  const triggerLevel = Math.max(minLevel, noise * ratio);
  const lookbackFrames = Math.max(1, Math.round(sampleRate * 0.01));
  const minGapFrames = Math.max(0, Math.round(minGapSec * sampleRate));
  const onsets: number[] = [];
  let lastOnsetFrame = -Infinity;

  for (let index = 1; index < length; index += 1) {
    const previousIndex = Math.max(0, index - lookbackFrames);
    const previous = envelope[previousIndex]!;
    if (
      envelope[index]! < triggerLevel ||
      envelope[index]! < previous * 3 ||
      index - lastOnsetFrame < minGapFrames
    ) {
      continue;
    }

    // 触发通常比真实起点晚一点；最多回退 10 ms，停在刚越过释放阈值的位置。
    const releaseLevel = Math.max(noise * 2, previous * 1.5);
    const earliest = Math.max(0, index - lookbackFrames);
    let onsetFrame = earliest;
    for (let cursor = index; cursor >= earliest; cursor -= 1) {
      if (envelope[cursor]! < releaseLevel) {
        onsetFrame = Math.min(index, cursor + 1);
        break;
      }
    }
    if (onsetFrame - lastOnsetFrame >= minGapFrames) {
      onsets.push(onsetFrame / sampleRate);
      lastOnsetFrame = onsetFrame;
    }
  }
  return onsets;
}

export type HitPairs = {
  offsetsMs: (number | null)[];
  extra: number;
};

/** 每拍只配半开窗口 [-windowSec, windowSec) 内最近的一次击打，一次击打不会重复配对。 */
export function pairHits(
  beats: readonly number[],
  hits: readonly number[],
  { windowSec, latencySec = 0 }: { windowSec: number; latencySec?: number },
): HitPairs {
  const epsilon = 1e-9;
  const used = new Set<number>();
  const offsetsMs = beats.map((beat) => {
    let nearestIndex = -1;
    let nearestOffset = 0;
    for (let index = 0; index < hits.length; index += 1) {
      if (used.has(index)) continue;
      const offset = hits[index]! - latencySec - beat;
      if (offset < -windowSec - epsilon || offset >= windowSec - epsilon) continue;
      if (
        nearestIndex === -1 ||
        Math.abs(offset) < Math.abs(nearestOffset) ||
        (Math.abs(offset) === Math.abs(nearestOffset) && offset < nearestOffset)
      ) {
        nearestIndex = index;
        nearestOffset = offset;
      }
    }
    if (nearestIndex === -1) return null;
    used.add(nearestIndex);
    const ms = Math.round(nearestOffset * 1_000_000) / 1000;
    return ms === 0 ? 0 : ms;
  });
  return { offsetsMs, extra: hits.length - used.size };
}

export const RHYTHM_RULE = {
  exactMs: 30,
  closeMs: 80,
  exact: 100,
  close: 60,
  far: 20,
  missed: 0,
} as const;

export function gradeBeat(offset: number | null) {
  const r = RHYTHM_RULE;
  if (offset === null) return { label: '漏拍', points: r.missed };
  if (Math.abs(offset) <= r.exactMs) return { label: '准', points: r.exact };
  if (Math.abs(offset) <= r.closeMs)
    return { label: offset < 0 ? '稍早' : '稍晚', points: r.close };
  return { label: offset < 0 ? '明显早' : '明显晚', points: r.far };
}

export function rhythmScore(offsetsMs: readonly (number | null)[]) {
  if (!offsetsMs.length) return 0;
  return offsetsMs.reduce<number>((sum, x) => sum + gradeBeat(x).points, 0) / offsetsMs.length;
}

/** 静音拍只比较实际击打之间的间隔，包含漏拍或多敲造成的长短间隔。 */
export function stability(hitsSec: readonly number[], bpm: number) {
  if (hitsSec.length < 3) return null;
  const intervals = hitsSec.slice(1).map((hit, i) => (hit - hitsSec[i]!) * 1000);
  const { mean, sd } = meanSd(intervals);
  if (!mean || mean <= 0) return null;
  return { sdMs: sd, deltaBpm: 60000 / mean - bpm, count: hitsSec.length };
}

export function rhythmReport(offsets: readonly (number | null)[], bpm: number) {
  const hits = offsets.filter((x): x is number => x !== null);
  const abs = hits.map(Math.abs);
  const values = {
    bpm,
    beatCount: offsets.length,
    durationSeconds: (offsets.length * 60) / bpm,
    ...(hits.length
      ? {
          meanOffsetMs: meanSd(hits).mean!,
          meanAbsoluteErrorMs: meanSd(abs).mean!,
          maxErrorMs: Math.max(...abs),
        }
      : {}),
  };
  return {
    kind: 'RHYTHM' as const,
    score: rhythmScore(offsets),
    completion: offsets.length ? (100 * hits.length) / offsets.length : 0,
    metrics: Object.entries(values).map(([key, v]) => ({
      key,
      value: String(Math.round(v * 1000) / 1000),
    })),
  };
}

export function practiceBeats(now: number, bpm: number, audible: boolean) {
  const interval = 60 / bpm;
  const all = beatSchedule(now + 0.65, interval, 12);
  const beats = all.slice(4);
  return { interval, all, beats, clicks: audible ? all : all.slice(0, 4) };
}

/** 先裁掉预备拍，避免把预备拍回声算入额外击打。 */
export function playingHits(
  hits: readonly number[],
  beats: readonly number[],
  interval: number,
  latencySec: number,
) {
  const start = beats[0]! - interval / 2 + latencySec;
  const end = beats[beats.length - 1]! + interval / 2 + latencySec;
  return hits.filter((t) => t >= start && t < end);
}
