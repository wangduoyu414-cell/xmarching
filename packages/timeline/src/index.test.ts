import { describe, expect, it } from 'vitest';
import { beatMs, expandBeats, parseTimeline, TimelineFormatError } from './index';

// 与后端演示课“关节活动开头”同一份拍点表
const joints = {
  lesson: 'demo-joints',
  bpm: 80,
  segments: [
    { from: 0, to: 4, type: 'prep', cue: { 'zh-CN': '并脚、叉腰、背挺直' } },
    {
      from: 4,
      to: 68,
      type: 'exercise',
      id: 'neck_stretch',
      pattern: [
        { dir: 'front', counts: 8 },
        { dir: 'back', counts: 8 },
        { dir: 'left', counts: 8 },
        { dir: 'right', counts: 8 },
      ],
      repeat: 2,
      count_breakdown: { reach: [1, 2], hold: [3, 6], return: [7, 8] },
      camera: [
        { at: 4, preset: 'front' },
        { at: 12, preset: 'side' },
      ],
    },
  ],
};

describe('expandBeats', () => {
  it('把拍点表逐拍展开', () => {
    const sheet = expandBeats(joints);
    expect(sheet.bpm).toBe(80);
    expect(sheet.beats).toHaveLength(68);
    expect(sheet.durationMs).toBe(51_000);
    expect(sheet.beats[0]).toMatchObject({ title: '并脚、叉腰、背挺直', count: 1, phase: 'prep' });
    expect(sheet.beats[4]).toMatchObject({
      title: '颈部活动',
      dir: 'front',
      count: 1,
      phase: 'reach',
      camera: 'front',
    });
    expect(sheet.beats[8]).toMatchObject({ dir: 'front', count: 5, phase: 'hold' });
    expect(sheet.beats[12]).toMatchObject({ dir: 'back', count: 1, camera: 'side' });
    // 第二遍从第 36 拍开始，又是向前
    expect(sheet.beats[36]).toMatchObject({ dir: 'front', count: 1 });
    expect(sheet.beats.map((beat) => beat.index)).toEqual(sheet.beats.map((_, i) => i));
  });

  it('方向的拍数不够时按段的起止补齐', () => {
    const sheet = expandBeats({
      bpm: 60,
      segments: [{ from: 0, to: 10, type: 'exercise', pattern: [{ dir: 'left', counts: 8 }] }],
    });
    expect(sheet.beats).toHaveLength(10);
    expect(sheet.beats[9]).toMatchObject({ index: 9, count: 10 });
  });
});

describe('parseTimeline', () => {
  it('拒绝不合格的拍点表', () => {
    expect(() => parseTimeline(null)).toThrow(TimelineFormatError);
    expect(() => parseTimeline({ bpm: 10, segments: [] })).toThrow('速度');
    expect(() => parseTimeline({ bpm: 80, segments: [{ from: 4, to: 2, type: 'x' }] })).toThrow(
      '起止拍',
    );
    expect(() =>
      parseTimeline({
        bpm: 80,
        segments: [
          { from: 0, to: 8, type: 'a' },
          { from: 4, to: 12, type: 'b' },
        ],
      }),
    ).toThrow('第 2 段');
  });
});

describe('beatMs', () => {
  it('按速度百分比换算每拍时长', () => {
    expect(beatMs(80)).toBe(750);
    expect(beatMs(80, 60)).toBe(1250);
  });
});
