/**
 * 活动时区只显示友好名称，不出现原始时区字符串（如 Asia/Shanghai）：
 * 上海时区用调用方给的译法（中文文案 key learning.beijingTime，其余语言对应译法），
 * 其他时区用当前语言的长名称（如 Central European Standard Time）。
 */
export function timeZoneLabel(timeZone: string, locale: string, shanghaiLabel: string): string {
  if (timeZone === 'Asia/Shanghai') return shanghaiLabel;
  const name = new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: 'long' })
    .formatToParts(new Date(0))
    .find((part) => part.type === 'timeZoneName')?.value;
  return name ?? timeZone;
}
