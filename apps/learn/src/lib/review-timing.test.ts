import { describe, expect, it } from 'vitest';
import {
  beatMs,
  commentWindow,
  comparisonPoints,
  emptyTarget,
  emptyTiming,
  leadIn,
  notificationMatches,
  parseTarget,
  parseTiming,
  pointText,
  seconds,
  secondsToMs,
  targetText,
  timedPoint,
} from './review-timing';

const point = { set: '第 2 段 · 第 3 个八拍', count: 5, startMs: 4500 };
const originalTiming = { firstBeatMs: 2000, bpm: 96 };
const practice = {
  mode: 'BEAT' as const,
  point,
  originalTiming,
  sameSection: true,
  timing: { first: '0.75', speed: '120' },
  originalSeconds: '4.50',
  currentSeconds: '',
  oldDuration: 10000,
  newDuration: 10000,
};

describe('作业段落、速度要求与首交定位', () => {
  it('未指定速度时只记录段落与拍号，所选练习段起点不替代第 1 拍', () => {
    const f = { ...emptyTarget, set: ' ' + point.set, from: '3', target: '5' };
    expect(parseTarget(f)).toEqual({ set: point.set, fromCount: 3, targetCount: 5, toCount: 8 });
    expect(targetText(parseTarget(f)!)).not.toContain('BPM');
    expect(targetText(parseTarget({ ...f, speed: '96' })!)).toContain('96 BPM');
    expect(beatMs(originalTiming, 5)).toBe(4500);
    for (const invalid of [
      { set: ' ' },
      { from: '6' },
      { target: '0' },
      { target: '3.5' },
      { to: '100001' },
      { speed: '300.1' },
    ])
      expect(parseTarget({ ...f, ...invalid })).toBeNull();
  });
  it('秒数四舍五入到毫秒，允许 0 秒起拍和小数 BPM，不把空值当 0', () => {
    expect(parseTiming({ first: '0', speed: '98.5' })).toEqual({ firstBeatMs: 0, bpm: 98.5 });
    expect(secondsToMs('.75')).toBe(750);
    expect(seconds(4500)).toBe('4.50');
    expect(seconds(3875)).toBe('3.875');
    expect(pointText(point)).toContain('第 5 拍 · 4.50 秒');
    for (const text of [' ', '-1', 'NaN', '1e3', '0.0001']) expect(secondsToMs(text)).toBeNull();
    for (const speed of ['0', '19', '301', '', 'Infinity'])
      expect(parseTiming({ first: '0', speed })).toBeNull();
  });
  it('学生从第 4 拍预备，缺少速度或段落时仅回到真实标注位置', () => {
    expect(leadIn(point, originalTiming)).toEqual({ ms: 3875, label: '从第 4 拍预备' });
    expect(leadIn(point).ms).toBe(4500);
    expect(leadIn({ ...point, set: ' ' }, originalTiming).ms).toBe(4500);
    expect(leadIn({ ...point, startMs: 100, count: 1 }, { bpm: 120, firstBeatMs: 100 })).toEqual({
      ms: 0,
      label: '从片头播放',
    });
    expect(timedPoint({ ...point, startMs: 4580 }, originalTiming)).toBe(true);
    expect(timedPoint({ ...point, startMs: 4581 }, originalTiming)).toBe(false);
    expect(timedPoint({ ...point, count: 5.5 }, originalTiming)).toBe(false);
  });
  it('通知必须同时对应本人当前提交和选中的主点评，过时的首交通知不能定位重交', () => {
    const notice = { submissionId: 'first', commentId: 'marked' };
    expect(notificationMatches({ id: 'first', primaryCommentId: 'marked' }, notice)).toBe(true);
    expect(notificationMatches({ id: 'second', primaryCommentId: 'marked' }, notice)).toBe(false);
    expect(notificationMatches({ id: 'first', primaryCommentId: 'other' }, notice)).toBe(false);
    expect(notificationMatches({ id: 'first' }, {})).toBe(false);
  });
});

describe('视频和音频片尾的锚点', () => {
  it('保留完整两秒或裁到片尾，精确片尾只存单点，时长未知也只传起点', () => {
    expect(commentWindow(7000, 10000)).toEqual({ startMs: 7000, endMs: 9000 });
    expect(commentWindow(9000, 10000)).toEqual({ startMs: 9000, endMs: 10000 });
    expect(commentWindow(10000, 10000)).toEqual({ startMs: 10000 });
    expect(commentWindow(9999, 10000.6)).toEqual({ startMs: 9999, endMs: 10000 });
    expect(commentWindow(10001, 10000.6)).toEqual({ startMs: 10000 });
    for (const duration of [NaN, Infinity, undefined])
      expect(commentWindow(9000, duration)).toEqual({ startMs: 9000 });
    expect(commentWindow(0, 0)).toBeNull();
    expect(commentWindow(10001, 10000)).toBeNull();
    expect(commentWindow(-1, 10000)).toBeNull();
  });
});

describe('同段复核', () => {
  it('首交 4.50 秒，重交 2.75 秒。按拍时只上传重交速度与位置', () => {
    expect(comparisonPoints(practice)).toEqual({
      mode: 'BEAT',
      firstBeatMs: 750,
      bpm: 120,
      currentMs: 2750,
    });
  });
  it('段落或起拍不可靠、旧片过期、素材未加载、定位越界时不提供自动定位', () => {
    for (const change of [
      { sameSection: false },
      { originalTiming: undefined },
      { point: undefined },
      { point: { ...point, set: '' } },
      { timing: emptyTiming },
      { oldDuration: undefined },
      { oldDuration: 0 },
      { newDuration: 2749 },
      { newDuration: Infinity },
      { oldDuration: 4499 },
    ]) {
      expect(comparisonPoints({ ...practice, ...change })).toBeNull();
    }
  });
  it('变速时两处都需教师定位，不能把空字段自动替换为首交时刻或速度', () => {
    const manual = { ...practice, mode: 'MANUAL' as const, point: undefined, sameSection: false };
    expect(comparisonPoints(manual)).toBeNull();
    expect(
      comparisonPoints({ ...manual, originalSeconds: '4.612', currentSeconds: '2.8' }),
    ).toEqual({
      mode: 'MANUAL',
      originalMs: 4612,
      currentMs: 2800,
    });
    expect(comparisonPoints({ ...manual, currentSeconds: '11' })).toBeNull();
  });
});
