import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { websiteReader } from '@/i18n/website-reader';
import { getPathname } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { getSite } from './api';

/** 各语言版本互相声明 hreflang，利于搜索引擎收录（协作文档 §5.4） */
export function alternateLanguages(href: string): Record<string, string> {
  return Object.fromEntries(
    routing.locales.map((locale) => [locale, getPathname({ locale, href })]),
  );
}

/** Keep the HTML, Open Graph and Twitter descriptions in sync, including inherited defaults. */
export async function detailMetadata(
  locale: string,
  title: string,
  seoDescription?: string | null,
  summary?: string | null,
  image?: string,
  type: 'website' | 'article' = 'website',
) {
  const card = await shareCard(
    locale,
    title,
    seoDescription?.trim() || summary?.trim(),
    image,
    type,
  );
  const { description } = card.openGraph;
  return { title, ...(description ? { description } : {}), ...card };
}

/** The social card pairs the page's published title with its cover or the alliance field image. */
export async function shareCard(
  locale: string,
  title: string,
  description?: string,
  image?: string,
  type: 'website' | 'article' = 'website',
) {
  const [site, translations] = await Promise.all([
    getSite(locale),
    (!image || !description) && hasLocale(routing.locales, locale)
      ? getTranslations({ locale })
      : undefined,
  ]);
  const read = translations && websiteReader(translations);
  const override = image || read?.raw('image.meta.share.src');
  description ||=
    read?.raw('published.meta.description') ||
    site.seo.description.trim() ||
    read?.raw('meta.description');
  const images = [override || '/editions/2a84f70/brand/share-card.jpg'];
  return {
    openGraph: {
      type,
      title,
      description,
      images,
      siteName: site.name || 'XMarching Arts International',
    },
    twitter: { card: 'summary_large_image' as const, title, description, images },
  };
}
