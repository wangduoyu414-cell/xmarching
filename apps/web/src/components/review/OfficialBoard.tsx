import { ResultTeamLink } from './ResultTeamLink';
import { clsx } from 'clsx';
import { useFormatter, useTranslations } from 'next-intl';
import type { RankingView } from '@/lib/types';
import { CountryFlag } from '../brand/CountryFlag';

type Entry = RankingView['entries'][number];

const PODIUM = [
  { place: 2, height: 'h-20', tone: 'from-[#c9c9c9] to-[#8f8f8f]' },
  { place: 1, height: 'h-28', tone: 'from-[#e3c27a] to-[#a8792f]' },
  { place: 3, height: 'h-14', tone: 'from-[#d39a68] to-[#8a5a33]' },
] as const;

/** 官方成绩：前三名站上领奖台（金银铜），其余列表显示最近成绩、近三场平均和场次 */
export function OfficialBoard({
  entries,
  sortBy,
}: {
  entries: Entry[];
  sortBy: RankingView['officialSortBy'];
}) {
  const t = useTranslations('review');
  const format = useFormatter();
  const score = (value: number | undefined) =>
    value === undefined ? '—' : format.number(value, { maximumFractionDigits: 3 });
  // Rank and order come from the API. A partial result page cannot reconstruct either.
  const primary = sortBy === 'AVG_LAST_3' ? 'avgLast3' : 'latestScore';
  const secondary = primary === 'avgLast3' ? 'latestScore' : 'avgLast3';
  function mainScore(entry: Entry) {
    const count = entry.eventsCount;
    return (
      <>
        {score(entry[primary])}
        {primary === 'avgLast3' && count !== undefined && (
          <span className="block text-xs font-normal text-muted">
            {t('rankingSample', { count: Math.min(count, 3) })}
          </span>
        )}
      </>
    );
  }
  const remaining = entries.filter((entry) => entry.rank > 3);
  return (
    <div>
      <p className="mb-3 text-center text-sm font-medium text-navy">
        {sortBy ? t('rankingBasis', { metric: t(primary) }) : t('latestScore')}
      </p>
      <div className="mx-auto grid max-w-xl grid-cols-3 items-end gap-3">
        {PODIUM.map(({ place, height, tone }) => {
          const winners = entries.filter((entry) => entry.rank === place);
          if (!winners.length) return <div key={place} />;
          return (
            <div key={place} className="min-w-0 text-center [overflow-wrap:anywhere]">
              {winners.map((entry) => (
                <div key={entry.team?.id ?? entry.team?.slug}>
                  {entry.team && (
                    <ResultTeamLink
                      team={entry.team}
                      className="mb-2 block text-sm font-medium text-navy hover:underline"
                    >
                      <CountryFlag code={entry.team.countryCode} className="mr-1.5" />
                      {entry.team.name}
                    </ResultTeamLink>
                  )}
                  <p className="score-reveal mb-2 font-num text-xl text-navy">{mainScore(entry)}</p>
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
            <tr className="border-b border-line text-left text-xs text-muted">
              <th className="py-2 font-normal">{t('rank')}</th>
              <th className="py-2 font-normal">{t('team')}</th>
              <th className="py-2 text-right font-normal">{t(primary)}</th>
              <th className="hidden py-2 text-right font-normal sm:table-cell">{t(secondary)}</th>
              <th className="hidden py-2 text-right font-normal sm:table-cell">
                {t('eventsCount')}
              </th>
            </tr>
          </thead>
          <tbody>
            {remaining.map((entry) => (
              <tr key={`${entry.rank}-${entry.team?.id}`} className="border-b border-line">
                <td className="py-2.5 font-num text-muted">{entry.rank}</td>
                <td className="py-2.5 [overflow-wrap:anywhere]">
                  {entry.team && (
                    <ResultTeamLink team={entry.team} className="text-navy hover:underline">
                      <CountryFlag code={entry.team.countryCode} className="mr-1.5" />
                      {entry.team.name}
                    </ResultTeamLink>
                  )}
                </td>
                <td className="py-2.5 text-right font-num text-navy">{mainScore(entry)}</td>
                <td className="hidden py-2.5 text-right font-num text-muted sm:table-cell">
                  {score(entry[secondary])}
                </td>
                <td className="hidden py-2.5 text-right font-num text-muted sm:table-cell">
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
