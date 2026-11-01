import { createHmac } from 'node:crypto';
import { Env } from '../../config/env';
import { BizException } from '../../common/errors/biz.exception';
import { businessDate } from '../site/settings';
export function normalizeIdentity(type: string, input: string) {
  let value = input.replace(/\s/g, '');
  let valid = false;
  if (type === 'ID_CARD') {
    value = value.toUpperCase();
    if (/^\d{17}[\dX]$/.test(value)) {
      const date = `${value.slice(6, 10)}-${value.slice(10, 12)}-${value.slice(12, 14)}`;
      const parsed = new Date(date + 'T00:00:00Z');
      const weights = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
      const check = '10X98765432'[
        weights.reduce((sum, w, i) => sum + w * Number(value[i]), 0) % 11
      ];
      valid =
        Number.isFinite(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === date &&
        check === value[17];
    }
  } else if (type === 'PASSPORT') {
    value = value.toUpperCase();
    valid = /^[A-Z0-9]{5,20}$/.test(value);
  } else if (type === 'OTHER') valid = /^[A-Za-z0-9-]{4,30}$/.test(value);
  if (!valid)
    throw new BizException('VALIDATION_FAILED', 400, [
      { field: 'idNumber', message: 'Invalid identity document' },
    ]);
  return value;
}
export function identityHash(type: string, value: string, env: Env) {
  return createHmac('sha256', env.get('HASH_PEPPER')).update(`${type}:${value}`).digest('hex');
}
export function maskIdentity(type: string, value: string) {
  return type === 'ID_CARD'
    ? value.slice(0, 4) + '*'.repeat(10) + value.slice(-4)
    : value.slice(0, 2) +
        '*'.repeat(Math.max(1, value.length - 5)) +
        value.slice(-Math.min(3, value.length - 3));
}
export function membershipEnd(now: Date, months: number | null) {
  if (months === null) return null;
  const [year, month, day] = businessDate(now).split('-').map(Number);
  const first = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return new Date(
    `${first.toISOString().slice(0, 7)}-${String(Math.min(day, lastDay)).padStart(2, '0')}T23:59:59+08:00`,
  );
}
