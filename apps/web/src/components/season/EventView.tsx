import { ResultTeamLink } from '../review/ResultTeamLink';
import { WorkTile } from '../review/WorkTile';
import { SponsorBadge } from '@xmarching/community-ui';
import { CalendarDays, Download, ExternalLink, Landmark, MapPin } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { eventWhen, scheduleWhen } from '@/lib/event-dates';
import { registrationClosedReason, registrationWindowClosed } from '@/lib/event-registration';
import { zonedTime } from '@/lib/format';
import { fileSize } from '@/lib/file-size';
import type { EventDetail } from '@/lib/types';
import { FlagTag } from '../brand/FlagTag';
import { Reveal } from '../brand/Reveal';
import { Countdown } from '../Countdown';
import { ArticleTile } from '../learning/ArticleTile';
import { WithExchangeRates } from '../CurrencyProvider';
import { Price } from '../Price';
import { RichContent } from '../RichContent';
import { ServiceContact } from '../ServiceContact';
import { SectionTitle } from '../ui/SectionTitle';
import { JINBAO_2026_ID } from '@/lib/jinbao';
import { JinbaoRules, JinbaoFees } from './JinbaoRules';
import {
  AddToCalendar,
  FollowEventButton,
  LegacyResultsRedirect,
  RegistrationReturn,
} from './EventActions';
import { EventRegistrationProgress } from './EventRegistrationProgress';
import { EventName } from './EventName';
import { eventStatus, isAllianceEvent, modeKey } from './EventTicket';

