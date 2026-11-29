import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';
export async function seedAlumniDemo(db: PrismaClient, adminId: string) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const team = await db.team.findUnique({ where: { id: demoId('analytics:team:0') } });
  if (!team) return;
  const userId = demoId('alumni:user'),
    id = demoId('alumni:member');
  await db.user.upsert({
    where: { id: userId },
    update: {},
    create: {
      id: userId,
      nickname: '校友示例（虚构）',
      status: 'ACTIVE',
      isMinor: false,
      birthDate: new Date('1990-01-01'),
      locale: 'zh-CN',
      registerChannel: 'EMAIL',
      registeredIp: '127.0.0.1',
    },
  });
  await db.teamMember.upsert({
    where: { id },
    update: {},
    create: {
      id,
      teamId: team.id,
      userId,
      role: 'ALUMNI',
      status: 'CONFIRMED',
      joinMethod: 'ADMIN',
      fromYear: 2025,
      toYear: 2026,
      graduatedAt: new Date('2026-11-28T00:00:00Z'),
      graduatedBy: adminId,
      preGraduationRole: 'MEMBER',
      preGraduationRejoin: false,
      rejoinRequiresApproval: true,
    },
  });
  await db.resumePrivacy.upsert({
    where: { userId_itemKey: { userId, itemKey: 'ALUMNI:' + id } },
    update: {},
    create: { userId, itemKey: 'ALUMNI:' + id, visibility: 'PRIVATE' },
  });
}
