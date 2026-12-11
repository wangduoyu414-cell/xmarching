import { describe, expect, it } from 'vitest';
import { money } from './matching';

describe('money（分 → 元，与 pay.yuan 同一套 Intl 规则）', () => {
  it('默认人民币：零、角分、整元与千元以上带千分位', () => {
    expect(money(0)).toBe('¥0.00');
    expect(money(5)).toBe('¥0.05');
    expect(money(99)).toBe('¥0.99');
    expect(money(100)).toBe('¥1.00');
    expect(money(123_456)).toBe('¥1,234.56');
    expect(money(100_000_000)).toBe('¥1,000,000.00');
  });

  it('负数原样带负号；可换币种', () => {
    expect(money(-250)).toBe('-¥2.50');
    expect(money(12_345, 'USD')).toBe('US$123.45');
  });
});
