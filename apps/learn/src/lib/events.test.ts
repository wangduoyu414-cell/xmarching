import { describe, expect, it } from 'vitest';
import { calendarDaysLeft, deadlineText, daysFrom } from './events';

describe('deadlineText（北京时间“12月2日 18:00”）', () => {
  it('UTC 时刻按 Asia/Shanghai 显示，不依赖本机时区', () => {
    expect(deadlineText('2026-12-02T10:00:00.000Z')).toBe('12月2日 18:00');
    expect(deadlineText('2026-12-02T00:00:00.000Z')).toBe('12月2日 08:00');
  });

  it('北京时间跨日后日期随之进位（UTC 16:05 已是次日 00:05）', () => {
    expect(deadlineText('2026-01-05T16:05:00.000Z')).toBe('1月6日 00:05');
  });
});

describe('daysFrom（向上取整，过期的算负数）', () => {
  const NOW = Date.parse('2026-12-01T00:00:00.000Z');
  const DAY = 86_400_000;

  it('未来按整天向上取整：恰好整天是整天数，多零头进一位', () => {
    expect(daysFrom(new Date(NOW + DAY).toISOString(), NOW)).toBe(1);
    expect(daysFrom(new Date(NOW + DAY + 1).toISOString(), NOW)).toBe(2);
    expect(daysFrom(new Date(NOW + 36 * 3_600_000).toISOString(), NOW)).toBe(2);
    expect(daysFrom(new Date(NOW + 3_600_000).toISOString(), NOW)).toBe(1);
  });

  it('现在为 0（不返回 -0）；过去整天为负，零头也向上取整（-25 小时是 -1）', () => {
    expect(daysFrom(new Date(NOW).toISOString(), NOW)).toBe(0);
    expect(Object.is(daysFrom(new Date(NOW - 3_600_000).toISOString(), NOW), -0)).toBe(false);
    expect(daysFrom(new Date(NOW - 3_600_000).toISOString(), NOW)).toBe(0);
    expect(daysFrom(new Date(NOW - DAY).toISOString(), NOW)).toBe(-1);
    expect(daysFrom(new Date(NOW - 25 * 3_600_000).toISOString(), NOW)).toBe(-1);
    expect(daysFrom(new Date(NOW - 49 * 3_600_000).toISOString(), NOW)).toBe(-2);
  });
});

describe('calendarDaysLeft（北京日历日期，与今天相差几天）', () => {
  it('按北京日历日期算，时刻不影响当天为 0', () => {
    // 2026-12-01T10:00Z = 北京 12 月 1 日 18:00
    const now = new Date('2026-12-01T10:00:00.000Z');
    expect(calendarDaysLeft('2026-12-01', now)).toBe(0);
    expect(calendarDaysLeft('2026-12-03', now)).toBe(2);
    expect(calendarDaysLeft('2026-11-30', now)).toBe(-1);
  });

  it('UTC 还在 12 月 1 日、北京已进 12 月 2 日时按北京日期算', () => {
    const now = new Date('2026-12-01T17:00:00.000Z'); // 北京 12 月 2 日 01:00
    expect(calendarDaysLeft('2026-12-02', now)).toBe(0);
    expect(calendarDaysLeft('2026-12-01', now)).toBe(-1);
    expect(calendarDaysLeft('2027-01-01', now)).toBe(30);
  });
});
