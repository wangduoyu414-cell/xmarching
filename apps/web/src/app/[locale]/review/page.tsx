import { WebsiteImage } from '@/components/ui/WebsiteImage';
import { clsx } from 'clsx';
import { ArrowRight, CalendarClock } from 'lucide-react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { EmptyState } from '@/components/brand/EmptyState';
import { Reveal } from '@/components/brand/Reveal';
import { RankingBoard } from '@/components/review/RankingBoard';
import { WinnersBoard } from '@/components/review/WinnersBoard';
import { WorkTile } from '@/components/review/WorkTile';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import {
  getCurrentVote,
  getRankings,
  getSeason,
  getSeasonWinners,
  getSitemapEntries,
  getSite,
  getWorks,
} from '@/lib/api';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = {
  params: Promise<{ locale: AppLocale }>;
  searchParams: Promise<{ page?: string; year?: string }>;
};

const PAGE_SIZE = 12;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'review' });
  return {
    title: t('title'),
    ...(await shareCard(locale, t('title'), t('subtitle'))),
    description: t('subtitle'),
    alternates: { languages: alternateLanguages('/review') },
  };
}

/**
 * 赛季回顾（需求 R25–R26）：往届海报切换赛季；本季获奖（队名前是国旗）；
 * 当前投票；本赛季节目墙；人气榜前五。日场浅色。
 */
