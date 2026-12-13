import type { TimelineV1 } from './index';

/** Fit the full field between the upper toolbar and the playback strip. */
export function topCameraFrame(
  field: TimelineV1['field'],
  width: number,
  height: number,
  fov: number,
) {
  const compact = width < 540;
  const top = compact ? 68 : 84,
    bottom = compact ? 24 : 32,
    side = compact ? 18 : 36;
  const scale = Math.min(
    Math.max(1, width - 2 * side) / field.width,
    Math.max(1, height - top - bottom) / field.depth,
  );
  // The top of a plume is closer to a perspective camera than its seat on the ground.
  const distance = 2.25 + height / (2 * scale * Math.tan((fov * Math.PI) / 360));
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
