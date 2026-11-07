import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import {
  AboutIntro,
  AboutStats,
  BaseCards,
  Businesses,
  JoinCallout,
  Leaders,
} from '@/components/about/AboutSections';
import { StoryTimeline } from '@/components/home/StoryTimeline';
import { PageHeader } from '@/components/ui/PageHeader';
import type { AppLocale } from '@/i18n/routing';
import { getAbout } from '@/lib/api';
import { alternateLanguages } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'pages' });
  return {
    title: t('about'),
    description: t('aboutSub'),
    alternates: { languages: alternateLanguages('/about') },
  };
}

/**
 * 关于我们（思维导图 #12–#14）：品牌介绍（后台单页）→ 四项业务 → 联盟故事 → 统计 → 领导层 →
 * 行进艺术基地 → 加入我们（docs/04 §5.8）。联盟成员文案为空，暂不显示。
 */
export default async function AboutPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, about] = await Promise.all([getTranslations('pages'), getAbout(locale)]);
  return (
    <>
      <PageHeader title={t('about')} en="About Us" subtitle={t('aboutSub')} />
      <AboutIntro intro={about.intro} />
      <Businesses />
      <StoryTimeline yard={30} more={false} />
      <AboutStats stats={about.stats} />
      <Leaders leaders={about.leaders} />
      <BaseCards bases={about.bases} />
      <JoinCallout />
    </>
  );
}
