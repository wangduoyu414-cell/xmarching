import 'reflect-metadata';
import { schoolName } from '../src/domain/ecosystem/school-access';
import { inviteUsable } from '../src/domain/ecosystem/team-invites';
import { guardianAdult, guardianReportWeek } from '../src/domain/ecosystem/guardians';

test.each([
  ['2026-11-29T23:59:59+08:00', '2026-11-16', '2026-11-22'],
  ['2026-11-29T11:00:00-05:00', '2026-11-23', '2026-11-29'],
  ['2027-01-04T00:00:00+08:00', '2026-12-28', '2027-01-03'],
])('guardian report uses the previous complete Beijing week at %s', (now, from, to) => {
  const week = guardianReportWeek(new Date(now));
  expect([week.weekFrom, week.weekTo]).toEqual([from, to]);
  expect(week.start.toISOString()).toBe(new Date(from + 'T00:00:00+08:00').toISOString());
  expect(+week.end - +week.start).toBe(7 * 86400000);
});

test('school names normalize width and whitespace; blank names are rejected', () => {
  expect(schoolName('  Ａ中学\n 北校区  ')).toBe('A中学 北校区');
  expect(() => schoolName(' \t ')).toThrow();
});
test('invite validity excludes exact expiry, revoked codes and exhausted capacity', () => {
  const now = new Date('2026-11-28T00:00:00Z');
  const invite = { status: 'ACTIVE', expiresAt: new Date(+now + 1), maxUses: 1, usedCount: 0 };
  expect(inviteUsable(invite, now)).toBe(true);
  expect(inviteUsable({ ...invite, expiresAt: now }, now)).toBe(false);
  expect(inviteUsable({ ...invite, usedCount: 1 }, now)).toBe(false);
  expect(inviteUsable({ ...invite, status: 'REVOKED' }, now)).toBe(false);
});
test('guardian role requires a known adult age and honors the minor flag', () => {
  const now = new Date('2026-11-28T12:00:00+08:00');
  expect(guardianAdult({ birthDate: new Date('2008-11-28'), isMinor: false }, now)).toBe(true);
  expect(guardianAdult({ birthDate: new Date('2008-11-29'), isMinor: false }, now)).toBe(false);
  expect(guardianAdult({ birthDate: null, isMinor: false }, now)).toBe(false);
  expect(guardianAdult({ birthDate: new Date('1990-01-01'), isMinor: true }, now)).toBe(false);
});
