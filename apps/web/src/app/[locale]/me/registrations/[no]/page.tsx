import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { RegistrationDetailView } from '@/components/registration/RegistrationDetailView';
import type { AppLocale } from '@/i18n/routing';

type Props = { params: Promise<{ locale: AppLocale; no: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'me' });
  return { title: t('registrations') };
}

export default async function RegistrationDetailPage({ params }: Props) {
  const { locale, no } = await params;
  setRequestLocale(locale);
  return <RegistrationDetailView no={no} />;
}
