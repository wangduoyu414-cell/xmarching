import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { WorkActions } from '@/components/review/WorkActions';
import { WorkPlayer } from '@/components/review/WorkPlayer';
import { WorkTile } from '@/components/review/WorkTile';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getWork, getWorks } from '@/lib/api';
import { alternateLanguages } from '@/lib/seo';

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
    openGraph: { title: work.title, images: work.cover ? [work.cover.url] : undefined },
    robots: work.isFallback ? { index: false } : undefined,
  };
}

/**
 * 节目页（思维导图 #25 完整节目视频、点赞、投票，#28 收藏）：播放器最大，下方像转播字幕条写节目、
 * 队伍、赛事；再是点赞、收藏、投票和同一赛事的其他节目（docs/04 §5.4）。
 */
export default async function WorkPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const [t, format, work] = await Promise.all([
    getTranslations('review'),
    getFormatter(),
    getWork(locale, id),
  ]);
  if (!work) notFound();
  const related = work.event
    ? (await getWorks(locale, { eventId: work.event.id, pageSize: 7 })).items
        .filter((item) => item.id !== work.id)
        .slice(0, 6)
    : [];

  return (
    <div className="bg-navy-deep bg-yard text-white">
      <div className="container-content py-8 md:py-12">
        <Link
          href="/review"
          className="inline-flex items-center gap-1.5 text-sm text-brass-light hover:text-white"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t('back')}
        </Link>
        <div className="mt-5">
          <WorkPlayer id={work.id} cover={work.cover} title={work.title} />
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/15 bg-gradient-to-r from-accent/25 to-transparent px-4 py-4">
          <div className="min-w-0 border-l-4 border-accent pl-3">
            <h1 className="font-serif text-2xl font-bold leading-tight md:text-3xl">
              {work.title}
            </h1>
            <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-white/75">
              {work.team && (
                <Link
                  href={`/teams/${work.team.slug}`}
                  className="hover:text-white hover:underline"
                >
                  {work.team.name}
                </Link>
              )}
              {work.event && (
                <Link
                  href={`/events/${work.event.slug}`}
                  className="hover:text-white hover:underline"
                >
                  {work.event.name}
                </Link>
              )}
              <span>{work.season.name}</span>
            </p>
          </div>
          <p className="font-num text-sm text-white/60">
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
          <p className="mt-8 max-w-3xl whitespace-pre-line leading-relaxed text-white/80">
            {work.description}
          </p>
        )}
        {related.length > 0 && (
          <section className="mt-14">
            <SectionTitle yard={10} title={t('moreFromEvent')} en="More shows" tone="light" />
            <ul className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((item) => (
                <li key={item.id}>
                  <WorkTile work={item} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
