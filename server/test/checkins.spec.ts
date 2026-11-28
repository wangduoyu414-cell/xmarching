import {
  attendanceDays,
  attendanceRate,
  beijingDay,
  checkInDate,
  dayNumber,
} from '../src/domain/courses/checkin-rules';
test('attendance uses Beijing calendar weeks, elapsed training days and a bounded makeup window', () => {
  expect(beijingDay(new Date('2026-11-27T16:00:00Z'))).toBe('2026-11-28');
  expect(attendanceDays('2026-11-28', 'WEEKDAYS', '2026-11-28')).toEqual([
    '2026-11-23',
    '2026-11-24',
    '2026-11-25',
    '2026-11-26',
    '2026-11-27',
  ]);
  expect(attendanceDays('2026-11-28', 'WEEKENDS', '2026-11-28')).toEqual(['2026-11-28']);
  expect(checkInDate('2026-11-21', 7, '2026-11-28')).toBe('2026-11-21');
  expect(() => checkInDate('2026-11-20', 7, '2026-11-28')).toThrow();
  expect(() => checkInDate('2026-11-29', 7, '2026-11-28')).toThrow();
  expect(() => dayNumber('2026-02-30')).toThrow();
  expect(attendanceRate(10, 1, 5)).toEqual({ required: 5, attendanceRate: 20 });
  expect(attendanceRate(5, 0, 5)).toEqual({ required: 0, attendanceRate: 0 });
});
