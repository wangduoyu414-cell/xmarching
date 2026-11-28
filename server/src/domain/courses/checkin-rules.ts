import { BizException } from '../../common/errors/biz.exception';
const DAY = 86400000;
export const beijingDay = (now = new Date()) =>
  new Date(+now + 8 * 3600000).toISOString().slice(0, 10);
export function dayNumber(day: string): number {
  const n = Date.parse(day + 'T00:00:00Z');
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !Number.isFinite(n) ||
    new Date(n).toISOString().slice(0, 10) !== day
  )
    throw new BizException('VALIDATION_FAILED', 400, { field: 'date' });
  return n / DAY;
}
export const dayString = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
export function checkInDate(day: string, makeupDays: number, today = beijingDay()) {
  const delta = dayNumber(today) - dayNumber(day);
  if (delta < 0 || delta > makeupDays)
    throw new BizException('VALIDATION_FAILED', 400, { reason: 'CHECKIN_DATE_OUTSIDE_WINDOW' });
  return day;
}
export function attendanceDays(day: string, trainingDays: string, today = beijingDay()) {
  const n = dayNumber(day),
    monday = n - ((new Date(n * DAY).getUTCDay() + 6) % 7),
    cutoff = dayNumber(today);
  return Array.from({ length: 7 }, (_, i) => monday + i)
    .filter(
      (n) =>
        n <= cutoff &&
        (trainingDays === 'EVERY_DAY' ||
          (trainingDays === 'WEEKDAYS' ? n - monday < 5 : n - monday >= 5)),
    )
    .map(dayString);
}
export function attendanceRate(expected: number, checkedIn: number, leaveCount: number) {
  const required = Math.max(0, expected - leaveCount);
  return {
    required,
    attendanceRate: required
      ? Math.round((Math.min(checkedIn, required) / required) * 10000) / 100
      : 0,
  };
}
