import Decimal from 'decimal.js';
export interface Currency {
  code: string;
  exponent: number;
  roundingUnit: number;
  enabled: boolean;
}
export function priceView(
  priceBase: number,
  overrides: Record<string, number> | null,
  currencies: Currency[],
  rates: Record<string, string>,
  asOf: Date,
) {
  if (!Number.isSafeInteger(priceBase) || priceBase < 0)
    throw new RangeError('Invalid base amount');
  const display: Record<string, number> = { CNY: priceBase };
  for (const c of currencies.filter((c) => c.enabled && c.code !== 'CNY')) {
    if (!rates[c.code] && overrides?.[c.code] === undefined) continue;
    if (c.roundingUnit <= 0 || !Number.isSafeInteger(c.roundingUnit))
      throw new RangeError('Invalid rounding unit');
    const value =
      overrides?.[c.code] ??
      new Decimal(priceBase)
        .div(100)
        .mul(rates[c.code])
        .mul(new Decimal(10).pow(c.exponent))
        .div(c.roundingUnit)
        .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
        .mul(c.roundingUnit)
        .toNumber();
    if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Invalid converted amount');
    display[c.code] = value;
  }
  return {
    base: { amount: priceBase, currency: 'CNY' },
    display,
    rateUpdatedAt: asOf.toISOString(),
  };
}
