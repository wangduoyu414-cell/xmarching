import { samplePerformerAt, type TimelinePerformer, type TimelineV1 } from '@xmarching/timeline';

type Point = TimelinePerformer['positions'][string];

/** 只提示不阻止的阈值集中放这里，负责人改阈值只改这一处 */
export const DRILL_LIMITS = {
  /** 两人距离小于这个值（米）标“可能相撞” */
  collisionM: 0.6,
  /** 每拍步幅超过这个值（米）标“步子太大” */
  maxStepMPerBeat: 1.2,
} as const;

export interface CollisionWarning {
  kind: 'collision';
  a: string;
  b: string;
  estimated?: boolean;
  fromSetId: string;
  toSetId: string;
  atBeat: number;
  distanceM: number;
}

export interface StepWarning {
  kind: 'step';
  performerId: string;
  estimated?: boolean;
  fromSetId: string;
  toSetId: string;
  perBeatM: number;
}

export interface MissingPositionWarning {
  kind: 'missing';
  performerId: string;
  setId: string;
  estimate?: Point;
}

export type DrillWarning = CollisionWarning | StepWarning | MissingPositionWarning;

/** 两人相对位置是 r + u·v，将原点投影到这条线段，取得整段最小间距。 */
function closestApproach(a: Point, b: Point, c: Point, d: Point) {
  const rx = a[0] - c[0],
    ry = a[1] - c[1];
  const vx = b[0] - d[0] - rx,
    vy = b[1] - d[1] - ry;
  const lengthSquared = vx * vx + vy * vy;
  const u =
    lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, -(rx * vx + ry * vy) / lengthSquared));
  return { u, distance: Math.hypot(rx + u * vx, ry + u * vy) };
}

/** 缺少端点时复用播放器的插值和首尾停留逻辑。完全没有站位的队员不参与距离计算。 */
function sampledPath(
  performer: TimelinePerformer,
  sets: TimelineV1['sets'],
  warnings: DrillWarning[],
) {
  const known = sets.filter((s) => performer.positions[s.id]);
  let next = 0;
  return sets.map((set) => {
    const point = performer.positions[set.id];
    if (point) {
      next++;
      return point;
    }
    // 仅传相邻有效帧，避免大段漏填时每个点重复扫描整条时间轴。
    const neighbours = known.slice(Math.max(next - 1, 0), next + 1);
    const sample = neighbours.length ? samplePerformerAt(performer, neighbours, set.count) : null;
    const estimate: Point | undefined = sample ? [sample.x, sample.z] : undefined;
    warnings.push({ kind: 'missing', performerId: performer.id, setId: set.id, estimate });
    return estimate;
  });
}

/**
 * 距离按米比较。相邻段在公共端点仍低于阈值时，同一对队员只保留连续风险的最近一次。
 * 如果两人先分离再相遇，下一段需要另报。整个检查不修改原文件，也不阻止保存。
 */
export function drillWarnings(timeline: TimelineV1): DrillWarning[] {
  const warnings: DrillWarning[] = [];
  const { sets, performers } = timeline;
  const metersPerUnit = ['yard', 'yd', 'yards'].includes(timeline.field.unit.toLowerCase())
    ? 0.9144
    : 1;
  const paths = performers.map((p) => ({
    id: p.id,
    positions: p.positions,
    points: sampledPath(p, sets, warnings),
  }));
  type Encounter = { warning: CollisionWarning; distance: number };
  let continuing = new Map<number, Encounter>();
  for (let i = sets.length === 1 ? 0 : 1; i < sets.length; i++) {
    const start = Math.max(0, i - 1);
    const from = sets[start]!;
    const to = sets[i]!;
    const beats = to.count - from.count;
    if (beats <= 0 && i !== 0) continue;

    const people = paths.flatMap(({ id, positions, points }) => {
      const a = points[start];
      const b = points[i];
      if (!a || !b) return [];
      const estimated = !positions[from.id] || !positions[to.id];
      const perBeat = beats ? (metersPerUnit * Math.hypot(b[0] - a[0], b[1] - a[1])) / beats : 0;
      if (perBeat > DRILL_LIMITS.maxStepMPerBeat)
        warnings.push({
          kind: 'step',
          performerId: id,
          fromSetId: from.id,
          toSetId: to.id,
          perBeatM: Number(perBeat.toFixed(2)),
          ...(estimated ? { estimated: true } : {}),
        });
      return [{ id, a, b, estimated }];
    });

    const next = new Map<number, Encounter>();
    for (let x = 0; x < people.length; x++) {
      const one = people[x]!;
      for (let y = x + 1; y < people.length; y++) {
        const two = people[y]!;
        const { u, distance } = closestApproach(one.a, one.b, two.a, two.b);
        const distanceM = distance * metersPerUnit;
        if (distanceM >= DRILL_LIMITS.collisionM) continue;
        const pair = x * people.length + y;
        let encounter = continuing.get(pair);
        if (!encounter || distanceM < encounter.distance) {
          const warning: CollisionWarning = {
            kind: 'collision',
            a: one.id,
            b: two.id,
            fromSetId: from.id,
            toSetId: to.id,
            atBeat: Number((from.count + u * beats).toFixed(1)),
            distanceM: Number(distanceM.toFixed(2)),
            ...(one.estimated || two.estimated ? { estimated: true } : {}),
          };
          if (!encounter) {
            warnings.push(warning);
            encounter = { warning, distance: distanceM };
          } else {
            Object.assign(encounter.warning, warning);
            encounter.distance = distanceM;
          }
        }
        if (one.estimated || two.estimated) encounter.warning.estimated = true;
        const endDistance = Math.hypot(one.b[0] - two.b[0], one.b[1] - two.b[1]);
        if (endDistance * metersPerUnit < DRILL_LIMITS.collisionM) next.set(pair, encounter);
      }
    }
    continuing = next;
  }
  return warnings;
}
