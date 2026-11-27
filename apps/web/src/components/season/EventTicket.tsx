import { clsx } from 'clsx';
import { MapPin } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { ticketDate } from '@/lib/event-dates';
import type { EventCard, RegistrationStatus } from '@/lib/types';
import { FlagTag, REGISTRATION_TONE, type FlagTone } from '../brand/FlagTag';
import { Price } from '../Price';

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
 * 赛事票根：左边是赛事信息，右边撕口后是日期（按赛事所在时区）和下一步按钮（docs/04 §5.2）。
 * 赛后按钮改为“查阅本届”。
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
  const { range, year } = ticketDate(event.startAt, event.endAt, event.timezone);
  const status = eventStatus(event);
  const ended = event.phase === 'ENDED';
  const canRegister =
    registrationEnabled &&
    !ended &&
    event.registrationMode === 'ONLINE' &&
    event.registrationStatus === 'OPEN';
  const href = `/events/${event.slug}`;
  const cta = ended
    ? t('home.eventReview')
    : canRegister
      ? t('home.register')
      : event.registrationMode === 'CONTACT'
        ? t('home.consult')
        : t('home.details');

  return (
    <article className="relative grid h-full overflow-hidden border border-line bg-card transition-shadow hover:shadow-card sm:grid-cols-[minmax(0,1fr)_9.5rem]">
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
          <span className="font-num text-xs tracking-[0.2em] text-brass-dark">
            Q{event.quarter}
          </span>
        </div>
        <h3 className="mt-3 font-serif text-lg font-bold leading-snug text-navy">
          <Link href={href} className="decoration-brass underline-offset-4 hover:underline">
            {event.name}
          </Link>
        </h3>
        <p className="mt-1.5 flex items-center gap-1.5 text-sm text-muted">
          <MapPin className="size-4 shrink-0 text-brass" aria-hidden="true" />
          {event.city} · {event.country.name}
        </p>
        <details className="ticket-fold mt-4 border-t border-dashed border-line text-sm">
          <summary className="cursor-pointer py-2 font-semibold text-navy">
            {t('event.ticketDetails')}
          </summary>
          <div className="pb-2 leading-relaxed text-muted">
            {event.summary && <p>{event.summary}</p>}
            <p>
              {t('event.mode')} ·{' '}
              {t(event.registrationMode === 'ONLINE' ? 'event.modeOnline' : 'event.modeContact')}
            </p>
            <p>{t('event.localTime', { zone: event.timezone })}</p>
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
      <div className="relative flex items-center justify-between gap-4 border-t-2 border-dashed border-line bg-[repeating-linear-gradient(135deg,transparent_0_9px,rgb(180_138_69/8%)_9px_10px)] px-5 py-4 sm:flex-col sm:justify-center sm:border-l-2 sm:border-t-0 sm:px-3 sm:text-center">
        <span
          aria-hidden="true"
          className="absolute -left-2.5 -top-2.5 size-5 rounded-full border border-line bg-paper"
        />
        <span
          aria-hidden="true"
          className="absolute -right-2.5 -top-2.5 size-5 rounded-full border border-line bg-paper sm:-bottom-2.5 sm:-left-2.5 sm:right-auto sm:top-auto"
        />
        <span className="flex flex-col sm:items-center">
          <span className="font-num text-[1.7rem] leading-none tracking-wide text-navy">
            {range}
          </span>
          <span className="mt-1.5 font-num text-xs tracking-[0.3em] text-brass-dark">{year}</span>
        </span>
        <Link
          href={canRegister ? href + '/register' : href}
          className={clsx('btn btn-sm', canRegister ? 'btn-red' : 'btn-navy')}
        >
          {cta}
        </Link>
      </div>
    </article>
  );
}
