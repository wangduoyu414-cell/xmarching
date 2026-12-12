import { PageSkeleton } from '@/components/brand/PageSkeleton';
import { Suspense } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { EventCard, PartnerItem } from '@/lib/types';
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
  // 季历只给往届回顾和合作信息补数据，不应挡住看台主图。
  const season = getCurrentSeason(locale).then(
    (data) => data?.quarters.flatMap((q) => q.events) ?? [],
    () => null,
  );
  const [site, home] = await Promise.all([getSite(locale), getHome(locale)]);
  const year = site.currentSeason?.year ?? 2026;
  const registrationEnabled = site.features.eventOnlineRegistration;
  const partnerEvent = home.upcomingEvents.find((event) => event.id === JINBAO_2026_ID);

  return (
    <>
      <StandHero year={year} hero={home.hero} />
      <FocusCarousel banners={home.banners} />
      <ContentDoors year={year} doors={home.contentDoors} expert={home.featuredExperts[0]} />
      {home.upcomingEvents.length ? (
        <UpcomingEvents events={home.upcomingEvents} registrationEnabled={registrationEnabled} />
      ) : (
        <Suspense fallback={<PageSkeleton />}>
          <RecentEvents season={season} registrationEnabled={registrationEnabled} />
        </Suspense>
      )}
      <SeasonReview home={home} />
      <LatestNews articles={home.latestNews} />
      <EducationGlimpse />
      <StoryTimeline />
      <HallGlimpse experts={home.featuredExperts} />
      <Suspense fallback={null}>
        <SeasonPartners partners={home.partners} season={season} partnerEvent={partnerEvent} />
      </Suspense>
    </>
  );
}

type SeasonEvents = Promise<EventCard[] | null>;

async function SeasonPartners({
  season,
  partners,
  partnerEvent,
}: {
  season: SeasonEvents;
  partners: PartnerItem[];
  partnerEvent?: EventCard;
}) {
  const event = partnerEvent ?? (await season)?.find((item) => item.id === JINBAO_2026_ID);
  return <Partners partners={partners} event={event} />;
}

function SeasonLink() {
  const t = useTranslations('home');
  return (
    <div className="container-content py-8">
      <Link href="/season" className="link-yard">
        {t('eventsAll')}
      </Link>
    </div>
  );
}

async function RecentEvents({
  season,
  registrationEnabled,
}: {
  season: SeasonEvents;
  registrationEnabled: boolean;
}) {
  const events = await season;
  if (!events) return <SeasonLink />;
  const recent = events
    .filter((event) => event.phase === 'ENDED')
    .sort((a, b) => Date.parse(b.endAt) - Date.parse(a.endAt))
    .slice(0, 3);
  return <UpcomingEvents events={recent} recent registrationEnabled={registrationEnabled} />;
}
