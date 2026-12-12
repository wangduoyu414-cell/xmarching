import { describe, expect, it } from 'vitest';
import { registrationClosedReason } from './event-registration';

describe('registration availability shared by detail and registration routes', () => {
  const event = {
    registrationMode: 'ONLINE',
    registrationStatus: 'OPEN',
    phase: 'UPCOMING',
  } as const;

  it('allows online entry only while available, including an ongoing event', () => {
    expect(registrationClosedReason(event, true)).toBeNull();
    expect(registrationClosedReason({ ...event, phase: 'ONGOING' }, true)).toBeNull();
    expect(registrationClosedReason(event, false)).toBe('disabled');
    expect(registrationClosedReason({ ...event, phase: 'ENDED' }, true)).toBe('closed');
  });

  it.each(['CONTACT', 'EXTERNAL'] as const)(
    'keeps %s registration on its own entry path',
    (registrationMode) => {
      expect(registrationClosedReason({ ...event, registrationMode }, true)).toBe('contact');
    },
  );

  it.each([
    ['NOT_OPEN', 'notOpen'],
    ['FULL', 'full'],
    ['CLOSED', 'closed'],
  ] as const)('explains %s without offering a registration form', (registrationStatus, reason) => {
    expect(registrationClosedReason({ ...event, registrationStatus }, true)).toBe(reason);
  });
});
