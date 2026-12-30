import { ResultTeamLink } from '@/components/review/ResultTeamLink';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { EmptyState } from '@/components/brand/EmptyState';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import { CountryFlag } from '@/components/brand/CountryFlag';
import { AwardBadge } from '@/components/review/AwardBadge';
import { ShowLink } from '@/components/review/ShowLink';
import { ResultsDiscussionPanel } from '@/components/season/EventExtras';
import type { AppLocale } from '@/i18n/routing';
import { getEventResults } from '@/lib/api';

type Props = { params: Promise<{ locale: AppLocale; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const [t, results] = await Promise.all([
    getTranslations({ locale, namespace: 'review' }),
    getEventResults(locale, slug),
  ]);
  return results ? { title: `${results.event.name} · ${t('resultsTitle')}` } : {};
}

const MEDALS = ['bg-[#d8b673]', 'bg-[#c9c9c9]', 'bg-[#c98d5b]'];

/** 赛事成绩：按组别列出名次、队伍、总分和各分项（官方成绩） */
export default async function EventResultsPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, format, results] = await Promise.all([
    getTranslations('review'),
    getFormatter(),
    getEventResults(locale, slug),
  ]);
  if (!results) notFound();
  const score = (value: number) => format.number(value, { maximumFractionDigits: 3 });

  return (
    <>
      <PageHeader
        kicker={format.dateTime(new Date(results.event.startAt), { dateStyle: 'medium' })}
        title={results.event.name}
        captionSlot="events_slug_results.results"
        en="Results"
        subtitle={t('resultsTitle')}
      />
      <div className="container-content py-10 [overflow-wrap:anywhere] md:py-14">
        <Link
          href={`/events/${results.event.slug}`}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-navy hover:text-accent"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {t('backToEvent')}
        </Link>
        {results.corrections?.length > 0 && (
          <section className="mt-6 rounded-lg border border-line bg-surface p-4 text-sm text-navy">
            <h2 className="font-semibold">{t('correctionHistory')}</h2>
            <ol className="mt-2 space-y-2">
              {results.corrections.map(({ publishedAt, reason }, index) => (
                <li key={publishedAt + index} className="break-words">
                  <time dateTime={publishedAt} className="mr-3 text-xs text-muted">
                    {format.dateTime(new Date(publishedAt), {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </time>
                  {reason}
                </li>
              ))}
            </ol>
          </section>
        )}
        {results.divisions.length > 1 && (
          <nav
            aria-label={t('resultsTitle')}
            className="mt-5 flex flex-wrap gap-x-5 gap-y-1 border-y border-line text-sm font-semibold text-navy"
          >
            {results.divisions.map((division, index) => (
              <a
                href={`#division-${index + 1}`}
                key={division.code ?? index}
                className="inline-flex min-h-11 items-center gap-2 hover:underline"
              >
                {division.name}
                <span className="font-num text-muted">{division.entries.length}</span>
              </a>
            ))}
          </nav>
        )}
        {results.divisions.length === 0 ? (
          <div className="mt-8">
            <EmptyState text={t('resultsEmpty')} />
          </div>
        ) : (
          results.divisions.map((division, index) => (
            <section
              id={`division-${index + 1}`}
              key={division.code ?? `division-${index}`}
              className="mt-9 scroll-mt-24"
            >
              <SectionTitle
                title={division.name}
                captionSlot="events_slug_results.division"
                en="Division"
              />
              <table className="w-full table-fixed text-sm">
                <caption className="sr-only">
                  {results.event.name} · {division.name}
                </caption>
                <thead>
                  <tr className="border-b border-navy/30 text-left text-xs text-muted">
                    <th className="w-11 py-2 pr-2 font-normal sm:w-20">{t('place')}</th>
                    <th className="py-2 font-normal">{t('team')}</th>
                    <th className="w-20 py-2 text-right font-normal sm:w-28">{t('totalScore')}</th>
                  </tr>
                </thead>
                <tbody>
                  {!division.entries.length && (
                    <tr>
                      <td colSpan={3} className="py-5 text-muted">
                        {t('resultsEmpty')}
                      </td>
                    </tr>
                  )}
                  {division.entries.map((entry, index) => (
                    <tr key={entry.team.id ?? index} className="border-b border-line">
                      <td className="py-3 align-top">
                        <span
                          className={`grid min-h-11 w-9 place-items-center font-num text-base ${
                            MEDALS[entry.place - 1] ?? 'bg-surface'
                          } text-navy-deep`}
                        >
                          {entry.place}
                        </span>
                      </td>
                      <td className="py-3 align-top">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <ResultTeamLink
                            team={entry.team}
                            className="inline-flex min-h-11 max-w-full items-center gap-2 font-serif font-bold text-navy hover:underline"
                          >
                            <CountryFlag code={entry.team.countryCode} />
                            {entry.team.name}
                          </ResultTeamLink>
                          <AwardBadge award={entry.award} label={entry.awardLabel} />
                        </span>
                        {entry.team.publicProfile !== false && entry.show && (
                          <ShowLink show={entry.show} />
                        )}
                        {entry.captions.length > 0 && (
                          <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                            {entry.captions.map((caption) => (
                              <span key={caption.code}>
                                {caption.name}{' '}
                                <span className="font-num">{score(caption.score)}</span>
                              </span>
                            ))}
                          </span>
                        )}
                      </td>
                      <td className="py-3 text-right align-top font-num text-lg leading-[2.75rem] tabular-nums text-brass-dark sm:text-xl sm:leading-[2.75rem]">
                        {score(entry.totalScore)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))
        )}
        <ResultsDiscussionPanel eventId={results.event.id} locale={locale} />
      </div>
    </>
  );
}
