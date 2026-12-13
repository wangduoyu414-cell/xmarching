import { describe, expect, it } from 'vitest';
import {
  activeNarrationAt,
  activeTextCueAt,
  isVideoLesson,
  nextQuizCue,
  parseTextCues,
  stageModeOf,
  beatMs,
  expandBeats,
  parseQuizCues,
  parseTimeline,
  parseTimelineV1,
  samplePerformerAt,
  TimelineFormatError,
} from './index';

describe('课时打点', () => {
  const question = (atMs: number, options = '合|分', correctIndex?: string) => ({
    kind: 'QUIZ',
    atMs,
    payload: [
      { key: 'question', value: '第一拍？' },
      { key: 'options', value: options },
      ...(correctIndex === undefined ? [] : [{ key: 'correctIndex', value: correctIndex }]),
    ],
  });

  it('视频和回放共用时钟，明确的舞台类型优先于人数', () => {
    expect(['VIDEO', 'LIVE_REPLAY', 'QUIZ', undefined].map(isVideoLesson)).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(stageModeOf('AVATAR_3D', 4)).toBe('avatar');
    expect(stageModeOf('DRILL_3D', 1)).toBe('drill');
    expect(stageModeOf('QUIZ', 2)).toBe('drill');
    expect(stageModeOf(undefined, 1)).toBe('avatar');
  });
  it('提示按原片的毫秒数展示，默认 4 秒，短提示结束后可恢复长提示', () => {
    const cues = parseTextCues([
      {
        kind: 'TEXT',
        atMs: 1500,
        durationMs: 500,
        label: '队形',
        payload: [{ key: 'text', value: '保持间距' }],
      },
      { kind: 'TEXT', atMs: 500, label: '收肩' },
      { kind: 'TEXT', atMs: 500, label: '  ' },
      { kind: 'VIDEO', label: '片头' },
    ]);
    expect(cues).toHaveLength(2);
    expect(activeTextCueAt(cues, 499)).toBeUndefined();
    expect(activeTextCueAt(cues, 500)?.text).toBe('收肩');
    expect(activeTextCueAt(cues, 1500)?.text).toBe('保持间距');
    expect(activeTextCueAt(cues, 2000)?.text).toBe('收肩');
    expect(activeTextCueAt(cues, 4500)).toBeUndefined();
  });
  it('跳播、片首和同刻多题都先处理更早的未答题', () => {
    const cues = parseQuizCues([question(3000), question(0), question(3000, '合,分', '1')]);
    const answered = new Set<string>();
    expect(nextQuizCue(cues, 0, answered)?.id).toBe('quiz-1');
    expect(nextQuizCue(cues, 9000, answered)?.id).toBe('quiz-1');
    answered.add('quiz-1');
    expect(nextQuizCue(cues, 2999, answered)).toBeUndefined();
    expect(nextQuizCue(cues, 3000, answered)?.id).toBe('quiz-0');
    answered.add('quiz-0');
    expect(nextQuizCue(cues, 3000, answered)?.correctIndex).toBe(1);
    answered.add('quiz-2');
    expect(nextQuizCue(cues, 9000, answered)).toBeUndefined();
  });
  it('忽略空选项、无效选项和越界答案，旧题缺省取第一个选项', () => {
    expect(parseQuizCues([question(0)])[0]?.correctIndex).toBe(0);
    expect(
      parseQuizCues([
        question(-1),
        question(0, 'A'),
        question(0, 'A| A'),
        question(0, 'A|'),
        question(0, '["A",null]'),
        ...['-1', '2', '1.2', '0x1', ''].map((index) => question(0, '甲|乙', index)),
      ]),
    ).toEqual([]);
  });
});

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

  it('方向总拍数与重复次数须符合本段起止拍', () => {
    const segment = { from: 0, to: 10, type: 'exercise', pattern: [{ dir: 'left', counts: 5 }] };
    expect(() => expandBeats({ bpm: 60, segments: [segment] })).toThrow('总拍数');
    expect(() => expandBeats({ bpm: 60, segments: [{ ...segment, repeat: 1000000000 }] })).toThrow(
      '重复',
    );
    expect(expandBeats({ bpm: 60, segments: [{ ...segment, repeat: 2 }] }).beats).toHaveLength(10);
    expect(() =>
      expandBeats({ bpm: 60, segments: [{ ...segment, pattern: [{ dir: 'left', counts: -1 }] }] }),
    ).toThrow('方向');
  });
  it('兼容仅列关键队形的时间轴，保留绝对拍号和 20–300 BPM 边界', () => {
    const sets = [
      { id: 'start', count: 0 },
      { id: 'end', count: 16 },
    ];
    expect(parseTimelineV1({ bpm: 20, sets }).totalBeats).toBe(16);
    expect(parseTimelineV1({ bpm: 300, sets, segments: [] }).totalBeats).toBe(16);
    expect(() => parseTimelineV1({ bpm: 301, sets })).toThrow('速度');
    expect(() => parseTimelineV1({ bpm: 60, sets: [{ id: 'A', count: 0 }] })).toThrow('分段');
    expect(() => parseTimelineV1({ bpm: 60, sets: [{ id: 'A', count: 1.1 }] })).toThrow('拍号');
    const sheet = expandBeats({ bpm: 60, segments: [{ type: 'exercise', from: 3, to: 6 }] });
    expect(sheet.beats).toHaveLength(6);
    expect(sheet.beats[3]).toMatchObject({ index: 3, count: 1 });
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

describe('XM_TIMELINE_V1 3D & QUIZ 解析', () => {
  const sampleV1 = {
    bpm: 80,
    meter: '4/4',
    avatar: 'drummer-01',
    field: { width: 24, depth: 16, unit: 'm' },
    sets: [
      { id: 'A', count: 0 },
      { id: 'B', count: 32 },
    ],
    tracks: {
      narration: [{ from: 0, to: 8, text: { 'zh-CN': '听稳拍点，保持间距' } }],
      performers: [
        {
          id: 'p0',
          section: 'PERCUSSION',
          positions: { A: [-3, 0], B: [-3, 4] },
          actions: [{ from: 0, to: 32, clip: 'march_in_place' }],
        },
      ],
    },
    segments: [{ id: 'march_in_place', from: 0, to: 32, type: 'exercise' }],
  };

  it('按拍号插值队员坐标与旁白', () => {
    const tl = parseTimelineV1(sampleV1);
    expect(tl.field).toEqual({ width: 24, depth: 16, unit: 'm' });
    expect(tl.performers).toHaveLength(1);
    const mid = samplePerformerAt(tl.performers[0]!, tl.sets, 16);
    expect(mid.x).toBeCloseTo(-3);
    expect(mid.z).toBeCloseTo(2);
    expect(mid.moving).toBe(true);
    expect(activeNarrationAt(tl.narration, 4)).toBe('听稳拍点，保持间距');
    expect(activeNarrationAt(tl.narration, 12)).toBe('');
  });

  it('解析 cues 中的 QUIZ 练习自测题', () => {
    const quizzes = parseQuizCues([
      {
        atMs: 0,
        durationMs: 24000,
        kind: 'QUIZ',
        label: '预备拍自测',
        payload: [
          { key: 'question', value: '4/4 拍每小节有几拍？' },
          { key: 'options', value: '["三拍","四拍"]' },
          { key: 'correctIndex', value: '1' },
          { key: 'explanation', value: '每小节四拍。' },
        ],
      },
    ]);
    expect(quizzes).toHaveLength(1);
    expect(quizzes[0]).toMatchObject({
      question: '4/4 拍每小节有几拍？',
      options: ['三拍', '四拍'],
      correctIndex: 1,
    });
  });
});
