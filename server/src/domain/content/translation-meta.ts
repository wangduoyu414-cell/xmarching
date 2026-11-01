import { LText, Locale } from '../../common/i18n';
export interface TranslationMeta {
  source: 'MANUAL' | 'MACHINE';
  reviewed: boolean;
  outdated: boolean;
  updatedAt: string;
}
export function translationStatus(fields: unknown[], meta: unknown, locales: Locale[]) {
  const m = (meta ?? {}) as Record<string, TranslationMeta>;
  return Object.fromEntries(
    locales
      .filter((l) => l.enabled)
      .map((l) => [
        l.code,
        fields.some((f) => !((f ?? {}) as LText)[l.code]?.trim())
          ? 'MISSING'
          : m[l.code]?.outdated
            ? 'OUTDATED'
            : m[l.code]?.reviewed === false
              ? 'MACHINE'
              : 'REVIEWED',
      ]),
  );
}
export function manualTranslationMeta(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  fields: string[],
  meta: unknown,
  locales: Locale[],
) {
  const result = structuredClone(meta ?? {}) as Record<string, TranslationMeta>,
    now = new Date().toISOString();
  const changed = (locale: string) =>
    fields.some(
      (f) => ((before[f] ?? {}) as LText)[locale] !== ((after[f] ?? {}) as LText)[locale],
    );
  const defaultLocale = locales.find((l) => l.isDefault)!.code;
  if (changed(defaultLocale))
    for (const l of locales)
      if (l.code !== defaultLocale && fields.some((f) => ((after[f] ?? {}) as LText)[l.code]))
        result[l.code] = {
          source: result[l.code]?.source ?? 'MANUAL',
          reviewed: result[l.code]?.reviewed ?? true,
          outdated: true,
          updatedAt: now,
        };
  for (const l of locales)
    if (changed(l.code))
      result[l.code] = { source: 'MANUAL', reviewed: true, outdated: false, updatedAt: now };
  return result;
}
