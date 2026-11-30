'use client';

import { EventDetail } from './EventDetail';
import { EventsHome } from './EventsHome';

/** `/events` 是列表；带 eventId 和 teamId 时是那场赛事的清单（后端给的学堂链接就是这样） */
export function EventsPage({ eventId, teamId }: { eventId?: string; teamId?: string }) {
  return eventId && teamId ? <EventDetail eventId={eventId} teamId={teamId} /> : <EventsHome />;
}
