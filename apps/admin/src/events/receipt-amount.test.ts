import { describe, expect, it } from 'vitest';
import { minorAmount } from './receipt-amount';
describe('receipt amounts', () => {
  it('converts amounts as written on the receipt, without floating point rounding', () => {
    expect(minorAmount('3600', 2)).toBe(360000);
    expect(minorAmount('1200.00', 2)).toBe(120000);
    expect(minorAmount(' 0.29 ', 2)).toBe(29);
    expect(minorAmount('1.5', 2)).toBe(150);
    expect(minorAmount('0', 2)).toBe(0);
    expect(minorAmount('21474836.47', 2)).toBe(2147483647);
    expect(minorAmount('720', 0)).toBe(720);
    expect(minorAmount('0.001', 3)).toBe(1);
  });
  it('rejects ambiguous notation, overflows and fractional minor units', () => {
    for (const input of [
      '',
      '0.001',
      '12.',
      '3,600.00',
      '-1',
      '1e3',
      '1 00',
      '1.2.3',
      '21474836.48',
      '¥36',
    ])
      expect(minorAmount(input, 2)).toBeNull();
    expect(minorAmount('1.1', 0)).toBeNull();
    expect(minorAmount('1', -1)).toBeNull();
  });
});
