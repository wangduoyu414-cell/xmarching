import 'reflect-metadata';
import { GraphAccess, GraphTx, graphYear, graphText } from '../src/domain/ecosystem/graph-access';
import { registrationSelection } from '../src/domain/ecosystem/graph-registration';
import { Db } from '../src/infra/prisma';
import { Audit } from '../src/common/audit';
import { EcosystemPolicies } from '../src/domain/ecosystem/policies';
import { Person } from '../src/generated/prisma/client';

test('public person checks both account age and current privacy, not just the archive publication', async () => {
  const tx = { user: { findFirst: jest.fn() } };
  const policies = { forDomain: jest.fn().mockResolvedValue({ value: { choice: 'PUBLIC' } }) };
  const access = new GraphAccess({} as Db, {} as Audit, policies as unknown as EcosystemPolicies);
  const person = {
    status: 'PUBLISHED',
    visibility: 'PUBLIC',
    isMinor: false,
    userId: 'user',
  } as Person;
  tx.user.findFirst.mockResolvedValue({ id: 'user', isMinor: false, birthDate: null });
  expect(await access.personPublic(tx as unknown as GraphTx, person)).toBe(false);
  tx.user.findFirst.mockResolvedValue({
    id: 'user',
    isMinor: false,
    birthDate: new Date('1990-01-01'),
  });
  expect(await access.personPublic(tx as unknown as GraphTx, person)).toBe(true);
  policies.forDomain.mockResolvedValue({ value: { choice: 'PRIVATE' } });
  expect(await access.personPublic(tx as unknown as GraphTx, person)).toBe(false);
  expect(
    await access.personPublic(tx as unknown as GraphTx, { ...person, userId: null, isMinor: true }),
  ).toBe(false);
});
test('year bounds and localized text reject malformed archive values', () => {
  expect(() => graphYear(2026, 2025)).toThrow();
  expect(() => graphYear(1899)).toThrow();
  expect(() => graphText({ 'zh-CN': { text: 'not plain text' } })).toThrow();
  expect(graphText({ 'zh-CN': ' 节目 ' })).toEqual({ 'zh-CN': '节目' });
});
test('registration selection rejects cross-team or cross-season show IDs after checking team authority', async () => {
  const tx = {
    featureFlag: { findUnique: jest.fn().mockResolvedValue({ enabled: true }) },
    team: { findFirst: jest.fn().mockResolvedValue({ id: 'team' }) },
    scopeRole: { count: jest.fn().mockResolvedValue(1) },
    show: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  await expect(
    registrationSelection(tx as unknown as GraphTx, 'user', 'season', 'team', 'show'),
  ).rejects.toThrow();
  expect(tx.show.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ teamId: 'team', seasonId: 'season' }),
    }),
  );
  tx.scopeRole.count.mockResolvedValue(0);
  await expect(
    registrationSelection(tx as unknown as GraphTx, 'stranger', 'season', 'team'),
  ).rejects.toThrow();
});
