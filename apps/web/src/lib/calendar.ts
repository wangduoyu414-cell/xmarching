/**
 * 加入日历：生成 .ics 文件和 Google 日历链接（11 月调整“赛事页加入日历”）。
 * 赛事按当地零点开始、当天 23:59 或零点结束录入时，写成全天日程（结束日按 RFC 5545 顺延一天）；
 * 有具体时刻的按 UTC 写。
 */

export type CalendarEntry = {
  uid: string;
  title: string;
  startAt: string;
  endAt: string;
  timeZone: string;
  location?: string;
  url?: string;
  description?: string;
};

function localParts(iso: string, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return {
    date: get('year') + get('month') + get('day'),
    time: get('hour') + ':' + get('minute'),
  };
}

function nextDay(yyyymmdd: string): string {
  const date = new Date(
    Date.UTC(+yyyymmdd.slice(0, 4), +yyyymmdd.slice(4, 6) - 1, +yyyymmdd.slice(6, 8) + 1),
  );
  return date.toISOString().slice(0, 10).replaceAll('-', '');
}

function utcStamp(iso: string): string {
  return new Date(iso)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

/** 全天或按时刻：返回日历要用的起止值 */
export function calendarSpan(entry: Pick<CalendarEntry, 'startAt' | 'endAt' | 'timeZone'>): {
  allDay: boolean;
  start: string;
  end: string;
} {
  const start = localParts(entry.startAt, entry.timeZone);
  const end = localParts(entry.endAt, entry.timeZone);
  const allDay = start.time === '00:00' && (end.time === '23:59' || end.time === '00:00');
  // 与页面上的日期区间一致：结束时刻所在的那一天也算在内，所以结束日顺延一天
  if (allDay) return { allDay, start: start.date, end: nextDay(end.date) };
  return { allDay, start: utcStamp(entry.startAt), end: utcStamp(entry.endAt) };
}

function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** 每行不超过 75 个字节，续行以空格开头（RFC 5545 §3.1） */
function fold(line: string): string {
  const encoder = new TextEncoder();
  const out: string[] = [];
  let current = '';
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    const limit = out.length === 0 ? 75 : 74;
    if (bytes + size > limit) {
      out.push(current);
      current = char;
      bytes = size;
    } else {
      current += char;
      bytes += size;
    }
  }
  out.push(current);
  return out.join('\r\n ');
}

export function icsFile(entry: CalendarEntry, now = new Date()): string {
  const span = calendarSpan(entry);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//XMarching//Events//ZH',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${entry.uid}`,
    `DTSTAMP:${utcStamp(now.toISOString())}`,
    span.allDay ? `DTSTART;VALUE=DATE:${span.start}` : `DTSTART:${span.start}`,
    span.allDay ? `DTEND;VALUE=DATE:${span.end}` : `DTEND:${span.end}`,
    `SUMMARY:${escapeText(entry.title)}`,
    ...(entry.location ? [`LOCATION:${escapeText(entry.location)}`] : []),
    ...(entry.description ? [`DESCRIPTION:${escapeText(entry.description)}`] : []),
    ...(entry.url ? [`URL:${entry.url}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

export function googleCalendarUrl(entry: CalendarEntry): string {
  const span = calendarSpan(entry);
  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: entry.title,
    dates: `${span.start}/${span.end}`,
  });
  if (!span.allDay) query.set('ctz', entry.timeZone);
  if (entry.location) query.set('location', entry.location);
  const details = [entry.description, entry.url].filter(Boolean).join('\n');
  if (details) query.set('details', details);
  return `https://calendar.google.com/calendar/render?${query}`;
}
