import { PrismaClient } from '../../src/generated/prisma/client';
export async function seedSettlementsDemo(db: PrismaClient) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const org = await db.organization.findUnique({ where: { slug: 'demo-graph-studio' } });
  if (!org) return;
  await db.matchingPayoutAccount.upsert({
    where: { orgId: org.id },
    update: {},
    create: { orgId: org.id, status: 'PENDING', reason: '演示开户记录，未开通真实收款。' },
  });
}
