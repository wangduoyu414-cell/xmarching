import { BizException } from '../../common/errors/biz.exception';
export function campDates(startAt: string | Date, endAt: string | Date) {
  const start = new Date(startAt),
    end = new Date(endAt);
  if (!Number.isFinite(+start) || !Number.isFinite(+end) || start >= end)
    throw new BizException('VALIDATION_FAILED');
  return { startAt: start, endAt: end };
}
export function campStatus(
  status: string,
  endAt: Date,
  count: number,
  capacity: number,
  now = new Date(),
) {
  if (status === 'DRAFT') return 'DRAFT';
  if (status === 'CLOSED' || endAt <= now) return 'CLOSED';
  return count >= capacity ? 'FULL' : 'OPEN';
}
