import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';

/** Local opt-in fixtures; never enable a feature or overwrite an operator setting. */
export async function seedPolicyDemo(db: PrismaClient, adminId: string) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const childUserId = demoId('user:minor'),
    guardianUserId = demoId('user:approved');
  const schoolId = demoId('identity:school'),
    teamId = demoId('identity:team');
  if (!(await db.school.findFirst({ where: { id: schoolId, source: 'DEMO', status: 'ACTIVE' } })))
    return;
  for (const userId of [childUserId, guardianUserId])
    if (!(await db.user.findUnique({ where: { id: userId } }))) return;
  await db.schoolAffiliation.upsert({
    where: { userId_schoolId: { userId: childUserId, schoolId } },
    update: {},
    create: {
      id: demoId('policy:affiliation'),
      userId: childUserId,
      schoolId,
      enrollYear: 2026,
      status: 'APPROVED',
      via: 'ADMIN',
      reviewedBy: adminId,
    },
  });
  await db.teamMember.upsert({
    where: { id: demoId('policy:member') },
    update: {},
    create: {
      id: demoId('policy:member'),
      userId: childUserId,
      teamId,
      role: 'MEMBER',
      status: 'CONFIRMED',
      joinMethod: 'ADMIN',
      confirmedBy: adminId,
    },
  });
  await db.guardianBinding.upsert({
    where: { childUserId_guardianUserId: { childUserId, guardianUserId } },
    update: {},
    create: {
      id: demoId('policy:guardian'),
      childUserId,
      guardianUserId,
      relationship: '演示监护关系',
      status: 'APPROVED',
      boundAt: new Date('2026-11-28T00:00:00Z'),
    },
  });
  for (const [key, scopeType, scopeId, value, locked] of [
    ['chat.dm.student', 'SCHOOL', schoolId, { kind: 'ENUM', choice: 'OFF' }, true],
    [
      'notify.quietHours',
      'PARENT',
      childUserId,
      { kind: 'TIME_RANGE', start: '21:00', end: '08:00', timezone: 'Asia/Shanghai' },
      false,
    ],
  ] as const) {
    await db.policySetting.upsert({
      where: { key_scopeType_scopeId: { key, scopeType, scopeId } },
      update: {},
      create: {
        id: demoId('policy:' + key),
        key,
        scopeType,
        scopeId,
        value,
        locked,
        updatedBy: adminId,
      },
    });
  }
}
