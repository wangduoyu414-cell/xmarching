import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SectionRetry } from '@/components/ui/SectionRetry';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { ArchiveActions } from '@/components/archive/ArchiveActions';
import { Fact } from '@/components/archive/ArchiveBits';
import { ShowCredits } from '@/components/archive/ShowCredits';
import { Reveal } from '@/components/brand/Reveal';
import { ArchiveResult } from '@/components/review/ArchiveResult';
import { ResultTeamLink } from '@/components/review/ResultTeamLink';
import { WorkTile } from '@/components/review/WorkTile';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getResultsDiscussion, getShow } from '@/lib/api';
import { oneOf } from '@/lib/archive';
import { alternateLanguages, shareCard } from '@/lib/seo';
import type { ShowPublic } from '@/lib/types';

type Props = { params: Promise<{ locale: AppLocale; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, id } = await params;
  const show = await getShow(locale, id);
  if (!show) return {};
  const title = `${show.title} · ${show.team.name}`;
  return {
    title,
    ...(await shareCard(locale, title, show.description || undefined, show.cover?.url)),
    alternates: { languages: alternateLanguages(`/shows/${id}`) },
  };
}

/**
 * 节目页（09 §3.7）：节目是图谱的“原子”。同一个节目，学员看表演，老师看编排，工厂看用了谁家的器材，
 * 编导看署名，学校看成绩。这一版先有视频、演职员表、成绩、曲目；点评层、用到的装备、同款训练课随对应模块接入。
 */
