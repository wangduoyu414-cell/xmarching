import { teachingPeriod } from '../src/domain/courses/teaching-reports';
describe('teaching report calendar boundaries', () => {
  it('uses inclusive Beijing days, including leap day', () => {
    const p = teachingPeriod('2024-02-29', '2024-03-01', '2024-03-01');
    expect(p.start.toISOString()).toBe('2024-02-28T16:00:00.000Z');
    expect(p.end.toISOString()).toBe('2024-03-01T16:00:00.000Z');
  });
  it('rejects impossible, future, reversed and oversized ranges', () => {
    for (const [from, to] of [
      ['2024-02-30', '2024-03-01'],
      ['2024-03-02', '2024-03-03'],
      ['2024-03-01', '2024-02-29'],
      ['2022-01-01', '2024-03-01'],
    ])
      expect(() => teachingPeriod(from, to, '2024-03-01')).toThrow();
  });
});
