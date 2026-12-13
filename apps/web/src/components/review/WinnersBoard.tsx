import { ResultTeamLink } from './ResultTeamLink';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { SeasonWinners } from '@/lib/types';
import { CountryFlag } from '../brand/CountryFlag';
import { ResultSummary } from './ArchiveResult';
import { ShowLink } from './ShowLink';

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
  const t = useTranslations('event');
  const archive = useTranslations('archive');
  const format = useFormatter();
  if (!winners.events.length) return null;
  const dark = tone === 'dark';
  return (
    <div className="grid items-start gap-8 [overflow-wrap:anywhere] lg:grid-cols-2">
      {winners.events.map((view) => (
        <article key={view.event.id} className={dark ? 'border border-white/15 p-5' : 'card p-5'}>
          <p className={dark ? 'text-sm text-white/80' : 'text-sm text-muted'}>
            {archive('seasonYear', { year: winners.year })} ·{' '}
            <time dateTime={view.event.startAt}>
              {format.dateTime(new Date(view.event.startAt), { dateStyle: 'medium' })}
            </time>
          </p>
          <h3
            className={
              dark
                ? 'mt-1 font-serif text-xl font-bold text-white'
                : 'mt-1 font-serif text-xl font-bold text-navy'
            }
          >
            <Link
              href={`/events/${view.event.slug}`}
              className="inline-flex min-h-11 items-center hover:underline"
            >
              {view.event.name}
            </Link>
          </h3>
          {view.divisions.map((division, index) => (
            <section key={division.code ?? `d-${index}`} className="mt-4">
              {division.name && (
                <h4
                  className={
                    dark ? 'mb-2 text-sm text-brass-light' : 'mb-2 text-sm font-semibold text-muted'
                  }
                >
                  {division.name}
                </h4>
              )}
              <ol className={dark ? 'divide-y divide-white/20' : 'divide-y divide-line'}>
                {division.entries.map((entry, index) => (
                  <li
                    key={entry.team.id ?? index}
                    className={dark ? 'py-3 text-white' : 'py-3 text-navy'}
                  >
                    <ResultSummary result={entry} />
                    <ResultTeamLink
                      team={entry.team}
                      className="flex min-h-11 w-fit max-w-full items-center gap-2 font-semibold hover:underline"
                    >
                      <CountryFlag code={entry.team.countryCode} />
                      {entry.team.name}
                    </ResultTeamLink>
                    {entry.team.publicProfile !== false && entry.show && (
                      <ShowLink show={entry.show} dark={dark} />
                    )}
                  </li>
                ))}
              </ol>
            </section>
          ))}
          <Link
            href={`/events/${view.event.slug}/results`}
            className={
              dark
                ? 'inline-flex min-h-11 items-center text-sm text-white underline'
                : 'link-yard min-h-11'
            }
          >
            {t('viewResults')}
            <span className="sr-only"> · {view.event.name}</span>
          </Link>
        </article>
      ))}
    </div>
  );
}
