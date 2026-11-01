import type { Metadata } from 'next';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { AccountNotices } from '@/components/account/AccountNotices';
import { AppProviders } from '@/components/providers/AppProviders';
import { CustomerService } from '@/components/CustomerService';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';
import { routing } from '@/i18n/routing';
import { getCustomerServices, getSite } from '@/lib/api';
import { defaultCurrencyFor } from '@/lib/currency';
import { alternateLanguages } from '@/lib/seo';
import '../globals.css';

const SITE_ORIGIN = process.env.SITE_ORIGIN ?? 'http://localhost:3001';

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Omit<Props, 'children'>): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({
    locale: hasLocale(routing.locales, locale) ? locale : routing.defaultLocale,
    namespace: 'meta',
  });
  return {
    metadataBase: new URL(SITE_ORIGIN),
    title: { default: t('title'), template: `%s | ${t('title')}` },
    description: t('description'),
    alternates: { languages: alternateLanguages('/') },
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const [site, customerServices, t] = await Promise.all([
    getSite(locale),
    getCustomerServices(locale),
    getTranslations({ locale, namespace: 'nav' }),
  ]);

  return (
    <html
      lang={locale}
      dir={site.locales.find((item) => item.code === locale)?.direction === 'RTL' ? 'rtl' : 'ltr'}
    >
      <body className="flex min-h-screen flex-col">
        <NextIntlClientProvider>
          <AppProviders site={site} defaultCurrency={defaultCurrencyFor(site, locale)}>
            <a
              href="#main"
              className="sr-only z-50 rounded bg-navy px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
            >
              {t('skip')}
            </a>
            <SiteHeader site={site} />
            <AccountNotices />
            <main id="main" className="flex-1">
              {children}
            </main>
            <SiteFooter site={site} />
            <CustomerService items={customerServices} />
          </AppProviders>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
