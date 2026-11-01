import {
  eventState,
  localEventDate,
  validateEventTiming,
  EventTiming,
} from '../src/domain/events/event-state';
const date = (s: string) => new Date(s);
const timing: EventTiming = {
  startAt: date('2026-04-01T00:30:00Z'),
  endAt: date('2026-04-02T00:00:00Z'),
  timezone: 'America/Los_Angeles',
  registrationMode: 'ONLINE',
  registrationOpensAt: date('2026-03-01T00:00:00Z'),
  registrationClosesAt: date('2026-03-31T00:00:00Z'),
  registrationStatusOverride: null,
  quota: 2,
};
describe('A1-23 event timing and local quarters', () => {
  test('local quarter differs from UTC at boundary and handles leap year', () => {
    expect(localEventDate(timing.startAt, timing.timezone)).toEqual({ year: 2026, quarter: 1 });
    expect(localEventDate(timing.startAt, 'Asia/Shanghai')).toEqual({ year: 2026, quarter: 2 });
    expect(localEventDate(date('2028-02-29T23:59:59Z'), 'UTC')).toEqual({ year: 2028, quarter: 1 });
  });
  test('opening/closing and phase boundaries are half open; override takes precedence', () => {
    expect(eventState(timing, 0, date('2026-02-28T23:59:59Z')).registrationStatus).toBe(
      'COMING_SOON',
    );
    expect(eventState(timing, 0, timing.registrationOpensAt!).registrationStatus).toBe('OPEN');
    expect(eventState(timing, 2, date('2026-03-02T00:00:00Z')).registrationStatus).toBe('FULL');
    expect(eventState(timing, 0, timing.registrationClosesAt!).registrationStatus).toBe('CLOSED');
    expect(eventState(timing, 0, timing.startAt).phase).toBe('ONGOING');
    expect(eventState(timing, 0, timing.endAt)).toMatchObject({
      phase: 'ENDED',
      registrationStatus: 'CLOSED',
    });
    expect(
      eventState({ ...timing, registrationStatusOverride: 'OPEN' }, 2, timing.endAt)
        .registrationStatus,
    ).toBe('OPEN');
  });
  test('contact-only quota is irrelevant; unset opening is NOT_OPEN; capacity cannot go negative', () => {
    expect(
      eventState({ ...timing, registrationMode: 'CONTACT' }, 3, date('2026-03-02T00:00:00Z')),
    ).toMatchObject({ registrationStatus: 'OPEN', quota: null, remainingQuota: null });
    expect(
      eventState({ ...timing, registrationOpensAt: null }, 0, timing.startAt).registrationStatus,
    ).toBe('NOT_OPEN');
    expect(eventState(timing, 3, timing.startAt).remainingQuota).toBe(0);
  });
  test('publication rejects invalid timezone, ordering and missing online opening', () => {
    expect(() => validateEventTiming(timing, true)).not.toThrow();
    for (const change of [
      { timezone: 'Bogus/Zone' },
      { timezone: '+08:00' },
      { endAt: timing.startAt },
      { registrationClosesAt: timing.endAt, registrationOpensAt: timing.endAt },
      { registrationClosesAt: date('2027-01-01T00:00:00Z') },
      { registrationOpensAt: null },
    ])
      expect(() => validateEventTiming({ ...timing, ...change }, true)).toThrow();
    expect(() => validateEventTiming({ ...timing, registrationOpensAt: null })).not.toThrow();
  });
});
