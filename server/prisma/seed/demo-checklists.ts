import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';
export async function seedChecklistsDemo(db: PrismaClient) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  for (const [itemKey, title, categoryCode, leadDays, dependsOn] of [
    ['DEMO_PROGRAM', '确定节目与编配（演示）', 'DEMO_ARRANGEMENT', 60, []],
    ['DEMO_FLAGS', '旗面下单（演示）', 'DEMO_FLAGS', 30, ['DEMO_PROGRAM']],
    ['DEMO_COSTUMES', '演出服确认（演示）', 'DEMO_COSTUMES', 21, ['DEMO_PROGRAM']],
  ] as const) {
    if (!(await db.orgCategory.count({ where: { code: categoryCode } }))) continue;
    await db.checklistTemplate.upsert({
      where: { itemKey },
      update: {},
      create: {
        id: demoId('checklist:' + itemKey),
        itemKey,
        title,
        categoryCode,
        leadDays,
        dependsOn: [...dependsOn],
        cardIds: [],
        enabled: false,
      },
    });
  }
}
