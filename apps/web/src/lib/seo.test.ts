import { describe, expect, it, vi } from 'vitest';
import { detailMetadata } from './seo';

const data = vi.hoisted(() => ({
  messages: {} as Record<string, string>,
  site: { name: 'Site', seo: { description: '' } },
}));
vi.mock('@/i18n/navigation', () => ({ getPathname: vi.fn() }));
vi.mock('./api', () => ({ getSite: async () => data.site }));
vi.mock('next-intl/server', () => ({
  getTranslations: async () => ({
    has: (key: string) => key in data.messages,
    raw: (key: string) => data.messages[key],
  }),
}));

describe('detail SEO', () => {
  it.each([
    ['Custom SEO', 'Subtitle', 'Position', 'Default', 'Original', 'Custom SEO'],
    ['  ', 'Subtitle', 'Position', 'Default', 'Original', 'Subtitle'],
    ['', '', 'Position', 'Default', 'Original', 'Position'],
    ['', undefined, undefined, 'Default', 'Original', 'Default'],
    ['', '', undefined, '', 'Original', 'Original'],
    ['', '', undefined, '', undefined, undefined],
  ])(
    'resolves the same description for HTML and social cards (%s, %s, %s, %s, %s)',
    async (seo, summary, position, site, original, expected) => {
      data.site.seo.description = site ?? '';
      data.messages = {};
      if (position) data.messages['published.meta.description'] = position;
      if (original) data.messages['meta.description'] = original;
      const result = await detailMetadata(
        'en',
        'Detail',
        seo,
        summary,
        'https://example.org/cover.png',
      );
      expect(result.description).toBe(expected);
      if (!expected) expect(result).not.toHaveProperty('description');
      expect(result.openGraph.description).toBe(expected);
      expect(result.twitter.description).toBe(expected);
    },
  );
});
