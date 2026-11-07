import { setRequestLocale } from 'next-intl/server';
import { EducationGlimpse } from '@/components/home/EducationGlimpse';
import { FiveEntries } from '@/components/home/FiveEntries';
import { FocusCarousel } from '@/components/home/FocusCarousel';
import { HallGlimpse } from '@/components/home/HallGlimpse';
import { LatestNews } from '@/components/home/LatestNews';
import { Partners } from '@/components/home/Partners';
import { SeasonReview } from '@/components/home/SeasonReview';
import { StandHero } from '@/components/home/StandHero';
import { StoryTimeline } from '@/components/home/StoryTimeline';
import { UpcomingEvents } from '@/components/home/UpcomingEvents';
import type { AppLocale } from '@/i18n/routing';
import { getHome, getSite } from '@/lib/api';

/**
 * 首页：看台视角首屏 → 焦点轮播 → 五项入口 → 近期赛事 → 赛季回顾 → 最新资讯 → 走进基地 →
 * 联盟故事 → 名人堂 → 合作与交流（docs/04 §5.1）。栏目码数像球场一样 10→50→30。
 */
export default async function HomePage({ params }: { params: Promise<{ locale: AppLocale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [site, home] = await Promise.all([getSite(locale), getHome(locale)]);
  const year = site.currentSeason?.year ?? 2026;

  return (
    <>
      <StandHero year={year} />
      <FocusCarousel banners={home.banners} />
      <FiveEntries year={year} />
      <UpcomingEvents events={home.upcomingEvents} year={year} />
      <SeasonReview home={home} />
      <LatestNews articles={home.latestNews} />
      <EducationGlimpse />
      <StoryTimeline />
      <HallGlimpse experts={home.featuredExperts} />
      <Partners partners={home.partners} />
    </>
  );
}
