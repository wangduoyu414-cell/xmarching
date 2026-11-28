import {
  assertRoleScope,
  assertTabs,
  parseInstant,
  scopeRoleView,
} from '../src/domain/ecosystem/identity';
import { ScopeRole } from '../src/generated/prisma/client';
import { TabItemDto } from '../src/domain/ecosystem/identity.dto';

const tabs: TabItemDto[] = [
  { key: 'study', label: '学习', icon: 'book', path: '/learn' },
  { key: 'teams', label: '乐团', icon: 'team', path: '/learn/teams' },
  ...['events', 'messages', 'me'].map((key) => ({
    key,
    label: key,
    icon: key,
    path: '/learn/' + key,
  })),
];
test('role assignment cannot cross its permitted kind of scope or use object prototype names', () => {
  expect(() => assertRoleScope('SCHOOL_ADMIN', 'SCHOOL')).not.toThrow();
  for (const [role, scope] of [
    ['SCHOOL_ADMIN', 'PLATFORM'],
    ['REGION_ADMIN', 'TEAM'],
    ['constructor', 'PLATFORM'],
  ])
    expect(() => assertRoleScope(role, scope)).toThrow();
});
test('navigation preserves the fixed final three tabs and only accepts safe local learn paths', () => {
  expect(() => assertTabs(tabs)).not.toThrow();
  for (const invalid of [
    tabs.slice(0, 4),
    [...tabs, tabs[0]],
    tabs.map((t, i) => (i === 0 ? { ...t, key: 'events' } : t)),
    tabs.map((t, i) => (i === 0 ? { ...t, path: '//example.test' } : t)),
    tabs.map((t, i) => (i === 4 ? { ...t, path: '/learn/elsewhere' } : t)),
  ])
    expect(() => assertTabs(invalid)).toThrow();
});
test('roles expire at the exact boundary and timestamps require an explicit timezone', () => {
  const now = new Date('2026-11-28T12:00:00Z');
  const row = {
    id: 'role',
    userId: 'user',
    scopeType: 'SCHOOL',
    scopeId: 'school',
    role: 'SCHOOL_ADMIN',
    status: 'ACTIVE',
    startsAt: null,
    endsAt: now,
    label: null,
    assignedBy: 'admin',
    version: 1,
    createdAt: now,
    updatedAt: now,
  } satisfies ScopeRole;
  expect(scopeRoleView(row, now).status).toBe('EXPIRED');
  expect(scopeRoleView(row, new Date(+now - 1)).status).toBe('ACTIVE');
  expect(parseInstant('2026-11-28T20:00:00+08:00')).toEqual(now);
  for (const value of ['2026-11-28', '2026-11-28T12:00:00', 'invalidZ'])
    expect(() => parseInstant(value)).toThrow();
});
