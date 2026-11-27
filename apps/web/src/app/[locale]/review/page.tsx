import { ArrowRight, CalendarClock } from 'lucide-react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { EmptyState } from '@/components/brand/EmptyState';
import { Reveal } from '@/components/brand/Reveal';
import { RankingBoard } from '@/components/review/RankingBoard';
import { WorkTile } from '@/components/review/WorkTile';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import {
  getCurrentVote,
  getRankings,
  getSeason,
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
    ...shareCard(t('title'), t('subtitle')),
    description: t('subtitle'),
    alternates: { languages: alternateLanguages('/review') },
  };
}

/**
 * 赛季回顾（思维导图 #25–#26）：夜场——当前投票、本赛季节目墙、人气榜前五（docs/04 §5.4）。
 */
export default async function ReviewPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const page = Math.max(1, Number.parseInt(query.page ?? '1', 10) || 1);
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
  const [t, format, vote, works, popular] = await Promise.all([
    getTranslations('review'),
    getFormatter(),
    year === site.currentSeason?.year ? getCurrentVote(locale) : null,
    getWorks(locale, { seasonId: season?.id, page, pageSize: PAGE_SIZE }),
    year === site.currentSeason?.year
      ? getRankings(locale, { type: 'POPULAR', pageSize: 5 })
      : null,
  ]);
  const pages = Math.max(1, Math.ceil(works.total / PAGE_SIZE));

  return (
    <div className="bg-navy-deep bg-yard text-white">
      <PageHeader
        kicker={year ? `SEASON ${year}` : undefined}
        title={t('title')}
        en="Season Review"
        subtitle={t('subtitle')}
      />

      {years.length > 0 && (
        <nav aria-label={t('seasons')} className="container-content py-8">
          <h2 className="mb-4 font-serif text-xl font-bold">{t('seasons')}</h2>
          <ul className="flex flex-wrap gap-3">
            {years.map((y) => (
              <li key={y}>
                <Link
                  href={{ pathname: '/review', query: { year: y } }}
                  aria-current={year === y ? 'page' : undefined}
                  className="archive-poster relative flex min-h-28 w-44 flex-col justify-end overflow-hidden border border-white/25 p-3 text-white hover:border-brass-light aria-[current=page]:border-brass-light"
                >
                  {y === 2026 && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 bg-[linear-gradient(0deg,#0e1e33,transparent),url('/brand/season-wide.webp')] bg-cover bg-center"
                    />
                  )}
                  <span className="relative font-num text-sm tracking-widest">SEASON</span>
                  <span className="relative font-num text-3xl">{y}</span>
                </Link>
              </li>
            ))}
          </ul>
          {season && (
            <ul className="mt-5 space-y-2">
              {season.quarters
                .flatMap((q) => q.events)
                .map((e) => (
                  <li key={e.id}>
                    <Link
                      className="underline decoration-brass underline-offset-4"
                      href={`/events/${e.slug}`}
                    >
                      {e.name}
                    </Link>
                  </li>
                ))}
            </ul>
          )}
        </nav>
      )}
      {vote && (
        <section className="container-content pt-12">
          <div className="relative grid overflow-hidden bg-accent md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            {vote.cover && (
              // eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN
              <img
                src={vote.cover.url}
                alt=""
                className="h-48 w-full object-cover md:h-full"
                loading="lazy"
              />
            )}
            <div className="relative p-6 md:p-8">
              <span
                aria-hidden="true"
                className="absolute -right-3 top-0 h-full w-16 bg-white/10 [clip-path:polygon(0_0,100%_0,60%_50%,100%_100%,0_100%)]"
              />
              <p className="text-sm text-white/80">{t('voteNow')}</p>
              <h2 className="mt-1 font-serif text-2xl font-bold md:text-3xl">{vote.title}</h2>
              <p className="mt-3 flex items-center gap-2 text-sm text-white/85">
                <CalendarClock className="size-4" aria-hidden="true" />
                {format.dateTimeRange(new Date(vote.startAt), new Date(vote.endAt), {
                  month: 'long',
                  day: 'numeric',
                })}
              </p>
              <Link
                href={`/review/vote/${vote.id}`}
                className="btn mt-6 bg-white text-accent hover:bg-white/90"
              >
                {t('goVote')}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>
      )}

      <section className="container-content py-12 md:py-16">
        <SectionTitle title={t('worksTitle')} en="Shows" tone="light" />
        {works.items.length === 0 ? (
          <div className="text-ink">
            <EmptyState text={t('worksEmpty')} />
          </div>
        ) : (
          <Reveal as="ul" className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {works.items.map((work) => (
              <li key={work.id}>
                <WorkTile work={work} />
              </li>
            ))}
          </Reveal>
        )}
        {pages > 1 && (
          <nav
            aria-label={t('pagination')}
            className="mt-10 flex items-center justify-center gap-4 text-sm"
          >
            {page > 1 && (
              <Link
                href={{ pathname: '/review', query: { year, page: page - 1 } }}
                className="border border-white/25 px-3 py-2 hover:border-white"
              >
                {t('prev')}
              </Link>
            )}
            <span className="font-num text-base text-brass-light">
              {page} / {pages}
            </span>
            {page < pages && (
              <Link
                href={{ pathname: '/review', query: { year, page: page + 1 } }}
                className="border border-white/25 px-3 py-2 hover:border-white"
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
            en="Rankings"
            tone="light"
            action={
              <Link
                href="/review/rankings"
                className="inline-flex items-center gap-1 text-sm font-semibold text-white/85 hover:text-white"
              >
                {t('allRankings')}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            }
          />
          <div className="border border-white/15 p-5 md:p-6">
            <p className="mb-4 font-serif font-bold">
              {t('type.POPULAR')}
              {popular.campaign && (
                <span className="ml-2 text-sm font-normal text-white/60">
                  {popular.campaign.title}
                </span>
              )}
            </p>
            <RankingBoard view={popular} limit={5} />
          </div>
        </section>
      )}
    </div>
  );
}
