import type { AdminLocale } from '../../i18n';
import type { Schemas } from '@xmarching/api-types';

const awards = {
  GOLD: '金奖',
  SILVER: '银奖',
  BRONZE: '铜奖',
  EXCELLENCE: '优秀奖',
  SPECIAL: '单项奖',
} satisfies Record<NonNullable<Schemas['ResultInputDto']['award']>, string>;

function text(value: unknown, locale: AdminLocale, all: boolean) {
  if (!value || typeof value !== 'object') return String(value || '—');
  const translations = value as Record<string, string>;
  if (!all)
    return (
      translations[locale] ||
      translations['zh-CN'] ||
      translations.en ||
      Object.values(translations).find(Boolean) ||
      '—'
    );
  return (
    Object.entries(translations)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([language, title]) => language + ' ' + (title || '—'))
      .join(' · ') || '—'
  );
}

export function resultValue(key: string, value: unknown, locale: AdminLocale, detailed = false) {
  if (key === 'award' && typeof value === 'string' && value)
    return locale === 'en'
      ? value.charAt(0) + value.slice(1).toLowerCase()
      : (awards[value as keyof typeof awards] ?? value);
  if (key === 'awardLabel') return text(value, locale, detailed);
  if (key === 'captions' && Array.isArray(value))
    return (
      value
        .map((item) => {
          const title = text(item.name ?? item.code, locale, detailed);
          return [detailed ? '[' + item.code + ']' : '', title, String(item.score ?? '—')]
            .filter(Boolean)
            .join(' ');
        })
        .join(detailed ? '\n' : locale === 'zh-CN' ? '、' : ', ') || '—'
    );
  if (key === 'showId' && detailed && !value)
    return locale === 'en' ? 'No programme' : '未关联节目';
  return value == null || value === '' ? '—' : String(value);
}
