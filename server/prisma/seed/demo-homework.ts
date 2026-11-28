import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';
export async function seedHomeworkDemo(db: PrismaClient, adminId: string) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const teamId = demoId('identity:team'),
    userId = demoId('user:minor'),
    checkInId = demoId('checkin:sample');
  const check = await db.checkIn.findUnique({ where: { id: checkInId } });
  if (!check || !(await db.team.count({ where: { id: teamId, deletedAt: null } }))) return;
  const homeworkId = demoId('homework:sample'),
    submissionId = demoId('homework:submission');
  await db.$transaction(async (tx) => {
    await tx.homework.upsert({
      where: { id: homeworkId },
      update: {},
      create: {
        id: homeworkId,
        scopeType: 'TEAM',
        scopeId: teamId,
        title: '基础练习反馈（演示）',
        instructions: '完成一次本团练习打卡，老师可在提交记录中评分和添加拍点点评。',
        kind: 'CHECKIN',
        dueAt: new Date(Date.now() + 7 * 86400000),
        createdAt: check.createdAt,
        createdBy: adminId,
        creatorType: 'admin',
      },
    });
    await tx.homeworkSubmission.upsert({
      where: { id: submissionId },
      update: {},
      create: {
        id: submissionId,
        homeworkId,
        userId,
        checkInId,
        note: '演示提交，可在后台批改。',
        retainUntil: new Date(Date.now() + 180 * 86400000),
      },
    });
    await tx.comment.upsert({
      where: { id: demoId('homework:comment') },
      update: {},
      create: {
        id: demoId('homework:comment'),
        targetType: 'HOMEWORK_SUBMISSION',
        targetId: submissionId,
        authorAdminId: adminId,
        personaSnapshot: { displayName: '演示老师' },
        body: '先稳定预备拍，再进入动作。',
        anchor: { startMs: 0, count: 1 },
        skillTags: ['demo.joints'],
        visibility: 'PARTIES',
      },
    });
  });
}
