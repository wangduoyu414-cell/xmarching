import { describe, expect, it } from 'vitest';
import { TIMELINE_FILE_MAX_BYTES } from '../../../lib/timeline-file';
import {
  compareDrafts,
  comparisonDraft,
  positionText,
  readRevision,
  revisionFile,
} from './drill-comparison';
import { revisionScope } from './drill-revisions';
import {
  deletePerformer,
  deleteSet,
  moveSet,
  sampleDrillTimeline,
  setPerformerSection,
  setPosition,
  type RawTimeline,
} from './drill-model';

function diff(a: RawTimeline, b: RawTimeline) {
  return compareDrafts(comparisonDraft(a), comparisonDraft(b));
}
const troupe = (raw: RawTimeline) =>
  (raw.tracks as { performers: Array<{ id: string; positions: Record<string, [number, number]> }> })
    .performers;

describe('编辑器本机版本对照', () => {
  it('队员与 Set 数组重新排列不产生换位，真实变动按编号统计，能定位不同队形', () => {
    const before = sampleDrillTimeline();
    const reordered = structuredClone(before);
    troupe(reordered).reverse();
    (reordered.sets as unknown[]).reverse();
    expect(diff(before, reordered).changes).toEqual([]);
    const current = setPosition(
      setPosition(setPosition(reordered, 'B', 'b1', [-1, 3]), 'B', 'b2', [1.5, 3]),
      'C',
      'b2',
      [1.5, -2],
    );
    const result = diff(before, current);
    expect(result.changes).toHaveLength(3);
    expect([...result.changedPositions]).toEqual(['b1', 'b2']);
    expect([...result.movedSets]).toEqual(['B', 'C']);
    expect(positionText(result.changes[0]!, ' 米')).toContain('向右 1 米');
    expect(positionText(result.changes[1]!, ' 米')).toContain('向左 0.5 米');
    expect(positionText(result.changes[1]!, '')).not.toContain('向左');
  });
  it('Set 换位改变拍号，不误报坐标变化。删点不补成原点', () => {
    const before = sampleDrillTimeline();
    const reordered = diff(before, moveSet(before, 1, 2));
    expect(reordered.changes.filter((c) => c.kind === 'set')).toHaveLength(2);
    expect(reordered.changedPositions.size).toBe(0);
    const after = structuredClone(before);
    delete troupe(after)[0]!.positions.A;
    const result = diff(after, setPosition(after, 'A', 'p1', [0, 0]));
    expect(result.changes[0]).toMatchObject({
      kind: 'position',
      setId: 'A',
      after: [0, 0],
      label: '新增点位',
    });
  });
  it('移除队形、增减队员、换声部与修改速度分开显示', () => {
    const before = sampleDrillTimeline();
    const noSet = diff(before, deleteSet(before, 1));
    expect(noSet.changes.some((c) => c.label.includes('移除队形'))).toBe(true);
    const fewer = deletePerformer(before, 'b2');
    const renamed = setPerformerSection(fewer, 'b1', 'GUARD');
    const result = diff(before, { ...renamed, bpm: 120 });
    expect(result.changes.some((c) => c.kind === 'timeline' && c.label.includes('120 BPM'))).toBe(
      true,
    );
    expect(result.changes.some((c) => c.kind === 'section' && c.performerId === 'b1')).toBe(true);
    expect(result.changes.some((c) => c.kind === 'member' && c.performerId === 'b2')).toBe(true);
    expect(diff(fewer, before).changes.some((c) => c.label === '新增队员')).toBe(true);
  });
  it('重复编号、无效坐标、无归属点与缺失编号均拒绝自动匹配', () => {
    const before = sampleDrillTimeline();
    const duplicate = structuredClone(before);
    troupe(duplicate)[1]!.id = troupe(duplicate)[0]!.id;
    expect(() => diff(before, duplicate)).toThrow(/编号/);
    const invalid = structuredClone(before);
    troupe(invalid)[0]!.positions.A = [Infinity, 0];
    expect(() => comparisonDraft(invalid)).toThrow(/坐标/);
    const orphan = structuredClone(before);
    troupe(orphan)[0]!.positions.X = [0, 0];
    expect(() => comparisonDraft(orphan)).toThrow(/坐标/);
    expect(() =>
      comparisonDraft({ ...before, tracks: { performers: [{ positions: {} }] } }),
    ).toThrow(/编号/);
    expect(() =>
      comparisonDraft({
        ...before,
        sets: [
          { id: 'A', count: 0 },
          { id: 'A', count: 1 },
        ],
      }),
    ).toThrow(/编号/);
  });
  it('本机留版和恢复都按同一时间轴格式、2 MB 上限与购买许可检查，保留扩展字段', async () => {
    const raw = { ...sampleDrillTimeline(), extra: { keep: true } };
    expect((await readRevision(revisionFile(raw))).raw).toEqual(raw);
    expect(() => revisionFile({ ...raw, xmarchingLicense: null })).toThrow(/许可/);
    await expect(
      readRevision(new Blob([JSON.stringify({ ...raw, xmarchingLicense: {} })])),
    ).rejects.toThrow(/许可/);
    expect(() => revisionFile({ ...raw, bpm: 0 })).toThrow();
    expect(() => revisionFile({ ...raw, extra: '字'.repeat(750000) })).toThrow(/2 MB/);
    await expect(
      readRevision(new Blob([new Uint8Array(TIMELINE_FILE_MAX_BYTES + 1)])),
    ).rejects.toThrow(/2 MB/);
    expect(revisionScope('u:1', 'x')).not.toBe(revisionScope('u', '1:x'));
    expect(revisionScope('u', 'x')).not.toBe(revisionScope('u', 'y'));
  });
});
