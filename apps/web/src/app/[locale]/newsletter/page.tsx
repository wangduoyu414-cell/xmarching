import { notFound } from 'next/navigation';
import { setRequestLocale } from 'next-intl/server';
import type { AppLocale } from '@/i18n/routing';
import { getSite } from '@/lib/api';
import { Newsletter } from '@/components/account/Newsletter';
export default async function Page({ params }: { params: Promise<{ locale: AppLocale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (!(await getSite(locale)).features.newsletter) notFound();
  return <Newsletter />;
}
