import { expect, it } from 'vitest';
import { createSeatTrack, parseTimeline, parseTimelineV1 } from './index';
import { pickSeat, topCameraFrame } from './stage-target';

it('fits the full field and the performers below the camera controls at both widths', () => {
  const field = { width: 24, depth: 16, unit: 'm' };
  for (const [width, height] of [
    [686, 407],
    [712, 477],
    [712, 496],
  ]) {
    const { distance, targetZ } = topCameraFrame(field, width, height, 45);
    const scale = height / (2 * distance * Math.tan(Math.PI / 8));
    const center = height / 2 - targetZ * scale;
    expect(center - (field.depth / 2) * scale).toBeGreaterThanOrEqual(83);
    expect(center + (field.depth / 2) * scale).toBeLessThanOrEqual(height - 31);
    expect(field.width * scale).toBeLessThanOrEqual(width - 71);
    expect(distance).toBeLessThan(field.width * 1.45);
  }
  for (const [width, height] of [
    [320, 352],
    [360, 416],
    [300, 416],
    [390, 352],
  ]) {
    for (const depth of [16, 24]) {
      const { distance, targetZ } = topCameraFrame({ ...field, depth }, width, height, 45);
      const scale = height / (2 * (distance - 2.2) * Math.tan(Math.PI / 8));
      const center = height / 2 - targetZ * scale;
      expect(field.width * scale).toBeLessThanOrEqual(width - 36);
      expect(center - (depth / 2) * scale).toBeGreaterThanOrEqual(68);
      expect(center + (depth / 2) * scale).toBeLessThanOrEqual(height - 24);
    }
  }
});

it('anchors both beat ends, including short steps, turns, holds and the last beat', () => {
  const scene = parseTimelineV1({
    bpm: 96,
    sets: [
      { id: 'A', count: 0 },
      { id: 'B', count: 4 },
      { id: 'C', count: 5 },
      { id: 'D', count: 8 },
    ],
    tracks: {
      performers: [{ id: 'p2', positions: { A: [0, 0], B: [0.5, 0], C: [0.5, 1], D: [0.5, 1] } }],
    },
  });
  const actor = scene.performers[0];
  const step = createSeatTrack(scene, actor);
  expect(step(1).start).toEqual({ x: 0, z: 0, set: 'A' });
  expect(step(1).end).toEqual({ x: 0.125, z: 0 });
  expect(step(2).end).toEqual({ x: 0.25, z: 0 });
  expect(step(4).end).toEqual({ x: 0.5, z: 0, set: 'B' });
  expect(step(5)).toMatchObject({
    start: step(4).end,
    end: { x: 0.5, z: 1, set: 'C' },
    distance: 1,
  });
  expect(step(6).distance).toBe(0);
  expect(step(8).end?.set).toBe('D');
  expect(step(9).end).toBeNull();
  expect(step(1).distance).toBe(0.125);
});

it('keeps known endpoints but never draws through gaps or ambiguous anchors', () => {
  const scene = parseTimelineV1({
    bpm: 96,
    sets: [
      { id: 'A', count: 0 },
      { id: 'B', count: 4 },
      { id: 'C', count: 8 },
    ],
    tracks: { performers: [{ id: 'p2', positions: { A: [0, 0], B: [4, 0], C: [4, 0] } }] },
  });
  const actor = scene.performers[0];
  delete actor.positions.B;
  const step = createSeatTrack(scene, actor);
  expect(step(2).end).toBeNull();
  expect(step(4).end).toBeNull();
  expect(step(5).end).toBeNull();
  expect(step(8)).toMatchObject({ start: null, end: { set: 'C' }, distance: null });
  scene.sets[1].count = 0;
  expect(createSeatTrack(scene, actor)(8).end).toBeNull();
});

it('plays through the final formation without borrowing the preceding segment ID', () => {
  const input = {
    bpm: 120,
    segments: [{ id: 'intro', from: 0, to: 8, type: 'exercise' }],
    sets: [
      { id: 'A', count: 0 },
      { id: 'B', count: 16 },
    ],
    tracks: { performers: [{ id: 'p1', positions: { A: [0, 0], B: [16, 0] } }] },
  };
  const scene = parseTimelineV1(input);
  expect(scene.totalBeats).toBe(16);
  expect(scene.sheet.durationMs).toBe(8000);
  expect(parseTimeline(input).segments[1]).toEqual({ from: 8, to: 16, type: 'exercise' });
  expect(input.segments).toHaveLength(1);
  const track = createSeatTrack(scene, scene.performers[0]);
  expect(track(12).end).toEqual({ x: 12, z: 0 });
  expect(track(16).end?.set).toBe('B');
});

it('only selects an unambiguous nearby actor', () => {
  expect(pickSeat([17, 2, 10])).toBe(1);
  expect(pickSeat([2, 2, 10])).toBeNull();
  expect(pickSeat([2, 5])).toBeNull();
  expect(pickSeat([20])).toBeNull();
  expect(pickSeat([])).toBeNull();
});
