import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';
export async function seedCompanionDemo(db: PrismaClient, adminId: string) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  await db.knowledgeCard.upsert({
    where: { id: demoId('knowledge:beat') },
    update: {},
    create: {
      id: demoId('knowledge:beat'),
      slug: 'demo-preparation-beat',
      title: '预备拍练习（演示草稿）',
      summary: '先听稳拍，再随呼吸做预备动作。此示例待专家核对。',
      keyPoints: ['保持稳定拍速'],
      mistakes: ['不要用身体摆动代替节拍'],
      demoAnchors: [],
      sourcePostIds: [],
      authorPersonIds: [],
      skillTags: ['预备拍'],
      gearIds: [],
      courseIds: [],
      createdBy: adminId,
    },
  });
}
