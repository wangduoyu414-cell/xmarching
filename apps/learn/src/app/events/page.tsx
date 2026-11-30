import type { Metadata } from 'next';
import { EventsPage } from '@/components/events/EventsPage';

export const metadata: Metadata = { title: '赛事' };

/** 学堂的“赛事”格（09 §4.6，FR-52）：我的赛事和待办 */
export default async function Events({
  searchParams,
}: {
  searchParams: Promise<{ eventId?: string; teamId?: string }>;
}) {
  const { eventId, teamId } = await searchParams;
  return <EventsPage eventId={eventId || undefined} teamId={teamId || undefined} />;
}
