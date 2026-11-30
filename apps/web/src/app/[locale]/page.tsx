import { PageSkeleton } from '@/components/brand/PageSkeleton';
import { Suspense } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { EducationGlimpse } from '@/components/home/EducationGlimpse';
import { ContentDoors } from '@/components/home/ContentDoors';
import { FocusCarousel } from '@/components/home/FocusCarousel';
import { HallGlimpse } from '@/components/home/HallGlimpse';
import { LatestNews } from '@/components/home/LatestNews';
import { JINBAO_2026_ID } from '@/lib/jinbao';
import { Partners } from '@/components/home/Partners';
import { SeasonReview } from '@/components/home/SeasonReview';
import { StandHero } from '@/components/home/StandHero';
import { StoryTimeline } from '@/components/home/StoryTimeline';
import { UpcomingEvents } from '@/components/home/UpcomingEvents';
import type { AppLocale } from '@/i18n/routing';
import { getCurrentSeason, getHome, getSite } from '@/lib/api';

/**
 * 首页：看台视角首屏 → 焦点轮播 → 五项入口 → 近期赛事 → 赛季回顾 → 最新资讯 → 走进基地 →
 * 联盟故事 → 名人堂 → 合作与交流（docs/04 §5.1）。标题下沿保留球场刻度。
 */
export default function HomePage(props: { params: Promise<{ locale: AppLocale }> }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PageContent {...props} />
    </Suspense>
  );
}

async function PageContent({ params }: { params: Promise<{ locale: AppLocale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [site, home, season] = await Promise.all([
    getSite(locale),
    getHome(locale),
    getCurrentSeason(locale),
  ]);
  const year = site.currentSeason?.year ?? 2026;

  const recent = !home.upcomingEvents.length;
  const seasonEvents = season?.quarters.flatMap((q) => q.events) ?? [];
  const events = recent
    ? seasonEvents
        .filter((event) => event.phase === 'ENDED')
        .sort((a, b) => Date.parse(b.endAt) - Date.parse(a.endAt))
        .slice(0, 3)
    : home.upcomingEvents;

  return (
    <>
      <StandHero year={year} hero={home.hero} />
      <FocusCarousel banners={home.banners} />
      <ContentDoors year={year} doors={home.contentDoors} expert={home.featuredExperts[0]} />
      <UpcomingEvents
        events={events}
        recent={recent}
        registrationEnabled={site.features.eventOnlineRegistration}
      />
      <SeasonReview home={home} />
      <LatestNews articles={home.latestNews} />
      <EducationGlimpse />
      <StoryTimeline />
      <HallGlimpse experts={home.featuredExperts} />
      <Partners
        partners={home.partners}
        event={seasonEvents.find((e) => e.id === JINBAO_2026_ID)}
      />
    </>
  );
}
