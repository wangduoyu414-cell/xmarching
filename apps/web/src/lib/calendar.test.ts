import { describe, expect, it } from 'vitest';
import { calendarSpan, googleCalendarUrl, icsFile } from './calendar';

const jinbao = {
  uid: 'event-1@xmarching',
  title: '津宝 2026, 行进乐团展演',
  startAt: '2026-07-18T16:00:00Z',
  endAt: '2026-07-21T15:59:00Z',
  timeZone: 'Asia/Shanghai',
  location: '天津市宝坻区体育馆',
  url: 'https://example.org/events/jinbao-2026',
};

describe('calendarSpan', () => {
  it('当地零点开始、23:59 结束的写成全天，结束日顺延一天', () => {
    expect(calendarSpan(jinbao)).toEqual({ allDay: true, start: '20260719', end: '20260722' });
  });
  it('有具体时刻的按 UTC 写', () => {
    expect(
      calendarSpan({
        startAt: '2026-07-19T01:30:00Z',
        endAt: '2026-07-19T09:00:00Z',
        timeZone: 'Asia/Shanghai',
      }),
    ).toEqual({ allDay: false, start: '20260719T013000Z', end: '20260719T090000Z' });
  });
});

describe('icsFile', () => {
  const ics = icsFile(jinbao, new Date('2026-06-01T00:00:00Z'));
  it('全天日程用 DATE 值，文字里的逗号转义，行尾是 CRLF', () => {
    expect(ics).toContain('DTSTART;VALUE=DATE:20260719\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20260722\r\n');
    expect(ics).toContain('SUMMARY:津宝 2026\\, 行进乐团展演\r\n');
    expect(ics).toContain('DTSTAMP:20260601T000000Z');
  });
  it('每行不超过 75 个字节', () => {
    const long = icsFile({ ...jinbao, description: '行进'.repeat(80) });
    const encoder = new TextEncoder();
    for (const line of long.split('\r\n'))
      expect(encoder.encode(line).length).toBeLessThanOrEqual(75);
  });
});

describe('googleCalendarUrl', () => {
  it('全天日程不带时区，带地点和链接', () => {
    const url = new URL(googleCalendarUrl(jinbao));
    expect(url.searchParams.get('dates')).toBe('20260719/20260722');
    expect(url.searchParams.get('ctz')).toBeNull();
    expect(url.searchParams.get('location')).toBe('天津市宝坻区体育馆');
    expect(url.searchParams.get('details')).toBe('https://example.org/events/jinbao-2026');
  });
});
