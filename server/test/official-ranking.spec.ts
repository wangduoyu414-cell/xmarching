import { officialRanking } from '../src/domain/results/official-ranking';
import { Rankings } from '../src/domain/results/rankings';

const events = ['new', 'previous', 'third', 'fourth'].map((id) => ({ id }));
const teams = ['b', 'a', 'c', 'empty'].map((id) => ({ id }));
const score = (teamId: string, eventId: string, totalScore: number) => ({
  teamId,
  eventId,
  totalScore,
});

test('even without a current season, only official rankings expose the configured order', async () => {
  const client = {
    locale: { findMany: jest.fn().mockResolvedValue([]) },
    season: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  const cache = { remember: (...args: unknown[]) => (args.at(-1) as () => Promise<unknown>)() };
  const get = jest.fn().mockResolvedValue({ officialSortBy: 'LATEST' });
  const service = new Rankings(
    { client } as never,
    cache as never,
    { get } as never,
    {} as never,
    {} as never,
  );
  const query = { page: 1, pageSize: 20 };
  await expect(service.view({ ...query, type: 'OFFICIAL' }, 'en')).resolves.toMatchObject({
    officialSortBy: 'LATEST',
    entries: [],
  });
  await expect(service.view({ ...query, type: 'LIKES' }, 'en')).resolves.not.toHaveProperty(
    'officialSortBy',
  );
  expect(get).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledWith('ranking.config');
});

test('official sort and competition ranks use the same score and count an event only once', () => {
  const results = [
    score('a', 'new', 82),
    score('a', 'new', 95),
    score('a', 'previous', 70),
    score('a', 'third', 75),
    score('a', 'fourth', 100),
    score('b', 'previous', 85),
    score('c', 'new', 85),
    score('c', 'third', 85),
    score('hidden', 'new', 99),
  ];
  const latest = officialRanking(events, results, teams, 'LATEST');
  expect(latest[0]).toMatchObject({ latestScore: 95, avgLast3: 80, eventsCount: 4 });
  expect(latest.map((r) => [r.team.id, r.rank])).toEqual([
    ['a', 1],
    ['b', 2],
    ['c', 2],
  ]);
  expect(
    officialRanking(events, results, teams, 'AVG_LAST_3').map((r) => [r.team.id, r.rank]),
  ).toEqual([
    ['b', 1],
    ['c', 1],
    ['a', 3],
  ]);
});

test('short seasons round to three decimals before resolving ties, including zero scores', () => {
  const rows = officialRanking(
    events,
    [score('a', 'new', 0), score('a', 'third', 0.001), score('b', 'new', 0.001)],
    teams,
    'AVG_LAST_3',
  );
  expect(rows.map((r) => [r.rank, r.avgLast3])).toEqual([
    [1, 0.001],
    [1, 0.001],
  ]);
});
