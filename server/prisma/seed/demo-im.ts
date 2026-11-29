import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';
export async function seedImDemo(db: PrismaClient, adminId: string) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const space = await db.space.findUnique({ where: { id: demoId('community:team-space') } });
  if (!space) return;
  const channel = await db.imChannel.upsert({
    where: { spaceId: space.id },
    update: {},
    create: {
      id: demoId('im:team-channel'),
      spaceId: space.id,
      vendorGroupId: 'MOCK:' + space.id,
      createdBy: adminId,
    },
  });
  if (!space.imGroupId)
    await db.space.update({ where: { id: space.id }, data: { imGroupId: channel.vendorGroupId } });
}
