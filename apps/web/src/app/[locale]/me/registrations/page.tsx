import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { MyRegistrations } from '@/components/registration/MyRegistrations';
import type { AppLocale } from '@/i18n/routing';

type Props = { params: Promise<{ locale: AppLocale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'me' });
  return { title: t('registrations') };
}

export default async function MyRegistrationsPage({ params }: Props) {
  setRequestLocale((await params).locale);
  return <MyRegistrations />;
}