/** 右栏报名卡：像一张票，费用和项目之间有撕口 */
function EntryCard({
  event,
  online,
  hasResults,
}: {
  event: EventDetail;
  online: boolean;
  hasResults: boolean;
}) {
  const t = useTranslations('event');
  const tAll = useTranslations();
  const th = useTranslations('home');
  const locale = useLocale();
  const charterFees = event.id === JINBAO_2026_ID && event.registrationMode === 'CONTACT';
  const ended = event.phase === 'ENDED';
  const closedReason = registrationClosedReason(event, online);
  const canRegister = closedReason === null;
  const windowClosed = registrationWindowClosed(closedReason);
  const external = closedReason === 'external' && !!event.officialUrl;
  const date = (iso: string) => zonedTime(iso, locale, event.timezone);

  return (
    <section
      id="event-entry"
      className="relative scroll-mt-24 overflow-hidden card [overflow-wrap:anywhere]"
    >
      <div className="p-5">
        <h2 className="font-serif text-lg font-bold text-navy">{t('entry')}</h2>
        <EventRegistrationProgress eventId={event.id} />
        {!charterFees && (!windowClosed || event.price || event.feeNote) && (
          <>
            <p className="mt-3 text-sm text-muted">{t('fee')}</p>
            {event.price ? (
              <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
                <Price price={event.price} className="font-num text-3xl text-brass-dark" />
                <span className="text-sm text-muted">
                  {event.feeUnit === 'PER_TEAM' ? th('perTeam') : th('perPerson')}
                </span>
              </p>
            ) : (
              <p className="mt-0.5 text-sm">{t('feeOnRequest')}</p>
            )}
            {event.price && (
              <WithExchangeRates>
                <p className="mt-1 text-xs text-muted">{t('fxNote')}</p>
              </WithExchangeRates>
            )}
            {event.feeNote && (
              <p className="mt-3 text-xs leading-relaxed text-muted">{event.feeNote}</p>
            )}
          </>
        )}
        {/* 会员折扣在在线报名报价时生效；联系组委会报名的赛事由组委会收费，不显示 */}
        {event.registrationMode === 'ONLINE' &&
          event.memberDiscountRate !== null &&
          event.memberDiscountRate < 1 && (
            <p className="mt-3 text-sm font-semibold text-accent">
              {t('memberDiscount', { off: Math.round((1 - event.memberDiscountRate) * 100) })}
            </p>
          )}
      </div>
      <div aria-hidden="true" className="relative border-t-2 border-dashed border-line">
        <span className="absolute -left-2.5 -top-2.5 size-5 rounded-full border border-line bg-paper" />
        <span className="absolute -right-2.5 -top-2.5 size-5 rounded-full border border-line bg-paper" />
      </div>
      {charterFees ? (
        <JinbaoFees event={event} />
      ) : (
        event.divisions.length > 0 && (
          <div className="px-5 pt-5">
            <h3 className="text-sm font-semibold text-navy">{t('divisions')}</h3>
            <ul className="mt-2 divide-y divide-line text-sm">
              {event.divisions.map((division) => (
                <li
                  key={division.code}
                  className="flex flex-wrap items-baseline justify-between gap-3 py-2"
                >
                  <span>{division.name}</span>
                  {division.price && (
                    <Price
                      price={division.price}
                      className="whitespace-nowrap font-num text-base text-brass-dark"
                    />
                  )}
                </li>
              ))}
            </ul>
          </div>
        )
      )}
      <dl className="space-y-2 p-5 text-sm empty:p-0">
        {!windowClosed && (
          <div className="flex justify-between gap-3">
            <dt className="text-muted">{t('mode')}</dt>
            <dd className="text-right">{tAll(modeKey(event.registrationMode))}</dd>
          </div>
        )}
        {(event.registrationOpensAt || event.registrationClosesAt) && (
          <div className="flex justify-between gap-3">
            <dt className="text-muted">{t('window')}</dt>
            <dd className="text-right">
              {event.registrationOpensAt && (
                <span className="block">
                  {t('opensAt', { date: date(event.registrationOpensAt) })}
                </span>
              )}
              {event.registrationClosesAt && (
                <span className="block">
                  {t('closesAt', { date: date(event.registrationClosesAt) })}
                </span>
              )}
            </dd>
          </div>
        )}
        {event.quota !== null && event.remainingQuota !== null && (
          <div className="flex justify-between gap-3">
            <dt className="text-muted">{t('quotaLabel')}</dt>
            <dd className="text-right font-num">
              {t('quota', { remaining: event.remainingQuota, quota: event.quota })}
            </dd>
          </div>
        )}
        {event.allowInvitationLetter && <p className="text-xs text-muted">{t('invitation')}</p>}
      </dl>
      <div className="border-t border-line p-5">
        {!ended && closedReason && closedReason !== 'external' && closedReason !== 'contact' && (
          <p className="mb-3 text-sm leading-relaxed text-muted">
            {tAll(`registration.closed.${closedReason}`)}
          </p>
        )}
        {canRegister ? (
          <Link href={`/events/${event.slug}/register`} className="btn btn-flag w-full">
            {t('registerOnline')}
          </Link>
        ) : external ? (
          <a
            href={event.officialUrl!}
            target="_blank"
            rel="noreferrer"
            className="btn btn-flag w-full"
          >
            {t('registerExternal')}
            <ExternalLink className="size-4" aria-hidden="true" />
          </a>
        ) : ended ? (
          <>
            <p className="text-sm text-muted">{t('endedNote')}</p>
            {hasResults && (
              <Link href={`/events/${event.slug}/results`} className="btn btn-navy mt-4 w-full">
                {t('viewResults')}
              </Link>
            )}
          </>
        ) : (closedReason === 'contact' || closedReason === 'disabled') &&
          event.customerServices.length > 0 ? (
          <a href="#contacts" className="btn btn-navy w-full">
            {t('contactCta')}
          </a>
        ) : null}
        {!ended && event.datePrecision === 'DAY' && (
          <p className="mt-3 text-center text-sm">
            <Countdown target={event.startAt} />
          </p>
        )}
      </div>
    </section>
  );
}

/**
 * 赛事详情：首屏是赛事封面（全景）和票根式日期地点；主栏日程按 SET 编号排成时间线，
 * 再是介绍、注意事项、相册、资料、节目、相关资讯；右栏报名卡和报名咨询。
 */
