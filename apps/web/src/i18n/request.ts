import { hasLocale } from 'next-intl';
import { getRequestConfig } from 'next-intl/server';
import { routing } from './routing';
import { applyWebsite } from './website';
import { buildFetch } from '../lib/build-fetch';

async function websiteMessages(locale: string) {
  const original = (await import(`../../messages/${locale}.json`)).default;
  try {
    const url = new URL(
      '/api/v1/website-content/' + locale,
      process.env.API_ORIGIN ?? 'http://localhost:3000',
    );
    const response = await buildFetch(url, {
      next: { tags: ['website:' + locale], revalidate: 300 },
    });
    if (response.ok) return applyWebsite(original, (await response.json()).data);
  } catch {
    // A missing catalogue must not take down navigation, error pages, or the original artwork.
  }
  return original;
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  return {
    locale,
    // 业务时区（协作文档 §5.6）；赛事时间另按赛事所在时区显示
    timeZone: 'Asia/Shanghai',
    messages: await websiteMessages(locale),
  };
});
