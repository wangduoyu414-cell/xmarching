import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { MyMembership } from '@/components/membership/MyMembership';
import type { AppLocale } from '@/i18n/routing';

type Props = { params: Promise<{ locale: AppLocale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'me' });
  return { title: t('membership') };
}

export default async function MyMembershipPage({ params }: Props) {
  setRequestLocale((await params).locale);
  return <MyMembership />;
}
