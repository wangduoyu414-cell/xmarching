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
 * 赛季回顾：球场绿色衬托节目，投票和人气榜用浅色纸面。前三名用藤黄名次牌。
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
    <section className="edition-review relative overflow-hidden py-16 md:py-20">
      <Reveal className="container-content relative">
        <SectionTitle
          title={t('reviewTitle')}
          captionSlot="home.season_review"
          en="Season Review"
          tone="light"
          action={
            <Link href="/review" className="link-yard">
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
                  <WorkTile work={work} tone="dark" />
                </li>
              ))}
            </ul>
          </div>
          {hasSidebar && (
            <div className="space-y-6">
              {currentVote && (
                <div className="card relative overflow-hidden p-6">
                  <p className="flex items-center gap-2 text-sm font-semibold text-accent">
                    <span aria-hidden="true" className="size-2 rounded-full bg-zhu" />
                    {t('voteTitle')}
                  </p>
                  <p className="mt-1 font-serif text-xl font-bold">{currentVote.title}</p>
                  <p className="mt-2 text-sm text-muted">
                    {t('voteEnds', {
                      date: zonedTime(currentVote.endAt, locale),
                    })}
                  </p>
                  <Link
                    href={`/review/vote/${currentVote.id}`}
                    className="btn btn-sm btn-flag mt-5"
                  >
                    {t('voteNow')}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </div>
              )}
              {topRanking.length > 0 && (
                <div className="card p-6">
                  <p className="mb-4 flex items-center gap-2 font-serif font-bold">
                    <Trophy className="size-4 text-teng-deep" aria-hidden="true" />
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
                            'grid h-8 w-7 shrink-0 place-items-center rounded-md font-num text-base font-semibold',
                            entry.rank <= 3 ? 'bg-teng text-navy' : 'bg-surface text-muted',
                          )}
                        >
                          {entry.rank}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            {entry.work?.title ?? entry.team?.name}
                          </span>
                          {entry.work?.team && (
                            <span className="block truncate text-xs text-muted">
                              {entry.work.team.name}
                            </span>
                          )}
                        </span>
                        {entry.voteCount !== undefined && (
                          <span className="shrink-0 font-num font-semibold tabular-nums text-brass-dark">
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
