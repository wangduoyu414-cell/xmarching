import { SponsorBadge } from '@xmarching/community-ui';
import { clsx } from 'clsx';
import { ExternalLink, MapPin } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { ticketWhen } from '@/lib/event-dates';
import type { EventCard, RegistrationStatus } from '@/lib/types';
import { FlagTag, REGISTRATION_TONE, type FlagTone } from '../brand/FlagTag';
import { Price } from '../Price';

/** 联盟在赛事里的角色：主办、承办、协办、参与算联盟赛事；只收录的是全球赛事 */
export function isAllianceEvent(event: Pick<EventCard, 'allianceRole'>): boolean {
  return event.allianceRole !== 'LISTED';
}

/** 报名方式的说明文字 */
export function modeKey(mode: EventCard['registrationMode']) {
  return mode === 'ONLINE'
    ? 'event.modeOnline'
    : mode === 'EXTERNAL'
      ? 'event.modeExternal'
      : 'event.modeContact';
}

/** 赛事状态：已结束、进行中优先，其次是报名状态 */
export function eventStatus(event: Pick<EventCard, 'phase' | 'registrationStatus'>): {
  tone: FlagTone;
  key: 'status.ENDED' | 'status.ONGOING' | `status.${RegistrationStatus}`;
} {
  if (event.phase === 'ENDED') return { tone: 'closed', key: 'status.ENDED' };
  if (event.phase === 'ONGOING') return { tone: 'live', key: 'status.ONGOING' };
  return {
    tone: REGISTRATION_TONE[event.registrationStatus],
    key: `status.${event.registrationStatus}`,
  };
}

/**
 * 赛事票根：左边是赛事信息，右边撕口后是日期（按赛事所在时区和日期精度）和下一步按钮（docs/04 §5.2）。
 * 标出联盟在赛事里的角色和主办方；赛事官网报名的直接去官网；赛后按钮改为“查阅本届”。
 */
export function EventTicket({
  event,
  registrationEnabled,
  showCover = false,
}: {
  event: EventCard;
  showCover?: boolean;
  registrationEnabled: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const { range, year } = ticketWhen(
    event.startAt,
    event.endAt,
    event.timezone,
    locale,
    event.datePrecision,
  );
  const status = eventStatus(event);
  const ended = event.phase === 'ENDED';
  const canRegister =
    registrationEnabled &&
    !ended &&
    event.registrationMode === 'ONLINE' &&
    event.registrationStatus === 'OPEN';
  const external = !ended && event.registrationMode === 'EXTERNAL' && !!event.officialUrl;
  const href = `/events/${event.slug}`;
  const cta = ended
    ? t('home.eventReview')
    : canRegister
      ? t('home.register')
      : event.registrationMode === 'CONTACT'
        ? t('home.consult')
        : t('home.details');

  return (
    <article className="relative grid h-full overflow-hidden card transition-shadow hover:shadow-lift sm:grid-cols-[minmax(0,1fr)_9.5rem]">
      {showCover && event.cover && (
        // eslint-disable-next-line @next/next/no-img-element -- Show only this event’s published cover.
        <img
          src={event.cover.url}
          alt={event.cover.alt}
          loading="lazy"
          className="h-36 w-full object-cover sm:col-span-2 md:h-48"
        />
      )}
      <div className="flex min-w-0 flex-col p-5 md:p-6">
        <div className="flex flex-wrap items-center gap-2.5">
          <FlagTag tone={status.tone}>{t(status.key)}</FlagTag>
          <span
            className={clsx(
              'rounded-btn px-1.5 py-0.5 text-xs font-semibold ring-1',
              isAllianceEvent(event) ? 'text-navy ring-navy/40' : 'text-muted ring-line',
            )}
          >
            {t(`event.role.${event.allianceRole}`)}
          </span>
          <span className="font-num text-xs tracking-[0.2em] text-faint">Q{event.quarter}</span>
        </div>
        <h3 className="mt-3 font-serif text-lg font-bold leading-snug text-navy">
          <Link href={href} className="decoration-navy/40 underline-offset-4 hover:underline">
            {event.name}
          </Link>
        </h3>
        <p className="mt-1.5 flex items-center gap-1.5 text-sm text-muted">
          <MapPin className="size-4 shrink-0 text-faint" aria-hidden="true" />
          {[event.city, event.country.name].filter(Boolean).join(' · ')}
        </p>
        {event.organizer && (
          <p className="mt-1 text-sm text-muted">
            {t('event.organizerLine', { organizer: event.organizer })}
          </p>
        )}
        {event.sponsor && (
          <div className="mt-2">
            <SponsorBadge
              sponsor={event.sponsor}
              labelText={t('sponsor.label')}
              orgBaseHref={`/${locale.toLowerCase()}/orgs`}
            />
          </div>
        )}
        <details className="ticket-fold mt-4 border-t border-dashed border-line text-sm">
          <summary className="cursor-pointer py-2 font-semibold text-navy">
            {t('event.ticketDetails')}
          </summary>
          <div className="pb-2 leading-relaxed text-muted">
            {event.summary && <p>{event.summary}</p>}
            <p>
              {t('event.mode')} · {t(modeKey(event.registrationMode))}
            </p>
            {event.datePrecision === 'DAY' ? (
              <p>{t('event.localTime', { zone: event.timezone })}</p>
            ) : (
              <p>{t(event.datePrecision === 'MONTH' ? 'event.monthOnly' : 'event.dateTbdNote')}</p>
            )}
          </div>
        </details>
        {event.price && !ended && (
          <p className="mt-auto pt-4 text-sm text-muted">
            {t('home.fee')}{' '}
            <Price price={event.price} className="font-num text-xl text-brass-dark" />{' '}
            {event.feeUnit === 'PER_TEAM' ? t('home.perTeam') : t('home.perPerson')}
          </p>
        )}
      </div>
      <div className="relative flex items-center justify-between gap-4 border-t-2 border-dashed border-line bg-[repeating-linear-gradient(135deg,transparent_0_9px,rgb(26_58_92/6%)_9px_10px)] px-5 py-4 sm:flex-col sm:justify-center sm:border-l-2 sm:border-t-0 sm:px-3 sm:text-center">
        <span
          aria-hidden="true"
          className="absolute -left-2.5 -top-2.5 size-5 rounded-full border border-line bg-paper"
        />
        <span
          aria-hidden="true"
          className="absolute -right-2.5 -top-2.5 size-5 rounded-full border border-line bg-paper sm:-bottom-2.5 sm:-left-2.5 sm:right-auto sm:top-auto"
        />
        <span className="flex flex-col sm:items-center">
          <span
            className={clsx(
              'leading-none tracking-wide text-navy',
              range ? 'font-num text-[1.7rem]' : 'text-xl font-bold',
            )}
          >
            {range ?? t('event.dateTbd')}
          </span>
          <span className="mt-1.5 font-num text-xs tracking-[0.3em] text-faint">{year}</span>
        </span>
        {external ? (
          <a
            href={event.officialUrl!}
            target="_blank"
            rel="noreferrer"
            className="btn btn-sm btn-flag"
          >
            {t('event.registerExternalShort')}
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </a>
        ) : (
          <Link
            href={canRegister ? href + '/register' : href}
            className={clsx('btn btn-sm', canRegister ? 'btn-flag' : 'btn-navy')}
          >
            {cta}
          </Link>
        )}
      </div>
    </article>
  );
}
