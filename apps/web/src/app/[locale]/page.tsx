import { setRequestLocale } from 'next-intl/server';
import { AboutBlock } from '@/components/home/AboutBlock';
import { Hero } from '@/components/home/Hero';
import { LatestNews } from '@/components/home/LatestNews';
import { Partners } from '@/components/home/Partners';
import { QuickLinks } from '@/components/home/QuickLinks';
import { SeasonReview } from '@/components/home/SeasonReview';
import { UpcomingEvents } from '@/components/home/UpcomingEvents';
import type { AppLocale } from '@/i18n/routing';
import { getHome, getSite } from '@/lib/api';

/** 首页模块顺序见项目规划 §3.3 */
export default async function HomePage({ params }: { params: Promise<{ locale: AppLocale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [site, home] = await Promise.all([getSite(locale), getHome(locale)]);

  return (
    <>
      <h1 className="sr-only">{site.name}</h1>
      <Hero banners={home.banners} />
      <QuickLinks year={site.currentSeason?.year ?? 2026} />
      <UpcomingEvents events={home.upcomingEvents} />
      <SeasonReview home={home} />
      <LatestNews articles={home.latestNews} />
      <AboutBlock stats={home.stats} />
      <Partners partners={home.partners} />
    </>
  );
}
