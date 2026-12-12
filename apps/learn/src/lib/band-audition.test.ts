import { expect, it } from 'vitest';
import { auditionWindow, compareAlignmentMarkers } from './band-audition';
const base = {
  bpm: 120,
  referenceDuration: 30,
  trackDuration: 30,
  referenceOffsetMs: 0,
  offsetMs: 500,
  tail: false,
};
it('正偏移延后、负偏移裁头，对照窗口固定八拍', () => {
  expect(auditionWindow(base)).toEqual({ referenceStart: 0.5, trackStart: 0, seconds: 4 });
  expect(auditionWindow({ ...base, offsetMs: -500 })).toEqual({
    referenceStart: 0,
    trackStart: 0.5,
    seconds: 4,
  });
  expect(auditionWindow({ ...base, tail: true })).toEqual({
    referenceStart: 26,
    trackStart: 25.5,
    seconds: 4,
  });
});

const markers = {
  referenceHead: 2,
  trackHead: 1.5,
  referenceTail: 22,
  trackTail: 21.5,
  referenceDuration: 30,
  trackDuration: 30,
  referenceOffsetMs: 100,
  toleranceMs: 50,
};
it('同拍首尾所需偏移一致时属于整体偏移，并保留参考轨既有偏移', () => {
  expect(compareAlignmentMarkers(markers)).toMatchObject({
    headOffsetMs: 600,
    tailOffsetMs: 600,
    driftMs: 0,
    spanDifferencePercent: 0,
    kind: 'OFFSET',
  });
});
it('首部可齐但末部逐渐落后时提示漂移或标注误差，不伪造自动建议', () => {
  const result = compareAlignmentMarkers({ ...markers, trackTail: 22.5 });
  expect(result).toMatchObject({
    headOffsetMs: 600,
    tailOffsetMs: -400,
    driftMs: -1000,
    kind: 'DRIFT_OR_MARKER_ERROR',
  });
  expect(result?.spanDifferencePercent).toBeCloseTo(5);
  expect(result).not.toHaveProperty('suggestedOffsetMs');
});
it('容差边界明确；负数、倒序、越出音频和缺失数值不出结论', () => {
  expect(compareAlignmentMarkers({ ...markers, trackTail: 21.55 })?.kind).toBe('OFFSET');
  expect(compareAlignmentMarkers({ ...markers, trackTail: 21.551 })?.kind).toBe(
    'DRIFT_OR_MARKER_ERROR',
  );
  for (const change of [
    { trackHead: -1 },
    { trackTail: 1 },
    { referenceTail: 31 },
    { referenceHead: NaN },
    { toleranceMs: -1 },
  ])
    expect(compareAlignmentMarkers({ ...markers, ...change })).toBeNull();
});
it('长度不足、非法速度和无共同八拍时不伪造对照', () => {
  expect(auditionWindow({ ...base, trackDuration: 3 })).toBeNull();
  expect(auditionWindow({ ...base, bpm: NaN })).toBeNull();
  expect(auditionWindow({ ...base, bpm: 0 })).toBeNull();
  expect(auditionWindow({ ...base, referenceOffsetMs: 29000 })).toBeNull();
});
