import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';
export async function seedCampsDemo(db: PrismaClient, adminId: string) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const headTeacherId = demoId('user:approved'),
    userId = demoId('user:minor');
  const section = await db.expertSpecialty.findFirst({
    where: { enabled: true, track: true },
    orderBy: { sort: 'asc' },
  });
  if (!section || !(await db.user.count({ where: { id: headTeacherId, status: 'ACTIVE' } })))
    return;
  await db.$transaction(async (tx) => {
    const camp = await tx.camp.upsert({
      where: { id: demoId('camp:sample') },
      update: {},
      create: {
        id: demoId('camp:sample'),
        title: '基础节拍学习营（演示）',
        sectionCode: section.code,
        level: 'L1',
        term: '体验期',
        headTeacherId,
        capacity: 20,
        startAt: new Date(Date.now() - 86400000),
        endAt: new Date(Date.now() + 30 * 86400000),
        status: 'OPEN',
      },
    });
    // Replay does not reactivate revoked roles or cancelled enrollments.
    await tx.scopeRole.upsert({
      where: { id: demoId('camp:head-role') },
      update: {},
      create: {
        id: demoId('camp:head-role'),
        userId: headTeacherId,
        role: 'CAMP_HEAD',
        scopeType: 'CAMP',
        scopeId: camp.id,
        status: 'ACTIVE',
        assignedBy: adminId,
      },
    });
    await tx.campEnrollment.upsert({
      where: { campId_userId: { campId: camp.id, userId } },
      update: {},
      create: { id: demoId('camp:enrollment'), campId: camp.id, userId },
    });
    await tx.challenge.upsert({
      where: { id: demoId('challenge:sample') },
      update: {},
      create: {
        id: demoId('challenge:sample'),
        title: '每日节拍挑战（演示）',
        kind: 'SECTION',
        rules: '每天完成基础节拍练习后打卡。印章按实际练习天数累计。',
        scopeType: 'CAMP',
        scopeId: camp.id,
        startAt: camp.startAt,
        endAt: camp.endAt,
        status: 'OPEN',
      },
    });
    await tx.homework.upsert({
      where: { id: demoId('camp:homework') },
      update: {},
      create: {
        id: demoId('camp:homework'),
        scopeType: 'CAMP',
        scopeId: camp.id,
        title: '营内基础练习（演示）',
        instructions: '完成一次营内打卡后提交，营负责人可评分和点评。',
        kind: 'CHECKIN',
        dueAt: camp.endAt,
        createdBy: adminId,
        creatorType: 'admin',
      },
    });
  });
}
