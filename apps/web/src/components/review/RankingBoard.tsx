import { ResultTeamLink } from './ResultTeamLink';
import { clsx } from 'clsx';
import { Heart, Lock } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { RankingView } from '@/lib/types';
import { OfficialBoard } from './OfficialBoard';
import { CountryFlag } from '../brand/CountryFlag';

type Entry = RankingView['entries'][number];
const DOTS = 14;

function RankPlate({ rank }: { rank: number }) {
  return (
    <span
      className={clsx(
        'grid h-9 w-8 shrink-0 place-items-center font-num text-lg',
        rank <= 3 ? 'bg-teng text-navy' : 'bg-surface text-muted',
      )}
    >
      {rank}
    </span>
  );
}

/** 人气榜、点赞榜：每一行后面是一列“行进纵队”，人数（点数）按票数或赞数比例排开 */
function ColumnBoard({ view, entries }: { view: RankingView; entries: Entry[] }) {
  const t = useTranslations('review');
  const format = useFormatter();
  const value = (entry: Entry) => (view.type === 'POPULAR' ? entry.voteCount : entry.likeCount);
  const max = Math.max(1, ...entries.map((entry) => value(entry) ?? 0));
  return (
    <ol className="space-y-3">
      {entries.map((entry) => {
        const count = value(entry);
        const dots = !count ? 0 : Math.max(1, Math.round((count / max) * DOTS));
        const work = entry.work;
        return (
          <li
            key={`${entry.rank}-${work?.id ?? entry.team?.id}`}
            className="flex items-center gap-3"
          >
            {count && count > 0 ? (
              <RankPlate rank={entry.rank} />
            ) : (
              <span aria-hidden="true" className="w-8 text-center">
                —
              </span>
            )}
            <span className="min-w-0 flex-1">
              {work ? (
                <Link
                  href={`/works/${work.id}`}
                  className="block truncate font-medium text-navy hover:underline"
                >
                  {work.title}
                </Link>
              ) : entry.team ? (
                <ResultTeamLink
                  team={entry.team}
                  className="flex items-center gap-2 truncate font-medium text-navy hover:underline"
                >
                  <CountryFlag code={entry.team.countryCode} />
                  <span className="truncate">{entry.team.name}</span>
                </ResultTeamLink>
              ) : null}
              {work?.team && (
                <span className="flex items-center gap-1.5 truncate text-xs text-muted">
                  <CountryFlag code={work.team.countryCode} />
                  {work.team.name}
                </span>
              )}
            </span>
            {count === undefined ? (
              <span className="inline-flex items-center gap-1.5 rounded-btn bg-surface px-2 py-1 text-xs text-muted">
                <Lock className="size-3.5" aria-hidden="true" />
                {t('hidden')}
              </span>
            ) : (
              <>
                {view.type === 'LIKES' ? (
                  <Heart aria-hidden="true" className="size-4 fill-current text-flag-red" />
                ) : (
                  <span aria-hidden="true" className="hidden gap-1 sm:flex">
                    {Array.from({ length: DOTS }, (_, index) => (
                      <span
                        key={index}
                        className={clsx(
                          'size-2 rounded-full',
                          index < dots ? 'bg-teng' : 'bg-line',
                        )}
                      />
                    ))}
                  </span>
                )}
                <span
                  key={count}
                  className="score-reveal w-16 shrink-0 text-right font-num text-lg text-navy"
                >
                  {format.number(count)}
                </span>
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** 三种榜单分开展示：人气榜（投票）、点赞榜、官方成绩 */
export function RankingBoard({ view, limit }: { view: RankingView; limit?: number }) {
  const t = useTranslations('review');
  const entries = limit ? view.entries.slice(0, limit) : view.entries;
  if (entries.length === 0) return <p className="py-6 text-sm text-muted">{t('rankingEmpty')}</p>;
  return view.type === 'OFFICIAL' ? (
    <OfficialBoard entries={entries} sortBy={view.officialSortBy} />
  ) : (
    <ColumnBoard view={view} entries={entries} />
  );
}
