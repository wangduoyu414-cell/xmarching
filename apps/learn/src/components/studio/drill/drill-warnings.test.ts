import { parseTimelineV1, samplePerformerAt } from '@xmarching/timeline';
import { describe, expect, it } from 'vitest';
import { drillWarnings, type DrillWarning } from './drill-warnings';
import { drillWarnings as modelWarnings } from './drill-model';

function scene(
  first: Record<string, number[]>,
  second: Record<string, number[]> = { A: [0, 0], B: [0, 0], C: [0, 0] },
) {
  return parseTimelineV1({
    bpm: 120,
    sets: [
      { id: 'A', count: 0 },
      { id: 'B', count: 8 },
      { id: 'C', count: 16 },
    ],
    tracks: {
      performers: [
        { id: '甲', positions: first },
        { id: '乙', positions: second },
      ],
    },
  });
}

const collisions = (rows: DrillWarning[]) => rows.filter((w) => w.kind === 'collision');

describe('稀疏队形与连续风险', () => {
  it('补看插值路径，第 8 拍重合只报一次，仍提示具体缺项且不改原队形', () => {
    const t = scene({ A: [-4, 0], C: [4, 0] });
    const rows = drillWarnings(t);
    expect(rows).toContainEqual({
      kind: 'missing',
      performerId: '甲',
      setId: 'B',
      estimate: [0, 0],
    });
    expect(collisions(rows)).toMatchObject([
      { a: '甲', b: '乙', atBeat: 8, distanceM: 0, estimated: true },
    ]);
    expect(t.performers[0]!.positions.B).toBeUndefined();
    expect(modelWarnings).toBe(drillWarnings);
  });

  it('多个缺口、开头和结尾缺站位时均按播放器取样', () => {
    const t = scene({ A: [-3, 2], C: [5, 4] }, { B: [6, 8] });
    t.sets.splice(1, 0, { id: 'A2', count: 2 });
    const missing = drillWarnings(t).filter((w) => w.kind === 'missing');
    expect(missing).toHaveLength(5);
    for (const row of missing) {
      const person = t.performers.find((p) => p.id === row.performerId)!;
      const beat = t.sets.find((s) => s.id === row.setId)!.count;
      const { x, z } = samplePerformerAt(person, t.sets, beat);
      expect(row.estimate).toEqual([x, z]);
    }
  });

  it('完全没有已知站位时逐项提示，不把默认原点当作实际位置', () => {
    const rows = drillWarnings(scene({}));
    expect(rows).toHaveLength(3);
    expect(rows.every((w) => w.kind === 'missing' && !w.estimate)).toBe(true);
  });

  it('同一对跨段持续贴近仅保留最小距离，分开后再次交叉分别报告', () => {
    const near = scene({ A: [0.4, 0], B: [0.3, 0], C: [0.1, 0] });
    expect(collisions(drillWarnings(near))).toMatchObject([{ atBeat: 16, distanceM: 0.1 }]);
    const twice = scene({ A: [-1, 0], B: [1, 0], C: [-1, 0] });
    expect(collisions(drillWarnings(twice)).map((w) => w.atBeat)).toEqual([4, 12]);
  });

  it('无缺口时，公共端点的相撞不重复报告，刚好相隔 0.6 米不报', () => {
    const exact = scene({ A: [-2, 0], B: [0, 0], C: [2, 0] });
    const hits = collisions(drillWarnings(exact));
    expect(hits).toHaveLength(1);
    expect(hits[0]?.estimated).toBeUndefined();
    expect(drillWarnings(scene({ A: [0, 0.6], B: [0, 0.6], C: [0, 0.6] }))).toEqual([]);
  });

  it('补齐点位后消除推算提示并重新核算步幅和距离', () => {
    const t = scene({ A: [-12, 0], C: [12, 0] });
    expect(drillWarnings(t)).toContainEqual(
      expect.objectContaining({ kind: 'step', estimated: true, perBeatM: 1.5 }),
    );
    t.performers[0]!.positions.B = [0, 6];
    const rows = drillWarnings(t);
    expect(rows.map((w) => w.kind)).toEqual(['step', 'step']);
    expect(rows.every((w) => !('estimated' in w))).toBe(true);
  });

  it('只有一个关键队形也检查该站位', () => {
    const t = scene({ B: [0, 0] });
    t.sets = [t.sets[1]!];
    expect(collisions(drillWarnings(t))).toMatchObject([{ atBeat: 8, distanceM: 0 }]);
  });
});
