import { campDates, campStatus } from '../src/domain/courses/camp-rules';
test('camp windows reject inverted or invalid dates', () => {
  expect(() => campDates('bad', '2026-12-01')).toThrow();
  expect(() => campDates('2026-12-02', '2026-12-01')).toThrow();
  expect(campDates('2026-11-01', '2026-12-01').endAt.toISOString()).toBe(
    '2026-12-01T00:00:00.000Z',
  );
});
test('capacity and expiry determine enrollment availability without changing draft state', () => {
  const now = new Date('2026-11-28'),
    end = new Date('2026-12-01');
  expect(campStatus('OPEN', end, 0, 0, now)).toBe('FULL');
  expect(campStatus('OPEN', end, 1, 1, now)).toBe('FULL');
  expect(campStatus('OPEN', end, 0, 1, now)).toBe('OPEN');
  expect(campStatus('OPEN', now, 0, 1, now)).toBe('CLOSED');
  expect(campStatus('DRAFT', now, 0, 1, now)).toBe('DRAFT');
});
