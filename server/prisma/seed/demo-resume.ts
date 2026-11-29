import { PrismaClient } from '../../src/generated/prisma/client';
import { resumeSourceFingerprint } from '../../src/domain/ecosystem/resume-sources';
import { demoId } from './demo-assets';
export async function seedResumeDemo(db: PrismaClient, adminId: string) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const userId = demoId('resume:user'),
    teamId = demoId('graph:team');
  if (!(await db.team.count({ where: { id: teamId, status: 'PUBLISHED', deletedAt: null } })))
    return;
  await db.user.upsert({
    where: { id: userId },
    update: {},
    create: {
      id: userId,
      nickname: '履历学员（演示）',
      status: 'ACTIVE',
      isMinor: false,
      birthDate: new Date('1998-01-01'),
      locale: 'zh-CN',
      registerChannel: 'EMAIL',
      registeredIp: '127.0.0.1',
    },
  });
  await db.userPersona.upsert({
    where: { id: demoId('resume:persona') },
    update: {},
    create: {
      id: demoId('resume:persona'),
      userId,
      persona: 'ENTHUSIAST',
      primary: true,
      status: 'SELF_DECLARED',
    },
  });
  const member = await db.teamMember.upsert({
    where: { id: demoId('resume:member') },
    update: {},
    create: {
      id: demoId('resume:member'),
      userId,
      teamId,
      role: 'MEMBER',
      status: 'CONFIRMED',
      joinMethod: 'INVITED',
      fromYear: 2026,
    },
  });
  const kind = member.graduatedAt ? 'ALUMNI' : 'TEAM_MEMBER',
    key = kind + ':' + member.id;
  const fingerprint = resumeSourceFingerprint({
    key,
    id: member.id,
    kind,
    title: '',
    year: member.fromYear ?? member.createdAt.getUTCFullYear(),
    subjectId: member.teamId,
    role: member.role,
    ...(member.toYear != null ? { toYear: member.toYear } : {}),
    visibility: 'PRIVATE',
    version: 0,
    source: { type: kind, id: member.id, label: '', path: '' },
  });
  await db.resumeCertificate.upsert({
    where: { id: demoId('resume:certificate') },
    update: {},
    create: {
      id: demoId('resume:certificate'),
      userId,
      sourceKey: key,
      sourceFingerprint: fingerprint,
      title: '乐团成员记录证明（演示）',
      issuedBy: adminId,
      reason: '依据演示账号已确认成员记录；不代表专业资格。',
    },
  });
}
