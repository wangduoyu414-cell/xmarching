/** 设计稿的日期样式：2026-06-15，按业务时区（协作文档 §5.6） */
export function businessDate(value: string, timeZone = 'Asia/Shanghai'): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(value));
}

/** Dates with deadlines or timestamps always carry the offset actually used. */
export function zonedTime(value: string, locale: string, timeZone = 'Asia/Shanghai') {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
    timeZoneName: 'shortOffset',
  }).format(new Date(value));
}
