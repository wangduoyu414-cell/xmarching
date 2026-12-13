/** Optional editorial overrides are outside the statically typed locale dictionary. */
export function websiteReader(translations: unknown) {
  const t = translations as {
    has?: (key: string) => boolean;
    raw: (key: string) => unknown;
    (key: string, values?: Record<string, string | number>): string;
  };
  return {
    raw(key: string) {
      if (!t.has?.(key)) return;
      const value = t.raw(key);
      return typeof value === 'string' ? value : undefined;
    },
    text(key: string, fallback: string, values?: Record<string, string | number>) {
      return t.has?.(key) ? t(key, values) : fallback;
    },
  };
}
