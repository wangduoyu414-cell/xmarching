import { describe, expect, it } from 'vitest';
import {
  beatSchedule,
  detectOnsets,
  mad,
  meanSd,
  median,
  pairHits,
  gradeBeat,
  rhythmScore,
  rhythmReport,
  stability,
  practiceBeats,
  playingHits,
} from './rhythm';

describe('八拍自测', () => {
  it('阈值含边界，按每拍平均计分，没有保底', () => {
    expect([-81, -80, -31, -30, 0, 30, 31, 80, 81, null].map((x) => gradeBeat(x).points)).toEqual([
      20, 60, 60, 100, 100, 100, 60, 60, 20, 0,
    ]);
    expect(rhythmScore(Array(8).fill(null))).toBe(0);
    expect(rhythmScore(Array(8).fill(-50))).toBe(60);
    expect(rhythmScore(Array(8).fill(0))).toBe(100);
  });
  it('平均偏差带符号，最大偏差取绝对值，漏拍计入分母，指标遵守白名单', () => {
    const r = rhythmReport([-90, 30, null, null, null, null, null, null], 120);
    expect(r.score).toBe(15);
    expect(r.completion).toBe(25);
    expect(Object.fromEntries(r.metrics.map((m) => [m.key, m.value]))).toEqual({
      bpm: '120',
      beatCount: '8',
      durationSeconds: '4',
      meanOffsetMs: '-30',
      meanAbsoluteErrorMs: '60',
      maxErrorMs: '90',
    });
  });
  it('静音拍只响预备拍，去掉回声，给出间隔波动和速度快慢', () => {
    const { clicks, beats, all, interval } = practiceBeats(1, 120, false);
    expect(clicks).toHaveLength(4);
    expect(beats).toHaveLength(8);
    expect(practiceBeats(1, 120, true).clicks).toHaveLength(12);
    expect(playingHits(all, beats, interval, 0)).toEqual(beats);
    expect(stability(beats, 120)?.sdMs).toBeCloseTo(0);
    expect(stability([0, 1, 2], 120)?.deltaBpm).toBe(-60);
    expect(stability([0, 0.25, 0.5], 120)?.deltaBpm).toBe(120);
    expect(stability([0, 1], 120)).toBeNull();
  });
});

