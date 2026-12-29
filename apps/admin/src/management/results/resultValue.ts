import type { AdminLocale } from '../../i18n';
import { display, rowsOf } from '../model';

/** The generic display helper abbreviates records to a name. Show the actual score when comparing captions. */
export function resultValue(key: string, value: unknown, locale: AdminLocale) {
  if (key === 'award' && locale === 'en' && typeof value === 'string')
    return value.charAt(0) + value.slice(1).toLowerCase();
  if (key === 'captions' && Array.isArray(value) && value.length)
    return rowsOf(value)
      .map((item) =>
        [display(item.name ?? item.code, locale), display(item.score, locale)].join(' '),
      )
      .join(locale === 'zh-CN' ? '、' : ', ');
  return display(value, locale);
}
