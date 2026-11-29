import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';

/** Explicit local fixtures. Reruns preserve publication, relationships and operator changes. */
export async function seedGraphDemo(db: PrismaClient, adminId: string, seasonId: string) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const userId = demoId('user:approved');
  const user = await db.user.findFirst({ where: { id: userId, status: 'ACTIVE' } });
  if (!user) return;
  const teamId = demoId('graph:team'),
    showId = demoId('graph:show'),
    personId = demoId('graph:person'),
    musicId = demoId('graph:music'),
    orgId = demoId('graph:org');
  await db.$transaction(async (tx) => {
    for (const [term, synonyms] of [
      ['多音鼓', ['Tenor', 'Quads']],
      ['旗队', ['Color Guard']],
    ] as const)
      await tx.communityTerm.upsert({
        where: { term },
        update: {},
        create: {
          id: demoId('term:' + term),
          term,
          synonyms: [...synonyms],
          broader: [],
          narrower: [],
          domain: 'SECTION',
        },
      });
    await tx.team.upsert({
      where: { id: teamId },
      update: {},
      create: {
        id: teamId,
        slug: 'demo-graph-team',
        name: { 'zh-CN': '同拍行进乐团（演示）' },
        country: 'CN',
        city: { 'zh-CN': '北京' },
        type: 'COMMUNITY',
        socials: [],
        status: 'PUBLISHED',
        regionCode: 'CN-BJ',
        createdBy: adminId,
        updatedBy: adminId,
      },
    });
    await tx.follow.upsert({
      where: { userId_targetType_targetId: { userId, targetType: 'TEAM', targetId: teamId } },
      update: {},
      create: {
        id: demoId('graph:follow'),
        userId,
        targetType: 'TEAM',
        targetId: teamId,
        level: 'DIGEST',
      },
    });
    await tx.verifyCode.upsert({
      where: { code: demoId('graph:verify').slice(0, 24) },
      update: {},
      create: {
        code: demoId('graph:verify').slice(0, 24),
        targetType: 'TEAM',
        targetId: teamId,
        issuedTo: userId,
      },
    });
    await tx.person.upsert({
      where: { id: personId },
      update: {},
      create: {
        id: personId,
        slug: 'demo-graph-arranger',
        displayName: '编配老师（演示）',
        isMinor: false,
        visibility: 'PUBLIC',
        status: 'DRAFT',
      },
    });
    await tx.show.upsert({
      where: { id: showId },
      update: {},
      create: {
        id: showId,
        teamId,
        seasonId,
        title: { 'zh-CN': '行进·同拍（演示）' },
        source: 'ADMIN',
        sourceKey: 'demo:graph:show',
        bpm: 120,
      },
    });
    await tx.musicPiece.upsert({
      where: { id: musicId },
      update: {},
      create: {
        id: musicId,
        title: '同拍进行曲（演示）',
        rightsStatus: 'UNKNOWN',
        note: '虚构演示曲目，未核实授权。',
      },
    });
    await tx.showMusic.upsert({
      where: { showId_musicId: { showId, musicId } },
      update: {},
      create: { id: demoId('graph:show-music'), showId, musicId, arrangedByPersonId: personId },
    });
    await tx.credit.upsert({
      where: { id: demoId('graph:credit') },
      update: {},
      create: {
        id: demoId('graph:credit'),
        showId,
        subjectType: 'PERSON',
        subjectId: personId,
        role: 'ARRANGER',
        initiatedBy: 'ADMIN',
        initiatorUserId: adminId,
      },
    });
    await tx.orgCategory.upsert({
      where: { code: 'DEMO_ARRANGEMENT' },
      update: {},
      create: {
        id: demoId('graph:category'),
        code: 'DEMO_ARRANGEMENT',
        name: { 'zh-CN': '编配服务（演示）', en: 'Arrangement services (demo)' },
        defaultLeadDays: 14,
      },
    });
    await tx.organization.upsert({
      where: { id: orgId },
      update: {},
      create: {
        id: orgId,
        slug: 'demo-graph-studio',
        name: { 'zh-CN': '同拍工作室（演示）' },
        type: 'STUDIO',
        regionCode: 'CN-BJ',
        categories: ['DEMO_ARRANGEMENT'],
      },
    });
    await tx.disclosure.upsert({
      where: { id: demoId('graph:disclosure') },
      update: {},
      create: {
        id: demoId('graph:disclosure'),
        relationType: 'AGENT',
        statement: { 'zh-CN': '演示：联盟为该机构的代理；不代表真实商业关系。' },
        targets: [{ targetType: 'ORG', targetId: orgId }],
        public: false,
      },
    });
    await tx.seedProgramEntry.upsert({
      where: { id: demoId('graph:seed') },
      update: {},
      create: {
        id: demoId('graph:seed'),
        program: 'ORG',
        targetType: 'ORG',
        targetId: orgId,
        owner: adminId,
        status: 'CANDIDATE',
        benefits: '待商定（演示）',
        obligations: '提供真实服务资料（演示）',
      },
    });
    await tx.orgMember.upsert({
      where: { orgId_userId: { orgId, userId } },
      update: {},
      create: { id: demoId('graph:owner'), orgId, userId, role: 'OWNER' },
    });
  });
}
