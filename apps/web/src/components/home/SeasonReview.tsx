import { clsx } from 'clsx';
import { ArrowRight, Trophy } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { HomeView } from '@/lib/types';
import { Reveal } from '../brand/Reveal';
import { zonedTime } from '@/lib/format';
import { WorkTile } from '../review/WorkTile';
import { SectionTitle } from '../ui/SectionTitle';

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
  const locale = useLocale();
  const { featuredWorks, currentVote } = home;
  const topRanking = home.topRanking.filter((e) => (e.voteCount ?? 0) > 0);
  const hasSidebar = Boolean(currentVote) || topRanking.length > 0;
  if (featuredWorks.length === 0 && !hasSidebar) return null;

  return (
    <section className="relative overflow-hidden bg-navy-deep review-lights py-16 text-white md:py-20">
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
                  <WorkTile work={work} />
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
                      date: zonedTime(currentVote.endAt, locale),
                    })}
                  </p>
                  <Link
                    href={`/review/vote/${currentVote.id}`}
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
