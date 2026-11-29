import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId, ltext } from './demo-assets';

/** Explicit local demonstration only. Reruns never change an operator's roles or primary persona. */
export async function seedIdentityDemo(db: PrismaClient, adminId: string) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const teacherId = demoId('user:approved'),
    studentId = demoId('user:minor');
  if (
    !(await db.user.findUnique({ where: { id: teacherId } })) ||
    !(await db.user.findUnique({ where: { id: studentId } }))
  )
    return;
  const schoolId = demoId('identity:school'),
    teamId = demoId('identity:team');
  await db.school.upsert({
    where: { id: schoolId },
    update: {},
    create: {
      id: schoolId,
      name: '北京行进艺术示范学校（演示）',
      aliases: ['演示学校'],
      regionCode: 'CN-BJ',
      type: 'OTHER',
      status: 'ACTIVE',
      source: 'DEMO',
    },
  });
  const tianjinSchoolId = demoId('identity:tianjin-school');
  await db.school.upsert({
    where: { id: tianjinSchoolId },
    update: {},
    create: {
      id: tianjinSchoolId,
      name: '天津区域学校（演示；待真实名单）',
      aliases: [],
      regionCode: 'CN-TJ',
      type: 'OTHER',
      status: 'PENDING',
      source: 'DEMO',
    },
  });
  await db.team.upsert({
    where: { id: teamId },
    update: {},
    create: {
      id: teamId,
      slug: 'demo-identity-school-team',
      name: ltext('示范学校行进乐团（演示）', 'Demo school marching band'),
      country: 'CN',
      city: ltext('北京', 'Beijing'),
      type: 'SCHOOL',
      socials: [],
      status: 'DRAFT',
      schoolId,
      regionCode: 'CN-BJ',
      createdBy: adminId,
      updatedBy: adminId,
    },
  });
  for (const [userId, personas] of [
    [teacherId, ['TEACHER', 'PARENT']],
    [studentId, ['STUDENT']],
  ] as const) {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id=${userId} FOR UPDATE`;
      let hasPrimary = !!(await tx.userPersona.findFirst({
        where: { userId, primary: true, status: { not: 'REVOKED' } },
      }));
      for (const persona of personas) {
        if (await tx.userPersona.findUnique({ where: { userId_persona: { userId, persona } } }))
          continue;
        await tx.userPersona.create({
          data: {
            id: demoId('identity:' + userId + ':' + persona),
            userId,
            persona,
            primary: !hasPrimary,
            status: 'SELF_DECLARED',
          },
        });
        hasPrimary = true;
      }
    });
  }
  for (const role of [
    {
      id: demoId('identity:region-admin'),
      userId: teacherId,
      role: 'REGION_ADMIN',
      scopeType: 'REGION',
      scopeId: 'CN-BJ',
      status: 'ACTIVE',
      label: '北京区域负责人（演示）',
    },
    {
      id: demoId('identity:school-vacancy'),
      role: 'SCHOOL_ADMIN',
      scopeType: 'SCHOOL',
      scopeId: schoolId,
      status: 'PLACEHOLDER',
      label: '学校管理员待指派（演示）',
    },
    {
      id: demoId('identity:team-vacancy'),
      role: 'TEAM_ADMIN',
      scopeType: 'TEAM',
      scopeId: teamId,
      status: 'PLACEHOLDER',
      label: '乐团管理员待指派（演示）',
    },
    {
      id: demoId('identity:tianjin-region-vacancy'),
      role: 'REGION_ADMIN',
      scopeType: 'REGION',
      scopeId: 'CN-TJ',
      status: 'PLACEHOLDER',
      label: '天津区域管理员待指派（演示）',
    },
    {
      id: demoId('identity:tianjin-school-vacancy'),
      role: 'SCHOOL_ADMIN',
      scopeType: 'SCHOOL',
      scopeId: tianjinSchoolId,
      status: 'PLACEHOLDER',
      label: '天津学校管理员待指派（演示）',
    },
  ])
    await db.scopeRole.upsert({
      where: { id: role.id },
      update: {},
      create: { ...role, assignedBy: adminId },
    });
}