export default async function ShowPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const [t, show] = await Promise.all([getTranslations('archive'), getShow(locale, id)]);
  if (!show) notFound();
  const cover = show.cover ?? show.works.find((work) => work.cover)?.cover;

  return (
    <>
      <PageHeader
        title={show.title}
        en=""
        kicker={
          <span className="flex flex-wrap items-center gap-x-4 tracking-normal [overflow-wrap:anywhere]">
            <ResultTeamLink
              team={show.team}
              className="inline-flex min-h-11 items-center hover:underline"
            >
              {show.team.name}
            </ResultTeamLink>
            <Link
              href={{ pathname: '/review', query: { year: show.season.year } }}
              className="inline-flex min-h-11 items-center hover:underline"
            >
              {t('seasonYear', { year: show.season.year })}
            </Link>
          </span>
        }
      />
      <div className="container-content grid gap-10 py-12 [overflow-wrap:anywhere] md:py-16 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className="min-w-0 space-y-4 lg:sticky lg:top-24 lg:self-start">
          {cover && (
            <figure className="card overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element -- 只用本节目或其公开录像的原图 */}
              <img
                src={cover.url}
                alt={cover.alt || show.title}
                width={cover.width ?? undefined}
                height={cover.height ?? undefined}
                className="max-h-72 w-full bg-surface object-contain lg:max-h-96"
              />
              <figcaption className="border-l-4 border-teng px-3 py-2 text-sm text-muted">
                {t('seasonYear', { year: show.season.year })} · {show.team.name}
              </figcaption>
            </figure>
          )}
          <ArchiveActions targetType="SHOW" targetId={show.id} title={show.title} />
          <dl className="space-y-2 text-sm">
            <Fact label={t('season')}>
              <Link
                href={{ pathname: '/season', query: { year: show.season.year } }}
                className="inline-flex min-h-11 items-center underline underline-offset-4"
              >
                {show.season.name || show.season.year}
              </Link>
            </Fact>
            {show.theme && <Fact label={t('theme')}>{show.theme}</Fact>}
          </dl>
          {show.bpm ? (
            <p className="font-num text-sm text-muted">{t('tempo', { bpm: show.bpm })}</p>
          ) : null}
          <nav
            aria-label={t('show')}
            className="flex flex-wrap gap-x-4 text-sm font-semibold text-navy"
          >
            {show.works.length > 0 && (
              <a href="#videos" className="inline-flex min-h-11 items-center hover:underline">
                {t('videos')}
              </a>
            )}
            <a href="#credits" className="inline-flex min-h-11 items-center hover:underline">
              {t('credits')}
            </a>
            {show.results.length > 0 && (
              <a href="#results" className="inline-flex min-h-11 items-center hover:underline">
                {t('results')}
              </a>
            )}
            {show.music.length > 0 && (
              <a href="#music" className="inline-flex min-h-11 items-center hover:underline">
                {t('music')}
              </a>
            )}
          </nav>
        </aside>
        <div className="min-w-0 space-y-14">
          {show.description && (
            <p className="whitespace-pre-line leading-relaxed text-ink">{show.description}</p>
          )}

          {show.works.length > 0 ? (
            <section id="videos" className="scroll-mt-24">
              <SectionTitle title={t('videos')} captionSlot="shows_id.videos" en="Videos" />
              <ul className="grid gap-x-6 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
                {show.works.map((work) => (
                  <li key={work.id}>
                    <WorkTile work={work} linkTo="event" />
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <p className="text-sm text-muted">{t('noPublicVideo')}</p>
          )}

          <Reveal as="section" id="credits" className="scroll-mt-24">
            <SectionTitle title={t('credits')} captionSlot="shows_id.credits" en="Credits" />
            <ShowCredits show={show} />
          </Reveal>

          {show.results.length > 0 && (
            <Reveal as="section" id="results" className="scroll-mt-24">
              <SectionTitle title={t('results')} captionSlot="shows_id.results" en="Results" />
              <ol className="divide-y divide-line border-y border-line">
                {show.results.map((result) => (
                  <ArchiveResult key={result.id} result={result} />
                ))}
              </ol>
              <Suspense fallback={null}>
                <ShowDiscussions results={show.results} locale={locale} />
              </Suspense>
            </Reveal>
          )}

          {show.music.length > 0 && (
            <Reveal as="section" id="music" className="scroll-mt-24">
              <SectionTitle title={t('music')} captionSlot="shows_id.music" en="Music" />
              <ul className="space-y-4">
                {show.music.map((item) => (
                  <li key={item.id} className="card px-5 py-4">
                    <p className="font-serif text-lg font-bold text-ink">{item.music.title}</p>
                    <p className="mt-1 text-sm text-muted">
                      {[
                        item.music.composer && t('composer', { name: item.music.composer }),
                        (item.arrangedByText || item.music.arranger) &&
                          t('arranger', { name: item.arrangedByText || item.music.arranger! }),
                        t(`rights.${item.music.rightsStatus}`),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {(item.licenseNote || item.music.note) && (
                      <p className="mt-1 text-sm text-faint">
                        {item.licenseNote || item.music.note}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </Reveal>
          )}
        </div>
      </div>
    </>
  );
}

/** Discussion rules may be fetched separately for several events. Keep the archive readable meanwhile. */
async function ShowDiscussions({
  results,
  locale,
}: {
  results: ShowPublic['results'];
  locale: AppLocale;
}) {
  const [t, te, format] = await Promise.all([
    getTranslations('archive'),
    getTranslations('eventExtras'),
    getFormatter(),
  ]);
  const uniqueEventIds = [...new Set(results.map((r) => r.event.id))];
  const discussions = await Promise.all(
    uniqueEventIds.map(async (eventId) => ({
      eventId,
      event: results.find((r) => r.event.id === eventId)!.event,
      discussion: await getResultsDiscussion(locale, eventId).catch(() => undefined),
    })),
  );
  const activeDiscussions = discussions.filter(
    (item) =>
      item.discussion &&
      (item.discussion.cooldownActive ||
        item.discussion.inquiryEnabled ||
        item.discussion.resultsPublishedAt),
  );
  const RULES = ['OFF', 'VERIFIED_TRUST_1', 'ADULTS'] as const;
  const dt = (v: string) =>
    format.dateTime(new Date(v), { dateStyle: 'medium', timeStyle: 'short' });
  return (
    <>
      {activeDiscussions.length > 0 && (
        <div className="mt-4 space-y-3">
          {activeDiscussions.map(({ eventId, event, discussion }) => (
            <div key={eventId} className="card space-y-1.5 px-4 py-3 text-sm leading-relaxed">
              <p className="font-semibold text-navy">
                {event.name} · {t('showCooldownNote')}
              </p>
              {discussion!.cooldownActive && discussion!.cooldownUntil && (
                <p>
                  <b className="text-navy">
                    {te('cooldown', { date: dt(discussion!.cooldownUntil) })}
                  </b>
                  {oneOf(RULES, discussion!.postingRule) && (
                    <span className="ml-1">{te(`rule.${discussion!.postingRule}`)}</span>
                  )}
                </p>
              )}
              {discussion!.inquiryEnabled && discussion!.submitUntil && (
                <p className="text-muted">
                  {te('inquiry', {
                    date: dt(discussion!.submitUntil),
                    days: discussion!.answerDays,
                  })}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
      {discussions.some((item) => item.discussion === undefined) && (
        <SectionRetry label={t('showCooldownNote')} />
      )}
    </>
  );
}
