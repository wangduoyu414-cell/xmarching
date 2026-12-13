import { hasLocale } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import { websiteReader } from '@/i18n/website-reader';
import { getPathname } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';

/** 各语言版本互相声明 hreflang，利于搜索引擎收录（协作文档 §5.4） */
export function alternateLanguages(href: string): Record<string, string> {
  return Object.fromEntries(
    routing.locales.map((locale) => [locale, getPathname({ locale, href })]),
  );
}

/** The social card pairs the page's published title with its cover or the alliance field image. */
export async function shareCard(
  locale: string,
  title: string,
  description?: string,
  image?: string,
  type: 'website' | 'article' = 'website',
) {
  const override =
    image ||
    (hasLocale(routing.locales, locale)
      ? websiteReader(await getTranslations({ locale })).raw('image.meta.share.src')
      : undefined);
  const images = [override || '/editions/2a84f70/brand/share-card.jpg'];
  return {
    openGraph: { type, title, description, images, siteName: 'XMarching Arts International' },
    twitter: { card: 'summary_large_image' as const, title, description, images },
  };
}
