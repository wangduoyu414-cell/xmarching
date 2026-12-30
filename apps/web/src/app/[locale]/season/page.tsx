import { websiteReader } from '@/i18n/website-reader';
import { PageSkeleton } from '@/components/brand/PageSkeleton';
import { clsx } from 'clsx';
import { Download } from 'lucide-react';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { flagTone } from '@/components/brand/FlagTag';
import { Reveal } from '@/components/brand/Reveal';
import { ComingSoon } from '@/components/ComingSoon';
import { ArticleTile } from '@/components/learning/ArticleTile';
import { RichContent } from '@/components/RichContent';
import { EventTicket, isAllianceEvent } from '@/components/season/EventTicket';
import { ServiceContact } from '@/components/ServiceContact';
import { SeasonPoster } from '@/components/season/SeasonPoster';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionRetry } from '@/components/ui/SectionRetry';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import { calendarQuarters } from '@/lib/event-dates';
import { fileSize } from '@/lib/file-size';
import type { AppLocale } from '@/i18n/routing';
import {
  getArticles,
  getCurrentSeason,
  getSeason,
  getSeasonInquirySummary,
  getSite,
} from '@/lib/api';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Scope = 'all' | 'alliance' | 'global';
type Query = { year?: string; scope?: string };
type Props = { params: Promise<{ locale: AppLocale }>; searchParams: Promise<Query> };

/** 地址里的年份：四位数才算，否则看当前赛季 */
function requestedYear(query: Query): number | undefined {
  const year = Number(query.year);
  return Number.isInteger(year) && year >= 1900 && year <= 2999 ? year : undefined;
}

function scopeOf(query: Query): Scope {
  return query.scope === 'alliance' || query.scope === 'global' ? query.scope : 'all';
}

function seasonHref(year: number | undefined, scope: Scope) {
  const query: Record<string, string> = {};
  if (year) query.year = String(year);
  if (scope !== 'all') query.scope = scope;
  return { pathname: '/season' as const, query };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'pages' });
  const year =
    requestedYear(await searchParams) ?? (await getSite(locale)).currentSeason?.year ?? 2026;
  return {
    title: t('season', { year }),
    ...(await shareCard(locale, t('season', { year }), t('seasonSub'))),
    description: t('seasonSub'),
    alternates: { languages: alternateLanguages('/season') },
  };
}

/**
 * 赛季页：全年赛事按季度排成票根，可以只看联盟参与的赛事或全球收录的赛事，也可以切到往届；
 * 筹备中的赛季先发章程和规划；右侧是章程文件、赛季须知和报名咨询；最后是本届报道
 * （需求 R03–R05）。
 */
export default function SeasonPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PageContent {...props} />
    </Suspense>
  );
}

