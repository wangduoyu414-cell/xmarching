import { samplePerformerAt, type TimelineV1 } from '@xmarching/timeline';

/** Uses the same sampler as the 3D player; IDs and field units are never inferred. */
export function personalCues(timeline: TimelineV1, performerId: string, from = 0) {
  const matches = timeline.performers.filter((p) => p.id === performerId);
  if (matches.length !== 1) throw new Error('请先核对唯一的队员编号。');
  const performer = matches[0]!;
  if (new Set(timeline.sets.map((s) => s.id)).size !== timeline.sets.length)
    throw new Error('队形编号重复，请先修正。');
  if (!timeline.sets.some((s) => performer.positions[s.id]))
    throw new Error('这名队员还没有有效站位。');
  const start = Math.max(0, Math.min(Math.floor(from), timeline.totalBeats));
  const stop = Math.min(timeline.totalBeats, start + 32);
  const rows = [];
  for (let beat = start; beat <= stop; beat++) {
    const point = samplePerformerAt(performer, timeline.sets, beat);
    const previous = samplePerformerAt(performer, timeline.sets, Math.max(0, beat - 1));
    const dx = point.x - previous.x,
      dz = point.z - previous.z;
    const directions = [
      Math.abs(dx) < 1e-9 ? '' : dx > 0 ? 'X 增大' : 'X 减小',
      Math.abs(dz) < 1e-9 ? '' : dz > 0 ? 'Z 增大' : 'Z 减小',
    ].filter(Boolean);
    rows.push({
      beat,
      x: point.x,
      z: point.z,
      distance: Math.hypot(dx, dz),
      direction: beat === 0 ? '起点' : directions.join('、') || '原位',
      set: timeline.sets.find((s) => s.count === beat)?.id,
    });
  }
  return {
    performerId,
    unit: timeline.field.unit,
    rows,
    incomplete: timeline.sets.some((s) => !performer.positions[s.id]),
    next: stop < timeline.totalBeats ? stop : null,
  };
}
