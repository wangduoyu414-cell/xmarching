import type { EventDetail } from './types';

/** Keep the event summary and the direct registration route on the same availability rules. */
export function registrationClosedReason(
  event: Pick<EventDetail, 'registrationMode' | 'registrationStatus' | 'phase'>,
  online: boolean,
): 'disabled' | 'contact' | 'external' | 'closed' | 'full' | 'notOpen' | null {
  if (event.phase === 'ENDED' || event.registrationStatus === 'CLOSED') return 'closed';
  if (event.registrationStatus === 'FULL') return 'full';
  if (event.registrationStatus !== 'OPEN') return 'notOpen';
  if (event.registrationMode === 'EXTERNAL') return 'external';
  if (event.registrationMode === 'CONTACT') return 'contact';
  return online ? null : 'disabled';
}

export function registrationWindowClosed(reason: ReturnType<typeof registrationClosedReason>) {
  return reason === 'closed' || reason === 'full' || reason === 'notOpen';
}
