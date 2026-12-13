import {
  annualRange,
  annualReady,
  annualSources,
  annualYear,
} from '../src/domain/ecosystem/annual-data';

test('only independent results may bring a show from another season into the annual review', async () => {
  const teams = ['name', 'withdrawn', 'public'].map((id) => ({ id }));
  const tx = {
    locale: { findMany: async () => [] },
    season: {
      findMany: async () => [
        { id: 'previous', year: 2025 },
        { id: 'current', year: 2026 },
      ],
    },
    team: { findMany: async () => teams },
    event: { findMany: async () => [{ id: 'event', seasonId: 'previous' }] },
    registration: {
      findMany: async () => [
        { targetId: 'event', teamId: 'name', publication: { mode: 'NAME' } },
        { targetId: 'event', teamId: 'withdrawn', publication: { mode: 'NONE' } },
      ],
    },
    eventResult: {
      findMany: async () =>
        teams.map(({ id }) => ({ eventId: 'event', teamId: id, showId: 'show-' + id })),
    },
    show: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const sources = await annualSources(tx as never, 2026);
  expect(sources.results.map((r) => r.teamId)).toEqual(['public']);
  expect(tx.show.findMany.mock.calls[0][0].where.OR).toEqual([
    { seasonId: { in: ['current'] } },
    { id: { in: ['show-public'] } },
  ]);
});

test('annual eligibility and aggregation boundaries use Beijing calendar time', () => {
  expect(annualReady(2026, new Date('2026-11-30T15:59:59Z'))).toBe(false);
  expect(annualReady(2026, new Date('2026-11-30T16:00:00Z'))).toBe(true);
  expect(annualRange(2026)).toEqual({
    gte: new Date('2025-12-31T16:00:00Z'),
    lt: new Date('2026-12-31T16:00:00Z'),
  });
  expect(annualYear('2027', new Date('2026-12-31T16:00:00Z'))).toBe(2027);
  for (const year of ['NaN', '2026.5', '1899', '2200'])
    expect(() => annualYear(year, new Date('2026-11-01'))).toThrow();
});
