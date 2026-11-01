/** 官网地址：后台的“查看官网”“预览”都打开这里 */
export const WEB_ORIGIN = import.meta.env.VITE_WEB_ORIGIN ?? 'http://localhost:3001';

/** 官网某种语言下的地址；官网的语言前缀是小写的语言代码（/zh-cn、/en、/zh-tw……） */
export function webUrl(locale: string, path: string): string {
  return `${WEB_ORIGIN}/${locale.toLowerCase()}${path}`;
}
