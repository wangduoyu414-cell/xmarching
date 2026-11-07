import { clsx } from 'clsx';
import { ArrowRight, Eye, Heart, Play, Trophy } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { HomeView, WorkCard } from '@/lib/types';
import { Reveal } from '../brand/Reveal';
import { SectionTitle } from '../ui/SectionTitle';

function duration(seconds: number | null): string | null {
  if (!seconds) return null;
  return `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
}

/** 节目卡：移入时聚光灯扫过封面；节目名、队伍像转播字幕条压在画面下沿 */
function WorkItem({ work }: { work: WorkCard }) {
  const t = useTranslations('home');
  const format = useFormatter();
  const length = duration(work.durationSec);
  return (
    <Link href={`/works/${work.id}`} className="group block">
      <div className="relative aspect-video overflow-hidden bg-white/5">
        {work.cover && (
          // eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN
          <img
            src={work.cover.url}
            alt={work.cover.alt}
            className="absolute inset-0 size-full object-cover transition-transform duration-700 ease-march group-hover:scale-105"
            loading="lazy"
          />
        )}
        <span
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgb(255_236_190/45%),transparent_55%)] opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        />
        <span className="absolute inset-0 grid place-items-center">
          <span className="grid size-12 place-items-center rounded-full border-2 border-white/85 bg-navy-deep/40 text-white transition-transform group-hover:scale-110">
            <Play className="ml-0.5 size-5 fill-current" aria-hidden="true" />
          </span>
        </span>
        <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-navy-deep/90 to-transparent px-3 pb-2 pt-8">
          <span className="min-w-0">
            <span className="block truncate border-l-2 border-accent pl-2 text-sm font-semibold text-white">
              {work.title}
            </span>
            {work.team && (
              <span className="block truncate pl-2.5 text-xs text-white/70">{work.team.name}</span>
            )}
          </span>
          {length && <span className="shrink-0 font-num text-xs text-white/85">{length}</span>}
        </span>
      </div>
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

/**
 * 赛季回顾：夜场蓝底、场灯光斑。精选节目 + 当前投票 + 人气榜，名次像计分牌（docs/04 §5.1 ⑤）。
 * 没有数据时整块不显示。
 */
export function SeasonReview({
  home,
}: {
  home: Pick<HomeView, 'featuredWorks' | 'currentVote' | 'topRanking'>;
}) {
  const t = useTranslations('home');
  const format = useFormatter();
  const { featuredWorks, currentVote, topRanking } = home;
  const hasSidebar = Boolean(currentVote) || topRanking.length > 0;
  if (featuredWorks.length === 0 && !hasSidebar) return null;

  return (
    <section className="relative overflow-hidden bg-navy-deep bg-yard py-16 text-white md:py-20">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/4 size-[36rem] rounded-full bg-[radial-gradient(circle,rgb(242_180_55/16%),transparent_65%)]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-48 right-0 size-[30rem] rounded-full bg-[radial-gradient(circle,rgb(255_255_255/9%),transparent_65%)]"
      />
      <Reveal className="container-content relative">
        <SectionTitle
          yard={20}
          title={t('reviewTitle')}
          en="Season Review"
          tone="light"
          note="Under the lights"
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
        <div
          className={clsx('grid gap-8', hasSidebar && 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]')}
        >
          <div>
            <h3 className="sr-only">{t('reviewWorks')}</h3>
            <ul className="grid gap-6 sm:grid-cols-2">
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
                <div className="relative overflow-hidden bg-accent p-6">
                  <span
                    aria-hidden="true"
                    className="absolute -right-3 top-0 h-full w-16 bg-white/10 [clip-path:polygon(0_0,100%_0,60%_50%,100%_100%,0_100%)]"
                  />
                  <p className="text-sm font-medium text-white/80">{t('voteTitle')}</p>
                  <p className="mt-1 font-serif text-xl font-bold">{currentVote.title}</p>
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
                    className="btn btn-sm mt-5 bg-white text-accent hover:bg-white/90"
                  >
                    {t('voteNow')}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </div>
              )}
              {topRanking.length > 0 && (
                <div className="border border-white/15 p-6">
                  <p className="mb-4 flex items-center gap-2 font-serif font-bold">
                    <Trophy className="size-4 text-brass-light" aria-hidden="true" />
                    {t('ranking')}
                  </p>
                  <ol className="space-y-3">
                    {topRanking.map((entry) => (
                      <li
                        key={`${entry.rank}-${entry.work?.id ?? entry.team?.id}`}
                        className="flex items-center gap-3 text-sm"
                      >
                        <span
                          className={clsx(
                            'grid h-8 w-7 shrink-0 place-items-center font-num text-base',
                            entry.rank <= 3
                              ? 'bg-brass-plate text-navy-deep'
                              : 'bg-white/10 text-white/80',
                          )}
                        >
                          {entry.rank}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            {entry.work?.title ?? entry.team?.name}
                          </span>
                          {entry.work?.team && (
                            <span className="block truncate text-xs text-white/55">
                              {entry.work.team.name}
                            </span>
                          )}
                        </span>
                        {entry.voteCount !== undefined && (
                          <span className="shrink-0 font-num tabular-nums text-brass-light">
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
      </Reveal>
    </section>
  );
}
