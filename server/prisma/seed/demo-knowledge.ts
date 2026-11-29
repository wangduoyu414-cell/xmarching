import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';
export async function seedKnowledgeDemo(db: PrismaClient, adminId: string) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const course = await db.course.findUnique({ where: { slug: 'demo-learning-introduction' } });
  await db.knowledgeTopic.upsert({
    where: { id: demoId('knowledge:topic') },
    update: {},
    create: {
      id: demoId('knowledge:topic'),
      slug: 'demo-preseason-training',
      title: '赛前基础训练（演示草稿）',
      intro: '组合知识卡、课程、直播与学习营；请运营补充实际赛事和经核对的内容后发布。',
      items: [
        { targetType: 'CARD', targetId: demoId('knowledge:beat'), sort: 0 },
        ...(course ? [{ targetType: 'COURSE', targetId: course.id, sort: 1 }] : []),
      ],
      createdBy: adminId,
    },
  });
}
