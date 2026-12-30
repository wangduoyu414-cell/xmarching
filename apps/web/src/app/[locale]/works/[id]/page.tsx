import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ShowCredits } from '@/components/archive/ShowCredits';
import { ArchiveResult } from '@/components/review/ArchiveResult';
import { ResultTeamLink } from '@/components/review/ResultTeamLink';
import { ShowLink } from '@/components/review/ShowLink';
import { WorkActions } from '@/components/review/WorkActions';
import { WorkPlayer } from '@/components/review/WorkPlayer';
import { WorkTile } from '@/components/review/WorkTile';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { SectionRetry } from '@/components/ui/SectionRetry';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getShow, getWork, getWorks } from '@/lib/api';
import { alternateLanguages, shareCard } from '@/lib/seo';
import type { WorkDetail } from '@/lib/types';

type Props = { params: Promise<{ locale: AppLocale; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const work = await getWork(locale, id);
  if (!work) return {};
  const languages = Object.fromEntries(
    Object.entries(alternateLanguages(`/works/${id}`)).filter(([code]) =>
      work.availableLocales.includes(code),
    ),
  );
  return {
    title: work.title,
    description: work.description || work.team?.name,
    alternates: { languages },
    ...(await shareCard(locale, work.title, work.team?.name, work.cover?.url)),
    robots: work.isFallback ? { index: false } : undefined,
  };
}

/**
 * 节目页（思维导图 #25 完整节目视频、点赞、投票，#28 收藏）：播放器最大，下方像转播字幕条写节目、
 * 队伍、赛事；再是点赞、收藏、投票和同一赛事的其他节目。
 */
export default async function WorkPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const [t, ta, format, work] = await Promise.all([
    getTranslations('review'),
    getTranslations('archive'),
    getFormatter(),
    getWork(locale, id),
  ]);
  if (!work) notFound();
  return (
    <div>
      <div className="container-content py-3 [overflow-wrap:anywhere] lg:py-6">
        <Link
          href={{ pathname: '/review', query: { year: work.season.year } }}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm text-navy underline-offset-4 hover:underline"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t('back')} · {ta('seasonYear', { year: work.season.year })}
        </Link>
        <div className="mt-2">
          <WorkPlayer
            key={work.id}
            id={work.id}
            cover={work.cover ?? work.show?.cover ?? null}
            title={work.title}
          />
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line bg-card px-4 py-4">
          <div className="min-w-0 border-l-4 border-navy pl-3">
            <h1 className="font-serif text-2xl font-bold leading-tight text-navy md:text-3xl">
              {work.title}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-4 text-sm text-muted">
              {work.team && (
                <ResultTeamLink
                  team={work.team}
                  className="inline-flex min-h-11 items-center hover:text-navy hover:underline"
                >
                  {work.team.name}
                </ResultTeamLink>
              )}
              {work.event && (
                <Link
                  href={`/events/${work.event.slug}`}
                  className="inline-flex min-h-11 items-center hover:text-navy hover:underline"
                >
                  {work.event.name}
                </Link>
              )}
              <Link
                href={{ pathname: '/season', query: { year: work.season.year } }}
                className="inline-flex min-h-11 items-center hover:text-navy hover:underline"
              >
                {work.season.name || ta('seasonYear', { year: work.season.year })}
              </Link>
            </p>
          </div>
          <p className="font-num text-sm text-muted">
            {t('plays', { count: format.number(work.viewCount) })}
          </p>
        </div>
        <div className="mt-6">
          <WorkActions
            id={work.id}
            initial={{
              likeCount: work.likeCount,
              favoriteCount: work.favoriteCount,
              votes: work.votes,
            }}
          />
        </div>
        {work.description && (
          <p className="mt-8 max-w-3xl whitespace-pre-line leading-relaxed text-ink">
            {work.description}
          </p>
        )}
        {work.show && (
          <Suspense fallback={null}>
            <WorkArchive work={work} locale={locale} />
          </Suspense>
        )}
        {work.event && (
          <Suspense fallback={null}>
            <RelatedWorks id={work.id} eventId={work.event.id} locale={locale} />
          </Suspense>
        )}
      </div>
    </div>
  );
}

async function WorkArchive({ work, locale }: { work: WorkDetail; locale: AppLocale }) {
  if (!work.show) return null;
  const [t, show] = await Promise.all([
    getTranslations('archive'),
    getShow(locale, work.show.id).catch(() => undefined),
  ]);
  if (show === undefined) return <SectionRetry label={t('teamShows')} />;
  if (
    !show ||
    show.id !== work.show.id ||
    show.season.id !== work.season.id ||
    (work.team && show.team.id !== work.team.id) ||
    !show.works.some((item) => item.id === work.id)
  )
    return null;
  // 同一节目可以跨场次演出。这里只呈现录像明确所属赛事的成绩。
  const results = show.results.filter((result) => result.event.id === work.event?.id);
  return (
    <section className="mt-10 max-w-3xl border-l-4 border-teng bg-card px-4 py-3 sm:px-6">
      <h2 className="font-serif text-lg font-bold text-navy">{t('teamShows')}</h2>
      <ShowLink show={show} caption={show.team.name} />
      <ShowCredits show={show} preview />
      {results.length > 0 && (
        <ol aria-label={t('results')} className="divide-y divide-line">
          {results.map((result) => (
            <ArchiveResult key={result.id} result={result} />
          ))}
        </ol>
      )}
    </section>
  );
}

async function RelatedWorks({
  id,
  eventId,
  locale,
}: {
  id: string;
  eventId: string;
  locale: AppLocale;
}) {
  const [t, data] = await Promise.all([
    getTranslations('review'),
    getWorks(locale, { eventId, pageSize: 7 }).catch(() => null),
  ]);
  if (!data) return <SectionRetry label={t('moreFromEvent')} />;
  const related = data.items
    .filter((item) => item.id !== id && item.event?.id === eventId)
    .slice(0, 6);
  if (!related.length) return null;
  return (
    <section className="mt-14">
      <SectionTitle title={t('moreFromEvent')} captionSlot="works_id.more_shows" en="More shows" />
      <ul className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
        {related.map((item) => (
          <li key={item.id} className="min-w-0">
            <WorkTile work={item} linkTo="show" />
          </li>
        ))}
      </ul>
    </section>
  );
}
