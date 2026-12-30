import { ContentSocial } from '@/components/social/SocialHub';
import { AskLink } from '@/components/account/AskLink';
import { DisclosureBlock } from '@/components/archive/DisclosureBlock';
import { EditorialLinks } from '@/components/content/EditorialLinks';
import { SceneCsButton } from '@/components/SceneCsButton';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { EventContentPack, EventLive } from '@/components/season/EventExtras';
import { SectionRetry } from '@/components/ui/SectionRetry';
import { EventView } from '@/components/season/EventView';
import type { AppLocale } from '@/i18n/routing';
import { getDisclosures, getEvent, getEventResults, getSite } from '@/lib/api';
import { alternateLanguages, detailMetadata } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const event = await getEvent(locale, slug);
  if (!event) return {};
  // 只声明真正有译文的语言版本
  const languages = Object.fromEntries(
    Object.entries(alternateLanguages(`/events/${slug}`)).filter(([code]) =>
      event.availableLocales.includes(code),
    ),
  );
  const title = event.seo.title || event.name;
  return {
    ...(await detailMetadata(
      locale,
      title,
      event.seo.description,
      event.summary,
      event.cover?.url,
    )),
    alternates: { languages },
    robots: event.isFallback ? { index: false } : undefined,
  };
}

/** 赛事详情（思维导图 #3–#5；在线报名入口按赛事的报名方式显示） */
export default async function EventPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [event, site] = await Promise.all([getEvent(locale, slug), getSite(locale)]);
  if (!event) notFound();
  const sceneCs = event.customerServices;
  const [results, disclosures, t] = await Promise.all([
    event.phase === 'ENDED'
      ? getEventResults(locale, slug).catch(() => undefined)
      : Promise.resolve(null),
    getDisclosures(locale, 'EVENT', event.id),
    getTranslations('review'),
  ]);
  return (
    <>
      <EventView
        event={event}
        hasResults={results?.divisions.some((d) => d.entries.length > 0)}
        online={site.features.eventOnlineRegistration}
        broadcast={
          <Suspense fallback={null}>
            <EventLive eventId={event.id} locale={locale} />
          </Suspense>
        }
      />
      {results === undefined && (
        <div className="container-content">
          <SectionRetry label={t('resultsTitle')} />
        </div>
      )}
      {event.phase === 'ENDED' && (
        <Suspense fallback={null}>
          <EventContentPack event={event} locale={locale} />
        </Suspense>
      )}
      {(disclosures.length > 0 || sceneCs.some((c) => Boolean(c.contactUrl))) && (
        <div className="container-content mt-10 space-y-5">
          <SceneCsButton items={sceneCs} />
          <DisclosureBlock disclosures={disclosures} />
        </div>
      )}
      <div className="container-content mt-8">
        <AskLink type="EVENT" id={event.id} name={event.name} />
      </div>
      <ContentSocial accounts={site.social} />
      <EditorialLinks type="EVENT" id={event.id} locale={locale} />
    </>
  );
}
