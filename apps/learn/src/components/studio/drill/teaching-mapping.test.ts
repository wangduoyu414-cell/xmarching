import { expect, it } from 'vitest';
import { teachingMapping } from './teaching-mapping';

function input() {
  return {
    raw: {
      bpm: 120,
      sets: [
        { id: 'A', count: 0 },
        { id: 'B', count: 8 },
      ],
      tracks: {
        performers: [
          { id: 'seat-one', positions: { A: [0, 0], B: [2, 2] } },
          { id: 'seat-two', positions: { A: [1, 0], B: [3, 2] } },
        ],
      },
    },
    teamId: 'team',
    allowedTeams: ['team'],
    versionLabel: '教学第二版',
    rightsConfirmed: true,
    members: [{ memberId: 'member-one' }, { memberId: 'member-two' }],
    seats: { 'seat-one': 'member-one', 'seat-two': 'member-two' },
  };
}
it('自有已核准工作稿只产生稳定编号的核对结果，不改源时间轴', () => {
  const value = input(),
    before = structuredClone(value.raw);
  expect(teachingMapping(value)).toMatchObject({
    source: 'OWN_DRAFT',
    teamId: 'team',
    versionLabel: '教学第二版',
    seats: [
      { performerId: 'seat-one', memberId: 'member-one' },
      { performerId: 'seat-two', memberId: 'member-two' },
    ],
  });
  expect(value.raw).toEqual(before);
});
it('拒绝未确认用途、撤权、失配、重复占席和带购买许可的副本', () => {
  const value = input();
  expect(() => teachingMapping({ ...value, rightsConfirmed: false })).toThrow();
  expect(() => teachingMapping({ ...value, allowedTeams: [] })).toThrow();
  expect(() => teachingMapping({ ...value, seats: {} })).toThrow();
  expect(() => teachingMapping({ ...value, members: value.members.slice(0, 1) })).toThrow();
  expect(() =>
    teachingMapping({ ...value, seats: { 'seat-one': 'member-one', 'seat-two': 'member-one' } }),
  ).toThrow();
  expect(() =>
    teachingMapping({ ...value, raw: { ...value.raw, xmarchingLicense: {} } }),
  ).toThrow();
});
