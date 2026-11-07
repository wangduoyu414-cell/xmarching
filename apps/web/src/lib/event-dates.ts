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
