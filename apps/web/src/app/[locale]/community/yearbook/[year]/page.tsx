import { websiteReader } from '@/i18n/website-reader';
import { SponsorBadge } from '@xmarching/community-ui';
import { Download } from 'lucide-react';
import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ShowLink } from '@/components/review/ShowLink';
import { PageHeader } from '@/components/ui/PageHeader';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getYearbook } from '@/lib/api';
import { oneOf, publicResultPath } from '@/lib/archive';
import { alternateLanguages, shareCard } from '@/lib/seo';
import type { Yearbook } from '@/lib/types';

type Props = { params: Promise<{ locale: AppLocale; year: string }> };
type Entry = Yearbook['events'][number];

/** 有页面的档案才链过去 */
const LINKABLE = /^\/(teams|events|shows|people|orgs)\//;

function parseYear(value: string): number | null {
  const year = Number(value);
  return Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, year: raw } = await params;
  const year = parseYear(raw);
  const book = year ? await getYearbook(locale, year) : null;
  if (!book || !year) return {};
  const t = await getTranslations({ locale, namespace: 'yearbook' });
  return {
    title: book.title || t('title', { year }),
    ...(await shareCard(locale, book.title || t('title', { year }), t('sub'))),
    alternates: { languages: alternateLanguages(`/community/yearbook/${year}`) },
  };
}

/**
 * 年鉴（09 §3.14）：这一年的赛事、节目、获奖和新乐团，数字都是真实计数；可以下载 PDF。
 * 个人的年度回顾不在这里，在学堂“我的”里，默认私密。
 */
export default async function YearbookPage({ params }: Props) {
  const { locale, year: raw } = await params;
  setRequestLocale(locale);
  const year = parseYear(raw);
  const book = year ? await getYearbook(locale, year) : null;
  if (!book || !year || book.status !== 'PUBLISHED') notFound();
  const [t, ts, award, format] = await Promise.all([
    getTranslations('yearbook'),
    getTranslations('sponsor'),
    getTranslations('review.award'),
    getFormatter(),
  ]);
  const teams = new Map(book.teams.map((team) => [team.id, team]));
  const events = new Map(book.events.map((event) => [event.id, event]));
  const shows = new Map(book.shows.map((show) => [show.id, show]));

  const sections: { key: 'events' | 'shows' | 'teams' | 'results'; items: Entry[] }[] = [
    { key: 'events', items: book.events },
    { key: 'shows', items: book.shows },
    { key: 'results', items: book.results },
    { key: 'teams', items: book.teams },
  ];

  return (
    <>
      <PageHeader
        title={book.title || t('title', { year })}
        en={websiteReader(await getTranslations({ locale })).text(
          'captions.yearbook.title',
          `Yearbook ${year}`,
          { year: String(year) },
        )}
        subtitle={t('sub')}
      />
      <div className="container-content py-10 [overflow-wrap:anywhere] md:py-14">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {book.publishedAt && (
            <p className="text-sm text-muted">
              {t('published', {
                date: format.dateTime(new Date(book.publishedAt), { dateStyle: 'long' }),
              })}
            </p>
          )}
          <a href={`/api/v1/yearbook/${year}/pdf?lang=${locale}`} className="btn btn-ghost">
            <Download className="size-4" aria-hidden="true" />
            {t('pdf')}
          </a>
        </div>
        {book.sponsor && (
          <SponsorBadge
            variant="bar"
            sponsor={book.sponsor}
            labelText={ts('label')}
            noteText={ts('note')}
            orgBaseHref={`/${locale.toLowerCase()}/orgs`}
            className="mt-5"
          />
        )}

        {book.metrics.length > 0 && (
          <dl className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {book.metrics.map((metric) => (
              <div key={metric.key} className="card px-5 py-4">
                <dt className="text-sm text-muted">{metric.label}</dt>
                <dd className="mt-1 font-num text-3xl font-semibold text-navy">
                  {format.number(metric.value)}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {sections
          .filter((section) => section.items.length > 0)
          .map((section) => (
            <section key={section.key} className="mt-12">
              <h2 className="font-serif text-xl font-bold text-navy">{t(section.key)}</h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {section.items.map((entry) => {
                  const result = section.key === 'results';
                  const event = result && entry.eventId ? events.get(entry.eventId) : undefined;
                  const show = result && entry.showId ? shows.get(entry.showId) : undefined;
                  const href = result
                    ? (publicResultPath(entry.href) ??
                      publicResultPath(`${entry.href}/results`) ??
                      entry.href)
                    : entry.href;
                  const meta = [
                    section.key === 'shows' && entry.teamId && teams.get(entry.teamId)?.title,
                    oneOf(
                      ['GOLD', 'SILVER', 'BRONZE', 'SPECIAL', 'EXCELLENCE'] as const,
                      entry.award,
                    )
                      ? award(entry.award)
                      : entry.award,
                    entry.place ? t('place', { place: entry.place }) : null,
                    entry.score != null ? t('score', { score: format.number(entry.score) }) : null,
                    entry.startAt
                      ? format.dateTime(new Date(entry.startAt), { dateStyle: 'medium' })
                      : null,
                  ].filter(Boolean);
                  const inner = (
                    <>
                      {event && <span className="block text-sm text-muted">{event.title}</span>}
                      <span className="block font-serif text-lg font-bold leading-snug text-ink">
                        {entry.title}
                      </span>
                      {meta.length > 0 && (
                        <span className="mt-1 block text-sm text-muted">{meta.join(' · ')}</span>
                      )}
                    </>
                  );
                  return (
                    <li
                      key={`${section.key}-${entry.id}`}
                      className="card transition-shadow hover:shadow-lift"
                    >
                      {LINKABLE.test(href) ? (
                        <Link href={href} className="block min-h-11 px-5 py-4">
                          {inner}
                        </Link>
                      ) : (
                        <div className="px-5 py-4">{inner}</div>
                      )}
                      {show &&
                        entry.teamId &&
                        show.teamId === entry.teamId &&
                        show.href === `/shows/${show.id}` && (
                          <div className="mx-5 border-t border-line">
                            <ShowLink show={{ id: show.id, title: show.title, cover: null }} />
                          </div>
                        )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        <p className="mt-12 text-sm text-faint">{t('more')}</p>
      </div>
    </>
  );
}
