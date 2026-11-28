import { assertSkillGraph, timelineContent } from '../src/domain/courses/timeline';
test('count timelines validate action ranges, set references and beat duration', () => {
  const data = {
    bpm: 80,
    segments: [
      { from: 0, to: 4, type: 'prep' },
      {
        from: 4,
        to: 68,
        type: 'exercise',
        pattern: [
          { dir: 'front', counts: 8 },
          { dir: 'back', counts: 8 },
          { dir: 'left', counts: 8 },
          { dir: 'right', counts: 8 },
        ],
        repeat: 2,
      },
    ],
  };
  expect(timelineContent([], data).durationSec).toBe(51);
  expect(() =>
    timelineContent([], { ...data, segments: [{ from: 4, to: 1, type: 'prep' }] }),
  ).toThrow();
  expect(() => timelineContent([], { bpm: 0, segments: [] })).toThrow();
  expect(() =>
    timelineContent([], {
      bpm: 120,
      sets: [
        { id: 'S1', count: 0 },
        { id: 'S2', count: 16 },
      ],
      tracks: { performers: [{ id: 'P', positions: { UNKNOWN: [0, 0] } }] },
    }),
  ).toThrow();
  expect(
    timelineContent([], {
      bpm: 120,
      sets: [
        { id: 'S1', count: 0 },
        { id: 'S2', count: 16 },
      ],
      tracks: {
        performers: [
          {
            id: 'P',
            positions: { S1: [0, 0], S2: [1, 1] },
            actions: [{ from: 0, to: 16, clip: 'march_forward' }],
          },
        ],
      },
    }).durationSec,
  ).toBe(8);
});
test('skill prerequisites reject missing targets and indirect cycles', () => {
  expect(() =>
    assertSkillGraph([
      { code: 'a', prerequisites: [] },
      { code: 'b', prerequisites: ['a'] },
    ]),
  ).not.toThrow();
  expect(() =>
    assertSkillGraph([
      { code: 'a', prerequisites: ['b'] },
      { code: 'b', prerequisites: ['a'] },
    ]),
  ).toThrow();
  expect(() => assertSkillGraph([{ code: 'a', prerequisites: ['missing'] }])).toThrow();
});
