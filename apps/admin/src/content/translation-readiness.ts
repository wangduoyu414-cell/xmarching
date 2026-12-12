import type { Bilingual } from '../i18n';
import type { ContentLocale } from './text';

export type TranslationKind = 'ARTICLE' | 'PAGE' | 'EVENT' | 'PRODUCT';
export interface TranslationField {
  key: string;
  label: Bilingual;
  required?: boolean;
}
export const translationFields: Record<TranslationKind, TranslationField[]> = {
  ARTICLE: [
    { key: 'title', label: ['标题', 'Title'], required: true },
    { key: 'summary', label: ['摘要', 'Summary'] },
    { key: 'content', label: ['正文', 'Content'], required: true },
  ],
  PAGE: [
    { key: 'title', label: ['标题', 'Title'], required: true },
    { key: 'content', label: ['正文', 'Content'], required: true },
  ],
  EVENT: [
    { key: 'name', label: ['名称', 'Name'], required: true },
    { key: 'summary', label: ['摘要', 'Summary'] },
    { key: 'description', label: ['介绍', 'Description'] },
    { key: 'feeNote', label: ['费用说明', 'Fee note'] },
    { key: 'notes', label: ['参赛说明', 'Participation notes'] },
  ],
  PRODUCT: [
    { key: 'name', label: ['名称', 'Name'], required: true },
    { key: 'subtitle', label: ['摘要', 'Subtitle'] },
    { key: 'description', label: ['介绍', 'Description'] },
  ],
};
const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
export function translatedText(record: Record<string, unknown>, field: string, locale: string) {
  const value = object(record[field])[locale];
  return typeof value === 'string' ? value : '';
}

/** Reflect stored field metadata. Reviewed text may still be outdated and needs both labels. */
export function translationReadiness(
  record: Record<string, unknown>,
  fields: TranslationField[],
  locales: ContentLocale[],
) {
  const source = locales.find((locale) => locale.isDefault)?.code;
  return locales.map((locale) => {
    const meta = object(object(record.translationMeta)[locale.code]);
    const status = object(record.translationStatus)[locale.code];
    const missing: TranslationField[] = [],
      outdated: TranslationField[] = [],
      machine: TranslationField[] = [],
      protectedFields: TranslationField[] = [];
    for (const field of fields) {
      const value = translatedText(record, field.key, locale.code).trim();
      const hasSource = !!source && !!translatedText(record, field.key, source).trim();
      if (!value) {
        if (field.required || hasSource) missing.push(field);
        continue;
      }
      if (locale.isDefault) continue;
      const fieldMeta = object(object(meta.fields)[field.key]);
      const reviewed =
        typeof fieldMeta.reviewed === 'boolean'
          ? fieldMeta.reviewed
          : typeof meta.reviewed === 'boolean'
            ? meta.reviewed
            : status !== 'MACHINE';
      const stale =
        typeof fieldMeta.outdated === 'boolean'
          ? fieldMeta.outdated
          : typeof meta.outdated === 'boolean'
            ? meta.outdated
            : status === 'OUTDATED';
      if (stale) outdated.push(field);
      if (!reviewed) machine.push(field);
      else protectedFields.push(field);
    }
    return { ...locale, missing, outdated, machine, protectedFields };
  });
}

export function changedSourceFields(
  record: Record<string, unknown>,
  draft: Record<string, unknown> | undefined,
  fields: TranslationField[],
  source: string,
) {
  return draft
    ? fields.filter(
        (field) =>
          Object.hasOwn(draft, field.key) &&
          translatedText(record, field.key, source) !== translatedText(draft, field.key, source),
      )
    : [];
}

/** Project the server's manual-save rules for a saved revision, without mutating live metadata. */
export function revisionReviewReady(
  articleVersion: number,
  record: Record<string, unknown> | undefined,
  locales: ContentLocale[],
) {
  return locales.some((locale) => locale.isDefault) && record?.version === articleVersion;
}

export function revisionTranslationRecord(
  record: Record<string, unknown>,
  draft: Record<string, unknown>,
  fields: TranslationField[],
  locales: ContentLocale[],
) {
  const after = { ...record, ...draft };
  const source = locales.find((locale) => locale.isDefault)?.code;
  if (!source) return after;
  const metadata = structuredClone(object(record.translationMeta));
  for (const locale of locales) {
    const previousMeta = object(metadata[locale.code]);
    const detail = { ...object(previousMeta.fields) };
    const status = object(record.translationStatus)[locale.code];
    for (const field of fields) {
      const beforeText = translatedText(record, field.key, locale.code);
      const nextText = translatedText(after, field.key, locale.code);
      if (!nextText.trim()) {
        delete detail[field.key];
        continue;
      }
      const previousField = object(detail[field.key]);
      const nextMeta = {
        source: previousField.source ?? previousMeta.source ?? 'MANUAL',
        reviewed: previousField.reviewed ?? previousMeta.reviewed ?? status !== 'MACHINE',
        outdated: previousField.outdated ?? previousMeta.outdated ?? status === 'OUTDATED',
      };
      if (beforeText !== nextText) {
        nextMeta.source = 'MANUAL';
        nextMeta.reviewed = true;
        nextMeta.outdated = false;
      } else if (
        !locale.isDefault &&
        translatedText(record, field.key, source) !== translatedText(after, field.key, source)
      ) {
        nextMeta.outdated = true;
      }
      detail[field.key] = nextMeta;
    }
    metadata[locale.code] = {
      ...previousMeta,
      fields: detail,
      reviewed: Object.values(detail).every((value) => object(value).reviewed === true),
      outdated: Object.values(detail).some((value) => object(value).outdated === true),
    };
  }
  return { ...after, translationMeta: metadata };
}
