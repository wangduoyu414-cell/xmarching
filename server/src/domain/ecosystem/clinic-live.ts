import { Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { certifiedCommunityUser } from './community-scope';
type Tx = Prisma.TransactionClient;
export function clinicLiveOpen(status: string) {
  return status === 'OPEN' || status === 'PUBLISHED';
}
export async function clinicLiveAudience(tx: Tx, liveSessionId: string, userId?: string) {
  const clinic = await tx.clinicSession.findUnique({ where: { liveSessionId } });
  if (!clinic) return true;
  if (
    !clinicLiveOpen(clinic.status) ||
    !(await tx.featureFlag.findUnique({ where: { key: 'community' } }))?.enabled
  )
    return false;
  return clinic.audience === 'PUBLIC' || !!(userId && (await certifiedCommunityUser(tx, userId)));
}
export async function clinicLiveExclusions(tx: Tx, userId: string) {
  const enabled = (await tx.featureFlag.findUnique({ where: { key: 'community' } }))?.enabled,
    qualified = enabled && (await certifiedCommunityUser(tx, userId)),
    rows = await tx.clinicSession.findMany({
      where: {
        liveSessionId: { not: null },
        ...(enabled
          ? {
              OR: [
                { status: { notIn: ['OPEN', 'PUBLISHED'] } },
                ...(!qualified ? [{ audience: { not: 'PUBLIC' } }] : []),
              ],
            }
          : {}),
      },
      select: { liveSessionId: true },
    });
  return rows.map((r) => r.liveSessionId!);
}
export async function clinicLiveStaff(tx: Tx, liveSessionId: string, userId: string) {
  const clinic = await tx.clinicSession.findUnique({ where: { liveSessionId } });
  if (!clinic) return true;
  return (
    (await certifiedCommunityUser(tx, userId, true)) &&
    !!(await tx.person.count({
      where: {
        id: { in: clinic.expertPersonIds as string[] },
        userId,
        isMinor: false,
        deletedAt: null,
        mergedIntoId: null,
      },
    }))
  );
}
export function clinicRoomUsers(
  expertUserIds: (string | null)[],
  room: {
    scopeType: string;
    scopeId: string;
    courseId?: string | null;
    hostUserId: string;
    assistantIds: unknown;
  },
) {
  if (room.scopeType !== 'PLATFORM' || room.scopeId !== 'PLATFORM' || room.courseId)
    throw new BizException('VALIDATION_FAILED', 400, {
      reason: 'CLINIC_REQUIRES_STANDALONE_PLATFORM_ROOM',
    });
  const experts = new Set(expertUserIds),
    users = [...new Set([room.hostUserId, ...(room.assistantIds as string[])])];
  if (users.some((id) => !experts.has(id)))
    throw new BizException('FORBIDDEN', 403, { reason: 'CLINIC_HOST_MUST_BE_INVITED_EXPERT' });
  return users;
}
export async function clinicRoomCompatible(
  tx: Tx,
  expertPersonIds: string[],
  room: Parameters<typeof clinicRoomUsers>[1],
) {
  const people = await tx.person.findMany({
    where: { id: { in: expertPersonIds }, isMinor: false, deletedAt: null, mergedIntoId: null },
    select: { userId: true },
  });
  for (const userId of clinicRoomUsers(
    people.map((p) => p.userId),
    room,
  ))
    if (!(await certifiedCommunityUser(tx, userId, true)))
      throw new BizException('FORBIDDEN', 403, { reason: 'CLINIC_HOST_MUST_BE_INVITED_EXPERT' });
}
