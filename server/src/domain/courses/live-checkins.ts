import { ulid } from 'ulid';
import { Prisma } from '../../generated/prisma/client';
import { currentMemberWhere } from '../ecosystem/activity-facts';
import type { GraphTx } from '../ecosystem/graph-access';

type Day = {
  userId: string;
  scopeKey: string;
  teamId?: string;
  sectionCode?: string | null;
};

export async function liveDays(
  tx: GraphTx,
  userIds: string[],
  teamId: string | undefined,
  at: Date,
) {
  const members = teamId
    ? await tx.teamMember.findMany({
        where: { teamId, ...currentMemberWhere({ in: userIds }, at) },
        select: { userId: true, role: true, sectionCode: true },
      })
    : [];
  const days: Day[] = [];
  const individual = new Set<string>();
  for (const userId of userIds) {
    const matches = members.filter((m) => m.userId === userId);
    if (!teamId || !matches.length) {
      days.push({ userId, scopeKey: 'SELF:' + userId });
      continue;
    }
    // Ambiguous roles need the same individual membership check as manual attendance.
    if (matches.length !== 1 || !['MEMBER', 'SECTION_LEADER', 'LEADER'].includes(matches[0].role)) {
      individual.add(userId);
      continue;
    }
    days.push({ userId, teamId, sectionCode: matches[0].sectionCode, scopeKey: 'TEAM:' + teamId });
  }
  return { days, individual };
}

export async function writeLiveDays(tx: GraphTx, days: Day[], date: string) {
  if (!days.length) return [];
  const existing = await tx.checkIn.findMany({
    where: {
      date,
      userId: { in: days.map((d) => d.userId) },
      scopeKey: { in: days.map((d) => d.scopeKey) },
    },
    select: { userId: true, scopeKey: true },
  });
  const fresh = days.filter(
    (d) => !existing.some((c) => c.userId === d.userId && c.scopeKey === d.scopeKey),
  );
  if (!fresh.length) return [];
  const ids = fresh.map((d) => d.userId);
  // Another scope can already have credited today. Count the other dates exactly once.
  const history = await tx.$queryRaw<{ userId: string; days: bigint }[]>`
    SELECT user_id AS userId, COUNT(DISTINCT date) AS days FROM check_ins
    WHERE user_id IN (${Prisma.join(ids)}) AND date <> ${date} GROUP BY user_id
  `;
  const totals = new Map(history.map((h) => [h.userId, Number(h.days)]));
  const definitions = await tx.stampDef.findMany({
    where: { enabled: true, checkInDays: { lte: Math.max(0, ...totals.values()) + 1 } },
    select: { code: true, checkInDays: true },
  });
  const awarded = definitions.length
    ? await tx.stampAward.findMany({
        where: { userId: { in: ids }, stampCode: { in: definitions.map((d) => d.code) } },
        select: { userId: true, stampCode: true },
      })
    : [];
  const data = fresh.map((d) => ({
    ...d,
    id: ulid(),
    date,
    method: 'LIVE',
    completion: 100,
    proof: 'LIVE_ATTENDANCE',
    campId: d.teamId ? null : 'SELF_STUDY',
    stampCodes: definitions
      .filter(
        (def) =>
          def.checkInDays <= (totals.get(d.userId) ?? 0) + 1 &&
          !awarded.some((a) => a.userId === d.userId && a.stampCode === def.code),
      )
      .map((def) => def.code),
  }));
  await tx.checkIn.createMany({ data });
  const awards = data.flatMap((d) =>
    d.stampCodes.map((stampCode) => ({ userId: d.userId, stampCode })),
  );
  if (awards.length) await tx.stampAward.createMany({ data: awards, skipDuplicates: true });
  return data;
}
