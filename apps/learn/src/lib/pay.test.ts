import { describe, expect, it } from 'vitest';
import { yuan } from './pay';

describe('yuan（分 → 元，千分位与币种符号由 Intl zh-CN 给出）', () => {
  it('默认人民币：整元、分角、零与千元以上', () => {
    expect(yuan(0)).toBe('¥0.00');
    expect(yuan(1)).toBe('¥0.01');
    expect(yuan(50)).toBe('¥0.50');
    expect(yuan(100)).toBe('¥1.00');
    expect(yuan(10_50)).toBe('¥10.50');
    expect(yuan(12_345)).toBe('¥123.45');
    expect(yuan(100_000)).toBe('¥1,000.00');
  });

  it('负数原样带负号；可换币种', () => {
    expect(yuan(-100)).toBe('-¥1.00');
    expect(yuan(12_345, 'USD')).toBe('US$123.45');
  });
});
