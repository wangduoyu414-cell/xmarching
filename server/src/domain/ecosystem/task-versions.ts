import type { Prisma } from '../../generated/prisma/client';
import type { OpsTaskDto } from './operations.dto';

/** The caller holds the configuration lock for the business change and the pending review. */
export async function advanceOpenTaskVersions(
  tx: Prisma.TransactionClient,
  source: OpsTaskDto['source'],
  refType: string,
  refIds: string[],
) {
  if (!refIds.length) return;
  await tx.opsTask.updateMany({
    where: { source, refType, refId: { in: refIds }, status: 'OPEN' },
    data: { version: { increment: 1 } },
  });
}

export async function advancePendingAppealVersions(
  tx: Prisma.TransactionClient,
  caseIds: string[],
) {
  if (!caseIds.length) return;
  const pending = await tx.communityAppeal.findMany({
    where: { caseId: { in: caseIds }, status: 'PENDING' },
    select: { id: true },
  });
  if (!pending.length) return;
  const ids = pending.map((a) => a.id);
  await tx.communityAppeal.updateMany({
    where: { id: { in: ids }, status: 'PENDING' },
    data: { version: { increment: 1 } },
  });
  await advanceOpenTaskVersions(tx, 'MODERATION', 'COMMUNITY_APPEAL', ids);
}

export async function advanceModerationDependents(tx: Prisma.TransactionClient, caseIds: string[]) {
  await advanceOpenTaskVersions(tx, 'MODERATION', 'MODERATION_CASE', caseIds);
  await advancePendingAppealVersions(tx, caseIds);
}
