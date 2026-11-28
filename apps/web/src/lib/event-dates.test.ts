import { describe, expect, it } from 'vitest';
import {
  calendarQuarters,
  eventWhen,
  isMidnight,
  longDateRange,
  scheduleWhen,
  ticketDate,
  ticketWhen,
} from './event-dates';

describe('longDateRange', () => {
  const start = '2026-07-18T16:00:00Z';
  const end = '2026-07-21T15:59:00Z';
  it('中文、日文按“年月日”拼区间', () => {
    expect(longDateRange(start, end, 'Asia/Shanghai', 'zh-CN')).toBe('2026年7月19日—21日');
    expect(longDateRange(start, end, 'Asia/Shanghai', 'ja')).toBe('2026年7月19日～21日');
    expect(
      longDateRange('2026-07-30T02:00:00Z', '2026-08-02T02:00:00Z', 'Asia/Shanghai', 'zh-TW'),
    ).toBe('2026年7月30日—8月2日');
    expect(longDateRange(start, start, 'Asia/Shanghai', 'zh-CN')).toBe('2026年7月19日');
  });

  it('其他语言用标准区间写法', () => {
    expect(longDateRange(start, end, 'Asia/Shanghai', 'en')).toMatch(/July 19.+21, 2026/);
  });
});

describe('scheduleWhen', () => {
  it('只有日期的日程不显示时刻，跨天显示日期范围', () => {
    // 津宝 2026：走台、竞赛 7 月 19–20 日（北京时间零点录入）
    // 区间写法随浏览器的 ICU 版本略有不同，只检查起止日期和没有时刻
    const range = scheduleWhen(
      '2026-07-18T16:00:00Z',
      '2026-07-19T16:00:00Z',
      'Asia/Shanghai',
      'zh-CN',
    );
    expect(range).toBe('7月19日—20日');
    expect(scheduleWhen('2026-07-20T16:00:00Z', null, 'Asia/Shanghai', 'en')).toBe('Jul 21');
  });

  it('有具体时刻时带上时刻', () => {
    expect(isMidnight('2026-07-21T01:30:00Z', 'Asia/Shanghai')).toBe(false);
    expect(scheduleWhen('2026-07-21T01:30:00Z', null, 'Asia/Shanghai', 'en')).toBe('Jul 21, 09:30');
  });
});

describe('ticketDate', () => {
  it('同月多天只写一次月份', () => {
    // 津宝 2026：7 月 19 日至 21 日，北京时间
    expect(ticketDate('2026-07-18T16:00:00Z', '2026-07-21T09:00:00Z', 'Asia/Shanghai')).toEqual({
      range: '07.19—21',
      year: '2026',
    });
  });

  it('按赛事所在时区取日期', () => {
    // UTC 7 月 19 日 23:00 在阿姆斯特丹已是 7 月 20 日
    expect(ticketDate('2026-07-19T23:00:00Z', '2026-07-20T10:00:00Z', 'Europe/Amsterdam')).toEqual({
      range: '07.20',
      year: '2026',
    });
  });

  it('跨月写全两端', () => {
    expect(ticketDate('2026-07-30T02:00:00Z', '2026-08-02T10:00:00Z', 'Asia/Shanghai').range).toBe(
      '07.30—08.02',
    );
  });
});

it('跨年赛事按举办地日历先后排列，同一季度的次年赛事单列', () => {
  const e = (startAt: string, quarter: number) => ({ startAt, timezone: 'Asia/Shanghai', quarter });
  const prior = e('2026-12-31T15:00:00Z', 4),
    next = e('2026-12-31T16:00:00Z', 1),
    first = e('2026-02-01T00:00:00Z', 1);
  expect(
    calendarQuarters([next, prior, first]).map((g) => [g.year, g.quarter, g.events[0]]),
  ).toEqual([
    ['2026', 1, first],
    ['2026', 4, prior],
    ['2027', 1, next],
  ]);
});

describe('eventWhen / ticketWhen', () => {
  const july = '2027-06-30T16:00:00Z';
  const august = '2027-08-10T15:59:00Z';
  it('只定到月的赛事只写年月，跨月写成区间', () => {
    expect(eventWhen(july, july, 'Asia/Shanghai', 'zh-CN', 'MONTH')).toBe('2027年7月');
    expect(eventWhen(july, august, 'Asia/Shanghai', 'zh-CN', 'MONTH')).toBe('2027年7月—8月');
    expect(eventWhen(july, august, 'Asia/Shanghai', 'ja', 'MONTH')).toBe('2027年7月～8月');
    expect(eventWhen(july, july, 'Asia/Shanghai', 'en', 'MONTH')).toBe('July 2027');
  });
  it('日期待定返回 null，定到日的同 longDateRange', () => {
    expect(eventWhen(july, august, 'Asia/Shanghai', 'zh-CN', 'TBD')).toBeNull();
    expect(
      eventWhen('2026-07-18T16:00:00Z', '2026-07-21T15:59:00Z', 'Asia/Shanghai', 'zh-CN', 'DAY'),
    ).toBe('2026年7月19日—21日');
  });
  it('票根：月份写简称，待定时 range 为 null，年份取开始那天', () => {
    expect(ticketWhen(july, august, 'Asia/Shanghai', 'zh-CN', 'MONTH')).toEqual({
      range: '7月—8月',
      year: '2027',
    });
    expect(ticketWhen(july, july, 'Asia/Shanghai', 'en', 'MONTH').range).toBe('Jul');
    expect(ticketWhen(july, august, 'Asia/Shanghai', 'zh-CN', 'TBD')).toEqual({
      range: null,
      year: '2027',
    });
    expect(
      ticketWhen('2026-07-18T16:00:00Z', '2026-07-21T15:59:00Z', 'Asia/Shanghai', 'en', 'DAY'),
    ).toEqual({
      range: '07.19—21',
      year: '2026',
    });
  });
});
