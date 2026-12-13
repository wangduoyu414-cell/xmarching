import { BizException } from '../../common/errors/biz.exception';
export interface EventTiming {
  startAt: Date;
  endAt: Date;
  timezone: string;
  registrationMode: 'CONTACT' | 'ONLINE' | 'EXTERNAL';
  registrationOpensAt: Date | null;
  registrationClosesAt: Date | null;
  registrationStatusOverride: 'NOT_OPEN' | 'OPEN' | 'CLOSED' | 'FULL' | null;
  quota: number | null;
}
export function localEventDate(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(date);
  return {
    year: Number(parts.find((p) => p.type === 'year')!.value),
    quarter: Math.ceil(Number(parts.find((p) => p.type === 'month')!.value) / 3),
  };
}
export function registrationStatus(row: EventTiming, occupied: number, now: Date) {
  if (now >= row.endAt) return 'CLOSED';
  if (row.registrationStatusOverride) return row.registrationStatusOverride;
  if (row.registrationOpensAt === null) return 'NOT_OPEN';
  if (now < row.registrationOpensAt) return 'COMING_SOON';
  if (row.registrationClosesAt !== null && now >= row.registrationClosesAt) return 'CLOSED';
  if (row.registrationMode === 'ONLINE' && row.quota !== null && occupied >= row.quota)
    return 'FULL';
  return 'OPEN';
}
export function eventState(row: EventTiming, occupied: number, now = new Date()) {
  const phase = now < row.startAt ? 'UPCOMING' : now < row.endAt ? 'ONGOING' : 'ENDED';
  const limited = row.registrationMode === 'ONLINE' && row.quota !== null;
  return {
    phase,
    registrationStatus: registrationStatus(row, occupied, now),
    ...localEventDate(row.startAt, row.timezone),
    quota: limited ? row.quota : null,
    remainingQuota: limited ? Math.max(0, row.quota! - occupied) : null,
  };
}
export function validateEventTiming(row: EventTiming, publishing = false) {
  const invalid = (field: string, message: string): never => {
    throw new BizException('VALIDATION_FAILED', 400, [{ field, message }]);
  };
  if (
    !Number.isFinite(row.startAt.getTime()) ||
    !Number.isFinite(row.endAt.getTime()) ||
    row.startAt >= row.endAt
  )
    invalid('endAt', 'End must be after start');
  try {
    if (/^[+-]/.test(row.timezone)) throw new Error();
    new Intl.DateTimeFormat('en', { timeZone: row.timezone }).format();
  } catch {
    invalid('timezone', 'Valid IANA timezone required');
  }
  if (
    row.registrationOpensAt &&
    row.registrationClosesAt &&
    row.registrationOpensAt >= row.registrationClosesAt
  )
    invalid('registrationClosesAt', 'Close must be after open');
  if (row.registrationClosesAt && row.registrationClosesAt > row.endAt)
    invalid('registrationClosesAt', 'Close must not be after event end');
  if (row.registrationOpensAt && row.registrationOpensAt >= row.endAt)
    invalid('registrationOpensAt', 'Open must be before event end');
  if (publishing && row.registrationMode === 'ONLINE' && !row.registrationOpensAt)
    invalid('registrationOpensAt', 'Online registration needs an opening time');
  const extra = row as EventTiming & {
    officialUrl?: string | null;
    allianceRole?: string;
    organizer?: unknown;
  };
  if (row.registrationMode === 'EXTERNAL' && !extra.officialUrl)
    invalid('officialUrl', 'External registration needs the official website');
  if (
    publishing &&
    extra.allianceRole === 'LISTED' &&
    (!extra.organizer || !Object.values(extra.organizer as object).some(Boolean))
  )
    invalid('organizer', 'Listed events need the organizer name');
}
