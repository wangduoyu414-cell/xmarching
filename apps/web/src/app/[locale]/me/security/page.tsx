import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { SecurityPanel } from '@/components/account/SecurityPanel';
import type { AppLocale } from '@/i18n/routing';

type Props = { params: Promise<{ locale: AppLocale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'me' });
  return { title: t('security') };
}

export default async function SecurityPage({ params }: Props) {
  setRequestLocale((await params).locale);
  return <SecurityPanel />;
}
