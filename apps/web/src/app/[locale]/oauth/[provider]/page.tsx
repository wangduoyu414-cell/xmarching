import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import type { AppLocale } from '@/i18n/routing';
import { providers } from '@/lib/oauth-providers';
import type { Metadata } from 'next';
import { OAuthCallback } from '@/components/account/OAuth';
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: AppLocale; provider: string }>;
  searchParams: Promise<{ state?: string; code?: string }>;
}) {
  const { locale, provider } = await params;
  setRequestLocale(locale);
  if (!Object.hasOwn(providers, provider)) notFound();
  return <OAuthCallback provider={provider} {...await searchParams} />;
}
