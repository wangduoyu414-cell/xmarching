import { describe, expect, it } from 'vitest';
import { beijingToday, daysBetween, weekOf } from './checkin';

describe('beijingToday', () => {
  it('UTC 15:59:59 仍取北京时间当天', () => {
    expect(beijingToday(Date.parse('2026-12-09T15:59:59.000Z'))).toBe('2026-12-09');
  });

  it('UTC 16:00:00 跨到北京时间次日', () => {
    expect(beijingToday(Date.parse('2026-12-09T16:00:00.000Z'))).toBe('2026-12-10');
  });
});

describe('weekOf', () => {
  it.each(['2026-12-07', '2026-12-13'])('%s 返回同一周的周一至周日', (day) => {
    expect(weekOf(day)).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
    ]);
  });

  it('周可以跨月与跨年', () => {
    expect(weekOf('2026-01-01')).toEqual([
      '2025-12-29',
      '2025-12-30',
      '2025-12-31',
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
      '2026-01-04',
    ]);
  });
});

describe('daysBetween', () => {
  it.each([
    ['2026-12-09', '2026-12-09', 0],
    ['2026-12-09', '2026-12-10', 1],
    ['2026-12-10', '2026-12-09', -1],
    ['2026-12-31', '2027-01-01', 1],
  ])('%s 到 %s 相差 %i 天', (a, b, expected) => {
    expect(daysBetween(a, b)).toBe(expected);
  });
});
