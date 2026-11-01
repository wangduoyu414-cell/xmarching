import { describe, expect, it } from 'vitest';
import { defaultCurrencyFor, formatMoney, pickPrice, resolveCurrency } from './currency';

const site = {
  locales: [
    { code: 'zh-CN', defaultCurrency: 'CNY' },
    { code: 'ja', defaultCurrency: 'JPY' },
  ],
} as Parameters<typeof defaultCurrencyFor>[0];
const currencies = [
  { code: 'CNY', exponent: 2 },
  { code: 'USD', exponent: 2 },
  { code: 'JPY', exponent: 0 },
];

describe('currency', () => {
  it('默认币种跟随语言，未知语言用 CNY', () => {
    expect(defaultCurrencyFor(site, 'ja')).toBe('JPY');
    expect(defaultCurrencyFor(site, 'xx')).toBe('CNY');
  });

  it('Cookie 里的币种不在启用列表时退回默认币种', () => {
    expect(resolveCurrency('USD', currencies, 'CNY')).toBe('USD');
    expect(resolveCurrency('GBP', currencies, 'CNY')).toBe('CNY');
    expect(resolveCurrency(undefined, currencies, 'JPY')).toBe('JPY');
  });

  it('按最小单位格式化，整数金额不带小数', () => {
    expect(formatMoney(19900, 'CNY', 2, 'zh-CN')).toBe('¥199');
    expect(formatMoney(2850, 'USD', 2, 'en')).toBe('$28.50');
    expect(formatMoney(4180, 'JPY', 0, 'ja')).toBe('￥4,180');
  });

  it('挑选当前币种的价格，缺失时显示基准价', () => {
    const price = {
      base: { amount: 19900, currency: 'CNY' },
      display: { CNY: 19900, USD: 2800 },
      rateUpdatedAt: '',
    };
    expect(pickPrice(price, 'USD', currencies)).toEqual({
      amount: 2800,
      currency: 'USD',
      exponent: 2,
    });
    expect(pickPrice(price, 'JPY', currencies)).toEqual({
      amount: 19900,
      currency: 'CNY',
      exponent: 2,
    });
  });
});
