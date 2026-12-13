import 'reflect-metadata';
import { GraphAccess, GraphTx, graphYear, graphText } from '../src/domain/ecosystem/graph-access';
import { registrationSelection } from '../src/domain/ecosystem/graph-registration';
import { Db } from '../src/infra/prisma';
import { Audit } from '../src/common/audit';
import { EcosystemPolicies } from '../src/domain/ecosystem/policies';
import { Person } from '../src/generated/prisma/client';
import { GraphRelations } from '../src/domain/ecosystem/graph-relations';
import { PublicReview } from '../src/domain/review/public-review';

test('show links require the exact team, season and event grant, including repeat performances', async () => {
  const show = { id: 'show', title: { en: 'Suite' }, seasonId: 'season', teamId: 'team' };
  const client = {
    featureFlag: { findUnique: jest.fn().mockResolvedValue({ enabled: true }) },
    registration: {
      findMany: async () => [
        { targetId: 'private', teamId: 'team', publication: { mode: 'NONE' } },
        { targetId: 'name', teamId: 'team', publication: { mode: 'NAME' } },
      ],
    },
    show: { findMany: jest.fn().mockResolvedValue([show]) },
    team: { findMany: async () => [{ id: 'team' }, { id: 'other-team' }] },
    season: { findMany: async () => [{ id: 'season' }, { id: 'other-season' }] },
  };
  const review = new PublicReview(
    { client } as never,
    { images: async () => new Map() } as never,
    {} as never,
    {} as never,
  );
  const base = { teamId: 'team', seasonId: 'season', showId: 'show', eventId: 'event' };
  const rows = [
    { ...base, id: 'public' },
    { ...base, id: 'independent', eventId: null },
    { ...base, id: 'private', eventId: 'private' },
    { ...base, id: 'name', eventId: 'name' },
    { ...base, id: 'other-team', teamId: 'other-team' },
    { ...base, id: 'other-season', seasonId: 'other-season' },
    { ...base, id: 'no-show', showId: null },
  ];
  const locales = [{ code: 'en', isDefault: true }] as never;
  const links = await review.showRefs(rows, 'en', locales);
  expect([...links.keys()]).toEqual(['public', 'independent']);
  expect(links.get('public')).toEqual({ id: 'show', title: 'Suite', cover: null });
  client.featureFlag.findUnique.mockResolvedValue({ enabled: false });
  expect((await review.showRefs(rows, 'en', locales)).size).toBe(0);
  expect(client.show.findMany).toHaveBeenCalledTimes(1);
});

test('public show suppresses individual hidden credits and event links after withdrawal', async () => {
  const events = ['public', 'withdrawn', 'name'].map((id) => ({ id, eventId: id }));
  const tx = {
    work: { findMany: async () => [...events, { id: 'independent', eventId: null }] },
    event: { findMany: async () => events },
    eventResult: { findMany: async () => events },
    showMusic: { findMany: async () => [] },
    registration: {
      findMany: async () => [
        { targetId: 'withdrawn', teamId: 'team', publication: { mode: 'NONE' } },
        { targetId: 'name', teamId: 'team', publication: { mode: 'NAME' } },
      ],
    },
    credit: {
      findMany: async () =>
        ['private', 'team', 'public'].map((id) => ({
          id,
          showId: 'show',
          status: 'CONFIRMED',
          subjectId: 'person',
          subjectType: 'PERSON',
        })),
    },
    resumePrivacy: {
      findMany: async () => [
        { userId: 'user', itemKey: 'CREDIT:private' },
        { userId: 'user', itemKey: 'CREDIT:team' },
      ],
    },
    person: { findUnique: async () => ({ id: 'person', userId: 'user', displayName: 'Name' }) },
    locale: { findMany: async () => [{ code: 'en', isDefault: true }] },
  };
  const access = {
    db: { client: { $transaction: (read: (transaction: unknown) => unknown) => read(tx) } },
    personPublic: async () => true,
  };
  const catalog = { publicRow: async () => ({ id: 'show', teamId: 'team', seasonId: 'season' }) };
  const relations = new GraphRelations(access as never, catalog as never, {} as never);
  expect(await relations.links('show')).toEqual({
    workIds: ['public', 'independent'],
    resultIds: ['public'],
    music: [],
  });
  expect((await relations.credits('show', undefined, 'en')).map((r) => r.id)).toEqual(['public']);
});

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
