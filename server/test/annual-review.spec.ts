import { annualRange, annualReady, annualYear } from '../src/domain/ecosystem/annual-data';

test('annual eligibility and aggregation boundaries use Beijing calendar time', () => {
  expect(annualReady(2026, new Date('2026-11-30T15:59:59Z'))).toBe(false);
  expect(annualReady(2026, new Date('2026-11-30T16:00:00Z'))).toBe(true);
  expect(annualRange(2026)).toEqual({
    gte: new Date('2025-12-31T16:00:00Z'),
    lt: new Date('2026-12-31T16:00:00Z'),
  });
  expect(annualYear('2027', new Date('2026-12-31T16:00:00Z'))).toBe(2027);
  for (const year of ['NaN', '2026.5', '1899', '2200'])
    expect(() => annualYear(year, new Date('2026-11-01'))).toThrow();
});
