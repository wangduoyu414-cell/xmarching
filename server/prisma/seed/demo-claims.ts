import { PrismaClient } from '../../src/generated/prisma/client';
import { Env } from '../../src/config/env';
import { encrypt } from '../../src/common/crypto';
import { demoId } from './demo-assets';

export async function seedClaimsDemo(db: PrismaClient, env: Env) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const userId = demoId('user:approved'),
    teamId = demoId('graph:team');
  if (
    !(await db.user.findUnique({ where: { id: userId } })) ||
    !(await db.team.findUnique({ where: { id: teamId } }))
  )
    return;
  await db.$transaction(async (tx) => {
    const claim = await tx.claim.upsert({
      where: { id: demoId('claims:team') },
      update: {},
      create: {
        id: demoId('claims:team'),
        subjectType: 'TEAM',
        subjectId: teamId,
        claimantId: userId,
        evidenceFileIds: [],
        evidenceTextCipher: encrypt('演示申请：请人工核对领队身份，不代表真实认领。', env),
      },
    });
    const verification = await tx.verification.upsert({
      where: { id: demoId('claims:teacher') },
      update: {},
      create: {
        id: demoId('claims:teacher'),
        subjectType: 'USER',
        subjectId: userId,
        applicantId: userId,
        type: 'TEACHER',
        evidenceFileIds: [],
        evidenceTextCipher: encrypt('演示证书说明，尚未核实，不授予认证。', env),
      },
    });
    for (const [source, row] of [
      ['CLAIM', claim],
      ['VERIFICATION', verification],
    ] as const)
      await tx.opsTask.upsert({
        where: { source_refType_refId: { source, refType: source, refId: row.id } },
        update: {},
        create: {
          id: demoId('claims:task:' + source),
          source,
          refType: source,
          refId: row.id,
          title: source === 'CLAIM' ? '演示：乐团认领待核对' : '演示：教师认证待核对',
          slaDueAt: new Date(Date.now() + 72 * 3600000),
        },
      });
    await tx.claimIntent.upsert({
      where: { id: demoId('claims:intent') },
      update: {},
      create: {
        id: demoId('claims:intent'),
        teamId,
        teamName: '同拍行进乐团（演示）',
        contactName: '演示联系人',
        contactPhoneCipher: encrypt('+86 13800000000', env),
        persona: '领队（演示）',
      },
    });
  });
}
