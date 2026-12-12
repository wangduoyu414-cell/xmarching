import { parseTimelineV1, samplePerformerAt } from '@xmarching/timeline';
import { describe, expect, it } from 'vitest';
import {
  addPerformer,
  addSet,
  appendWorkFileId,
  buildWorkPatch,
  isEditableWorkStatus,
  clampToField,
  clientToField,
  deletePerformer,
  deleteSet,
  drillWarnings,
  getField,
  getSets,
  movePerformers,
  moveSet,
  sampleDrillTimeline,
  segmentBeats,
  setPosition,
  snapPoint,
  viewBounds,
  withSegmentBeats,
  type RawTimeline,
} from './drill-model';

function rawWith(overrides: Partial<RawTimeline> = {}): RawTimeline {
  return {
    bpm: 100,
    meter: '4/4',
    avatar: 'drummer-01',
    field: { width: 24, depth: 16, unit: 'm' },
    sets: [
      { id: 'A', count: 0 },
      { id: 'B', count: 8 },
    ],
    segments: [{ from: 0, to: 8, type: 'exercise', id: 'march_in_place' }],
    tracks: {
      performers: [
        {
          id: 'p1',
          section: 'PERCUSSION',
          positions: { A: [-4, 2], B: [-2, -1] },
          actions: [{ from: 0, to: 8, clip: 'march_in_place' }],
        },
        {
          id: 'p2',
          section: 'BRASS',
          positions: { A: [4, 2], B: [2, -1] },
          actions: [],
        },
      ],
      narration: [{ from: 0, to: 8, text: { 'zh-CN': '旁白保留' } }],
    },
    customKeep: { note: '未知字段要原样保留' },
    ...overrides,
  };
}

describe('拍数与 segments 同步', () => {
  it('改本段拍数后绝对拍号与 segments 总长一起变，未知字段与旁白保留', () => {
    const next = withSegmentBeats(rawWith(), [0, 24]);
    expect(getSets(next)).toEqual([
      { id: 'A', count: 0 },
      { id: 'B', count: 24 },
    ]);
    expect(parseTimelineV1(next).totalBeats).toBe(24);
    expect(next.customKeep).toEqual({ note: '未知字段要原样保留' });
    const tracks = next.tracks as { narration: unknown };
    expect(tracks.narration).toHaveLength(1);
  });

  it('本段拍数不是正整数时拒绝', () => {
    expect(() => withSegmentBeats(rawWith(), [0, 0])).toThrow('大于 0');
    expect(() => withSegmentBeats(rawWith(), [0, 1.5])).toThrow('大于 0');
  });

  it('segmentBeats 给出每个 set 的本段拍数', () => {
    expect(segmentBeats(rawWith())).toEqual([0, 8]);
  });
});

describe('set 增删与排序', () => {
  it('新增 set 默认复制上一个点位、本段 16 拍', () => {
    const { raw, setId } = addSet(rawWith());
    expect(getSets(raw)).toEqual([
      { id: 'A', count: 0 },
      { id: 'B', count: 8 },
      { id: 'C', count: 24 },
    ]);
    const timeline = parseTimelineV1(raw);
    const p1 = timeline.performers.find((p) => p.id === 'p1')!;
    expect(p1.positions[setId]).toEqual([-2, -1]);
    expect(samplePerformerAt(p1, timeline.sets, 24)).toMatchObject({ x: -2, z: -1 });
  });

  it('插在最前的 set 复制原第一个点位，原第一个改走 16 拍', () => {
    const { raw } = addSet(rawWith(), 0);
    expect(getSets(raw).map((s) => s.count)).toEqual([0, 16, 24]);
    const timeline = parseTimelineV1(raw);
    expect(timeline.performers[0]!.positions[getSets(raw)[0]!.id]).toEqual([-4, 2]);
  });

  it('删除 set 同时去掉每个人的该点位，拍号重算', () => {
    const next = deleteSet(rawWith(), 1);
    expect(getSets(next)).toEqual([{ id: 'A', count: 0 }]);
    const timeline = parseTimelineV1(next);
    expect(timeline.performers[0]!.positions).toEqual({ A: [-4, 2] });
  });

  it('只剩一个 set 时删除不动', () => {
    const once = deleteSet(rawWith(), 1);
    expect(getSets(deleteSet(once, 0))).toHaveLength(1);
  });

  it('拖动排序交换顺序，拍数按槽位留', () => {
    const withThree = addSet(rawWith()).raw;
    const moved = moveSet(withThree, 0, 1);
    expect(getSets(moved).map((s) => s.id)).toEqual(['B', 'A', 'C']);
    expect(getSets(moved).map((s) => s.count)).toEqual([0, 8, 24]);
    expect(parseTimelineV1(moved).sets.map((s) => s.id)).toEqual(['B', 'A', 'C']);
  });
});

