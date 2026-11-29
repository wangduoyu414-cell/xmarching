import { BizException } from '../../common/errors/biz.exception';
export function liveWindow(start: Date, end: Date) {
  if (
    !Number.isFinite(+start) ||
    !Number.isFinite(+end) ||
    +end <= +start ||
    +end - +start > 24 * 3600000
  )
    throw new BizException('VALIDATION_FAILED');
}
/** Count only short, server-timed intervals. A reconnect cannot claim the disconnected gap. */
export function liveSeconds(lastSeenAt: Date, now: Date) {
  const gap = Math.floor((+now - +lastSeenAt) / 1000);
  return gap >= 0 && gap <= 90 ? gap : 0;
}
