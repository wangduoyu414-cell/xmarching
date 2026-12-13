import { expect, it } from 'vitest';
import { beijingInput, counts, rehearsalRoster, rehearsalSummary } from './rehearsal';
it('keeps position, attendance and RSVP independent even for an absent member', () => {
  expect(
    counts([
      { intent: 'NO', confirmation: 'READY', attendance: null },
      { intent: null, confirmation: null, attendance: 'PRESENT' },
      { intent: 'UNSURE', confirmation: 'HELP', attendance: 'ABSENT' },
      { intent: 'YES', confirmation: 'READY', attendance: null },
    ]),
  ).toEqual({ yes: 1, no: 1, pending: 2, position: 2, arrived: 1, absent: 1, unmarked: 2 });
});
it('每个汇总数字对应同场同声部名单，不混合意向、位置确认和实际点名', () => {
  const seats = [
    {
      memberId: 'a',
      sectionCode: 'BRASS',
      intent: 'YES',
      confirmation: 'READY',
      attendance: 'ABSENT',
    },
    {
      memberId: 'b',
      sectionCode: 'BRASS',
      intent: 'NO',
      confirmation: 'HELP',
      attendance: 'PRESENT',
    },
    { memberId: 'c', sectionCode: 'DRUM', intent: null, confirmation: null, attendance: null },
  ];
  for (const section of ['', 'BRASS', 'DRUM']) {
    const scoped = rehearsalRoster(seats, 'all', section);
    for (const [filter, count] of Object.entries(counts(scoped)))
      expect(
        rehearsalRoster(seats, filter as keyof ReturnType<typeof counts>, section),
      ).toHaveLength(count);
  }
  expect(rehearsalRoster(seats, 'no', 'BRASS').map((s) => s.memberId)).toEqual(['b']);
  expect(rehearsalRoster(seats, 'absent', 'BRASS').map((s) => s.memberId)).toEqual(['a']);
  expect(rehearsalRoster([], 'position')).toEqual([]);
});
it('edits Beijing rehearsal dates regardless of the viewer time zone', () => {
  expect(beijingInput('2026-12-31T16:30:00Z')).toBe('2027-01-01T00:30');
});
it('只汇总已开始且未取消的场次，重复队员按人次计算，优先最近一场', () => {
  const seat = {
    memberId: 'a',
    name: '甲',
    sectionCode: null,
    version: 1,
    position: '原位',
    previous: null,
    intent: 'NO',
    confirmation: null,
    attendance: null,
  };
  const session = (id: string, cancelled = false) => ({
    id,
    startsAt: '2026-12-' + id + 'T09:00:00Z',
    cancelled,
    seats: [seat, { ...seat, memberId: 'b', attendance: 'ABSENT' }],
  });
  const sessions = [session('07'), session('08'), session('09', true), session('10')];
  expect(rehearsalSummary(sessions, Date.parse('2026-12-09T09:00:00Z'))).toEqual({
    scheduled: 3,
    unmarked: 2,
    first: '08',
  });
  expect(rehearsalSummary(sessions, 0).unmarked).toBe(0);
});