async function PageContent({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const year = requestedYear(query);
  const scope = scopeOf(query);
  const [t, tp, home, site, season] = await Promise.all([
    getTranslations('event'),
    getTranslations('pages'),
    getTranslations('home'),
    getSite(locale),
    year ? getSeason(locale, year) : getCurrentSeason(locale),
  ]);
  if (!season) {
    if (year) notFound();
    const current = site.currentSeason?.year ?? 2026;
    return (
      <ComingSoon
        title={tp('season', { year: current })}
        en={websiteReader(await getTranslations({ locale })).text(
          'captions.season.title',
          `Season ${current}`,
          { year: String(current) },
        )}
      />
    );
  }
  // 往届切换时保留年份；当前赛季不带年份，地址和导航一致
  const linkYear = season.isCurrent ? undefined : season.year;
  const events = season.quarters.flatMap((quarter) => quarter.events);
  const alliance = events.filter(isAllianceEvent);
  const global = events.filter((event) => !isAllianceEvent(event));
  const shown = scope === 'alliance' ? alliance : scope === 'global' ? global : events;
  const quarters = calendarQuarters(shown);
  const news = getArticles(locale, {
    season: season.year,
    channel: 'NEWS',
    page: 1,
    pageSize: 3,
  }).catch(() => null);
  const inquirySummary = getSeasonInquirySummary(locale, season.year).catch(() => undefined);
  const ti = await getTranslations('inquirySummary');
  const seasons = [...season.seasons].sort((a, b) => b.year - a.year);
  const filters: { scope: Scope; label: string; count: number }[] = [
    { scope: 'all', label: t('filterAll'), count: events.length },
    { scope: 'alliance', label: t('filterAlliance'), count: alliance.length },
    { scope: 'global', label: t('filterGlobal'), count: global.length },
  ];

  return (
    <>
      {season.year === 2026 ? (
        <header className="season-mast">
          <div className="container-content grid items-center gap-4 py-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-10 md:py-12">
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <p className="edition-kicker font-num font-semibold tracking-[0.25em]">
                <span aria-hidden="true" className="march-flags" />
                SEASON {season.year}
              </p>
              <h1 className="mt-2 font-serif text-[clamp(1.75rem,8.2vw,2rem)] font-bold leading-tight md:mt-3 md:text-5xl">
                {season.name.split(/^(\d{4}\s+)/u).map((part, index) => (
                  <span
                    key={index}
                    className={index === 2 ? 'inline-block max-w-full text-balance' : undefined}
                  >
                    {part}
                  </span>
                ))}
              </h1>
              <p className="edition-deck mt-2.5 max-w-prose md:mt-5">{tp('seasonSub')}</p>
            </div>
            <SeasonPoster />
          </div>
          <div aria-hidden="true" className="yard-ruler-light h-2.5" />
        </header>
      ) : (
        <PageHeader
          tone="navy"
          kicker={`SEASON ${season.year}`}
          title={season.name}
          en={websiteReader(await getTranslations({ locale })).text(
            'captions.season.title',
            `Season ${season.year}`,
            { year: String(season.year) },
          )}
          subtitle={tp('seasonSub')}
        />
      )}
      {seasons.length > 1 && (
        <div className="border-b border-line bg-card">
          <nav
            aria-label={t('seasonSwitch')}
            className="container-content flex flex-wrap items-center gap-x-4 gap-y-2 py-3"
          >
            <span className="text-sm text-faint">{t('seasonSwitch')}</span>
            <ul className="flex flex-wrap gap-1.5">
              {seasons.map((item) => {
                const active = item.year === season.year;
                return (
                  <li key={item.year}>
                    <Link
                      href={seasonHref(item.isCurrent ? undefined : item.year, 'all')}
                      aria-current={active ? 'page' : undefined}
                      className={clsx(
                        'inline-flex min-h-11 items-center gap-1.5 rounded-btn px-3 text-sm',
                        active
                          ? 'bg-navy font-semibold text-white'
                          : 'text-navy ring-1 ring-line hover:ring-navy',
                      )}
                    >
                      <span className="font-num">{item.year}</span>
                      {item.isCurrent && (
                        <span className={active ? 'text-white/75' : 'text-faint'}>
                          {t('currentSeason')}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      )}
      <div className="container-content grid grid-cols-1 gap-8 py-5 [overflow-wrap:anywhere] md:py-9 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12">
        <div className="min-w-0">
          {season.planning && (
            <section className="card mb-8 p-5">
              <p className="flex items-center gap-2 font-semibold text-navy">
                <span aria-hidden="true" className="size-2 rounded-full bg-teng" />
                {t('planningTitle', { year: season.year })}
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{t('planningNote')}</p>
            </section>
          )}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4 md:mb-8">
            {(alliance.length > 0 && global.length > 0) || scope !== 'all' ? (
              <nav aria-label={t('filterLabel')} className="flex flex-wrap gap-2">
                {filters.map((item) => (
                  <Link
                    key={item.scope}
                    href={seasonHref(linkYear, item.scope)}
                    aria-current={item.scope === scope ? 'page' : undefined}
                    className={clsx('flag-tag min-h-11', flagTone(item.scope === scope))}
                  >
                    {item.label}
                    <span className="font-num opacity-70">{item.count}</span>
                  </Link>
                ))}
              </nav>
            ) : (
              <span />
            )}
            <Link
              href={{ pathname: '/review', query: { year: season.year } }}
              className="link-yard"
            >
              {home('reviewTitle')} →
            </Link>
          </div>
          {(quarters.length > 1 ||
            season.documents.length > 0 ||
            season.registrationContacts.length > 0) && (
            <nav
              aria-label={t('schedule')}
              className="mb-7 flex flex-wrap items-center gap-x-5 gap-y-1 border-y border-line text-sm font-semibold text-navy"
            >
              {quarters.length > 1 &&
                quarters.map((quarter) => (
                  <a
                    key={quarter.year + '-' + quarter.quarter}
                    href={`#quarter-${quarter.year}-${quarter.quarter}`}
                    className="inline-flex min-h-11 items-center gap-1.5 hover:underline"
                  >
                    {quarter.year !== String(season.year) && quarter.year + ' · '}
                    {t('quarter', { quarter: quarter.quarter })}
                    <span className="font-num text-muted">{quarter.events.length}</span>
                  </a>
                ))}
              {season.documents.length > 0 && (
                <a
                  href="#season-documents"
                  className="inline-flex min-h-11 items-center hover:underline"
                >
                  {t('seasonDocuments')}
                </a>
              )}
              {season.registrationContacts.length > 0 && (
                <a
                  href="#season-contacts"
                  className="inline-flex min-h-11 items-center hover:underline"
                >
                  {t('contactsTitle')}
                </a>
              )}
            </nav>
          )}
          {quarters.length === 0 && (
            <div className="flex flex-wrap items-center gap-4 bg-surface p-5 text-muted">
              {events.length > 0
                ? t('filterEmpty')
                : season.planning
                  ? t('planningEmpty')
                  : t('empty')}
              <Link
                className="btn btn-ghost"
                href={
                  events.length
                    ? seasonHref(linkYear, 'all')
                    : { pathname: '/review', query: { year: season.year } }
                }
              >
                {events.length ? t('filterAll') : home('reviewTitle')}
              </Link>
            </div>
          )}
          {quarters.map((quarter) => (
            <Reveal
              key={quarter.year + '-' + quarter.quarter}
              id={`quarter-${quarter.year}-${quarter.quarter}`}
              as="section"
              className="mb-10 scroll-mt-24 last:mb-0"
            >
              <SectionTitle
                title={quarter.year + ' · ' + t('quarter', { quarter: quarter.quarter })}
                en=""
              />
              <ul className="grid gap-5">
                {quarter.events.map((event) => (
                  <li key={event.id}>
                    <EventTicket
                      event={event}
                      registrationEnabled={site.features.eventOnlineRegistration}
                    />
                  </li>
                ))}
              </ul>
            </Reveal>
          ))}
          {season.scheduleNote && (
            <p className="mt-8 border-l-2 border-navy pl-4 text-lg font-semibold text-navy">
              {season.scheduleNote}
            </p>
          )}
          {site.features.exchangeRates && <p className="mt-6 text-xs text-muted">{t('fxNote')}</p>}
          <Suspense fallback={null}>
            {news.then((latest) =>
              latest === null ? (
                <SectionRetry label={t('seasonNews')} />
              ) : (
                latest.items.length > 0 && (
                  <section className="mt-14">
                    <SectionTitle
                      title={t('seasonNews')}
                      captionSlot="season.season_news"
                      en="Season news"
                    />
                    <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                      {latest.items.map((article) => (
                        <li key={article.id}>
                          <ArticleTile article={article} />
                        </li>
                      ))}
                    </ul>
                  </section>
                )
              ),
            )}
          </Suspense>
        </div>
        <aside className="min-w-0 space-y-6 lg:self-start">
          {season.documents.length > 0 && (
            <section id="season-documents" className="card scroll-mt-24 p-5">
              <h2 className="mb-3 font-serif text-lg font-bold text-navy">
                {t('seasonDocuments')}
              </h2>
              <ul className="divide-y divide-line">
                {season.documents.map((doc) => (
                  <li key={doc.id}>
                    <a
                      href={doc.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-start gap-3 py-2.5 text-sm hover:text-navy"
                    >
                      <Download className="mt-0.5 size-4 shrink-0 text-navy" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block font-semibold text-navy">
                          {doc.title || doc.name}
                        </span>
                        <span className="block text-xs text-muted">
                          {doc.name} · {fileSize(doc.size)}
                        </span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {season.notice && (
            <section className="card p-5">
              <h2 className="mb-3 font-serif text-lg font-bold text-navy">{t('noticeTitle')}</h2>
              <RichContent html={season.notice} className="text-sm" />
            </section>
          )}
          <Suspense fallback={null}>
            {inquirySummary.then((summary) =>
              summary === undefined ? (
                <SectionRetry label={ti('viewSummary')} />
              ) : (
                summary?.published && (
                  <section className="card p-5">
                    <h2 className="font-serif text-lg font-bold text-navy">{ti('viewSummary')}</h2>
                    <p className="mt-1.5 text-sm text-muted">{ti('sub')}</p>
                    <Link
                      href={`/seasons/${season.year}/inquiry-summary`}
                      className="link-yard mt-3 inline-block text-sm font-semibold"
                    >
                      {ti('viewSummary')} →
                    </Link>
                  </section>
                )
              ),
            )}
          </Suspense>
          {season.registrationContacts.length > 0 && (
            <section id="season-contacts" className="card scroll-mt-24 p-5">
              <h2 className="mb-4 font-serif text-lg font-bold text-navy">{t('contactsTitle')}</h2>
              <div className="space-y-6">
                {season.registrationContacts.map((item) => (
                  <div key={item.id}>
                    <ServiceContact item={item} />
                  </div>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
