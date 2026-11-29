import { Prisma } from '../../generated/prisma/client';

export async function marketDeletionBlockers(tx: Prisma.TransactionClient, userId: string) {
  const pending = await tx.marketLicense.findMany({
    where: { buyerUserId: userId, status: 'AWAITING_PAYMENT' },
    select: { id: true, status: true },
  });
  const refunds = await tx.payment.findMany({
    where: { userId, businessType: 'MARKET_ORDER', status: 'REFUNDING' },
    select: { businessId: true, status: true },
  });
  const balances = await tx.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT c.id FROM creator_profiles c JOIN people p ON p.id=c.owner_id
    JOIN market_licenses l ON l.creator_id=c.id
    LEFT JOIN creator_settlements s ON s.id=l.settlement_id
    WHERE c.owner_type='PERSON' AND p.user_id=${userId} AND l.status='PAID'
      AND l.creator_amount>0 AND (s.id IS NULL OR s.status<>'PAID')`;
  return [
    ...pending.map((r) => ({ type: 'MARKET_ORDER', refNo: r.id, status: r.status })),
    ...refunds.map((r) => ({ type: 'MARKET_ORDER', refNo: r.businessId, status: r.status })),
    ...balances.map((r) => ({ type: 'CREATOR_SETTLEMENT', refNo: r.id, status: 'UNSETTLED' })),
  ];
}

export async function deleteMarketAccount(tx: Prisma.TransactionClient, userId: string) {
  const people = await tx.person.findMany({ where: { userId }, select: { id: true } });
  const profiles = await tx.creatorProfile.findMany({
    where: { ownerType: 'PERSON', ownerId: { in: people.map((p) => p.id) } },
    select: { id: true },
  });
  const ids = profiles.map((p) => p.id);
  // Preserve purchased assets and accounting records; stop new sales and erase private details.
  await tx.marketItem.updateMany({
    where: { creatorId: { in: ids } },
    data: { status: 'OFFLINE', version: { increment: 1 } },
  });
  await tx.creatorProfile.updateMany({
    where: { id: { in: ids } },
    data: {
      displayName: '已注销创作者',
      payoutRefCipher: null,
      taxInfoCipher: null,
      contractRef: null,
      version: { increment: 1 },
    },
  });
  await tx.marketPurchaseConsent.updateMany({
    where: {
      OR: [{ childUserId: userId }, { guardianUserId: userId }],
      status: { in: ['PENDING', 'APPROVED'] },
    },
    data: { status: 'REVOKED', decidedAt: new Date(), version: { increment: 1 } },
  });
}
