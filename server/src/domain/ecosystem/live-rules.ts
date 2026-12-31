import type { LiveProvider } from '../../infra/live-provider';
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
  const elapsed = +now - +lastSeenAt;
  return elapsed >= 0 && elapsed <= 90000 ? Math.floor(elapsed / 1000) : 0;
}

export function assertLiveTicket(
  ticket: Awaited<ReturnType<LiveProvider['credentials']>> | null,
  provider: LiveProvider['provider'],
  sessionId: string,
) {
  if (
    !ticket ||
    !ticket.sdkAppId ||
    !ticket.userSig ||
    ticket.roomId !== sessionId ||
    !(Date.parse(ticket.expiresAt) > Date.now()) ||
    (ticket.provider === 'TRTC' && !ticket.privateMapKey) ||
    (provider === 'TRTC' && ticket.provider !== 'TRTC')
  )
    throw new BizException('UPSTREAM_UNAVAILABLE', 503, { reason: 'RTC_CREDENTIALS_INVALID' });
}
