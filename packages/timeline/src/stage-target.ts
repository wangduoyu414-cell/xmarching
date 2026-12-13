import type { TimelineV1 } from './index';

/** Fit the full field between the upper toolbar and the playback strip. */
export function topCameraFrame(
  field: TimelineV1['field'],
  width: number,
  height: number,
  fov: number,
) {
  const span = Math.max(field.width, field.depth);
  if (width < 540) return { distance: span * 1.45, targetZ: 0 };
  const top = 84,
    bottom = 32,
    side = 36;
  const scale = Math.min((width - 2 * side) / field.width, (height - top - bottom) / field.depth);
  const distance = height / (2 * scale * Math.tan((fov * Math.PI) / 360));
  return { distance: Math.max(5, distance), targetZ: (bottom - top) / (2 * scale) };
}

/** Distances in CSS pixels. Leave visually overlapping seats for the numbered list. */
export function pickSeat(distances: number[]) {
  let best = Infinity,
    runnerUp = Infinity,
    index = -1;
  distances.forEach((d, i) => {
    if (d < best) {
      runnerUp = best;
      best = d;
      index = i;
    } else if (d < runnerUp) runnerUp = d;
  });
  return best <= 16 && runnerUp - best >= 5 ? index : null;
}
