import { homeOrder } from '@xmarching/community-ui/website-design';
import { PageSkeleton } from '@/components/brand/PageSkeleton';
import { Suspense } from 'react';
import { ArrowRight, CirclePlay } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { BannerItem, EventCard, HomeView, PartnerItem } from '@/lib/types';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { websiteReader } from '@/i18n/website-reader';
import { EducationGlimpse } from '@/components/home/EducationGlimpse';
import { ContentDoors } from '@/components/home/ContentDoors';
import { FocusCarousel, HomeOpening } from '@/components/home/FocusCarousel';
import { eventStatus } from '@/components/season/EventTicket';
import { HallGlimpse } from '@/components/home/HallGlimpse';
import { LatestNews } from '@/components/home/LatestNews';
import { JINBAO_2026_ID } from '@/lib/jinbao';
import { Partners } from '@/components/home/Partners';
import { SeasonReview } from '@/components/home/SeasonReview';
import { StandHero } from '@/components/home/StandHero';
import { StoryTimeline } from '@/components/home/StoryTimeline';
import { UpcomingEvents } from '@/components/home/UpcomingEvents';
import type { AppLocale } from '@/i18n/routing';
import { getCourseCatalog, getCurrentSeason, getEvent, getHome, getSite } from '@/lib/api';
import { academyTrialHref, LEARN_COURSES } from '@/lib/academy-catalog';
import { findFormationPreview } from '@/lib/academy-preview';

/**
 * 首页：看台视角首屏 → 焦点轮播 → 五项入口 → 近期赛事 → 赛季回顾 → 最新资讯 → 走进基地 →
 * 联盟故事 → 名人堂 → 合作与交流。标题下沿保留球场刻度。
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
  const [site, home, all] = await Promise.all([
    getSite(locale),
    getHome(locale),
    getTranslations({ locale }),
  ]);
  const order = homeOrder(websiteReader(all).raw('design.homeOrder'));
  const year = site.currentSeason?.year ?? 2026;
  const registrationEnabled = site.features.eventOnlineRegistration;
  const partnerEvent = home.upcomingEvents.find((event) => event.id === JINBAO_2026_ID);

  return (
    <>
      <HomeOpening
        stand={
          <StandHero year={year} hero={home.hero}>
            <Suspense fallback={<PracticeLink />}>
              <HomePractice locale={locale} doors={home.contentDoors} />
            </Suspense>
          </StandHero>
        }
      >
        <HomeBanners locale={locale} banners={home.banners} events={home.upcomingEvents} />
      </HomeOpening>
      <ContentDoors year={year} doors={home.contentDoors} expert={home.featuredExperts[0]} />
      {home.upcomingEvents.length ? (
        <UpcomingEvents events={home.upcomingEvents} registrationEnabled={registrationEnabled} />
      ) : (
        <Suspense fallback={<PageSkeleton />}>
          <RecentEvents season={season} registrationEnabled={registrationEnabled} />
        </Suspense>
      )}
      {order.map((section) => {
        if (section === 'news') return <LatestNews key={section} articles={home.latestNews} />;
        if (section === 'education') return <EducationGlimpse key={section} />;
        return <SeasonReview key={section} home={home} />;
      })}
      <StoryTimeline />
      <HallGlimpse experts={home.featuredExperts} />
      <Suspense fallback={null}>
        <SeasonPartners
          locale={locale}
          partners={home.partners}
          season={season}
          partnerEvent={partnerEvent}
        />
      </Suspense>
    </>
  );
}

async function HomePractice({
  locale,
  doors,
}: {
  locale: AppLocale;
  doors: HomeView['contentDoors'];
}) {
  const lesson = doors?.recommendedLesson;
  let catalog;
  try {
    catalog = await getCourseCatalog(locale);
  } catch {
    catalog = null;
  }
  const preview = await findFormationPreview(locale, catalog, lesson);
  return (
    <PracticeLink
      href={preview?.href ?? academyTrialHref(catalog?.courses, lesson)}
      seconds={preview?.seconds}
    />
  );
}

function PracticeLink({ href, seconds }: { href?: string; seconds?: number }) {
  const t = useTranslations('learning');
  return (
    <a
      href={href ?? LEARN_COURSES}
      className="stand-practice group mt-2 inline-flex min-h-11 max-w-full items-center gap-2 text-sm font-semibold tabular-nums underline-offset-4 hover:underline"
    >
      {href && <CirclePlay className="size-5 shrink-0" aria-hidden="true" />}
      {seconds ? t('formationTrial', { seconds }) : href ? t('heroCta') : t('browseCourses')}
      <ArrowRight
        className="size-4 shrink-0 transition-transform motion-safe:group-hover:translate-x-1"
        aria-hidden="true"
      />
    </a>
  );
}

type SeasonEvents = Promise<EventCard[] | null>;

/** 具体赛事使用票卡的赛名和实时状态。跨赛季的轮播单独补查，不阻塞看台。 */
function HomeBanners({
  locale,
  banners,
  events,
}: {
  locale: AppLocale;
  banners: BannerItem[];
  events: EventCard[];
}) {
  type Source = Pick<EventCard, 'slug' | 'name' | 'phase' | 'registrationStatus'>;
  const lookup = new Map<string, Source>(events.map((event) => [event.slug, event]));
  const missing = new Set(
    banners.flatMap(({ link }) =>
      link.type === 'EVENT' && link.target && !lookup.has(link.target) ? [link.target] : [],
    ),
  );
  function render() {
    const slides = banners.map((banner) => {
      const { type, target } = banner.link;
      if (type !== 'EVENT') return banner;
      const event = target && lookup.get(target);
      if (!event) return null;
      return {
        ...banner,
        title: event.name,
        subtitle: '',
        link: { ...banner.link, target: event.slug },
        status: eventStatus(event),
      };
    });
    return <FocusCarousel banners={slides.filter((slide) => slide !== null)} />;
  }
  if (!missing.size) return render();
  const pending = Promise.all(
    [...missing].map(async (slug) => {
      const event = await getEvent(locale, slug).catch(() => null);
      if (event) lookup.set(slug, event);
    }),
  ).then(render);
  return (
    <Suspense fallback={<div className="h-[21rem] md:h-[25rem]" aria-hidden="true" />}>
      {pending}
    </Suspense>
  );
}

async function SeasonPartners({
  locale,
  season,
  partners,
  partnerEvent,
}: {
  locale: AppLocale;
  season: SeasonEvents;
  partners: PartnerItem[];
  partnerEvent?: EventCard;
}) {
  const read = websiteReader(await getTranslations({ locale, namespace: 'home' }));
  const slug = read.raw('partnerEvent.slug');
  if (slug) {
    const linked = await getEvent(locale, slug).catch(() => null);
    if (linked && linked.id === read.raw('partnerEvent.id'))
      return <Partners partners={partners} event={linked} />;
  }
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
