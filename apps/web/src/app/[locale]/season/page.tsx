import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Reveal } from '@/components/brand/Reveal';
import { ComingSoon } from '@/components/ComingSoon';
import { RichContent } from '@/components/RichContent';
import { EventTicket } from '@/components/season/EventTicket';
import { ServiceContact } from '@/components/ServiceContact';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import type { AppLocale } from '@/i18n/routing';
import { getCurrentSeason, getSite } from '@/lib/api';
import { alternateLanguages } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale }> };

async function seasonYear(locale: AppLocale) {
  return (await getSite(locale)).currentSeason?.year ?? 2026;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'pages' });
  return {
    title: t('season', { year: await seasonYear(locale) }),
    description: t('seasonSub'),
    alternates: { languages: alternateLanguages('/season') },
  };
}

/**
 * 赛季页：全年赛事按季度排成票根，季度之间是码线（Q1–Q4 对应 10–40 码）；
 * 右侧是赛季须知和报名咨询；金额按所选币种显示参考价（思维导图 #3–#5，docs/04 §5.2）。
 */
export default async function SeasonPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tp, season] = await Promise.all([
    getTranslations('event'),
    getTranslations('pages'),
    getCurrentSeason(locale),
  ]);
  if (!season) {
    const year = await seasonYear(locale);
    return <ComingSoon title={tp('season', { year })} en={`Season ${year}`} />;
  }
  const quarters = season.quarters.filter((quarter) => quarter.events.length > 0);

  return (
    <>
      <PageHeader
        kicker={`SEASON ${season.year}`}
        title={season.name}
        en={`Season ${season.year}`}
        subtitle={tp('seasonSub')}
      />
      <div className="container-content grid gap-10 py-12 md:py-16 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12">
        <div>
          {quarters.length === 0 && <p className="py-10 text-muted">{t('empty')}</p>}
          {quarters.map((quarter) => (
            <Reveal key={quarter.quarter} as="section" className="mb-12 last:mb-0">
              <SectionTitle
                yard={quarter.quarter * 10}
                title={t('quarter', { quarter: quarter.quarter })}
                en={`Q${quarter.quarter}`}
              />
              <ul className="grid gap-5">
                {quarter.events.map((event) => (
                  <li key={event.id}>
                    <EventTicket event={event} />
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
