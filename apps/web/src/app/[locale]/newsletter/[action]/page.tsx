import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import { Newsletter } from '@/components/account/Newsletter';
import type { AppLocale } from '@/i18n/routing';
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: AppLocale; action: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { locale, action } = await params;
  setRequestLocale(locale);
  if (action !== 'confirm' && action !== 'unsubscribe') notFound();
  return <Newsletter action={action} token={(await searchParams).token} />;
}
