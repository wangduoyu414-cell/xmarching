import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';
import { beijingDay, dayNumber, dayString } from '../../src/domain/courses/checkin-rules';
export async function seedCheckInsDemo(db: PrismaClient) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const userId = demoId('user:minor'),
    teamId = demoId('identity:team');
  if (
    !(await db.user.findFirst({ where: { id: userId, status: 'ACTIVE' } })) ||
    !(await db.team.findFirst({ where: { id: teamId, deletedAt: null } }))
  )
    return;
  await db.$transaction(async (tx) => {
    for (const days of [1, 7, 30])
      await tx.stampDef.upsert({
        where: { code: 'DEMO_DAYS_' + days },
        update: {},
        create: {
          id: demoId('stamp:' + days),
          code: 'DEMO_DAYS_' + days,
          name: `练习 ${days} 天（演示）`,
          checkInDays: days,
          enabled: true,
        },
      });
    const member =
      (await tx.teamMember.findFirst({
        where: { userId, teamId, status: 'CONFIRMED', graduatedAt: null },
      })) ??
      (await tx.teamMember.upsert({
        where: { id: demoId('checkin:member') },
        update: {},
        create: {
          id: demoId('checkin:member'),
          userId,
          teamId,
          role: 'MEMBER',
          sectionCode: 'PERCUSSION',
          status: 'CONFIRMED',
          joinMethod: 'IMPORT',
          createdAt: new Date(Date.now() - 7 * 86400000),
        },
      }));
    const date = dayString(
        Math.max(dayNumber(beijingDay()) - 1, dayNumber(beijingDay(member.createdAt))),
      ),
      id = demoId('checkin:sample');
    await tx.checkIn.upsert({
      where: { id },
      update: {},
      create: {
        id,
        userId,
        teamId,
        sectionCode: member.sectionCode,
        date,
        scopeKey: 'TEAM:' + teamId,
        method: 'MANUAL',
        completion: 100,
        proof: 'SELF_REPORTED',
        stampCodes: ['DEMO_DAYS_1'],
      },
    });
    await tx.stampAward.upsert({
      where: { userId_stampCode: { userId, stampCode: 'DEMO_DAYS_1' } },
      update: {},
      create: { userId, stampCode: 'DEMO_DAYS_1' },
    });
    const leave = await tx.leaveRequest.upsert({
      where: { id: demoId('leave:sample') },
      update: {},
      create: {
        id: demoId('leave:sample'),
        userId,
        teamId,
        fromDate: beijingDay(),
        toDate: beijingDay(),
        reason: '演示请假申请，用于后台审核。',
      },
    });
    await tx.opsTask.upsert({
      where: {
        source_refType_refId: { source: 'SYSTEM', refType: 'LEAVE_REQUEST', refId: leave.id },
      },
      update: {},
      create: {
        id: demoId('leave:task'),
        source: 'SYSTEM',
        refType: 'LEAVE_REQUEST',
        refId: leave.id,
        title: '演示：乐团请假待审核',
        priority: 1,
        ownerScopeType: 'TEAM',
        ownerScopeId: teamId,
        slaDueAt: new Date(Date.now() + 86400000),
      },
    });
  });
}
