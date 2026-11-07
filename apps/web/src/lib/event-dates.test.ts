import { describe, expect, it } from 'vitest';
import { ticketDate } from './event-dates';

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
