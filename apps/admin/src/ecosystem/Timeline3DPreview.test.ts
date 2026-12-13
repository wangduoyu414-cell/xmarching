import { describe, expect, it } from 'vitest';
import {
  describeJsonParseError,
  jsonErrorLocation,
  parseTimelinePreview,
  stageModeOf,
} from './timeline-preview-model';

const drillBody = {
  bpm: 80,
  meter: '4/4',
  field: { width: 24, depth: 16, unit: 'm' },
  sets: [
    { id: 'A', count: 0 },
    { id: 'B', count: 32 },
  ],
  tracks: {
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

describe('parseTimelinePreview', () => {
  it('课程工坊包装结构 {format,cues,data}：data 是时间轴本体，能解出队形', () => {
    const text = JSON.stringify({ format: 'XM_TIMELINE_V1', cues: [], data: drillBody });
    const result = parseTimelinePreview(text);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.timeline.bpm).toBe(80);
    expect(result.timeline.totalBeats).toBe(32);
    expect(result.timeline.performers).toHaveLength(1);
    expect(stageModeOf(result.timeline, 'DRILL_3D')).toBe('drill');
    expect(stageModeOf(result.timeline, 'AVATAR_3D')).toBe('avatar');
    expect(stageModeOf(result.timeline, 'QUIZ')).toBe('avatar');
  });

  it('直接粘贴的 XM_TIMELINE_V1 文件（无 data 一层）也能解', () => {
    const result = parseTimelinePreview(JSON.stringify(drillBody));
    expect(result.ok).toBe(true);
  });

  it('没有队员点位时用示范员舞台', () => {
    const body = { bpm: 60, segments: [{ from: 0, to: 8, type: 'prep' }] };
    const result = parseTimelinePreview(JSON.stringify(body));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(stageModeOf(result.timeline)).toBe('avatar');
  });

  it('JSON 语法坏了时返回具体错误，而不是空', () => {
    const result = parseTimelinePreview('{不是 JSON');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.length).toBeGreaterThan(0);
  });

  it('JSON 语法坏了时用中文提示，不直接显示浏览器的英文报错', () => {
    const result = parseTimelinePreview('{\n  "a": 1,\n  "b": }');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/^JSON 格式有误/);
    expect(result.error).not.toContain('position');
    expect(result.error).not.toContain('Unexpected');
  });

  it('JSON 合法但时间轴结构不对时写清是哪一项不对', () => {
    const result = parseTimelinePreview(
      JSON.stringify({ format: 'XM_TIMELINE_V1', cues: [], data: { bpm: 10, segments: [] } }),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain('速度');
  });

  it('新建时间轴时的空包装（还没填 data）也给出原因', () => {
    const result = parseTimelinePreview(JSON.stringify({ format: 'XM_TIMELINE_V1', cues: [] }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.length).toBeGreaterThan(0);
  });

  it('非对象 JSON 给出明确提示', () => {
    const result = parseTimelinePreview('[1,2,3]');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain('不是对象');
  });

  it('英文界面下错误原因也用英文', () => {
    const result = parseTimelinePreview('[1,2,3]', 'en');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain('not an object');
  });
});

describe('describeJsonParseError', () => {
  // 出错字符 x 在第 3 行第 8 列（position 19）
  const broken = '{\n  "a": 1,\n  "b": x\n}';

  it('Chrome 格式：报错自带 (line … column …) 时直接用行列', () => {
    const message =
      "Expected ',' or '}' after property value in JSON at position 76 (line 6 column 5)";
    expect(jsonErrorLocation(message, broken)).toEqual({ line: 6, column: 5 });
    expect(describeJsonParseError(message, broken)).toBe('JSON 格式有误，第 6 行第 5 列附近');
    expect(describeJsonParseError(message, broken, 'en')).toBe(
      'Invalid JSON near line 6, column 5',
    );
  });

  it('Firefox 格式：at line … column … of the JSON data 时直接用行列', () => {
    const message =
      "JSON.parse: expected ',' or '}' after property value at line 6 column 5 of the JSON data";
    expect(jsonErrorLocation(message, broken)).toEqual({ line: 6, column: 5 });
    expect(describeJsonParseError(message, broken)).toBe('JSON 格式有误，第 6 行第 5 列附近');
    expect(describeJsonParseError(message, broken, 'en')).toBe(
      'Invalid JSON near line 6, column 5',
    );
  });

  it('Safari 格式：只有 position 时按文本换算行列', () => {
    const message = 'JSON Parse error: Unexpected identifier "x" at position 19';
    expect(jsonErrorLocation(message, broken)).toEqual({ line: 3, column: 8 });
    expect(describeJsonParseError(message, broken)).toBe('JSON 格式有误，第 3 行第 8 列附近');
    expect(describeJsonParseError(message, broken, 'en')).toBe(
      'Invalid JSON near line 3, column 8',
    );
  });

  it('取不到位置时只说格式有误，不透传浏览器英文', () => {
    expect(jsonErrorLocation('JSON Parse error: Unexpected EOF', broken)).toBeNull();
    expect(describeJsonParseError('JSON Parse error: Unexpected EOF', broken)).toBe(
      'JSON 格式有误',
    );
    expect(describeJsonParseError('JSON Parse error: Unexpected EOF', broken, 'en')).toBe(
      'Invalid JSON',
    );
    expect(
      describeJsonParseError('Unexpected token \'}\', "{...}" is not valid JSON', broken),
    ).toBe('JSON 格式有误');
  });
});
