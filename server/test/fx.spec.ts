import { ratesAreStale } from '../src/domain/site/fx';
describe('A1-25 exchange rate age and lock', () => {
  const asOf = new Date('2026-11-01T00:00:00.000Z'),
    config = { refreshMinutes: 10, staleAfterCycles: 3, locked: false };
  it('becomes stale strictly after the configured number of refresh cycles', () => {
    expect(ratesAreStale(asOf, config, new Date('2026-11-01T00:30:00.000Z'))).toBe(false);
    expect(ratesAreStale(asOf, config, new Date('2026-11-01T00:30:00.001Z'))).toBe(true);
  });
  it('keeps manually locked rates valid despite their age', () => {
    expect(
      ratesAreStale(asOf, { ...config, locked: true }, new Date('2027-11-01T00:30:00.001Z')),
    ).toBe(false);
  });
});
