import { parseTimelineV1, samplePerformerAt } from '@xmarching/timeline';
import { expect, it } from 'vitest';
import { personalCues } from './personal-cues';

function scene() {
  return parseTimelineV1({
    bpm: 120,
    field: { unit: 'yd' },
    sets: [
      { id: 'A', count: 0 },
      { id: 'B', count: 8 },
    ],
    tracks: { performers: [{ id: 'stable-id', positions: { A: [0, 0], B: [8, -8] } }] },
  });
}

it('逐拍位置与 3D 同源，保留原单位、方向与稳定编号', () => {
  const timeline = scene();
  const sheet = personalCues(timeline, 'stable-id');
  expect(sheet.unit).toBe('yd');
  expect(sheet.incomplete).toBe(false);
  for (const row of sheet.rows) {
    const sample = samplePerformerAt(timeline.performers[0]!, timeline.sets, row.beat);
    expect([row.x, row.z]).toEqual([sample.x, sample.z]);
  }
  expect(sheet.rows[1]?.direction).toBe('X 增大、Z 减小');
  expect(sheet.rows[1]?.distance).toBeCloseTo(Math.sqrt(2));
});
it('未匹配、重复和无站位时拒绝，缺点位标明推算', () => {
  const timeline = scene();
  expect(() => personalCues(timeline, 'unknown')).toThrow();
  delete timeline.performers[0]!.positions.B;
  expect(personalCues(timeline, 'stable-id').incomplete).toBe(true);
  delete timeline.performers[0]!.positions.A;
  expect(() => personalCues(timeline, 'stable-id')).toThrow();
  timeline.performers.push(timeline.performers[0]!);
  expect(() => personalCues(timeline, 'stable-id')).toThrow();
});
