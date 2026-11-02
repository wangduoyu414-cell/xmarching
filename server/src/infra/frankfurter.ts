import Decimal from 'decimal.js';
import type { FxProvider } from './providers';

// Frankfurter publishes daily reference rates, not intraday market quotes.
export const DAILY_FX_MINUTES = 1440;
export class Frankfurter implements FxProvider {
  async fetchRates({ base, symbols }: Parameters<FxProvider['fetchRates']>[0]) {
    const quotes = [...new Set(symbols)].filter((s) => s !== base);
    if (!quotes.length) return { rates: {}, asOf: new Date() };
    const url = new URL('https://api.frankfurter.dev/v2/rates');
    url.search = new URLSearchParams({ base, quotes: quotes.join(',') }).toString();
    const response = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'error' });
    if (!response.ok) throw new Error('FX_PROVIDER_HTTP');
    const rows: unknown = await response.json();
    if (!Array.isArray(rows) || rows.length !== quotes.length)
      throw new Error('FX_PROVIDER_RESPONSE');
    const rates: Record<string, string> = {};
    let oldest = Infinity;
    for (const row of rows) {
      if (
        !row ||
        row.base !== base ||
        !quotes.includes(row.quote) ||
        rates[row.quote] ||
        typeof row.rate !== 'number' ||
        !Number.isFinite(row.rate) ||
        row.rate <= 0 ||
        typeof row.date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(row.date)
      )
        throw new Error('FX_PROVIDER_RESPONSE');
      const date = new Date(row.date + 'T00:00:00.000Z');
      if (
        !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 10) !== row.date ||
        date.getTime() > Date.now()
      )
        throw new Error('FX_PROVIDER_DATE');
      rates[row.quote] = new Decimal(row.rate).toFixed();
      oldest = Math.min(oldest, date.getTime());
    }
    return { rates, asOf: new Date(oldest) };
  }
}
