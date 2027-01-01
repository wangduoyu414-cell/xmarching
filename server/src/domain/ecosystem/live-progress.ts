import { BizException } from '../../common/errors/biz.exception';
import { LiveAttendance, LiveSession, Prisma } from '../../generated/prisma/client';
import type { Principal } from '../auth/sessions';
import { lockLiveRoom, occupiesSeat } from './live-admission-records';
import { liveSeconds } from './live-rules';
import type { LiveAttendanceInputDto, LiveQuizInputDto } from './live.dto';

export type ProgressRequest = {
  principal: Principal;
  checkIn: boolean;
  input: LiveAttendanceInputDto;
};

export function liveAnswers(room: LiveSession, old: LiveAttendance, input: LiveAttendanceInputDto) {
  if (!Array.isArray(old.quizResults)) throw new BizException('VERSION_CONFLICT');
  const results = [
    ...(old.quizResults as unknown as { id: string; answerIndex: number; correct: boolean }[]),
  ];
  for (const answer of input.quizAnswers ?? []) {
    const quiz = (room.quizzes as unknown as LiveQuizInputDto[]).find((q) => q.id === answer.id);
    if (!quiz || answer.answerIndex >= quiz.options.length)
      throw new BizException('VALIDATION_FAILED');
    if (!results.some((a) => a.id === answer.id))
      results.push({ ...answer, correct: answer.answerIndex === quiz.correctIndex });
  }
  return results;
}

export async function planProgress(
  tx: Prisma.TransactionClient,
  room: LiveSession,
  group: ProgressRequest[],
  accounts: (Date | BizException)[],
  previous: Map<string, LiveAttendance>,
  staff: Set<string>,
  limitsForRoom: () => Promise<{ capacity: number; attendanceSeconds: number }>,
) {
  const cutoffBeforeLock = new Date(Date.now() - 90000);
  const recover = [...previous.values()].some((r) => !r.leftAt && r.lastSeenAt < cutoffBeforeLock);
  const signing = group.some((r) => r.checkIn && !previous.get(r.principal.id)?.checkedIn);
  const limits = recover || signing ? await limitsForRoom() : undefined;
  // Choose the lock mode before taking any room lock. A shared reader never upgrades.
  const endAt = await lockLiveRoom(tx, room.id, recover);
  const now = new Date();
  const cutoff = new Date(+now - 90000);
  let occupied = recover
    ? await tx.liveAttendance.count({
        where: { sessionId: room.id, leftAt: null, lastSeenAt: { gte: cutoff } },
      })
    : 0;
  const first: string[] = [];
  const accepted = new Set<string>();
  const results = group.map(
    ({ principal, checkIn, input }, i): LiveAttendance | BizException | null => {
      const account = accounts[i];
      if (account instanceof BizException) return account;
      if (account <= now) return new BizException('UNAUTHENTICATED');
      const old = previous.get(principal.id);
      if (!old || old.leftAt || old.micStatus === 'REMOVED')
        return new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'JOIN_REQUIRED' });
      if (accepted.has(principal.id)) return null;
      const expired = !occupiesSeat(old, cutoffBeforeLock);
      if (!expired && !occupiesSeat(old, cutoff))
        return new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'JOIN_REQUIRED' });
      if (expired && (!limits || !recover)) return null;
      if (expired && limits && !staff.has(principal.id) && occupied >= limits.capacity)
        return new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'LIVE_CAPACITY' });
      const seconds = old.presentSeconds + liveSeconds(old.lastSeenAt, now);
      try {
        const quizResults = liveAnswers(room, old, input);
        if (checkIn && !old.checkedIn) {
          if (!limits || seconds < limits.attendanceSeconds)
            return new BizException('INVALID_STATE_TRANSITION', 409, {
              reason: 'LIVE_ATTENDANCE_REQUIRED',
            });
          if (room.scopeType === 'CAMP' || (expired && room.scopeType === 'TEAM')) return null;
          first.push(principal.id);
        }
        if (expired) occupied++;
        accepted.add(principal.id);
        return {
          ...old,
          presentSeconds: seconds,
          lastSeenAt: now,
          checkedIn: old.checkedIn || checkIn,
          followAlongCompletion:
            input.followAlongCompletion === undefined
              ? old.followAlongCompletion
              : input.followAlongCompletion,
          quizResults,
        };
      } catch (error) {
        if (error instanceof BizException) return error;
        throw error;
      }
    },
  );
  return { first, results, now, endAt };
}

export async function saveProgress(
  tx: Prisma.TransactionClient,
  sessionId: string,
  rows: LiveAttendance[],
  now: Date,
) {
  if (!rows.length) return;
  const cases = (value: (row: LiveAttendance) => Prisma.Sql) =>
    Prisma.join(
      rows.map((row) => Prisma.sql`WHEN ${row.id} THEN ${value(row)}`),
      ' ',
    );
  const count = await tx.$executeRaw`
    UPDATE live_attendance SET last_seen_at=${now}, version=version+1,
      present_seconds=CASE id ${cases((row) => Prisma.sql`${row.presentSeconds}`)} END,
      checked_in=CASE id ${cases((row) => Prisma.sql`${row.checkedIn}`)} END,
      follow_along_completion=CASE id ${cases((row) => Prisma.sql`${row.followAlongCompletion}`)} END,
      quiz_results=CASE id ${cases((row) => Prisma.sql`CAST(${JSON.stringify(row.quizResults)} AS JSON)`)} END
    WHERE session_id=${sessionId} AND id IN (${Prisma.join(rows.map((row) => row.id))})
      AND left_at IS NULL AND mic_status <> 'REMOVED'
  `;
  if (count !== rows.length) throw new BizException('VERSION_CONFLICT');
}
