import { ulid } from 'ulid';
import { Prisma, GroupActivation, LearnPackage } from '../../generated/prisma/client';
import { currentMemberWhere } from '../ecosystem/activity-facts';
export type LearningTx = Prisma.TransactionClient;
export type PackageSnapshot = Pick<
  LearnPackage,
  'id' | 'name' | 'resourceType' | 'monthlyPrice' | 'currency' | 'version'
> & { resourceIds: string[] };
export const packageSnapshot = (p: LearnPackage): PackageSnapshot => ({
  id: p.id,
  name: p.name,
  resourceType: p.resourceType,
  resourceIds: p.resourceIds as string[],
  monthlyPrice: p.monthlyPrice,
  currency: p.currency,
  version: p.version,
});
export function addLearningMonths(at: Date, months: number) {
  const result = new Date(at),
    day = at.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const last = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(day, last));
  return result;
}
export const iosWechat = (ua: string) =>
  /MicroMessenger/i.test(ua) &&
  (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && /Mobile/i.test(ua)));
export async function grantLearning(
  tx: LearningTx,
  userId: string,
  p: PackageSnapshot,
  source: string,
  sourceId: string,
  validFrom: Date,
  validTo: Date,
) {
  await tx.entitlement.createMany({
    data: p.resourceIds.map((resourceId) => ({
      id: ulid(),
      userId,
      packageId: p.id,
      resourceType: p.resourceType,
      resourceId,
      source,
      sourceId,
      validFrom,
      validTo,
    })),
    skipDuplicates: true,
  });
  if (source === 'GROUP')
    await tx.entitlement.updateMany({
      where: { userId, source, sourceId },
      data: { status: 'ACTIVE', validFrom, validTo },
    });
}
export async function groupEligible(
  tx: LearningTx,
  g: Pick<GroupActivation, 'buyerType' | 'buyerId'>,
  userId?: string,
) {
  const teams = await tx.team.findMany({
    where: {
      deletedAt: null,
      ...(g.buyerType === 'TEAM' ? { id: g.buyerId } : { schoolId: g.buyerId }),
    },
    select: { id: true, schoolId: true },
  });
  if (
    g.buyerType === 'SCHOOL' &&
    !(await tx.school.count({ where: { id: g.buyerId, status: 'ACTIVE' } }))
  )
    return [];
  const validTeams: string[] = [];
  for (const t of teams)
    if (!t.schoolId || (await tx.school.count({ where: { id: t.schoolId, status: 'ACTIVE' } })))
      validTeams.push(t.id);
  const members = await tx.teamMember.findMany({
    where: {
      ...currentMemberWhere(userId ?? ''),
      userId: userId ?? { not: null },
      teamId: { in: validTeams },
      role: { in: ['MEMBER', 'SECTION_LEADER', 'LEADER'] },
    },
    select: { userId: true },
  });
  const affiliates =
    g.buyerType === 'SCHOOL'
      ? await tx.schoolAffiliation.findMany({
          where: { schoolId: g.buyerId, userId, status: 'APPROVED' },
          select: { userId: true },
        })
      : [];
  const ids = [
    ...new Set([...members, ...affiliates].flatMap((r) => (r.userId ? [r.userId] : []))),
  ];
  return (
    await tx.user.findMany({
      where: { id: { in: ids }, status: 'ACTIVE' },
      select: { id: true },
      orderBy: { id: 'asc' },
    })
  ).map((u) => u.id);
}
export async function syncGroup(tx: LearningTx, id: string) {
  await tx.$queryRaw`SELECT id FROM group_activations WHERE id=${id} FOR UPDATE`;
  const g = await tx.groupActivation.findUnique({ where: { id } });
  if (!g) return;
  const eligible =
    g.status === 'ACTIVE' && g.validTo > new Date() ? await groupEligible(tx, g) : [];
  const seats = await tx.groupSeat.findMany({ where: { groupId: id } });
  const remaining = seats.filter((s) => eligible.includes(s.userId)).map((s) => s.userId);
  const revoked = seats.filter((s) => !eligible.includes(s.userId)).map((s) => s.userId);
  if (revoked.length) {
    await tx.groupSeat.deleteMany({ where: { groupId: id, userId: { in: revoked } } });
    await tx.entitlement.updateMany({
      where: { source: 'GROUP', sourceId: id, userId: { in: revoked } },
      data: { status: 'REVOKED' },
    });
  }
  const added = eligible
    .filter((u) => !remaining.includes(u))
    .slice(0, Math.max(0, g.seats - remaining.length));
  if (added.length)
    await tx.groupSeat.createMany({
      data: added.map((userId) => ({ groupId: id, userId })),
      skipDuplicates: true,
    });
  const snapshot = g.snapshot as unknown as PackageSnapshot;
  const assigned = [...remaining, ...added];
  const data = added.flatMap((userId) =>
    snapshot.resourceIds.map((resourceId) => ({
      id: ulid(),
      userId,
      packageId: g.packageId,
      resourceType: snapshot.resourceType,
      resourceId,
      source: 'GROUP',
      sourceId: id,
      validFrom: g.validFrom,
      validTo: g.validTo,
    })),
  );
  for (let offset = 0; offset < data.length; offset += 500)
    await tx.entitlement.createMany({
      data: data.slice(offset, offset + 500),
      skipDuplicates: true,
    });
  if (assigned.length)
    await tx.entitlement.updateMany({
      where: { source: 'GROUP', sourceId: id, userId: { in: assigned } },
      data: { status: 'ACTIVE', validFrom: g.validFrom, validTo: g.validTo },
    });
  if (g.usedSeats !== remaining.length + added.length)
    await tx.groupActivation.update({
      where: { id },
      data: { usedSeats: remaining.length + added.length },
    });
}
export async function syncUserGroups(tx: LearningTx, userId: string) {
  const members = await tx.teamMember.findMany({
    where: currentMemberWhere(userId),
    select: { teamId: true },
  });
  const teams = await tx.team.findMany({
    where: { id: { in: members.map((m) => m.teamId) }, deletedAt: null },
    select: { id: true, schoolId: true },
  });
  const schools = await tx.schoolAffiliation.findMany({
    where: { userId, status: 'APPROVED' },
    select: { schoolId: true },
  });
  const seats = await tx.groupSeat.findMany({ where: { userId }, select: { groupId: true } });
  const groups = await tx.groupActivation.findMany({
    where: {
      OR: [
        { id: { in: seats.map((s) => s.groupId) } },
        {
          status: 'ACTIVE',
          validTo: { gt: new Date() },
          buyerType: 'TEAM',
          buyerId: { in: teams.map((t) => t.id) },
        },
        {
          status: 'ACTIVE',
          validTo: { gt: new Date() },
          buyerType: 'SCHOOL',
          buyerId: {
            in: [
              ...schools.map((s) => s.schoolId),
              ...teams.flatMap((t) => (t.schoolId ? [t.schoolId] : [])),
            ],
          },
        },
      ],
    },
    orderBy: { id: 'asc' },
    select: { id: true },
  });
  for (const g of groups) await syncGroup(tx, g.id);
}
export async function effectiveLearning(tx: LearningTx, userId: string) {
  const now = new Date();
  const rows = await tx.entitlement.findMany({
    where: { userId, status: 'ACTIVE', validFrom: { lte: now }, validTo: { gt: now } },
    orderBy: { validTo: 'desc' },
  });
  const groupIds = [...new Set(rows.filter((r) => r.source === 'GROUP').map((r) => r.sourceId))];
  const validGroups = new Set<string>();
  for (const id of groupIds) {
    const group = await tx.groupActivation.findUnique({ where: { id } });
    if (
      group?.status === 'ACTIVE' &&
      group.validFrom <= now &&
      group.validTo > now &&
      (await groupEligible(tx, group, userId)).includes(userId)
    )
      validGroups.add(id);
  }
  return rows.filter((r) => r.source !== 'GROUP' || validGroups.has(r.sourceId));
}
