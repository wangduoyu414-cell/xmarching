/** 多语言文字：{ "zh-CN": "…", "en": "…" }，后端按语言合并（P1 交接单） */
export type LText = Record<string, string>;
export type TranslationStatus = 'MISSING' | 'MACHINE' | 'REVIEWED' | 'OUTDATED';

export interface ContentLocale {
  code: string;
  name: string;
  isDefault: boolean;
}

/** 列表里显示的文字：优先默认语言，没有就取第一个有内容的语言 */
export function pickText(value: LText | null | undefined, defaultLocale: string): string {
  if (!value) return '';
  return value[defaultLocale]?.trim() || Object.values(value).find((text) => text.trim()) || '';
}

/** 两份多语言文字是否相同（逐个语言比较，不看键的顺序；缺少的语言当作空） */
export function sameText(a: LText | null | undefined, b: LText | null | undefined): boolean {
  const codes = new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})]);
  return [...codes].every((code) => (a?.[code] ?? '') === (b?.[code] ?? ''));
}

/** 表单里各语言的值整理后提交：去掉首尾空格；清空的语言也要提交空字符串，后端才会清掉它 */
export function cleanText(value: LText | undefined, locales: ContentLocale[]): LText {
  return Object.fromEntries(locales.map(({ code }) => [code, value?.[code]?.trim() ?? '']));
}

/** 改稿提交完整字段。只更新可编辑语言，保留暂未启用的译文。 */
export function revisionText(
  original: LText,
  value: LText | undefined,
  locales: ContentLocale[],
): LText {
  return { ...original, ...cleanText(value, locales) };
}
