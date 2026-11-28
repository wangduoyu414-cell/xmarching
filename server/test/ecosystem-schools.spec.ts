import 'reflect-metadata';
import { schoolName } from '../src/domain/ecosystem/school-access';
import { inviteUsable } from '../src/domain/ecosystem/team-invites';
import { guardianAdult } from '../src/domain/ecosystem/guardians';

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