export function EventView({
  event,
  online = false,
  hasResults = false,
  broadcast,
}: {
  event: EventDetail;
  online?: boolean;
  hasResults?: boolean;
  broadcast?: ReactNode;
}) {
  const t = useTranslations('event');
  const tAll = useTranslations();
  const locale = useLocale();
  const status = eventStatus(event);
  const calendarYear = new Intl.DateTimeFormat('en', {
    year: 'numeric',
    timeZone: event.timezone,
  }).format(new Date(event.startAt));
  const when =
    eventWhen(event.startAt, event.endAt, event.timezone, locale, event.datePrecision) ??
    t('dateTbd');
  const place = [event.venue.name, event.city, event.country.name].filter(Boolean).join(' · ');
  const calendar = event.datePrecision === 'DAY' && event.phase !== 'ENDED';
  const ended = event.phase === 'ENDED';
  const reason = registrationClosedReason(event, online);
  const canRegister = reason === null;

  return (
    <>
      {hasResults && <LegacyResultsRedirect slug={event.slug} />}
      <section className="event-mast [overflow-wrap:anywhere]">
        <div
          className={
            event.cover
              ? 'container-content grid items-center gap-8 py-8 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:gap-10 md:py-12'
              : 'container-content py-8 md:py-12'
          }
        >
          <div className="min-w-0">
            <p className="event-kicker flex flex-wrap items-center gap-3">
              <FlagTag tone={status.tone}>{tAll(status.key)}</FlagTag>
              <span
                className={
                  isAllianceEvent(event)
                    ? 'rounded-btn px-1.5 py-0.5 text-xs font-semibold text-navy ring-1 ring-navy/40'
                    : 'rounded-btn px-1.5 py-0.5 text-xs font-semibold text-muted ring-1 ring-line'
                }
              >
                {tAll(`event.role.${event.allianceRole}`)}
              </span>
              <Link
                href={{ pathname: '/season', query: { year: event.season.year } }}
                className="inline-flex min-h-11 items-center font-num text-sm tracking-[0.15em] underline-offset-4 hover:underline"
              >
                SEASON {event.season.year} ·{' '}
                {calendarYear !== String(event.season.year) && calendarYear + ' '}Q{event.quarter}
              </Link>
            </p>
            <h1 className="mt-4 max-w-4xl text-balance font-serif text-3xl font-bold leading-tight md:text-[2.4rem]">
              <EventName name={event.name} />
            </h1>
            <dl className="event-meta mt-5 grid gap-2 text-sm md:text-base">
              <div className="flex items-center gap-2">
                <dt className="sr-only">{t('when')}</dt>
                <CalendarDays className="size-4 shrink-0 text-navy" aria-hidden="true" />
                <dd>{when}</dd>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <dt className="sr-only">{t('where')}</dt>
                <MapPin className="size-4 shrink-0 text-navy" aria-hidden="true" />
                <dd>{place}</dd>
                {event.mapUrl && (
                  <dd>
                    <a
                      href={event.mapUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-11 items-center gap-1 text-navy underline-offset-4 hover:underline"
                    >
                      {t('map')}
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                    </a>
                  </dd>
                )}
              </div>
              {event.organizer && (
                <div className="flex items-center gap-2">
                  <dt className="sr-only">{t('organizer')}</dt>
                  <Landmark className="size-4 shrink-0 text-navy" aria-hidden="true" />
                  <dd>{t('organizerLine', { organizer: event.organizer })}</dd>
                </div>
              )}
            </dl>
            {event.venue.address && (
              <p className="edition-deck mt-1.5 pl-6 text-xs md:text-sm">{event.venue.address}</p>
            )}
            {event.sponsor && (
              <SponsorBadge
                variant="bar"
                sponsor={event.sponsor}
                labelText={tAll('sponsor.label')}
                noteText={tAll('sponsor.note')}
                orgBaseHref={`/${locale.toLowerCase()}/orgs`}
                className="mt-4 max-w-xl"
              />
            )}
            {!ended && event.registrationStatus === 'COMING_SOON' && event.registrationOpensAt && (
              <p className="mt-4 text-sm font-medium tabular-nums">
                {t('opensAt', {
                  date: zonedTime(event.registrationOpensAt, locale, event.timezone),
                })}
              </p>
            )}
            <div className="event-actions mt-5 flex flex-wrap items-start gap-2">
              {hasResults && ended ? (
                <Link href={`/events/${event.slug}/results`} className="btn btn-flag">
                  {t('viewResults')}
                </Link>
              ) : canRegister ? (
                <Link href={`/events/${event.slug}/register`} className="btn btn-flag">
                  {t('registerOnline')}
                </Link>
              ) : null}
              {event.scheduleItems.length > 0 && (
                <a
                  href="#event-schedule"
                  className={
                    registrationWindowClosed(reason) && !ended ? 'btn btn-flag' : 'btn btn-ghost'
                  }
                >
                  {t('schedule')}
                </a>
              )}
              {event.documents.length > 0 && (
                <a href="#event-documents" className="btn btn-ghost">
                  {t('documents')}
                </a>
              )}
              {event.works.length > 0 && (
                <a href="#event-works" className="btn btn-ghost">
                  {t('works')}
                </a>
              )}
              {!ended && (
                <a
                  href="#event-entry"
                  className={
                    canRegister || registrationWindowClosed(reason)
                      ? 'btn btn-ghost'
                      : 'btn btn-flag'
                  }
                >
                  {t('entry')}
                </a>
              )}
              <FollowEventButton eventId={event.id} />
              {calendar && (
                <AddToCalendar
                  fileName={event.slug}
                  entry={{
                    uid: `${event.id}@xmarching`,
                    title: event.name,
                    startAt: event.startAt,
                    endAt: event.endAt,
                    timeZone: event.timezone,
                    location: [event.venue.name, event.venue.address, event.city]
                      .filter(Boolean)
                      .join(', '),
                    description: event.summary || undefined,
                  }}
                />
              )}
              {event.officialUrl && (
                <a
                  href={event.officialUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm btn-ghost"
                >
                  {t('officialSite')}
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
          {event.cover && (
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN */}
              <img
                src={event.cover.url}
                alt={event.cover.alt}
                className="max-h-[min(60svh,25rem)] w-full bg-surface object-contain"
                width={event.cover.width ?? undefined}
                height={event.cover.height ?? undefined}
                fetchPriority="high"
              />
            </figure>
          )}
        </div>
        <div aria-hidden="true" className="yard-ruler-light h-2.5" />
      </section>

      {broadcast}
      <div className="container-content grid grid-cols-1 gap-8 py-7 [overflow-wrap:anywhere] md:py-10 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-12">
        <aside className="min-w-0 space-y-6 lg:col-start-2 lg:row-start-1 lg:self-start">
          <EntryCard event={event} online={online} hasResults={hasResults} />
          {event.customerServices.length > 0 && (
            <section id="contacts" className="scroll-mt-24 card p-5">
              <h2 className="mb-4 font-serif text-lg font-bold text-navy">{t('contactsTitle')}</h2>
              <div className="space-y-6">
                {event.customerServices.map((item) => (
                  <div key={item.id}>
                    <ServiceContact item={item} />
                  </div>
                ))}
              </div>
            </section>
          )}
        </aside>
        <div className="min-w-0 space-y-14 lg:col-start-1 lg:row-start-1">
          {event.summary && (
            <p className="event-summary text-balance font-serif text-lg font-bold leading-relaxed text-navy [overflow-wrap:anywhere] md:text-xl">
              {event.summary}
            </p>
          )}

          <div id="event-schedule" className="scroll-mt-24 empty:hidden">
            <RegistrationReturn eventId={event.id} />
            {event.scheduleItems.length > 0 && (
              <Reveal as="section">
                <SectionTitle title={t('schedule')} captionSlot="event.schedule" en="Schedule" />
                <ol className="ml-2.5 border-l-2 border-navy pl-7">
                  {event.scheduleItems.map((item, index) => (
                    <li
                      id={item.id ? `slot-${item.id}` : undefined}
                      key={item.id ?? `${item.startAt}-${index}`}
                      className="relative scroll-mt-24 pb-7 last:pb-0"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute -left-[38px] top-0.5 size-5 rounded-full border-2 border-navy bg-paper"
                      />
                      <p className="font-num text-xs tracking-[0.2em] text-faint">
                        SET {index + 1}
                      </p>
                      <p className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <time dateTime={item.startAt} className="font-num text-lg text-navy">
                          {scheduleWhen(item.startAt, item.endAt, event.timezone, locale)}
                        </time>
                        <span className="font-serif text-lg font-bold text-navy">{item.title}</span>
                      </p>
                      {item.description && (
                        <p className="mt-1 text-sm leading-relaxed text-muted">
                          {item.description}
                        </p>
                      )}
                      {item.updatedAt && (
                        <time dateTime={item.updatedAt} className="mt-1 block text-xs text-muted">
                          {tAll('registration.scheduleChangedAt', {
                            time: zonedTime(item.updatedAt, locale, event.timezone),
                          })}
                        </time>
                      )}
                      {item.team && (
                        <ResultTeamLink
                          team={item.team}
                          className="inline-flex min-h-11 items-center text-sm font-medium text-navy underline underline-offset-4"
                        >
                          {item.team.name}
                        </ResultTeamLink>
                      )}
                    </li>
                  ))}
                </ol>
                <p className="mt-4 text-xs text-muted">
                  {t('localTime', { zone: event.timezone })}
                </p>
              </Reveal>
            )}
          </div>

          {event.description && (
            <section>
              <SectionTitle title={t('about')} captionSlot="event.about" en="About" />
              <RichContent html={event.description} />
            </section>
          )}

          {event.notes && (
            <section className="border-l-4 border-navy bg-surface p-5">
              <h2 className="font-serif text-lg font-bold text-navy">{t('notes')}</h2>
              <RichContent html={event.notes} className="mt-2 whitespace-pre-line text-sm" />
            </section>
          )}

          {event.id === JINBAO_2026_ID && <JinbaoRules editionLocale={event.locale ?? locale} />}

          {event.gallery.length > 0 && (
            <Reveal as="section">
              <SectionTitle title={t('gallery')} captionSlot="event.gallery" en="Gallery" />
              <ul className="columns-2 gap-3 md:columns-3">
                {event.gallery.map((photo) => (
                  <li key={photo.id} className="mb-3 break-inside-avoid">
                    <a href={photo.url} target="_blank" rel="noreferrer" className="group block">
                      <span className="block overflow-hidden bg-navy/10">
                        {/* eslint-disable-next-line @next/next/no-img-element -- 相册来自 CDN */}
                        <img
                          src={photo.url}
                          alt={photo.alt || photo.caption}
                          width={photo.width ?? undefined}
                          height={photo.height ?? undefined}
                          loading="lazy"
                          className="w-full transition-transform duration-700 ease-march group-hover:scale-105"
                        />
                      </span>
                      {photo.caption && (
                        <span className="mt-1.5 flex items-center gap-2 text-xs text-muted">
                          <span aria-hidden="true" className="h-px w-3 bg-navy/40" />
                          {photo.caption}
                        </span>
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            </Reveal>
          )}

          {event.documents.length > 0 && (
            <section id="event-documents" className="scroll-mt-24">
              <SectionTitle title={t('documents')} captionSlot="event.downloads" en="Downloads" />
              <ul className="divide-y divide-line border-y border-line">
                {event.documents.map((doc) => (
                  <li key={doc.id}>
                    <a
                      href={doc.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-4 py-3 hover:text-navy"
                    >
                      <Download className="size-5 shrink-0 text-navy" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block break-words font-medium">
                          {doc.caption || doc.name}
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

          {event.works.length > 0 && (
            <section id="event-works" className="scroll-mt-24">
              <SectionTitle title={t('works')} captionSlot="event.shows" en="Shows" />
              <ul className="grid gap-5 sm:grid-cols-2">
                {event.works.map((work) => (
                  <li key={work.id} className="min-w-0">
                    <WorkTile work={work} linkTo="show" />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {event.relatedArticles.length > 0 && (
            <section>
              <SectionTitle title={t('related')} captionSlot="event.season_news" en="Season news" />
              <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {event.relatedArticles.map((article) => (
                  <li key={article.id}>
                    <ArticleTile article={article} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
