import type { MetadataRoute } from 'next';
import { SITE_ORIGIN } from '@/lib/site-origin';

/** robots.txt。测试环境设 SITE_NOINDEX=true，整站不让收录 */
export default function robots(): MetadataRoute.Robots {
  if (process.env.SITE_NOINDEX === 'true') return { rules: { userAgent: '*', disallow: '/' } };
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/*/me', '/*/preview/'] },
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
  };
}
