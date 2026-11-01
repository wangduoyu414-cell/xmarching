import { BizException } from './errors/biz.exception';
export type LText = Record<string, string>;
export interface Locale {
  code: string;
  enabled: boolean;
  isDefault: boolean;
  fallbackChain: unknown;
}
export function requestLocale(locales: Locale[], query?: string, accept?: string): string {
  const fallback = locales.find((l) => l.isDefault)?.code ?? 'zh-CN';
  const match = (raw: string): string | undefined => {
    const v = raw.toLowerCase();
    const enabled = locales.filter((l) => l.enabled);
    const exact = enabled.find((l) => l.code.toLowerCase() === v);
    if (exact) return exact.code;
    const alias = /^zh-(hk|mo|hant)(-|$)/.test(v)
      ? 'zh-TW'
      : /^(zh$|zh-(hans|sg)(-|$))/.test(v)
        ? 'zh-CN'
        : v.split('-')[0];
    return enabled.find((l) => l.code.toLowerCase() === alias.toLowerCase())?.code;
  };
  if (query !== undefined) return match(query) ?? fallback;
  const candidates = (accept ?? '')
    .split(',')
    .map((p, i) => {
      const [v, ...ps] = p.trim().split(';');
      const q = ps.find((p) => p.trim().startsWith('q='));
      return { v, q: q ? Number(q.trim().slice(2)) : 1, i };
    })
    .filter((p) => Number.isFinite(p.q) && p.q > 0 && p.q <= 1)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  for (const { v } of candidates) {
    const found = match(v);
    if (found) return found;
  }
  return fallback;
}
export function localeChain(locales: Locale[], lang: string): string[] {
  const fallback = locales.find((l) => l.isDefault)?.code ?? 'zh-CN';
  const chain = locales.find((l) => l.code === lang)?.fallbackChain;
  return [
    ...new Set([
      lang,
      ...(Array.isArray(chain) ? chain.filter((v): v is string => typeof v === 'string') : []),
      fallback,
    ]),
  ];
}
export function resolveText(field: unknown, lang: string, locales: Locale[]) {
  const content = (field ?? {}) as LText;
  for (const locale of localeChain(locales, lang)) {
    const value = content[locale];
    if (typeof value === 'string' && value.trim()) return { value, locale };
  }
  return { value: '', locale: null };
}

export function validateLText(
  value: unknown,
  locales: Locale[],
  required = false,
  field = 'text',
): asserts value is LText {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BizException('VALIDATION_FAILED');
  for (const [code, text] of Object.entries(value)) {
    if (!locales.some((l) => l.code === code && l.enabled))
      throw new BizException('LOCALE_NOT_SUPPORTED');
    if (typeof text !== 'string')
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: field + '.' + code, message: 'Text required' },
      ]);
  }
  const defaultLocale = locales.find((l) => l.isDefault)!.code;
  if (required && !(value as LText)[defaultLocale]?.trim())
    throw new BizException('VALIDATION_FAILED', 400, [
      { field: field + '.' + defaultLocale, message: 'Default language text required' },
    ]);
}
