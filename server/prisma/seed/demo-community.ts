import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';
export async function seedCommunityDemo(db: PrismaClient) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const userId = demoId('user:approved'),
    space = await db.space.findUnique({ where: { code: 'general' } });
  if (!space || !(await db.user.count({ where: { id: userId } }))) return;
  await db.clinicSession.upsert({
    where: { id: demoId('clinic:async') },
    update: {},
    create: {
      id: demoId('clinic:async'),
      title: '预备拍与队形转换（异步看片会演示草稿）',
      date: new Date('2026-12-01T11:00:00Z'),
      mode: 'ASYNC',
      expertPersonIds: [],
      audience: 'EXPERTS_TEACHERS',
    },
  });
  await db.clinicSession.upsert({
    where: { id: demoId('clinic:live') },
    update: {},
    create: {
      id: demoId('clinic:live'),
      title: '直播看片会（待分派专家与房间）',
      date: new Date('2026-12-02T11:00:00Z'),
      mode: 'LIVE',
      expertPersonIds: [],
      audience: 'EXPERTS_TEACHERS',
    },
  });
  await db.communityPost.upsert({
    where: { id: demoId('community:question') },
    update: {},
    create: {
      id: demoId('community:question'),
      spaceId: space.id,
      authorUserId: userId,
      type: 'QUESTION',
      title: '如何保持行进时的预备拍稳定？（演示草稿）',
      body: '我们在室外合奏时容易抢拍，希望得到练习建议。',
      structured: { sectionCode: 'brass', scene: '室外合奏', level: '入门' },
      fileIds: [],
      visibility: 'PUBLIC',
      personaSnapshot: {
        userId,
        displayName: '演示老师',
        persona: 'TEACHER',
        verificationStatus: 'SELF_DECLARED',
        scopeRoles: [],
        capturedAt: new Date().toISOString(),
      },
    },
  });
  const spaceId = demoId('community:team-space');
  await db.space.upsert({
    where: { id: spaceId },
    update: {},
    create: {
      id: spaceId,
      code: 'demo-team',
      name: '示范学校乐团讨论区（演示）',
      kind: 'TEAM',
      scopeType: 'TEAM',
      scopeId: demoId('identity:team'),
      tier: 'INTERNAL',
    },
  });
}
