import { expect, it } from 'vitest';
import { beijingInput, counts } from './rehearsal';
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
it('edits Beijing rehearsal dates regardless of the viewer time zone', () => {
  expect(beijingInput('2026-12-31T16:30:00Z')).toBe('2027-01-01T00:30');
});
