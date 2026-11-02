import { Prisma } from '../generated/prisma/client';
import { BizException } from './errors/biz.exception';
export function businessRange(q: { from?: string; to?: string }): Prisma.DateTimeFilter {
  const dateOnly = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
  for (const s of [q.from, q.to])
    if (s && !dateOnly(s) && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s))
      throw new BizException('VALIDATION_FAILED');
  const from = q.from ? new Date(q.from + (dateOnly(q.from) ? 'T00:00:00+08:00' : '')) : undefined;
  const to = q.to
    ? new Date(
        new Date(q.to + (dateOnly(q.to) ? 'T00:00:00+08:00' : '')).getTime() +
          (dateOnly(q.to) ? 86400000 : 0),
      )
    : undefined;
  if (
    (from && !Number.isFinite(+from)) ||
    (to && !Number.isFinite(+to)) ||
    (from && to && (dateOnly(q.to!) ? from >= to : from > to))
  )
    throw new BizException('VALIDATION_FAILED');
  return {
    ...(from ? { gte: from } : {}),
    ...(to ? (dateOnly(q.to!) ? { lt: to } : { lte: to }) : {}),
  };
}
