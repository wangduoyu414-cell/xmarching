import { chinesePrefixes } from './prefixes';
import { routing } from './routing';

const PREFIXES = routing.locales.map(
  (l) => (chinesePrefixes as Partial<Record<string, string>>)[l] ?? `/${l}`,
);

/**
 * 接口给的官网地址带语言前缀（如 /zh-cn/shows/x），站内 Link 会按当前语言再加一次。
 * 交给 Link 之前先去掉前缀；不带前缀的地址原样返回。
 */
export function localPath(href: string): string {
  const lower = href.toLowerCase();
  for (const p of PREFIXES) {
    if (lower === p) return '/';
    if (lower.startsWith(`${p}/`) || lower.startsWith(`${p}?`)) {
      const rest = href.slice(p.length);
      return rest.startsWith('/') ? rest : `/${rest}`;
    }
  }
  return href;
}
