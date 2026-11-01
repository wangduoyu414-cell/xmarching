import { LText, Locale } from '../../common/i18n';
export interface TranslationFieldMeta {
  source: 'MANUAL' | 'MACHINE';
  reviewed: boolean;
  outdated: boolean;
  updatedAt: string;
}
export interface TranslationMeta extends TranslationFieldMeta {
  fields?: Record<string, TranslationFieldMeta>;
}
export function fieldMeta(meta: TranslationMeta | undefined, field: string): TranslationFieldMeta {
  return (
    meta?.fields?.[field] ?? {
      source: meta?.source ?? 'MANUAL',
      reviewed: meta?.reviewed ?? true,
      outdated: meta?.outdated ?? false,
      updatedAt: meta?.updatedAt ?? new Date().toISOString(),
    }
  );
}
export function aggregateMeta(
  fields: Record<string, TranslationFieldMeta>,
  now = new Date().toISOString(),
): TranslationMeta {
  const values = Object.values(fields);
  return {
    source: values.some((f) => f.source === 'MACHINE') ? 'MACHINE' : 'MANUAL',
    reviewed: values.every((f) => f.reviewed),
    outdated: values.some((f) => f.outdated),
    updatedAt: now,
    fields,
  };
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
  const defaultLocale = locales.find((l) => l.isDefault)!.code;
  for (const locale of locales) {
    const old = result[locale.code],
      detail = { ...old?.fields };
    for (const field of fields) {
      const previous = ((before[field] ?? {}) as LText)[locale.code],
        next = ((after[field] ?? {}) as LText)[locale.code];
      if (!next?.trim()) {
        delete detail[field];
        continue;
      }
      detail[field] = fieldMeta(old, field);
      if (previous !== next)
        detail[field] = { source: 'MANUAL', reviewed: true, outdated: false, updatedAt: now };
      else if (
        locale.code !== defaultLocale &&
        ((before[field] ?? {}) as LText)[defaultLocale] !==
          ((after[field] ?? {}) as LText)[defaultLocale]
      )
        detail[field] = { ...detail[field], outdated: true, updatedAt: now };
    }
    if (Object.keys(detail).length)
      result[locale.code] =
        old && JSON.stringify(old.fields) === JSON.stringify(detail)
          ? old
          : aggregateMeta(detail, now);
    else delete result[locale.code];
  }
  return result;
}
