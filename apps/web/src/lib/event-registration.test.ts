import { describe, expect, it } from 'vitest';
import { registrationClosedReason, registrationWindowClosed } from './event-registration';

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
      const expected = registrationMode === 'CONTACT' ? 'contact' : 'external';
      for (const online of [true, false]) {
        const reason = registrationClosedReason({ ...event, registrationMode }, online);
        expect(reason).toBe(expected);
        expect(registrationWindowClosed(reason)).toBe(false);
      }
    },
  );

  it.each([
    ['NOT_OPEN', 'notOpen'],
    ['COMING_SOON', 'notOpen'],
    ['FULL', 'full'],
    ['CLOSED', 'closed'],
  ] as const)('explains %s without offering a registration form', (registrationStatus, reason) => {
    for (const registrationMode of ['CONTACT', 'EXTERNAL', 'ONLINE'] as const) {
      for (const online of [true, false]) {
        const unavailable = { ...event, registrationStatus, registrationMode };
        const actual = registrationClosedReason(unavailable, online);
        expect(actual).toBe(reason);
        expect(registrationWindowClosed(actual)).toBe(true);
        expect(registrationClosedReason({ ...unavailable, phase: 'ENDED' }, online)).toBe('closed');
      }
    }
  });
});
