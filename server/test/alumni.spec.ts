import { alumniWeek, graduationDate } from '../src/domain/ecosystem/alumni';
test('graduation dates reject future and invalid dates', () => {
  const now = new Date('2026-11-29T00:00:00Z');
  expect(graduationDate(undefined, now)).toBe(now);
  expect(graduationDate('2025-07-01T00:00:00Z', now).getUTCFullYear()).toBe(2025);
  for (const date of ['bad', '2027-01-01T00:00:00Z'])
    expect(() => graduationDate(date, now)).toThrow();
});
test('weekly alumni digest changes weeks at Beijing Monday midnight', () => {
  expect(alumniWeek(new Date('2026-11-29T15:59:59Z'))).toBe('2026-11-23');
  expect(alumniWeek(new Date('2026-11-29T16:00:00Z'))).toBe('2026-11-30');
});
