import type { EventDetail } from './types';

/** Keep the event summary and the direct registration route on the same availability rules. */
export function registrationClosedReason(
  event: Pick<EventDetail, 'registrationMode' | 'registrationStatus' | 'phase'>,
  online: boolean,
): 'disabled' | 'contact' | 'closed' | 'full' | 'notOpen' | null {
  if (!online) return 'disabled';
  if (event.registrationMode !== 'ONLINE') return 'contact';
  if (event.phase === 'ENDED' || event.registrationStatus === 'CLOSED') return 'closed';
  if (event.registrationStatus === 'FULL') return 'full';
  if (event.registrationStatus !== 'OPEN') return 'notOpen';
  return null;
}
