import { SocialHub, SocialRail } from '@/components/social/SocialHub';
import type { Metadata } from 'next';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { AccountNotices } from '@/components/account/AccountNotices';
import { AppProviders } from '@/components/providers/AppProviders';
import { CustomerService } from '@/components/CustomerService';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { getPathname } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { websiteReader } from '@/i18n/website-reader';
import { websiteMetadata } from '@/i18n/website';
import { getCustomerServices, getPage, getSite } from '@/lib/api';
import { defaultCurrencyFor } from '@/lib/currency';
import { alternateLanguages, shareCard } from '@/lib/seo';
import { SITE_ORIGIN } from '@/lib/site-origin';
// 本地分片按字加载。正文和题名分用两档黑体，人名与纪年题名用宋体，赛季数字用 Barlow。
import '@fontsource/noto-sans-sc/400.css';
import '@fontsource/noto-sans-sc/700.css';
import '@fontsource/noto-serif-sc/700.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import '../globals.css';
import '../edition.css';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Omit<Props, 'children'>): Promise<Metadata> {
  const { locale } = await params;
  const language = hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
  const [t, site] = await Promise.all([getTranslations({ locale: language }), getSite(language)]);
  const { title, description, keywords, icon } = websiteMetadata(websiteReader(t).raw, site, {
    title: t('meta.title'),
    description: t('meta.description'),
  });
  return {
    metadataBase: new URL(SITE_ORIGIN),
    title: { default: title, template: `%s | ${title}` },
    description,
    keywords,
    icons: { icon },
    ...(await shareCard(language, title, description)),
    alternates: { languages: alternateLanguages('/') },
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [site, t] = await Promise.all([
    getSite(locale),
    getTranslations({ locale, namespace: 'nav' }),
  ]);

  const services = getCustomerServices(locale);
  return (
    <html
      lang={locale}
      dir={site.locales.find((item) => item.code === locale)?.direction === 'RTL' ? 'rtl' : 'ltr'}
    >
      <body className="flex min-h-screen flex-col">
        <NextIntlClientProvider>
          <AppProviders site={site} defaultCurrency={defaultCurrencyFor(site, locale)}>
            <SocialHub>
              <a
                href="#main"
                className="sr-only z-50 rounded bg-navy px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
              >
                {t('skip')}
              </a>
              {process.env.SITE_DEMO === 'true' && (
                <aside className="bg-brass-light px-4 py-2 text-center text-sm font-medium text-navy-deep">
                  {t('demoSite')}{' '}
                  {process.env.PUBLIC_PREVIEW_ORIGIN && (
                    <a
                      className="underline underline-offset-2"
                      href={
                        new URL(
                          getPathname({ locale, href: '/' }),
                          process.env.PUBLIC_PREVIEW_ORIGIN,
                        ).href
                      }
                    >
                      {t('publicPreview')}
                    </a>
                  )}
                </aside>
              )}
              <SiteHeader site={site}>
                <Suspense
                  fallback={
                    <span aria-hidden="true" className="customer-inline size-11 shrink-0" />
                  }
                >
                  {services.then((items) => (
                    <CustomerService items={items} inline />
                  ))}
                </Suspense>
              </SiteHeader>
              <AccountNotices />
              <main id="main" className="flex-1">
                {children}
              </main>
              <Suspense fallback={null}>
                <FooterResources site={site} locale={locale} services={services} />
              </Suspense>
            </SocialHub>
          </AppProviders>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

async function FooterResources({
  site,
  locale,
  services,
}: {
  site: Awaited<ReturnType<typeof getSite>>;
  locale: string;
  services: ReturnType<typeof getCustomerServices>;
}) {
  const [customerServices, legalNotice] = await Promise.all([
    services,
    getPage(locale, 'LEGAL_NOTICE').catch(() => null),
  ]);
  return (
    <>
      <SiteFooter site={site} services={customerServices} hasLegalNotice={!!legalNotice} />
      <SocialRail />
      <CustomerService items={customerServices} inline={false} />
    </>
  );
}
