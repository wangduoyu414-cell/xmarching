import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';
export async function seedGearDemo(db: PrismaClient) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  await db.gearCategory.upsert({
    where: { code: 'percussion' },
    update: {},
    create: {
      id: demoId('gear:category'),
      code: 'percussion',
      name: { 'zh-CN': '打击乐', en: 'Percussion' },
      sectionCode: 'PERCUSSION',
    },
  });
  const gear = await db.gearModel.upsert({
    where: { id: demoId('gear:model') },
    update: {},
    create: {
      id: demoId('gear:model'),
      slug: 'demo-marching-snare',
      name: { 'zh-CN': '行进小鼓（演示草稿）', en: 'Marching snare (demo draft)' },
      categoryCode: 'percussion',
      sectionCode: 'PERCUSSION',
      specs: [{ key: 'size', value: '14 × 12 英寸' }],
      imageFileIds: [],
    },
  });
  for (const teamId of [demoId('identity:team'), demoId('graph:team')]) {
    if (!(await db.team.count({ where: { id: teamId } }))) continue;
    await db.teamGear.upsert({
      where: {
        teamId_gearModelId_sectionCode: { teamId, gearModelId: gear.id, sectionCode: 'PERCUSSION' },
      },
      update: {},
      create: {
        id: demoId('gear:wall:' + teamId),
        teamId,
        gearModelId: gear.id,
        sectionCode: 'PERCUSSION',
        source: 'ADMIN',
        verified: true,
        sinceYear: 2026,
      },
    });
  }
}
