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
test('uniform colors are optional, checked at both levels and included in the timeline checksum', () => {
  const performer = { id: 'P', positions: { S1: [0, 0] } };
  const data = {
    bpm: 120,
    sets: [{ id: 'S1', count: 16 }],
    tracks: { performers: [performer] },
  };
  const original = JSON.stringify(data);
  const legacy = timelineContent([], data);
  expect(JSON.stringify(data)).toBe(original);
  const withSoloColor = { ...data, uniformColor: '#aBc123' };
  const individual = (uniformColor: unknown) => ({ performers: [{ ...performer, uniformColor }] });
  const colored = timelineContent([], withSoloColor);
  expect(colored.checksum).not.toBe(legacy.checksum);
  const withSeatColor = timelineContent([], { ...withSoloColor, tracks: individual('#F0A030') });
  expect(withSeatColor.checksum).not.toBe(colored.checksum);
  expect(withSeatColor.durationSec).toBe(legacy.durationSec);
  expect(() => timelineContent([], { ...data, tracks: individual('#0011ff') })).not.toThrow();
  for (const invalid of [
    null,
    1234567,
    '',
    'red',
    '123456',
    '#abc',
    '#123456ff',
    '#abcdeg',
    '#012abc\n',
  ]) {
    expect(() => timelineContent([], { ...data, uniformColor: invalid })).toThrow();
    expect(() => timelineContent([], { ...withSoloColor, tracks: individual(invalid) })).toThrow();
  }
  expect(() => timelineContent([], { ...withSoloColor, color: '#000000' })).toThrow();
  expect(() =>
    timelineContent([], {
      ...withSoloColor,
      tracks: { performers: [{ ...performer, color: '#000000' }] },
    }),
  ).toThrow();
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
