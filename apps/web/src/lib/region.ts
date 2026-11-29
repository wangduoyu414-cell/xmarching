/**
 * 地区代码（ISO 3166-2，如 CN-BJ）给人看：省级名称接口里还没有，先显示国家或地区名；
 * 不认识的代码原样不显示。
 */
export function regionLabel(code: string | null | undefined, locale: string): string | null {
  const country = code?.slice(0, 2).toUpperCase();
  if (!country || !/^[A-Z]{2}$/.test(country)) return null;
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(country) ?? null;
  } catch {
    return null;
  }
}
