import { ResultTeamLink } from './ResultTeamLink';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { SeasonWinners } from '@/lib/types';
import { CountryFlag } from '../brand/CountryFlag';
import { AwardBadge } from './AwardBadge';

/**
 * 本届获奖：按赛事、组别列出获奖队伍，名称前是所属国家或地区的旗帜。
 * 往期回顾和赛后的赛季页都用它；只列出已公布的成绩。
 */
export function WinnersBoard({
  winners,
  tone = 'light',
}: {
  winners: SeasonWinners;
  tone?: 'light' | 'dark';
}) {
  const t = useTranslations('review');
  const format = useFormatter();
  if (!winners.events.length) return null;
  const dark = tone === 'dark';
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      {winners.events.map((view) => (
        <article key={view.event.id} className={dark ? 'border border-white/15 p-5' : 'card p-5'}>
          <p
            className={
              dark ? 'text-xs tracking-widest text-white/60' : 'text-xs tracking-widest text-muted'
            }
          >
            {format.dateTime(new Date(view.event.startAt), { year: 'numeric', month: 'long' })}
          </p>
          <h3
            className={
              dark
                ? 'mt-1 font-serif text-xl font-bold text-white'
                : 'mt-1 font-serif text-xl font-bold text-navy'
            }
          >
            <Link href={`/events/${view.event.slug}/results`} className="hover:underline">
              {view.event.name}
            </Link>
          </h3>
          {view.divisions.map((division, index) => (
            <section key={division.code ?? `d-${index}`} className="mt-4">
              {view.divisions.length > 1 && (
                <h4
                  className={
                    dark ? 'mb-2 text-sm text-brass-light' : 'mb-2 text-sm font-semibold text-muted'
                  }
                >
                  {division.name}
                </h4>
              )}
              <ol className="space-y-2">
                {division.entries.map((entry) => (
                  <li key={entry.team.id} className="flex items-center gap-3">
                    <AwardBadge
                      award={entry.award ?? (entry.place <= 3 ? undefined : null)}
                      label={
                        entry.awardLabel ||
                        (entry.award ? null : t('placeLabel', { place: entry.place }))
                      }
                      className="w-20 justify-center"
                    />
                    <ResultTeamLink
                      team={entry.team}
                      className={
                        dark
                          ? 'flex min-w-0 items-center gap-2 text-white hover:underline'
                          : 'flex min-w-0 items-center gap-2 font-medium text-navy hover:underline'
                      }
                    >
                      <CountryFlag code={entry.team.countryCode} />
                      <span className="truncate">{entry.team.name}</span>
                    </ResultTeamLink>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </article>
      ))}
    </div>
  );
}
