import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { EventCard } from '@/lib/types';
import { Reveal } from '../brand/Reveal';
import { EventTicket } from '../season/EventTicket';
import { SectionTitle } from '../ui/SectionTitle';

/** 近期赛事：后端给出最近几场，做成票根（docs/04 §5.1 ④） */
export function UpcomingEvents({
  events,
  registrationEnabled,
  recent = false,
}: {
  events: EventCard[];
  recent?: boolean;
  registrationEnabled: boolean;
}) {
  const t = useTranslations('home');
  if (events.length === 0) return null;
  return (
    <section className="py-14 md:py-20">
      <Reveal className="container-content">
        <SectionTitle
          title={t(recent ? 'pastEvents' : 'eventsTitle')}
          en={recent ? 'Season in Review' : 'Upcoming Events'}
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
        <ul className={events.length > 1 ? 'grid gap-5 lg:grid-cols-2' : 'grid gap-5'}>
          {events.map((event) => (
            <li key={event.id}>
              <EventTicket event={event} registrationEnabled={registrationEnabled} showCover />
            </li>
          ))}
        </ul>
      </Reveal>
    </section>
  );
}
