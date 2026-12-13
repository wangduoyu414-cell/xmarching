import { accountsAt } from '@xmarching/api-types/social';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import {
  AboutIntro,
  AboutStats,
  BaseCards,
  Businesses,
  HallOfFame,
  JoinCallout,
  Leaders,
} from '@/components/about/AboutSections';
import { Link } from '@/i18n/navigation';
import { SocialAccounts } from '@/components/about/SocialAccounts';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { StoryTimeline } from '@/components/home/StoryTimeline';
import { PageHeader } from '@/components/ui/PageHeader';
import type { AppLocale } from '@/i18n/routing';
import { getAbout, getExpertDistribution, getExperts, getSite } from '@/lib/api';
import { alternateLanguages, shareCard } from '@/lib/seo';
import type { ExpertList } from '@/lib/types';

type Props = { params: Promise<{ locale: AppLocale }> };

/** 展示区只取前四人。名单不完整时用公开分布图核对全体专家，避免漏掉同名者。 */
async function profileDirectory(locale: AppLocale, list: ExpertList | null) {
  if (!list) return [];
  if (list.items.length === list.total) return list.items;
  const distribution = await getExpertDistribution(locale).catch(() => null);
  if (!distribution || distribution.totalExperts !== list.total) return [];
  const people = distribution.points.flatMap(({ country, experts }) =>
    experts.map(({ id, name }) => ({ id, name, country })),
  );
  return people.length === list.total ? people : [];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'pages' });
  return {
    title: t('about'),
    ...(await shareCard(locale, t('about'), t('aboutSub'))),
    description: t('aboutSub'),
    alternates: { languages: alternateLanguages('/about') },
  };
}

/**
 * 关于我们（需求 R12–R14）：品牌介绍（后台单页）→ 四项业务 → 联盟故事 → 统计 →
 * 名人堂（原“联盟领导”）→ 中国区优秀行进人（省份地图）→ 行进艺术基地 → 加入我们（11 月调整）。
 */
export default async function AboutPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, ta, about, site, footer, experts] = await Promise.all([
    getTranslations('pages'),
    getTranslations('archive'),
    getAbout(locale),
    getSite(locale),
    getTranslations('footer'),
    getExperts(locale, { pageSize: 4 }).catch(() => null),
  ]);
  const directory = about.leaders.length ? await profileDirectory(locale, experts) : [];
  return (
    <>
      <PageHeader
        title={t('about')}
        captionSlot="about.about_us"
        en="About Us"
        subtitle={t('aboutSub')}
      />
      <AboutIntro intro={about.intro} />
      <Businesses />
      <StoryTimeline more={false} />
      <AboutStats stats={about.stats} />
      <HallOfFame experts={experts?.items ?? []} />
      <Leaders leaders={about.leaders} experts={directory} />
      <BaseCards bases={about.bases} />
      {accountsAt(site.social, 'ABOUT').length > 0 && (
        <section id="social-accounts" className="container-content scroll-mt-20 py-12">
          <SectionTitle
            title={footer('social')}
            captionSlot="about.social_media"
            en="Social media"
          />
          <SocialAccounts accounts={site.social} />
        </section>
      )}
      <section className="container-content py-8">
        <div className="card flex flex-wrap items-center justify-between gap-4 px-6 py-5">
          <div>
            <h2 className="font-serif text-lg font-bold text-navy">{ta('disclosuresPage')}</h2>
            <p className="mt-1 text-sm text-muted">{ta('disclosuresSub')}</p>
          </div>
          <Link href="/about/disclosure" className="btn btn-ghost btn-sm shrink-0">
            {ta('disclosuresPage')} →
          </Link>
        </div>
      </section>
      <JoinCallout />
    </>
  );
}
