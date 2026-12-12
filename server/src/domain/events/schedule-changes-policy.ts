import type { Event, EventScheduleReceipt, Registration } from '../../generated/prisma/client';

export const scheduleRegistrationStatuses: Registration['status'][] = [
  'SUBMITTED',
  'AWAITING_PAYMENT',
  'CONFIRMED',
];

type ScheduleEvent = Pick<Event, 'deletedAt' | 'status'>;
type Recipient = Pick<Registration, 'id' | 'userId' | 'teamId' | 'submittedAt'>;

export function scheduleOpen(event: ScheduleEvent) {
  return !event.deletedAt && event.status === 'PUBLISHED';
}

/** Call with a current, active registration for this event. Re-submission and
 * team reassignment must not transfer any history to a different recipient. */
export function receiptState(
  event: ScheduleEvent,
  receipt: EventScheduleReceipt,
  entry: Recipient | undefined,
  changedAt: Date,
) {
  if (
    !entry ||
    receipt.userId !== entry.userId ||
    receipt.registrationId !== entry.id ||
    receipt.teamId !== entry.teamId ||
    changedAt < entry.submittedAt
  )
    return 'UNRELATED';
  if (!scheduleOpen(event)) return 'CLOSED';
  // Replaying a successful acknowledgement remains idempotent even after a newer change.
  if (receipt.acknowledgedAt) return 'ACKNOWLEDGED';
  if (receipt.supersededAt) return 'SUPERSEDED';
  return 'PENDING';
}
