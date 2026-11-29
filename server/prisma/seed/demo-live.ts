import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';
export async function seedLiveDemo(db: PrismaClient, adminId: string) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const hostUserId = demoId('user:approved'),
    camp = await db.camp.findUnique({ where: { id: demoId('camp:sample') } });
  if (!camp || !(await db.user.count({ where: { id: hostUserId, status: 'ACTIVE' } }))) return;
  await db.liveSession.upsert({
    where: { id: demoId('live:sample') },
    update: {},
    create: {
      id: demoId('live:sample'),
      title: '节拍与基础队形直播课（演示）',
      hostUserId,
      assistantIds: [],
      scopeType: 'CAMP',
      scopeId: camp.id,
      startAt: new Date(Date.now() + 86400000),
      endAt: new Date(Date.now() + 90000000),
      quizzes: [
        {
          id: 'beat',
          question: '4/4 拍每小节有几拍？',
          options: ['三拍', '四拍'],
          correctIndex: 1,
        },
      ],
      presentation: { kind: 'NONE', positionSeconds: 0, playing: false },
      createdBy: adminId,
    },
  });
}
