import { clsx } from 'clsx';
import { ArrowRight, Eye, Heart, Play, Trophy } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { HomeView, WorkCard } from '@/lib/types';
import { SectionTitle } from '../ui/SectionTitle';

function duration(seconds: number | null): string | null {
  if (!seconds) return null;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function WorkItem({ work }: { work: WorkCard }) {
  const t = useTranslations('home');
  const format = useFormatter();
  const length = duration(work.durationSec);
  return (
    <Link href={`/works/${work.id}`} className="group block">
      <div className="relative aspect-video overflow-hidden rounded-md bg-white/5">
        {work.cover && (
          // eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN
          <img
            src={work.cover.url}
            alt={work.cover.alt}
            className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-105"
            loading="lazy"
          />
        )}
        <span className="absolute inset-0 grid place-items-center bg-black/25 transition-colors group-hover:bg-black/10">
          <span className="grid size-12 place-items-center rounded-full bg-accent/90 text-white shadow-lg">
            <Play className="ml-0.5 size-5 fill-current" aria-hidden="true" />
          </span>
        </span>
        {length && (
          <span className="absolute bottom-2 right-2 rounded bg-black/70 px-1.5 py-0.5 text-xs tabular-nums text-white">
            {length}
          </span>
        )}
      </div>
      <h3 className="mt-3 font-semibold text-white group-hover:underline">{work.title}</h3>
      {work.team && <p className="mt-0.5 text-sm text-white/65">{work.team.name}</p>}
      <p className="mt-2 flex gap-4 text-xs text-white/55">
        <span className="inline-flex items-center gap-1">
          <Eye className="size-3.5" aria-hidden="true" />
          {t('views', { count: format.number(work.viewCount) })}
        </span>
        <span className="inline-flex items-center gap-1">
          <Heart className="size-3.5" aria-hidden="true" />
          {t('likes', { count: format.number(work.likeCount) })}
        </span>
      </p>
    </Link>
  );
}

/** 赛季回顾：精选节目、当前投票、人气榜前几名（脑图首页板块；P3 前后端返回空数据） */
export function SeasonReview({
  home,
}: {
  home: Pick<HomeView, 'featuredWorks' | 'currentVote' | 'topRanking'>;
}) {
  const t = useTranslations('home');
  const format = useFormatter();
  const { featuredWorks, currentVote, topRanking } = home;
  const hasSidebar = Boolean(currentVote) || topRanking.length > 0;

  return (
    <section className="bg-navy-deep py-16 text-white md:py-20">
      <div className="container-content">
        <SectionTitle
          title={t('reviewTitle')}
          en="Season Review"
          tone="light"
          action={
            <Link
              href="/review"
              className="inline-flex items-center gap-1 text-sm font-semibold text-white/85 hover:text-white"
            >
              {t('reviewAll')}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          }
        />
        {featuredWorks.length === 0 && !hasSidebar ? (
          <p className="rounded-md border border-white/15 px-6 py-12 text-center text-white/70">
            {t('reviewEmpty')}
          </p>
        ) : (
          <div
            className={clsx(
              'grid gap-8',
              hasSidebar && 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]',
            )}
          >
            <div>
              <h3 className="sr-only">{t('reviewWorks')}</h3>
              <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {featuredWorks.map((work) => (
                  <li key={work.id}>
                    <WorkItem work={work} />
                  </li>
                ))}
              </ul>
            </div>
            {hasSidebar && (
              <div className="space-y-6">
                {currentVote && (
                  <div className="rounded-md bg-accent p-6">
                    <p className="text-sm font-medium text-white/80">{t('voteTitle')}</p>
                    <p className="mt-1 text-xl font-bold">{currentVote.title}</p>
                    <p className="mt-2 text-sm text-white/80">
                      {t('voteEnds', {
                        date: format.dateTime(new Date(currentVote.endAt), {
                          month: 'long',
                          day: 'numeric',
                        }),
                      })}
                    </p>
                    <Link
                      href="/review"
                      className="mt-5 inline-flex items-center gap-2 rounded bg-white px-5 py-2.5 text-sm font-semibold text-accent hover:bg-white/90"
                    >
                      {t('voteNow')}
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                  </div>
                )}
                {topRanking.length > 0 && (
                  <div className="rounded-md border border-white/15 p-6">
                    <p className="mb-4 flex items-center gap-2 font-semibold">
                      <Trophy className="size-4 text-accent" aria-hidden="true" />
                      {t('ranking')}
                    </p>
                    <ol className="space-y-3">
                      {topRanking.map((entry) => (
                        <li key={entry.rank} className="flex items-center gap-3 text-sm">
                          <span
                            className={clsx(
                              'grid size-7 shrink-0 place-items-center rounded font-bold tabular-nums',
                              entry.rank <= 3
                                ? 'bg-accent text-white'
                                : 'bg-white/10 text-white/80',
                            )}
                          >
                            {entry.rank}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">
                              {entry.work?.title ?? entry.team?.name}
                            </span>
                            {entry.work && entry.team && (
                              <span className="block truncate text-xs text-white/55">
                                {entry.team.name}
                              </span>
                            )}
                          </span>
                          {entry.voteCount !== undefined && (
                            <span className="shrink-0 tabular-nums text-white/80">
                              {t('votes', { count: format.number(entry.voteCount) })}
                            </span>
                          )}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
