import type { MetadataRoute } from 'next';
import { getPathname } from '@/i18n/navigation';
import { routing, type AppLocale } from '@/i18n/routing';
import { getSitemapEntries } from '@/lib/api';
import { pagePath } from '@/lib/legal';
import { SITE_ORIGIN } from '@/lib/site-origin';
import type { SitemapEntry } from '@/lib/types';

export const revalidate = 3600;

/** 栏目首页，每种语言都有 */
const SECTIONS = [
  '/',
  '/season',
  '/experts',
  '/learning',
  '/shop',
  '/about',
  '/education',
  '/review',
  '/review/rankings',
  '/teams',
];

/** 内容详情的地址。还没有页面的类型先不列，对应页面上线时补上 */
const DETAIL_PATHS: Partial<Record<SitemapEntry['type'], (key: string) => string | null>> = {
  EVENT: (key) => `/events/${key}`,
  EXPERT: (key) => `/experts/${key}`,
  BASE: (key) => `/about/bases/${key}`,
  PRODUCT: (key) => `/shop/${key}`,
  TEAM: (key) => `/teams/${key}`,
  WORK: (key) => `/works/${key}`,
  SEASON: (key) => `/review?year=${key}`,
  ARTICLE: (key) => `/learning/${key}`,
  PAGE: pagePath,
};

const urlOf = (locale: AppLocale, href: string) => SITE_ORIGIN + getPathname({ locale, href });

function entry(href: string, locales: readonly AppLocale[], lastModified?: string) {
  const languages = Object.fromEntries(locales.map((locale) => [locale, urlOf(locale, href)]));
  return locales.map((locale) => ({
    url: urlOf(locale, href),
    lastModified,
    alternates: { languages },
  }));
}

/** sitemap.xml：栏目首页 + 已发布的内容，只列出真正有译文的语言版本（协作文档 §5.4） */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const items = await getSitemapEntries();
  const sections = SECTIONS.flatMap((href) => entry(href, routing.locales));
  const details = items.flatMap((item) => {
    const href = DETAIL_PATHS[item.type]?.(item.key);
    if (!href) return [];
    const locales = routing.locales.filter((locale) => item.availableLocales.includes(locale));
    return entry(href, locales, item.updatedAt);
  });
  return [...sections, ...details];
}
