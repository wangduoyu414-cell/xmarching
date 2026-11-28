import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';

/** Explicit local demo; preserve decisions, expired invitations and operator edits on reruns. */
export async function seedSchoolsDemo(db: PrismaClient, adminId: string) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const parent = demoId('user:approved'),
    child = demoId('user:minor'),
    student = demoId('user:pending');
  const schoolId = demoId('identity:school'),
    teamId = demoId('identity:team');
  await db.$transaction(async (tx) => {
    for (const id of [parent, child, student].sort()) {
      await tx.$queryRaw`SELECT id FROM users WHERE id=${id} FOR UPDATE`;
      if (!(await tx.user.findFirst({ where: { id, status: 'ACTIVE' } }))) return;
    }
    if (
      !(await tx.school.findFirst({ where: { id: schoolId, source: 'DEMO', status: 'ACTIVE' } })) ||
      !(await tx.team.findFirst({ where: { id: teamId, schoolId, deletedAt: null } }))
    )
      return;
    const expiresAt = new Date(Date.now() + 7 * 86400000);
    await tx.teamInvite.upsert({
      where: { id: demoId('schools:invite') },
      update: {},
      create: {
        id: demoId('schools:invite'),
        teamId,
        code: 'demo-school-' + teamId,
        expiresAt,
        maxUses: 200,
        autoConfirm: true,
        createdBy: adminId,
        creatorType: 'admin',
      },
    });
    const affiliation = await tx.schoolAffiliation.upsert({
      where: { userId_schoolId: { userId: student, schoolId } },
      update: {},
      create: {
        id: demoId('schools:affiliation'),
        userId: student,
        schoolId,
        enrollYear: 2026,
        via: 'SELECT',
      },
    });
    const request = await tx.schoolRequest.upsert({
      where: { id: demoId('schools:request') },
      update: {},
      create: {
        id: demoId('schools:request'),
        name: '北京行进艺术第二示范学校（演示申请）',
        regionCode: 'CN-BJ',
        type: 'OTHER',
        note: '仅供演示学校申请与审核',
        requestedBy: child,
      },
    });
    for (const [refType, row, title] of [
      ['SCHOOL_AFFILIATION', affiliation, '演示：学生归属待审核'],
      ['SCHOOL_REQUEST', request, '演示：学校名录申请待审核'],
    ] as const) {
      if (row.status !== 'PENDING') continue;
      await tx.opsTask.upsert({
        where: { source_refType_refId: { source: 'SCHOOL', refType, refId: row.id } },
        update: {},
        create: {
          id: demoId('schools:task:' + refType),
          source: 'SCHOOL',
          refType,
          refId: row.id,
          title,
          priority: 2,
          slaDueAt: new Date(Date.now() + 72 * 3600000),
          ownerScopeType: 'PLATFORM',
          ownerScopeId: 'PLATFORM',
        },
      });
    }
    const binding = await tx.guardianBinding.findUnique({
      where: { childUserId_guardianUserId: { childUserId: child, guardianUserId: parent } },
    });
    if (binding?.status === 'APPROVED')
      await tx.guardianRequest.upsert({
        where: { id: demoId('schools:consent') },
        update: {},
        create: {
          id: demoId('schools:consent'),
          childUserId: child,
          guardianUserId: parent,
          bindingId: binding.id,
          responderUserId: parent,
          kind: 'ONBOARDING',
          summary: '演示：学堂使用同意',
          expiresAt,
        },
      });
  });
}
