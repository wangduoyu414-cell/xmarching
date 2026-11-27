import { clsx } from 'clsx';
import { Heart, Lock } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { RankingView } from '@/lib/types';
import { CountryFlag } from '../brand/CountryFlag';

type Entry = RankingView['entries'][number];
const DOTS = 14;

function RankPlate({ rank }: { rank: number }) {
  return (
    <span
      className={clsx(
        'grid h-9 w-8 shrink-0 place-items-center font-num text-lg',
        rank <= 3 ? 'bg-brass-plate text-navy-deep' : 'bg-white/10 text-white/80',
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
                  className="block truncate font-medium text-white hover:underline"
                >
                  {work.title}
                </Link>
              ) : entry.team ? (
                <Link
                  href={`/teams/${entry.team.slug}`}
                  className="flex items-center gap-2 truncate font-medium text-white hover:underline"
                >
                  <CountryFlag code={entry.team.countryCode} />
                  <span className="truncate">{entry.team.name}</span>
                </Link>
              ) : null}
              {work?.team && (
                <span className="flex items-center gap-1.5 truncate text-xs text-white/55">
                  <CountryFlag code={work.team.countryCode} />
                  {work.team.name}
                </span>
              )}
            </span>
            {count === undefined ? (
              <span className="inline-flex items-center gap-1.5 bg-white/10 px-2 py-1 text-xs text-white/70">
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
                          index < dots ? 'bg-flag-yellow' : 'bg-white/10',
                        )}
                      />
                    ))}
                  </span>
                )}
                <span
                  key={count}
                  className="score-reveal w-16 shrink-0 text-right font-num text-lg text-brass-light"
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

const PODIUM = [
  { place: 2, height: 'h-20', tone: 'from-[#c9c9c9] to-[#8f8f8f]' },
  { place: 1, height: 'h-28', tone: 'from-[#e3c27a] to-[#a8792f]' },
  { place: 3, height: 'h-14', tone: 'from-[#d39a68] to-[#8a5a33]' },
] as const;

/** 官方成绩：前三名站上领奖台（金银铜），其余列表显示最近成绩、近三场平均和场次 */
function OfficialBoard({ entries }: { entries: Entry[] }) {
  const t = useTranslations('review');
  const format = useFormatter();
  const score = (value: number | undefined) =>
    value === undefined ? '—' : format.number(value, { maximumFractionDigits: 2 });
  const remaining = entries.filter((entry) => entry.rank > 3);
  return (
    <div>
      <div className="mx-auto grid max-w-xl grid-cols-3 items-end gap-3">
        {PODIUM.map(({ place, height, tone }) => {
          const winners = entries.filter((entry) => entry.rank === place);
          if (!winners.length) return <div key={place} />;
          return (
            <div key={place} className="text-center">
              {winners.map((entry) => (
                <div key={entry.team?.id ?? entry.team?.slug}>
                  {entry.team && (
                    <Link
                      href={`/teams/${entry.team.slug}`}
                      className="mb-2 block text-sm font-medium text-white hover:underline"
                    >
                      <CountryFlag code={entry.team.countryCode} className="mr-1.5" />
                      {entry.team.name}
                    </Link>
                  )}
                  <p className="score-reveal mb-2 font-num text-xl text-brass-light">
                    {score(entry.latestScore)}
                  </p>
                </div>
              ))}
              <div
                className={clsx(
                  'grid place-items-center bg-gradient-to-b font-num text-3xl text-navy-deep',
                  height,
                  tone,
                )}
              >
                {place}
              </div>
            </div>
          );
        })}
      </div>
      {remaining.length > 0 && (
        <table className="mt-8 w-full text-sm">
          <thead>
            <tr className="border-b border-white/15 text-left text-xs text-white/55">
              <th className="py-2 font-normal">{t('rank')}</th>
              <th className="py-2 font-normal">{t('team')}</th>
              <th className="py-2 text-right font-normal">{t('latestScore')}</th>
              <th className="hidden py-2 text-right font-normal sm:table-cell">{t('avgLast3')}</th>
              <th className="hidden py-2 text-right font-normal sm:table-cell">
                {t('eventsCount')}
              </th>
            </tr>
          </thead>
          <tbody>
            {remaining.map((entry) => (
              <tr key={`${entry.rank}-${entry.team?.id}`} className="border-b border-white/10">
                <td className="py-2.5 font-num text-white/80">{entry.rank}</td>
                <td className="py-2.5">
                  {entry.team && (
                    <Link href={`/teams/${entry.team.slug}`} className="text-white hover:underline">
                      <CountryFlag code={entry.team.countryCode} className="mr-1.5" />
                      {entry.team.name}
                    </Link>
                  )}
                </td>
                <td className="py-2.5 text-right font-num text-brass-light">
                  {score(entry.latestScore)}
                </td>
                <td className="hidden py-2.5 text-right font-num text-white/80 sm:table-cell">
                  {score(entry.avgLast3)}
                </td>
                <td className="hidden py-2.5 text-right font-num text-white/80 sm:table-cell">
                  {entry.eventsCount ?? '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

/** 三种榜单分开展示（docs/04 §5.4）：人气榜（投票）、点赞榜、官方成绩 */
export function RankingBoard({ view, limit }: { view: RankingView; limit?: number }) {
  const t = useTranslations('review');
  const entries = limit ? view.entries.slice(0, limit) : view.entries;
  if (entries.length === 0)
    return <p className="py-6 text-sm text-white/60">{t('rankingEmpty')}</p>;
  return view.type === 'OFFICIAL' ? (
    <OfficialBoard entries={entries} />
  ) : (
    <ColumnBoard view={view} entries={entries} />
  );
}
