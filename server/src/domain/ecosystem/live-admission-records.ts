import { ulid } from 'ulid';
import { BizException } from '../../common/errors/biz.exception';
import { LiveAttendance, Prisma } from '../../generated/prisma/client';
import { assertAccount } from '../auth/account-state';
import { Principal } from '../auth/sessions';
import { AdmissionResult } from './live-admissions';
import { liveSeconds } from './live-rules';

type Tx = Prisma.TransactionClient;

export async function lockAdmissionAccounts(tx: Tx, requests: { principal: Principal }[]) {
  const ids = [...new Set(requests.map((x) => x.principal.id))].sort();
  // Overlapping rooms must acquire shared attendees in the same order.
  const users = await tx.$queryRaw<{ id: string; status: string }[]>`
    SELECT id, status FROM users WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE
  `;
  const sessionIds = [...new Set(requests.map((x) => x.principal.sessionId))].sort();
  const sessions = await tx.$queryRaw<{ id: string; userId: string; expiresAt: Date }[]>`
    SELECT id, user_id AS userId, expires_at AS expiresAt FROM user_sessions
    WHERE id IN (${Prisma.join(sessionIds)}) AND revoked_at IS NULL ORDER BY id FOR SHARE
  `;
  return requests.map(({ principal: p }) => {
    try {
      assertAccount(
        users.find((x) => x.id === p.id),
        true,
      );
      const session = sessions.find((x) => x.id === p.sessionId && x.userId === p.id);
      if (!session || session.expiresAt <= new Date()) return new BizException('UNAUTHENTICATED');
      return session.expiresAt;
    } catch (error) {
      if (error instanceof BizException) return error;
      throw error;
    }
  });
}

export async function lockLiveRoom(tx: Tx, id: string, exclusive: boolean) {
  const [room] = await tx.$queryRaw<{ status: string; endAt: Date }[]>`
    SELECT status, end_at AS endAt FROM live_sessions WHERE id=${id}
    ${exclusive ? Prisma.sql`FOR UPDATE` : Prisma.sql`FOR SHARE`}
  `;
  if (!room || room.status !== 'LIVE' || room.endAt <= new Date())
    throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'LIVE_NOT_ACTIVE' });
  return room.endAt;
}

export function occupiesSeat(row: LiveAttendance | undefined | null, cutoff: Date) {
  return !!row && !row.leftAt && row.lastSeenAt >= cutoff;
}

export async function recordAdmissions(
  tx: Tx,
  sessionId: string,
  prepared: AdmissionResult[],
  accounts: (Date | BizException)[],
  previous: Map<string, LiveAttendance>,
  capacity: number,
) {
  const endAt = await lockLiveRoom(tx, sessionId, true);
  const now = new Date();
  const cutoff = new Date(+now - 90000);
  const needsSeat = prepared.some(
    (row) => !(row instanceof BizException) && !occupiesSeat(previous.get(row.userId), cutoff),
  );
  let occupied = needsSeat
    ? await tx.liveAttendance.count({
        where: { sessionId, leftAt: null, lastSeenAt: { gte: cutoff } },
      })
    : 0;
  const accepted = new Set<string>();
  const creates: Prisma.LiveAttendanceCreateManyInput[] = [];
  const updates: string[] = [];
  const results = prepared.map((row, i): AdmissionResult => {
    if (row instanceof BizException) return row;
    const expires = accounts[i];
    if (expires instanceof BizException) return expires;
    if (expires <= now) return new BizException('UNAUTHENTICATED');
    if (row.expiresAt && Date.parse(row.expiresAt) <= +now)
      return new BizException('UPSTREAM_UNAVAILABLE', 503, { reason: 'RTC_CREDENTIALS_INVALID' });
    const { userId } = row;
    const old = previous.get(userId);
    if (!accepted.has(userId)) {
      if (!occupiesSeat(old, cutoff)) {
        if (row.role !== 'HOST' && row.role !== 'ASSISTANT' && occupied >= capacity)
          return new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'LIVE_CAPACITY' });
        occupied++;
      }
      accepted.add(userId);
      if (old) updates.push(old.id);
      else
        creates.push({
          id: ulid(),
          sessionId,
          userId,
          joinedAt: now,
          lastSeenAt: now,
          quizResults: [],
        });
    }
    return row;
  });
  if (creates.length) await tx.liveAttendance.createMany({ data: creates });
  if (updates.length)
    await tx.liveAttendance.updateMany({
      where: { id: { in: updates } },
      data: { lastSeenAt: now, leftAt: null },
    });
  if (endAt <= new Date())
    throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'LIVE_NOT_ACTIVE' });
  return results;
}

export async function recordHeartbeats(
  tx: Tx,
  id: string,
  principals: Principal[],
  accounts: (Date | BizException)[],
  previous: Map<string, LiveAttendance>,
) {
  const endAt = await lockLiveRoom(tx, id, false);
  const now = new Date();
  const cutoff = new Date(+now - 90000);
  const updates = new Map<number, Set<string>>();
  const results = principals.map((p, index) => {
    const valid = accounts[index];
    if (valid instanceof BizException) return valid;
    if (valid <= now) return new BizException('UNAUTHENTICATED');
    const old = previous.get(p.id);
    if (!old || old.leftAt || old.micStatus === 'REMOVED')
      return new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'JOIN_REQUIRED' });
    // Expired seats must use the exclusive capacity check in the single-record transaction.
    if (!occupiesSeat(old, cutoff)) return null;
    const seconds = liveSeconds(old.lastSeenAt, now);
    const rows = updates.get(seconds) ?? new Set<string>();
    rows.add(old.id);
    updates.set(seconds, rows);
    return { ...old, lastSeenAt: now, presentSeconds: old.presentSeconds + seconds };
  });
  for (const [seconds, ids] of updates) {
    const updated = await tx.liveAttendance.updateMany({
      where: { sessionId: id, id: { in: [...ids] }, leftAt: null, micStatus: { not: 'REMOVED' } },
      data: { lastSeenAt: now, presentSeconds: { increment: seconds }, version: { increment: 1 } },
    });
    if (updated.count !== ids.size) throw new BizException('VERSION_CONFLICT');
  }
  if (endAt <= new Date())
    throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'LIVE_NOT_ACTIVE' });
  return results;
}
