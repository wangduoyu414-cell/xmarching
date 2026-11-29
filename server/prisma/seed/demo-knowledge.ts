import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';
export async function seedKnowledgeDemo(db: PrismaClient, adminId: string) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  await db.industryReport.upsert({
    where: { year: 2026 },
    update: {},
    create: {
      id: demoId('industry:2026'),
      year: 2026,
      title: '年度行业数据（演示草稿）',
      summary: '统计尚未生成；编辑保存后生成真实平台样本，再由运营核对发布。',
      data: { publicTeams: 0, shows: 0, gear: [], requests: [] },
    },
  });
  await db.annualElection.upsert({
    where: { id: demoId('election:annual') },
    update: {},
    create: {
      id: demoId('election:annual'),
      slug: 'demo-annual-election',
      year: 2026,
      title: '年度贡献评选（演示草稿）',
      rules: '免费提名，由有效认证的专业委员会和同行独立评议；运营核验利益关系后公布结果。',
      categories: ['年度贡献'],
      committeePersonIds: [],
      nominationClosesAt: new Date('2026-12-10T16:00:00Z'),
      reviewClosesAt: new Date('2026-12-20T16:00:00Z'),
    },
  });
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
