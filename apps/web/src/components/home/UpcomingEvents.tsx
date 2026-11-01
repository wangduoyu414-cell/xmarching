import { clsx } from 'clsx';
import { ArrowRight, CalendarDays, MapPin } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { EventCard, RegistrationStatus } from '@/lib/types';
import { Countdown } from '../Countdown';
import { Price } from '../Price';
import { SectionTitle } from '../ui/SectionTitle';

const STATUS_STYLE: Record<RegistrationStatus, string> = {
  OPEN: 'bg-accent text-white',
  COMING_SOON: 'bg-white text-navy',
  NOT_OPEN: 'bg-white/90 text-muted',
  FULL: 'bg-ink/80 text-white',
  CLOSED: 'bg-ink/80 text-white',
};

/** 赛事时间按赛事所在时区显示（协作文档 §5.6） */
function formatEventDates(event: EventCard, locale: string): string {
  const format = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: event.timezone,
  });
  return format.formatRange(new Date(event.startAt), new Date(event.endAt));
}

/** 没有封面时，在藏青底上显示开赛日期和城市 */
function DateTile({ event, locale }: { event: EventCard; locale: string }) {
  const start = new Date(event.startAt);
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: event.timezone });
  // 只取数字，避免中日韩的“日”字放大显示
  const day = format({ day: 'numeric' })
    .formatToParts(start)
    .find((item) => item.type === 'day')?.value;
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center text-white">
      <span className="text-sm font-medium uppercase tracking-[0.2em] text-white/70">
        {format({ year: 'numeric', month: 'short' }).format(start)}
      </span>
      <span className="text-6xl font-extrabold leading-none tabular-nums">{day}</span>
      <span className="mt-3 h-0.5 w-10 bg-accent" aria-hidden="true" />
      <span className="mt-3 text-sm text-white/80">{event.city}</span>
    </div>
  );
}

function EventItem({ event }: { event: EventCard }) {
  const t = useTranslations();
  const locale = useLocale();
  const href = `/events/${event.slug}`;
  const canRegister = event.registrationMode === 'ONLINE' && event.registrationStatus === 'OPEN';
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-md border border-line bg-white">
      <div className="relative aspect-[16/9] overflow-hidden bg-gradient-to-br from-navy to-navy-deep">
        {event.cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- 图片来自 CDN，尺寸由后台控制
          <img
            src={event.cover.url}
            alt={event.cover.alt}
            className="absolute inset-0 size-full object-cover"
            loading="lazy"
          />
        ) : (
          <DateTile event={event} locale={locale} />
        )}
        <span
          className={clsx(
            'absolute left-4 top-4 rounded px-2.5 py-1 text-xs font-semibold shadow-sm',
            STATUS_STYLE[event.registrationStatus],
          )}
        >
          {t(`status.${event.registrationStatus}`)}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-6">
        <p className="flex items-center gap-2 text-sm text-muted">
          <CalendarDays className="size-4 shrink-0 text-accent" aria-hidden="true" />
          {formatEventDates(event, locale)}
        </p>
        <p className="mt-1.5 flex items-center gap-2 text-sm text-muted">
          <MapPin className="size-4 shrink-0 text-accent" aria-hidden="true" />
          {event.city} · {event.country.name}
        </p>
        <h3 className="mt-4 text-lg font-bold leading-snug text-navy">
          <Link href={href} className="hover:underline">
            {event.name}
          </Link>
        </h3>
        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted">{event.summary}</p>
        <div className="mt-4 text-sm">
          <Countdown target={event.startAt} />
        </div>
        <div className="mt-auto pt-5">
          {event.price && (
            <p className="mb-4 text-sm text-muted">
              {t('home.fee')}{' '}
              <Price price={event.price} className="text-lg font-bold text-accent" />{' '}
              {event.feeUnit === 'PER_TEAM' ? t('home.perTeam') : t('home.perPerson')}
              <span className="mt-0.5 block text-xs">{t('home.refPrice')}</span>
            </p>
          )}
          {/* 在线报名（P2）做好之前，“立即报名”先进详情页，看报名方式 */}
          <Link
            href={href}
            className={clsx(
              'inline-flex w-full items-center justify-center gap-2 rounded px-4 py-2.5 text-sm font-semibold transition-colors',
              canRegister
                ? 'bg-accent text-white hover:bg-accent-dark'
                : 'border border-navy text-navy hover:bg-navy hover:text-white',
            )}
          >
            {canRegister
              ? t('home.register')
              : event.registrationMode === 'CONTACT'
                ? t('home.consult')
                : t('home.details')}
          </Link>
        </div>
      </div>
    </article>
  );
}

/** 近期赛事：最近 3 场 + 报名状态 + 倒计时（项目规划 §3.3 第 4 项，借鉴 DCI） */
export function UpcomingEvents({ events }: { events: EventCard[] }) {
  const t = useTranslations('home');
  if (events.length === 0) return null;
  return (
    <section className="py-16 md:py-20">
      <div className="container-content">
        <SectionTitle
          title={t('eventsTitle')}
          en="Upcoming Events"
          action={
            <Link
              href="/season"
              className="inline-flex items-center gap-1 text-sm font-semibold text-navy hover:text-accent"
            >
              {t('eventsAll')}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          }
        />
        <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {events.map((event) => (
            <li key={event.id}>
              <EventItem event={event} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