export default async function ReviewPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const requested = Number(query.page);
  const page = Number.isSafeInteger(requested) && requested > 0 ? requested : 1;
  const [site, sitemap] = await Promise.all([getSite(locale), getSitemapEntries()]);
  const years = sitemap
    .filter((item) => item.type === 'SEASON')
    .map((item) => Number(item.key))
    .sort((a, b) => b - a);
  const year =
    query.year === undefined ? (site.currentSeason?.year ?? years[0]) : Number(query.year);
  if (query.year && !years.includes(year)) notFound();
  const season = year ? await getSeason(locale, year) : null;
  if (query.year && !season) notFound();
  const current = year === site.currentSeason?.year;
  const [t, format, vote, works, popular, winners] = await Promise.all([
    getTranslations('review'),
    getFormatter(),
    current ? getCurrentVote(locale) : null,
    getWorks(locale, { seasonId: season?.id, page, pageSize: PAGE_SIZE }),
    current ? getRankings(locale, { type: 'POPULAR', pageSize: 5 }) : null,
    year ? getSeasonWinners(locale, year) : null,
  ]);
  const eventText = await getTranslations('event');
  const pages = Math.max(1, Math.ceil(works.total / PAGE_SIZE));
  const pager =
    'inline-flex min-h-11 items-center gap-1 rounded-btn border border-line bg-card px-3 py-2 text-navy hover:border-navy';

  return (
    <>
      <PageHeader
        kicker={year ? `SEASON ${year}` : undefined}
        title={t('title')}
        captionSlot="review.season_review"
        en="Season Review"
        tone="field"
        subtitle={t('subtitle')}
      />

      {years.length > 0 && (
        <nav
          aria-label={t('seasons')}
          className="edition-seasons container-content py-8 [overflow-wrap:anywhere]"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-serif text-xl font-bold text-navy">{t('seasons')}</h2>
            <a href="#season-works" className="link-yard min-h-11">
              {t('worksTitle')} ↓
            </a>
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]">
            {years.map((y) => (
              <li key={y}>
                <Link
                  href={{ pathname: '/review', query: { year: y } }}
                  aria-current={year === y ? 'page' : undefined}
                  className={clsx(
                    'block overflow-hidden rounded-card bg-card transition-shadow',
                    year === y ? 'ring-2 ring-navy' : 'ring-1 ring-line hover:ring-navy',
                  )}
                >
                  {y === 2026 ? (
                    <WebsiteImage
                      slotKey="review.poster"
                      src="/brand/season-wide.webp"
                      alt=""
                      className="h-20 w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <span aria-hidden="true" className="block h-20 bg-surface bg-yard" />
                  )}
                  <span className="block px-3 py-2">
                    <span className="block font-num text-xs tracking-widest text-faint">
                      SEASON
                    </span>
                    <span className="block font-num text-2xl leading-tight text-navy">{y}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {season && (
            <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2">
              {season.quarters
                .flatMap((q) => q.events)
                .map((e) => (
                  <li key={e.id}>
                    <Link className="link-yard min-h-11" href={`/events/${e.slug}`}>
                      {e.name}
                    </Link>
                  </li>
                ))}
            </ul>
          )}
        </nav>
      )}

      {winners && winners.events.length > 0 && (
        <section className="container-content pb-4 pt-6">
          <SectionTitle title={t('winnersTitle')} captionSlot="review.winners" en="Winners" />
          <WinnersBoard winners={winners} />
        </section>
      )}

      {vote && (
        <section className="container-content pt-10">
          <div
            className={clsx(
              'card grid overflow-hidden [overflow-wrap:anywhere]',
              vote.cover && 'md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]',
            )}
          >
            {vote.cover && (
              // eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN
              <img
                src={vote.cover.url}
                alt=""
                className="h-48 w-full bg-surface object-contain md:h-full md:max-h-80"
                loading="lazy"
              />
            )}
            <div className="p-6 md:p-8">
              <p className="flex items-center gap-2 text-sm font-semibold text-accent">
                <span aria-hidden="true" className="size-2 rounded-full bg-zhu" />
                {t('voteNow')}
              </p>
              <h2 className="mt-1 font-serif text-2xl font-bold text-navy md:text-3xl">
                {vote.title}
              </h2>
              <p className="mt-3 flex items-center gap-2 text-sm text-muted">
                <CalendarClock className="size-4" aria-hidden="true" />
                {format.dateTimeRange(new Date(vote.startAt), new Date(vote.endAt), {
                  month: 'long',
                  day: 'numeric',
                })}
              </p>
              <Link href={`/review/vote/${vote.id}`} className="btn btn-flag mt-6">
                {t('goVote')}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      )}

      <section id="season-works" className="container-content scroll-mt-24 py-8 md:py-12">
        <SectionTitle title={t('worksTitle')} captionSlot="review.shows" en="Shows" />
        {works.items.length === 0 ? (
          <EmptyState
            text={t('worksEmpty')}
            action={
              <Link
                href={{ pathname: page > 1 ? '/review' : '/season', query: { year } }}
                className="btn btn-ghost"
              >
                {page > 1 ? t('back') : eventText('seasonLink')}
              </Link>
            }
          />
        ) : (
          <Reveal as="ul" className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {works.items.map((work) => (
              <li key={work.id} className="min-w-0">
                <WorkTile work={work} linkTo="show" />
              </li>
            ))}
          </Reveal>
        )}
        {pages > 1 && page <= pages && (
          <nav
            aria-label={t('pagination')}
            className="mt-10 flex flex-wrap items-center justify-center gap-4 text-sm"
          >
            {page > 1 && (
              <Link
                href={{ pathname: '/review', query: { year, page: page - 1 } }}
                className={pager}
              >
                {t('prev')}
              </Link>
            )}
            <span className="font-num text-base text-navy">
              {page} / {pages}
            </span>
            {page < pages && (
              <Link
                href={{ pathname: '/review', query: { year, page: page + 1 } }}
                className={pager}
              >
                {t('next')}
              </Link>
            )}
          </nav>
        )}
      </section>

      {popular && (
        <section className="container-content pb-16">
          <SectionTitle
            title={t('rankingsTitle')}
            captionSlot="review.rankings"
            en="Rankings"
            action={
              <Link href="/review/rankings" className="link-yard">
                {t('allRankings')}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            }
          />
          <div className="card p-5 md:p-6">
            <p className="mb-4 font-serif font-bold text-navy">
              {t('type.POPULAR')}
              {popular.campaign && (
                <span className="ml-2 text-sm font-normal text-muted">
                  {popular.campaign.title}
                </span>
              )}
            </p>
            <RankingBoard view={popular} limit={5} />
          </div>
        </section>
      )}
    </>
  );
}
