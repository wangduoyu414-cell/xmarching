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
