import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';
export async function seedOrgBillingDemo(db: PrismaClient) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  await db.orgPlan.upsert({
    where: { code: 'demo-org-basic' },
    update: {},
    create: {
      id: demoId('org:plan'),
      code: 'demo-org-basic',
      name: '机构基础套餐（演示，价格待配置）',
      annualPrice: 0,
      currency: 'CNY',
      benefits: {
        monthlyQuotes: 10,
        products: 20,
        weeklyBrandPosts: 1,
        memberSeats: 5,
        analyticsTier: 'BASIC',
        publishOpportunities: true,
      },
      enabled: false,
    },
  });
  await db.orgPromotion.upsert({
    where: { id: demoId('org:promotion') },
    update: {},
    create: {
      id: demoId('org:promotion'),
      name: '2027 年底前首年免费（演示，未启用）',
      kind: 'FREE',
      value: 0,
      durationMonths: 12,
      joinFrom: new Date('2026-11-28T00:00:00+08:00'),
      joinTo: new Date('2028-01-01T00:00:00+08:00'),
      orgTypes: [],
      regionCodes: [],
      foundingPartnerOnly: false,
      autoApply: true,
      priority: 0,
      enabled: false,
    },
  });
}
