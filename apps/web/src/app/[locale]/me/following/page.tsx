import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { MyFollowedEvents } from '@/components/season/MyFollowedEvents';
import type { AppLocale } from '@/i18n/routing';

type Props = { params: Promise<{ locale: AppLocale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'me' });
  return { title: t('following') };
}

export default async function MyFollowingPage({ params }: Props) {
  setRequestLocale((await params).locale);
  return <MyFollowedEvents />;
}
