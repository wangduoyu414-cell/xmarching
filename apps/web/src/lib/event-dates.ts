/** 某一时刻在赛事所在时区的年、月、日（两位数） */
function dateParts(iso: string, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return { year: get('year'), month: get('month'), day: get('day') };
}

/**
 * 赛事日期（长格式）：按赛事所在时区。中文、日文的区间写法由我们拼：2026年7月19日—21日、
 * 2026年7月30日～8月2日（运行环境自带的区间格式会写成 2026/7/19 – 2026/7/21）；其他语言用标准写法。
 */
export function longDateRange(
  startAt: string,
  endAt: string,
  timeZone: string,
  locale: string,
): string {
  const start = dateParts(startAt, timeZone);
  const end = dateParts(endAt, timeZone);
  const sameDay = start.year === end.year && start.month === end.month && start.day === end.day;
  if (locale.startsWith('zh') || locale === 'ja') {
    const n = (value: string) => String(Number(value));
    const head = `${start.year}年${n(start.month)}月${n(start.day)}日`;
    if (sameDay) return head;
    const dash = locale === 'ja' ? '～' : '—';
    if (start.year !== end.year)
      return `${head}${dash}${end.year}年${n(end.month)}月${n(end.day)}日`;
    if (start.month !== end.month) return `${head}${dash}${n(end.month)}月${n(end.day)}日`;
    return `${head}${dash}${n(end.day)}日`;
  }
  const format = new Intl.DateTimeFormat(locale, { timeZone, dateStyle: 'long' });
  return sameDay
    ? format.format(new Date(startAt))
    : format.formatRange(new Date(startAt), new Date(endAt));
}

/** 是否是当地零点：后台只给了日期、没有具体时刻的日程按零点录入，只显示日期 */
export function isMidnight(iso: string, timeZone: string): boolean {
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
  return time === '00:00';
}

/** 日程时间：只有日期的显示日期（跨天显示日期范围），有时刻的再带上时刻；都按赛事所在时区 */
export function scheduleWhen(
  startAt: string,
  endAt: string | null,
  timeZone: string,
  locale: string,
): string {
  const dateOnly = isMidnight(startAt, timeZone) && (!endAt || isMidnight(endAt, timeZone));
  if (dateOnly && (locale.startsWith('zh') || locale === 'ja')) {
    // 中文、日文同 longDateRange：7月19日—20日 / 7月30日～8月2日
    const n = (value: string) => String(Number(value));
    const start = dateParts(startAt, timeZone);
    const head = `${n(start.month)}月${n(start.day)}日`;
    if (!endAt) return head;
    const end = dateParts(endAt, timeZone);
    const dash = locale === 'ja' ? '～' : '—';
    if (start.month === end.month && start.day === end.day) return head;
    return start.month === end.month
      ? `${head}${dash}${n(end.day)}日`
      : `${head}${dash}${n(end.month)}月${n(end.day)}日`;
  }
  const format = new Intl.DateTimeFormat(locale, {
    timeZone,
    month: 'short',
    day: 'numeric',
    ...(dateOnly ? {} : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' as const }),
  });
  return endAt
    ? format.formatRange(new Date(startAt), new Date(endAt))
    : format.format(new Date(startAt));
}

/**
 * 票根上的日期：按赛事所在时区，写成 07.19—21 / 07.30—08.02 / 07.19（协作文档 §5.6）。
 * 跨年时不再省略月份，年份取开始那天。
 */
export function ticketDate(
  startAt: string,
  endAt: string,
  timeZone: string,
): { range: string; year: string } {
  const start = dateParts(startAt, timeZone);
  const end = dateParts(endAt, timeZone);
  const head = `${start.month}.${start.day}`;
  let range = `${head}—${end.month}.${end.day}`;
  if (start.year === end.year && start.month === end.month)
    range = start.day === end.day ? head : `${head}—${end.day}`;
  return { range, year: start.year };
}

/** 赛事日期精度（后台录入）：DAY 定到日；MONTH 只定到月；TBD 日期待定 */
export type DatePrecision = 'DAY' | 'MONTH' | 'TBD';

/**
 * 按日期精度写赛事时间，都按赛事所在时区：DAY 同 longDateRange；MONTH 只写年月，
 * 中文、日文跨月写成 2027年7月—8月；TBD 返回 null，由页面写“日期待定”。
 */
export function eventWhen(
  startAt: string,
  endAt: string,
  timeZone: string,
  locale: string,
  precision: DatePrecision,
): string | null {
  if (precision === 'TBD') return null;
  if (precision === 'DAY') return longDateRange(startAt, endAt, timeZone, locale);
  const start = dateParts(startAt, timeZone);
  const end = dateParts(endAt, timeZone);
  const sameMonth = start.year === end.year && start.month === end.month;
  if (locale.startsWith('zh') || locale === 'ja') {
    const n = (value: string) => String(Number(value));
    const head = `${start.year}年${n(start.month)}月`;
    if (sameMonth) return head;
    const dash = locale === 'ja' ? '～' : '—';
    return start.year === end.year
      ? `${head}${dash}${n(end.month)}月`
      : `${head}${dash}${end.year}年${n(end.month)}月`;
  }
  const format = new Intl.DateTimeFormat(locale, { timeZone, year: 'numeric', month: 'long' });
  return sameMonth
    ? format.format(new Date(startAt))
    : format.formatRange(new Date(startAt), new Date(endAt));
}

/**
 * 票根上的日期按精度写：DAY 同 ticketDate；MONTH 写月份简称（7月、Jul，跨月 7月—8月）；
 * TBD 的 range 为 null，由票根写“待定”。年份取开始那天。
 */
export function ticketWhen(
  startAt: string,
  endAt: string,
  timeZone: string,
  locale: string,
  precision: DatePrecision,
): { range: string | null; year: string } {
  if (precision === 'DAY') return ticketDate(startAt, endAt, timeZone);
  const start = dateParts(startAt, timeZone);
  if (precision === 'TBD') return { range: null, year: start.year };
  const end = dateParts(endAt, timeZone);
  const month = new Intl.DateTimeFormat(locale, { timeZone, month: 'short' });
  const head = month.format(new Date(startAt));
  const range =
    start.year === end.year && start.month === end.month
      ? head
      : `${head}—${month.format(new Date(endAt))}`;
  return { range, year: start.year };
}

/** A season can extend into the following calendar year. Keep its local quarters chronological. */
export function calendarQuarters<T extends { startAt: string; timezone: string; quarter: number }>(
  events: T[],
) {
  const groups = new Map<string, { year: string; quarter: number; events: T[] }>();
  for (const event of [...events].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))) {
    const { year } = dateParts(event.startAt, event.timezone);
    const key = year + '-Q' + event.quarter;
    const group = groups.get(key) ?? { year, quarter: event.quarter, events: [] };
    group.events.push(event);
    groups.set(key, group);
  }
  return [...groups.values()];
}
