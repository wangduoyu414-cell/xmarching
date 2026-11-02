import { Frankfurter } from '../src/infra/frankfurter';
import { fxRefreshMinutes, ratesAreStale } from '../src/domain/site/fx';
import { validateEnv } from '../src/config/env';
import { testEnv } from './env';

describe('Frankfurter daily reference rates', () => {
  afterEach(() => jest.restoreAllMocks());
  const request = { base: 'CNY' as const, symbols: ['USD', 'EUR'] };
  const rows = [
    { base: 'CNY', quote: 'USD', rate: 0.14, date: '2026-10-30' },
    { base: 'CNY', quote: 'EUR', rate: 0.12, date: '2026-10-29' },
  ];
  it('requests CNY quotes, keeps decimal strings and the oldest observation date', async () => {
    const fetcher = jest.spyOn(global, 'fetch').mockResolvedValue(Response.json(rows));
    expect(await new Frankfurter().fetchRates(request)).toEqual({
      rates: { USD: '0.14', EUR: '0.12' },
      asOf: new Date('2026-10-29T00:00:00Z'),
    });
    const url = new URL(String(fetcher.mock.calls[0][0]));
    expect(url.searchParams.get('base')).toBe('CNY');
    expect(url.searchParams.get('quotes')).toBe('USD,EUR');
    expect(validateEnv({ ...testEnv(), FX_PROVIDER: 'FRANKFURTER' }).FX_PROVIDER).toBe(
      'FRANKFURTER',
    );
  });
  it('rejects incomplete, duplicate, invalid and future data instead of inventing rates', async () => {
    const fetcher = jest.spyOn(global, 'fetch');
    for (const invalid of [
      rows.slice(0, 1),
      [rows[0], rows[0]],
      [rows[0], { ...rows[1], rate: -1 }],
      [rows[0], { ...rows[1], date: '2026-02-30' }],
      [rows[0], { ...rows[1], date: '2099-01-01' }],
    ]) {
      fetcher.mockResolvedValueOnce(Response.json(invalid));
      await expect(new Frankfurter().fetchRates(request)).rejects.toThrow('FX_PROVIDER');
    }
    fetcher.mockResolvedValueOnce(new Response('', { status: 503 }));
    await expect(new Frankfurter().fetchRates(request)).rejects.toThrow('FX_PROVIDER_HTTP');
  });
  it('uses daily refresh and stale cycles, including weekends, without changing MOCK cadence', () => {
    const config = { refreshMinutes: 10, staleAfterCycles: 3, locked: false };
    const asOf = new Date('2026-10-30T00:00:00Z');
    expect(fxRefreshMinutes(config, 'FRANKFURTER')).toBe(1440);
    expect(fxRefreshMinutes(config)).toBe(10);
    expect(ratesAreStale(asOf, config, new Date('2026-11-01T12:00:00Z'), 'FRANKFURTER')).toBe(
      false,
    );
    expect(ratesAreStale(asOf, config, new Date('2026-11-02T00:00:01Z'), 'FRANKFURTER')).toBe(true);
  });
});
