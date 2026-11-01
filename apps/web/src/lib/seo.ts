import { getPathname } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';

/** 各语言版本互相声明 hreflang，利于搜索引擎收录（协作文档 §5.4） */
export function alternateLanguages(href: string): Record<string, string> {
  return Object.fromEntries(
    routing.locales.map((locale) => [locale, getPathname({ locale, href })]),
  );
}
