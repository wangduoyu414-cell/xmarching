import { PageSkeleton } from '@/components/brand/PageSkeleton';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Reveal } from '@/components/brand/Reveal';
import { ComingSoon } from '@/components/ComingSoon';
import { RichContent } from '@/components/RichContent';
import { EventTicket } from '@/components/season/EventTicket';
import { ServiceContact } from '@/components/ServiceContact';
import { SeasonPoster } from '@/components/season/SeasonPoster';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import { calendarQuarters } from '@/lib/event-dates';
import type { AppLocale } from '@/i18n/routing';
import { getCurrentSeason, getSite } from '@/lib/api';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale }> };

async function seasonYear(locale: AppLocale) {
  return (await getSite(locale)).currentSeason?.year ?? 2026;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'pages' });
  return {
    title: t('season', { year: await seasonYear(locale) }),
    ...shareCard(t('season', { year: await seasonYear(locale) }), t('seasonSub')),
    description: t('seasonSub'),
    alternates: { languages: alternateLanguages('/season') },
  };
}

/**
 * 赛季页：全年赛事按季度排成票根，季度之间是码线（Q1–Q4 对应 10–40 码）；
 * 右侧是赛季须知和报名咨询；金额按所选币种显示参考价（思维导图 #3–#5，docs/04 §5.2）。
 */
export default function SeasonPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PageContent {...props} />
    </Suspense>
  );
}

async function PageContent({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tp, season, home, site] = await Promise.all([
    getTranslations('event'),
    getTranslations('pages'),
    getCurrentSeason(locale),
    getTranslations('home'),
    getSite(locale),
  ]);
  if (!season) {
    const year = await seasonYear(locale);
    return <ComingSoon title={tp('season', { year })} en={`Season ${year}`} />;
  }
  const quarters = calendarQuarters(season.quarters.flatMap((quarter) => quarter.events));

  return (
    <>
      {season.year === 2026 ? (
        <header className="season-turf bg-navy-deep text-white">
          <div className="container-content grid items-center gap-6 py-8 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-10 md:py-12">
            <div>
              <p className="font-num tracking-[0.25em] text-brass-light">SEASON {season.year}</p>
              <h1 className="mt-3 font-serif text-4xl font-bold md:text-5xl">{season.name}</h1>
              <p className="mt-5 max-w-prose text-white/85">{tp('seasonSub')}</p>
            </div>
            <SeasonPoster />
          </div>
          <div className="flag-silk-strip" aria-hidden="true" />
        </header>
      ) : (
        <PageHeader
          kicker={`SEASON ${season.year}`}
          title={season.name}
          en={`Season ${season.year}`}
          subtitle={tp('seasonSub')}
        />
      )}
      <div className="container-content grid gap-10 py-12 md:py-16 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12">
        <div>
          <Link
            href={{ pathname: '/review', query: { year: season.year } }}
            className="btn btn-ghost mb-8"
          >
            {home('reviewTitle')} →
          </Link>
          {quarters.length === 0 && <p className="py-10 text-muted">{t('empty')}</p>}
          {quarters.map((quarter) => (
            <Reveal key={quarter.year + quarter.quarter} as="section" className="mb-12 last:mb-0">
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
            <p className="mt-8 border-l-2 border-brass pl-4 font-hand text-xl text-brass-dark">
              {season.scheduleNote}
            </p>
          )}
          <p className="mt-6 text-xs text-muted">{t('fxNote')}</p>
        </div>
        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          {season.notice && (
            <section className="border border-line bg-card p-5">
              <h2 className="mb-3 font-serif text-lg font-bold text-navy">{t('noticeTitle')}</h2>
              <RichContent html={season.notice} className="text-sm" />
            </section>
          )}
          {season.registrationContacts.length > 0 && (
            <section className="border border-line bg-card p-5">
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
