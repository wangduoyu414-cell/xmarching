import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';
export async function seedOpportunitiesDemo(db: PrismaClient) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const team = await db.team.findUnique({ where: { id: demoId('identity:team') } });
  if (!team) return;
  for (const type of ['BAND_RECRUIT', 'COMMERCIAL_GIG', 'USED_EQUIPMENT', 'RENTAL_EQUIPMENT']) {
    const id = demoId('opportunity:' + type),
      educational = type === 'BAND_RECRUIT';
    await db.opportunity.upsert({
      where: { id },
      update: {},
      create: {
        id,
        posterType: 'TEAM',
        posterId: team.id,
        type,
        title:
          type === 'USED_EQUIPMENT'
            ? '二手铜管转让（演示）'
            : type === 'RENTAL_EQUIPMENT'
              ? '打击乐器短租（演示）'
              : educational
                ? '校园行进乐团招募（演示）'
                : '城市巡演乐手招募（演示）',
        description: '演示数据，已关闭，不接受真实投递。',
        requirements: '请阅读招募说明并准备演奏经历。',
        regionCode: 'CN-BJ',
        startsAt: new Date('2027-06-01T00:00:00Z'),
        endsAt: new Date('2027-06-30T00:00:00Z'),
        deadline: new Date('2027-05-01T00:00:00Z'),
        compensation: educational ? null : '演出报酬面议（演示）',
        acceptsMinors: educational,
        needsGuardianConsent: educational,
        status: 'CLOSED',
      },
    });
  }
}
