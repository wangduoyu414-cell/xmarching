/** 年度回顾从当年 12 月 1 日（北京时间）起生成；之前默认看上一年 */
export function defaultYear(now = new Date()): number {
  const year = Number(
    new Intl.DateTimeFormat('en-CA', { year: 'numeric', timeZone: 'Asia/Shanghai' }).format(now),
  );
  return now >= new Date(`${year}-12-01T00:00:00+08:00`) ? year : year - 1;
}
