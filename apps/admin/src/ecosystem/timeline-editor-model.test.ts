import { describe, expect, it } from 'vitest';
import { parseQuizCues, parseTimelineV1, uniformHex } from '@xmarching/timeline';
import {
  changeStageRole,
  changeUniformColor,
  field,
  newCue,
  nextSegmentId,
  placeCue,
  practiceTemplate,
  publicationIssue,
  readDraft,
  readImport,
  removeOption,
  serialize,
  segmentIdIssue,
  timelineEndMs,
  toBeat,
  toMs,
  uniformInputHex,
  uniformSection,
  validateCues,
  withFields,
} from './timeline-editor-model';

describe('timeline editor', () => {
  it('六位色值兼容手输及带井号粘贴，不完整或非法输入不提交', () => {
    expect(uniformInputHex('A0bc1D')).toBe('#A0BC1D');
    expect(uniformInputHex(' #a0bc1d ')).toBe('#A0BC1D');
    for (const value of ['', '###123456', 'a0b', '12345', '12345z', '11223344']) {
      expect(uniformInputHex(value)).toBeUndefined();
    }
  });
  it('同声部人数与批量范围一致，编号分组、自定义声部和默认角色相互独立', () => {
    const performers = [
      'A 组',
      'B 组',
      'MARCHER',
      'A 组',
      'BRASS_1',
      'BRASS_2',
      'BRASS',
      'BRASS_1',
      'trumpet-02',
      'BRASS_A',
      'BRASS_B',
      undefined,
      undefined,
    ].map((section, i) => ({ id: String(i), section }));
    const data = { tracks: { performers } };
    const expected = [[0, 3], [1], [2], [4, 7], [5], [6, 8], [9], [10], [11], [12]];
    for (const group of expected)
      for (const index of group) {
        expect([...uniformSection(performers, index)]).toEqual(group);
        const updated = changeUniformColor(data, '#123456', index, true);
        const changed = updated.tracks as { performers: { uniformColor?: string }[] };
        expect(changed.performers.flatMap((m, i) => (m.uniformColor ? [i] : []))).toEqual(group);
      }
  });
  it('单人改色只写示范员，换角色保留自定义色，恢复默认彻底移除字段', () => {
    const data = practiceTemplate({ kind: 'AVATAR_3D' }, 'zh-CN').data!;
    const colored = changeUniformColor(data, '#a0b2c4');
    expect(colored).toEqual({ ...data, uniformColor: '#A0B2C4' });
    expect(data).not.toHaveProperty('uniformColor');
    const changed = changeStageRole(colored, 'CONDUCTOR');
    expect(parseTimelineV1(changed).uniformColor).toBe('#A0B2C4');
    const reset = changeUniformColor(changed, undefined);
    expect(reset).not.toHaveProperty('uniformColor');
    expect(uniformHex('CONDUCTOR', reset.uniformColor)).toBe('#FFFAEC');
    for (const invalid of ['#abcd', '#ffffff00', '112233', '#12345g', '']) {
      expect(changeUniformColor(colored, invalid)).toBe(colored);
    }
  });
  it('默认只改当前席位，指定批量后仅相同声部生效，兼容旧乐器代号', () => {
    const data = practiceTemplate({ kind: 'DRILL_3D' }, 'zh-CN').data!;
    const performers = [
      { id: 'A', section: 'BRASS', positions: { A: [0, 1] }, actions: [] },
      { id: 'B', section: 'trumpet-02', positions: { A: [1, 1] }, uniformColor: '#222222' },
      { id: 'C', section: 'GUARD', positions: { A: [2, 1] }, uniformColor: '#333333' },
    ];
    const tracks = { performers, narration: [{ from: 0, to: 4, text: { 'zh-CN': '预备' } }] };
    const original = { ...data, tracks, uniformColor: '#888888', xmarchingLicense: { team: 'A' } };
    const single = changeUniformColor(original, '#000000', 0);
    const colors = (row: unknown) => parseTimelineV1(row).performers.map((p) => p.uniformColor);
    expect(colors(single)).toEqual(['#000000', '#222222', '#333333']);
    expect(colors(changeStageRole(single, 'PIT', 0))).toEqual(colors(single));
    expect(colors(original)).toEqual([undefined, '#222222', '#333333']);
    const batch = changeUniformColor(single, '#abcdef', 0, true);
    expect(batch).toEqual({
      ...original,
      tracks: {
        ...tracks,
        performers: [
          { ...performers[0], uniformColor: '#ABCDEF' },
          { ...performers[1], uniformColor: '#ABCDEF' },
          performers[2],
        ],
      },
    });
    const reset = changeUniformColor(batch, undefined, 1, true);
    expect(colors(reset)).toEqual([undefined, undefined, '#333333']);
    expect((reset.tracks as typeof tracks).performers[1]).not.toHaveProperty('uniformColor');
    expect(changeUniformColor(original, '#000000', 20, true)).toBe(original);
  });
  it('更换示范角色或单个席位时不改动授权、拍段、点位及其他声部', () => {
    const data = practiceTemplate({ kind: 'DRILL_3D' }, 'zh-CN').data!;
    const original = { ...data, xmarchingLicense: { season: 'A', team: 'X' } };
    const solo = changeStageRole(original, 'GUARD');
    expect(solo).toEqual({ ...original, avatar: 'guard-01' });
    const updated = changeStageRole(original, 'CONDUCTOR', 1);
    const parsed = parseTimelineV1(updated, 'zh-CN');
    expect(parsed.performers.map((p) => p.section)).toEqual([
      'PERCUSSION',
      'CONDUCTOR',
      'WOODWIND',
      'GUARD',
    ]);
    expect(parsed.performers[1].positions).toEqual({ A: [-1, -2], Start: [-1, -2], B: [-1, 2] });
    expect(parseTimelineV1(original, 'zh-CN').performers[1].section).toBe('BRASS');
    expect(updated.xmarchingLicense).toBe(original.xmarchingLicense);
    expect(updated.segments).toBe(data.segments);
    expect(changeStageRole(original, 'PIT', 9)).toBe(original);
  });
  it('导入带题目的原始文件，编辑后保留授权、其它轨道、多语和扩展字段', () => {
    const draft = practiceTemplate({ kind: 'DRILL_3D' }, 'zh-CN');
    const data = {
      ...draft.data,
      xmarchingLicense: { buyer: 'B', team: 'T', season: 'S', license: 'L' },
      extension: { keep: true },
    };
    const cue = withFields({ ...draft.cues[1], fileId: 'asset' }, { custom: 'keep me' });
    const imported = readDraft(serialize({ ...data, cues: [cue] }), 'zh-CN').draft!;
    const edited = withFields(imported.cues[0], { question: '修改后' });
    const roundtrip = readDraft(serialize({ ...imported, cues: [edited] }), 'zh-CN').draft!;
    expect(roundtrip.data).toEqual(data);
    expect(roundtrip.cues[0].fileId).toBe('asset');
    expect(field(roundtrip.cues[0], 'custom')).toBe('keep me');
    expect(parseQuizCues(roundtrip.cues)[0]).toMatchObject({ correctIndex: 1, question: '修改后' });
  });
  it('无效导入不会丢弃坏行后悄悄保存', () => {
    expect(readDraft('{"cues":[null]}', 'zh-CN').error).toContain('互动点');
    expect(readDraft('{"data":{"segments":[false]}}', 'zh-CN').error).toContain('拍段');
    expect(readDraft('{', 'en').error).toContain('Invalid JSON');
    expect(readImport('{}', 'zh-CN').error).toContain('没有');
    expect(readImport('{"bpm":0}', 'zh-CN').error).toContain('速度');
    expect(readImport('{"data":{"bpm":0},"cues":[]}', 'zh-CN').error).toContain('速度');
    expect(
      readImport(serialize(practiceTemplate({ kind: 'VIDEO' }, 'zh-CN')), 'zh-CN').draft,
    ).toBeDefined();
  });
  it('模板和新增拍段均有唯一编号，允许原有无编号拍段补号', () => {
    const data = practiceTemplate({ kind: 'AVATAR_3D' }, 'zh-CN').data;
    const segments = data?.segments as { id: string }[];
    expect(segments.every((s) => !!s.id)).toBe(true);
    expect(segmentIdIssue(segments, 'zh-CN')).toBeUndefined();
    expect(nextSegmentId([{ id: 'S1' }, {}, { id: 'S3' }])).toBe('S2');
    expect(segmentIdIssue([{ id: 'S1' }, { id: 'S1' }], 'zh-CN')).toContain('重复');
    expect(segmentIdIssue([{ id: ' S1' }], 'zh-CN')).toContain('空格');
  });
  it('发布前检查视频原始时长、就绪状态、替换后的边界和纯互动内容', () => {
    const lesson = {
      kind: 'VIDEO',
      durationSec: 9,
      ready: true,
      video: { durationSec: 1.125, status: 'READY' },
    };
    const draft = practiceTemplate(lesson, 'zh-CN');
    expect(publicationIssue(lesson, draft, 'zh-CN')).toBeUndefined();
    expect(publicationIssue(lesson, draft, 'zh-CN', true)).toContain('转码');
    expect(publicationIssue({ ...lesson, video: { status: 'READY' } }, draft, 'zh-CN')).toContain(
      '原片时长',
    );
    expect(
      publicationIssue(
        { ...lesson, video: { status: 'TRANSCODING', durationSec: 3 } },
        draft,
        'zh-CN',
      ),
    ).toContain('转码');
    const original = timelineEndMs(lesson, undefined, 9000);
    expect(original).toBe(1125);
    expect(validateCues([{ ...draft.cues[0], atMs: 1124 }], original, 'zh-CN')).toBeUndefined();
    expect(validateCues([{ ...draft.cues[1], atMs: 1125 }], original, 'zh-CN')).toContain('1.125');
    expect(
      publicationIssue(lesson, { ...draft, cues: [{ kind: 'POSE', atMs: 0 }] }, 'zh-CN'),
    ).toContain('可见');
  });
  it('按拍换算为绝对毫秒，同一位置的题目保持原顺序，改时间后仍选中原题', () => {
    expect(toMs(3, 80)).toBe(2250);
    expect(toBeat(2250, 80)).toBe(3);
    const first = newCue('TEXT', 2250, false);
    const second = newCue('QUIZ', 2250, false);
    const edited = newCue('TEXT', 500, false);
    const placed = placeCue([first, second], 2, edited);
    expect(placed.cues).toEqual([edited, first, second]);
    expect(placed.index).toBe(0);
  });
  it('删除选项同步更新正确答案下标，移除正确答案时必须重新指定', () => {
    const cue = practiceTemplate({ kind: 'QUIZ' }, 'zh-CN').cues[1];
    const kept = removeOption(cue, 0);
    expect(parseQuizCues([kept])[0].correctIndex).toBe(0);
    expect(validateCues([removeOption(cue, 1)], 0, 'zh-CN')).toContain('正确答案');
    expect(validateCues([withFields(cue, { options: '["A"," A "]' })], 0, 'zh-CN')).toContain(
      '正确答案',
    );
    expect(validateCues([withFields(cue, { explanation: 'a'.repeat(201) })], 0, 'zh-CN')).toContain(
      '200',
    );
  });
  it('视频采用视频时长，拍点采用末拍，结束瞬间的打点不能触发', () => {
    const lesson = { kind: 'VIDEO', video: { durationSec: 2 }, durationSec: 12 };
    const draft = practiceTemplate(lesson, 'zh-CN');
    expect(draft.data).toBeUndefined();
    expect(timelineEndMs(lesson)).toBe(2000);
    expect(validateCues(draft.cues, 2000, 'zh-CN')).toBeUndefined();
    expect(validateCues([{ ...draft.cues[1], atMs: 2000 }], 2000, 'zh-CN')).toContain('结束前');
    const stage = practiceTemplate({ kind: 'DRILL_3D' }, 'zh-CN');
    const timeline = parseTimelineV1(stage.data, stage.cues);
    expect(timelineEndMs({ kind: 'DRILL_3D' }, timeline)).toBe(15000);
    expect(timeline.performers).toHaveLength(4);
    expect(validateCues([{ ...draft.cues[1], atMs: 0 }], 0, 'zh-CN')).toBeUndefined();
  });
});