describe('点位操作与吸附', () => {
  it('setPosition 夹住边界', () => {
    const next = setPosition(rawWith(), 'A', 'p1', [99, -99]);
    const timeline = parseTimelineV1(next);
    expect(timeline.performers.find((p) => p.id === 'p1')!.positions.A).toEqual([12, -8]);
  });

  it('movePerformers 只动选中的人并夹住边界', () => {
    const next = movePerformers(rawWith(), 'A', ['p1'], 30, 0);
    const timeline = parseTimelineV1(next);
    expect(timeline.performers.find((p) => p.id === 'p1')!.positions.A).toEqual([12, 2]);
    expect(timeline.performers.find((p) => p.id === 'p2')!.positions.A).toEqual([4, 2]);
  });

  it('吸附：关不动、0.5 米、一步 0.5715 米', () => {
    expect(snapPoint([0.26, 1.24], 'off')).toEqual([0.26, 1.24]);
    expect(snapPoint([0.26, 1.24], 'half')).toEqual([0.5, 1]);
    expect(snapPoint([0.3, 1.2], 'step')).toEqual([0.5715, 1.143]);
  });

  it('clampToField 按场地夹住', () => {
    expect(clampToField([20, -20], getField(rawWith()))).toEqual([12, -8]);
  });

  it('新队员每个 set 同一点位且不写动作；重复 id 不重复加；可删除', () => {
    const withNew = addPerformer(rawWith(), 'n1', 'GUARD', [1, 1]);
    const timeline = parseTimelineV1(withNew);
    const added = timeline.performers.find((p) => p.id === 'n1')!;
    expect(added.positions).toEqual({ A: [1, 1], B: [1, 1] });
    expect(added.actions).toEqual([]);
    expect(added.section).toBe('GUARD');
    const again = addPerformer(withNew, 'n1', 'BRASS', [2, 2]);
    expect(parseTimelineV1(again).performers.filter((p) => p.id === 'n1')).toHaveLength(1);
    expect(parseTimelineV1(deletePerformer(withNew, 'n1')).performers.map((p) => p.id)).toEqual([
      'p1',
      'p2',
    ]);
  });
});

describe('俯视图坐标换算', () => {
  it('看台在下方：y 最大（+depth/2）映射到矩形底部附近', () => {
    const field = getField(rawWith());
    const bounds = viewBounds(field);
    // 用 clientToField 的反算：底部中心像素应还原出 y 接近 +depth/2 的留白边界
    const rect = { left: 0, top: 0, width: bounds.width * 10, height: bounds.height * 10 };
    const scaleTop = clientToField(0, 0, rect, field);
    const scaleBottom = clientToField(0, rect.height, rect, field);
    expect(scaleBottom[1]).toBeGreaterThan(scaleTop[1]);
    expect(scaleTop[1]).toBeCloseTo(bounds.minY, 5);
    expect(scaleBottom[1]).toBeCloseTo(bounds.minY + bounds.height, 5);
  });

  it('meet 等比时点到点往返一致', () => {
    const field = getField(rawWith());
    const rect = { left: 10, top: 20, width: 800, height: 300 };
    const bounds = viewBounds(field);
    const scale = Math.min(rect.width / bounds.width, rect.height / bounds.height);
    const offsetX = rect.left + (rect.width - bounds.width * scale) / 2;
    const offsetY = rect.top + (rect.height - bounds.height * scale) / 2;
    const px = offsetX + (3 - bounds.minX) * scale;
    const py = offsetY + (-2 - bounds.minY) * scale;
    const [x, y] = clientToField(px, py, rect, field);
    expect(x).toBeCloseTo(3, 6);
    expect(y).toBeCloseTo(-2, 6);
  });
});