function randomSource(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function syntheticSignal({
  pulseTimes,
  durationSec = 1.2,
  sampleRate = 48_000,
  decaySec = 0.025,
  noiseLevel = 0.001,
  loudNoiseLevel,
  loudFromSec = 0.1,
  pulseAmplitude = 0.6,
}: {
  pulseTimes: number[];
  durationSec?: number;
  sampleRate?: number;
  decaySec?: number;
  noiseLevel?: number;
  loudNoiseLevel?: number;
  loudFromSec?: number;
  pulseAmplitude?: number;
}) {
  const random = randomSource(0x5eed1234);
  const samples = new Float32Array(Math.round(durationSec * sampleRate));
  for (let index = 0; index < samples.length; index += 1) {
    const time = index / sampleRate;
    const level = loudNoiseLevel !== undefined && time >= loudFromSec ? loudNoiseLevel : noiseLevel;
    samples[index] = (random() * 2 - 1) * level;
  }
  for (const start of pulseTimes) {
    const first = Math.round(start * sampleRate);
    const length = Math.min(samples.length - first, Math.round(sampleRate * 0.3));
    for (let offset = 0; offset < length; offset += 1) {
      const time = offset / sampleRate;
      samples[first + offset]! +=
        Math.sin(2 * Math.PI * 1_800 * time) * Math.exp(-time / decaySec) * pulseAmplitude;
    }
  }
  return { samples, sampleRate };
}

describe('median / mad / meanSd', () => {
  it('处理奇数、偶数和空数组，且不改变输入', () => {
    const values = [3, 1, 2];
    expect(median(values)).toBe(2);
    expect(values).toEqual([3, 1, 2]);
    expect(median([1, 4, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });

  it('计算中位绝对偏差', () => {
    expect(mad([1, 2, 3, 4, 100])).toBe(1);
    expect(mad([5])).toBe(0);
    expect(mad([])).toBeNull();
  });

  it('计算样本标准差，不足两个样本时为 0', () => {
    expect(meanSd([])).toEqual({ mean: null, sd: 0 });
    expect(meanSd([7])).toEqual({ mean: 7, sd: 0 });
    expect(meanSd([1, 2, 3])).toEqual({ mean: 2, sd: 1 });
  });
});

describe('beatSchedule', () => {
  it('全部使用秒排拍', () => {
    const beats = beatSchedule(0.7, 0.6, 3);
    expect(beats).toHaveLength(3);
    beats.forEach((beat, index) => expect(beat).toBeCloseTo(0.7 + index * 0.6, 10));
    expect(beatSchedule(1, 0.5, 0)).toEqual([]);
  });
});

describe('detectOnsets', () => {
  it('固定种子底噪中的短脉冲起点误差不超过 3 ms', () => {
    const expected = [0.2, 0.55, 0.82];
    const { samples, sampleRate } = syntheticSignal({ pulseTimes: expected });
    const actual = detectOnsets(samples, sampleRate, { quietSec: 0.1, minLevel: 0.003 });
    expect(actual).toHaveLength(expected.length);
    actual.forEach((onset, index) => {
      expect(Math.abs(onset - expected[index]!)).toBeLessThanOrEqual(0.003);
    });
  });

  it('衰减余音不会反复产生起点', () => {
    const { samples, sampleRate } = syntheticSignal({
      pulseTimes: [0.25],
      decaySec: 0.12,
    });
    expect(detectOnsets(samples, sampleRate, { quietSec: 0.1, minLevel: 0.003 })).toHaveLength(1);
  });

  it('小于最小间隔的第二次击打被合并', () => {
    const { samples, sampleRate } = syntheticSignal({ pulseTimes: [0.2, 0.3, 0.55] });
    const actual = detectOnsets(samples, sampleRate, {
      quietSec: 0.1,
      minGapSec: 0.15,
      minLevel: 0.003,
    });
    expect(actual).toHaveLength(2);
    expect(Math.abs(actual[0]! - 0.2)).toBeLessThanOrEqual(0.003);
    expect(Math.abs(actual[1]! - 0.55)).toBeLessThanOrEqual(0.003);
  });

  it('纯静音返回空数组', () => {
    expect(detectOnsets(new Float32Array(48_000), 48_000)).toEqual([]);
  });

  it('quietSec 只使用开头安静段估计底噪', () => {
    // 脉冲出现在安静段，之后才变吵：整段中位数被后半段噪声抬高，quietSec 则用开头的安静段
    const { samples, sampleRate } = syntheticSignal({
      pulseTimes: [0.35],
      noiseLevel: 0.0001,
      loudNoiseLevel: 0.03,
      loudFromSec: 0.45,
      pulseAmplitude: 0.05,
    });
    const withQuiet = detectOnsets(samples, sampleRate, { quietSec: 0.05, minLevel: 0.001 });
    const wholeMedian = detectOnsets(samples, sampleRate, { minLevel: 0.001 });
    expect(withQuiet.some((onset) => Math.abs(onset - 0.35) <= 0.003)).toBe(true);
    expect(wholeMedian.some((onset) => Math.abs(onset - 0.35) <= 0.003)).toBe(false);
  });
});

describe('pairHits', () => {
  it('完美命中并扣除设备延迟', () => {
    const result = pairHits([1, 2, 3], [1.05, 2.05, 3.05], {
      windowSec: 0.3,
      latencySec: 0.05,
    });
    expect(result.offsetsMs).toEqual([0, 0, 0]);
    expect(result.extra).toBe(0);
  });

  it('保留全部偏早 50 ms 的正负号', () => {
    expect(pairHits([1, 2], [0.95, 1.95], { windowSec: 0.3 }).offsetsMs).toEqual([-50, -50]);
  });

  it('漏拍返回 null，未配对的多余击打算 extra', () => {
    expect(pairHits([1, 2, 3], [1, 3], { windowSec: 0.3 })).toEqual({
      offsetsMs: [0, null, 0],
      extra: 0,
    });
    expect(pairHits([1, 2], [0.98, 1.02, 2], { windowSec: 0.3 })).toEqual({
      offsetsMs: [-20, 0],
      extra: 1,
    });
  });

  it('使用半开窗口且一次击打只配一拍', () => {
    expect(pairHits([1], [0.7, 1.3], { windowSec: 0.3 })).toEqual({
      offsetsMs: [-300],
      extra: 1,
    });
    expect(pairHits([1, 1.1], [1], { windowSec: 0.3 })).toEqual({
      offsetsMs: [0, null],
      extra: 0,
    });
  });
});
