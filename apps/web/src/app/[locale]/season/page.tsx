import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ComingSoon } from '@/components/ComingSoon';
import type { AppLocale } from '@/i18n/routing';
import { getSite } from '@/lib/api';
import { alternateLanguages } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale }> };

async function seasonYear(locale: AppLocale) {
  return (await getSite(locale)).currentSeason?.year ?? 2026;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'pages' });
  return {
    title: t('season', { year: await seasonYear(locale) }),
    description: t('seasonSub'),
    alternates: { languages: alternateLanguages('/season') },
  };
}

/** 2026赛季：全年赛事报名及时间详情、报名联系方式、多币种（P1 接口完成后接入） */
export default async function SeasonPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, year] = await Promise.all([getTranslations('pages'), seasonYear(locale)]);
  return (
    <ComingSoon title={t('season', { year })} en={`${year} Season`} subtitle={t('seasonSub')} />
  );
}
