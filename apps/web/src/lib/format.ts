/** 设计稿的日期样式：2026-06-15，按业务时区（协作文档 §5.6） */
export function businessDate(value: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date(value));
}
