import { describe, expect, it } from 'vitest';
import { receiptInstant, settlementTime } from './settlement-time';

describe('北京时间收付登记', () => {
  it('按北京时间确定账期，跨月和跨年时不使用操作员所在时区', () => {
    expect(receiptInstant('2026-12-01T00:01')).toBe('2026-11-30T16:01:00.000Z');
    expect(receiptInstant('2026-12-31T23:59')).toBe('2026-12-31T15:59:00.000Z');
    expect(settlementTime('2026-12-31T11:00:00-05:00')).toBe('2027-01-01 00:00');
    expect(settlementTime('2026-12-31T15:59:59Z')).toBe('2026-12-31 23:59');
    expect(settlementTime(receiptInstant('2028-02-29T00:00'))).toBe('2028-02-29 00:00');
  });

  it('不把空值或无效日期计为实收时间', () => {
    for (const value of ['', '2026-02-29T10:00', '2026-06-01T24:00', '2026-01-01'])
      expect(receiptInstant(value)).toBeNull();
    expect(settlementTime(null)).toBe('');
    expect(settlementTime('invalid')).toBe('');
  });
});