describe('提示：相撞与步子太大', () => {
  it('16 拍中的第 9 拍和两拍之间的碰撞都能检出', () => {
    for (const [x, expected] of [
      [4.5, 9],
      [4.75, 9.5],
    ] as const) {
      const timeline = parseTimelineV1({
        bpm: 120,
        sets: [
          { id: 'A', count: 0 },
          { id: 'B', count: 16 },
        ],
        tracks: {
          performers: [
            { id: 'p1', positions: { A: [-x, 0], B: [8 - x, 0] } },
            { id: 'p2', positions: { A: [x, 0], B: [x - 8, 0] } },
          ],
        },
      });
      expect(drillWarnings(timeline)).toContainEqual(
        expect.objectContaining({ kind: 'collision', atBeat: expected, distanceM: 0 }),
      );
    }
  });
  it('平行移动的码数转换成米后判断', () => {
    const timeline = parseTimelineV1({
      bpm: 100,
      field: { unit: 'yard' },
      sets: [
        { id: 'A', count: 0 },
        { id: 'B', count: 8 },
      ],
      tracks: {
        performers: [
          { id: 'p1', positions: { A: [0, 0], B: [8, 0] } },
          { id: 'p2', positions: { A: [0, 0.5], B: [8, 0.5] } },
        ],
      },
    });
    expect(drillWarnings(timeline)).toContainEqual(
      expect.objectContaining({ kind: 'collision', atBeat: 0, distanceM: 0.46 }),
    );
  });
  it('交叉走位中途相撞时报相撞（端点不撞也能检出）', () => {
    const raw = rawWith({
      tracks: {
        performers: [
          { id: 'p1', section: 'BRASS', positions: { A: [-4, 0], B: [4, 0] }, actions: [] },
          { id: 'p2', section: 'BRASS', positions: { A: [4, 0], B: [-4, 0] }, actions: [] },
        ],
      },
    });
    const warnings = drillWarnings(parseTimelineV1(raw));
    const hit = warnings.find((w) => w.kind === 'collision');
    expect(hit).toMatchObject({ a: 'p1', b: 'p2', distanceM: 0 });
  });

  it('端点就贴在一起时也报相撞', () => {
    const raw = rawWith({
      tracks: {
        performers: [
          { id: 'p1', section: 'BRASS', positions: { A: [0, 0], B: [1, 0] }, actions: [] },
          { id: 'p2', section: 'BRASS', positions: { A: [0.4, 0], B: [2, 0] }, actions: [] },
        ],
      },
    });
    expect(drillWarnings(parseTimelineV1(raw)).some((w) => w.kind === 'collision')).toBe(true);
  });

  it('一拍走超过 1.2 米报步子太大，正常步幅不报', () => {
    const raw = rawWith({
      tracks: {
        performers: [
          { id: 'p1', section: 'BRASS', positions: { A: [-6, 0], B: [6, 0] }, actions: [] },
          { id: 'p2', section: 'BRASS', positions: { A: [0, 4], B: [1, 4] }, actions: [] },
        ],
      },
    });
    const warnings = drillWarnings(parseTimelineV1(raw));
    expect(warnings).toContainEqual(
      expect.objectContaining({ kind: 'step', performerId: 'p1', perBeatM: 1.5 }),
    );
    expect(warnings.some((w) => w.kind === 'step' && w.performerId === 'p2')).toBe(false);
  });

  it('示例时间轴没有提示', () => {
    expect(drillWarnings(parseTimelineV1(sampleDrillTimeline()))).toEqual([]);
    expect(parseTimelineV1(sampleDrillTimeline()).performers).toHaveLength(8);
  });
});

describe('存回作品的纯函数', () => {
  const item = {
    id: 'item1',
    kind: 'TIMELINE_3D' as const,
    title: '示范队形',
    description: '介绍',
    fileIds: ['f1'],
    price: 19900,
    currency: 'CNY',
    version: 3,
    status: 'DRAFT' as const,
  };

  it('只有草稿/已下架可编辑，与创作中心判断一致', () => {
    expect(isEditableWorkStatus('DRAFT')).toBe(true);
    expect(isEditableWorkStatus('OFFLINE')).toBe(true);
    expect(isEditableWorkStatus('PENDING_REVIEW')).toBe(false);
    expect(isEditableWorkStatus('PUBLISHED')).toBe(false);
  });

  it('appendWorkFileId：追加、已存在不重复、满 20 不加', () => {
    expect(appendWorkFileId(['f1'], 'f2')).toEqual({ status: 'added', fileIds: ['f1', 'f2'] });
    expect(appendWorkFileId(['f1'], 'f1')).toEqual({ status: 'exists', fileIds: ['f1'] });
    const full = Array.from({ length: 20 }, (_, i) => `f${i}`);
    expect(appendWorkFileId(full, 'new')).toMatchObject({ status: 'full' });
    expect(appendWorkFileId(full, 'new').fileIds).toHaveLength(20);
    // 输入不被改动
    const input = ['f1'];
    appendWorkFileId(input, 'f2');
    expect(input).toEqual(['f1']);
  });

  it('buildWorkPatch：只追加 fileId，其余字段与版本号原样带上', () => {
    expect(buildWorkPatch(item, 'f2')).toEqual({
      kind: 'TIMELINE_3D',
      title: '示范队形',
      description: '介绍',
      fileIds: ['f1', 'f2'],
      price: 19900,
      currency: 'CNY',
      version: 3,
    });
    expect(buildWorkPatch(item, 'f1')).toBeNull();
    const fullItem = { ...item, fileIds: Array.from({ length: 20 }, (_, i) => `x${i}`) };
    expect(buildWorkPatch(fullItem, 'new')).toBeNull();
  });
});
