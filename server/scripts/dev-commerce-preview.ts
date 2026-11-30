import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { createApp } from '../src/bootstrap';
import { encrypt } from '../src/common/crypto';
import { Env } from '../src/config/env';
import { Principal } from '../src/domain/auth/sessions';
import { Market } from '../src/domain/ecosystem/market';
import { MarketOrders } from '../src/domain/ecosystem/market-orders';
import { Matching } from '../src/domain/ecosystem/matching';
import { MatchingDeals } from '../src/domain/ecosystem/matching-deals';
import { EcosystemPolicies } from '../src/domain/ecosystem/policies';
import { Settlements } from '../src/domain/ecosystem/settlements';
import { SettingsManagement } from '../src/domain/site/settings-management';
import { Prisma } from '../src/generated/prisma/client';
import { Db } from '../src/infra/prisma';
import { demoId } from '../prisma/seed/demo-assets';
import { assertLocalPreview } from './dev-learning-preview';

/** Build with tsc -p tsconfig.build.json, then run node dist/scripts/dev-commerce-preview.js.
 * Explicit local MOCK fixtures; replays preserve quotes, deals and creator profiles. */
async function main() {
  assertLocalPreview();
  assert.equal(new Env().get('PAYMENT_MODE'), 'MOCK', 'Local PAYMENT_MODE=MOCK is required');
  const app = await createApp();
  try {
    await app.init();
    const db = app.get(Db).client,
      env = app.get(Env),
      market = app.get(Market);
    const teamId = demoId('identity:team'),
      orgId = demoId('matching-preview:org');
    const team = await db.team.findFirstOrThrow({
      where: { id: teamId, status: 'PUBLISHED', deletedAt: null },
    });
    await db.school.findFirstOrThrow({ where: { id: team.schoolId!, source: 'DEMO' } });
    const adminId = team.createdBy!;
    await db.admin.findFirstOrThrow({ where: { id: adminId, status: 'ACTIVE', deletedAt: null } });
    const principal = (id: string, typ: 'user' | 'admin' = 'user'): Principal => ({
      id,
      typ,
      sessionId: '',
      permissions: [],
    });
    const actor = (id: string) => ({ adminId: id, ip: '127.0.0.1', ua: 'local-commerce-preview' });
    const admin = principal(adminId, 'admin'),
      provider = principal(orgId),
      buyer = principal(demoId('user:approved'));
    const now = new Date(),
      until = new Date(+now + 30 * 86400000);
    const creator = await db.creatorProfile.findUniqueOrThrow({
      where: { id: demoId('market:creator') },
    });
    assert.equal(creator.ownerId, demoId('market:person'));
    if (!creator.payoutRefCipher)
      await market.profilePatch(
        admin,
        creator.id,
        {
          version: creator.version,
          payoutReady: true,
          reason: '本机模拟创作者收款，不代表真实开户。',
        },
        actor(adminId),
      );

    // Reuse the institution demo account; leave profile creation and item submission to the frontend.
    await db.organization.findFirstOrThrow({
      where: {
        id: orgId,
        slug: 'demo-matching-studio',
        status: 'PUBLISHED',
        claimStatus: 'CLAIMED',
      },
    });
    await db.verification.upsert({
      where: { id: demoId('commerce-preview:org-license') },
      update: {},
      create: {
        id: demoId('commerce-preview:org-license'),
        subjectType: 'ORG',
        subjectId: orgId,
        applicantId: orgId,
        type: 'ORG_LICENSE',
        status: 'APPROVED',
        evidenceFileIds: [],
        evidenceTextCipher: encrypt('虚构机构，仅本机模拟资质，不能作为真实营业执照。', env),
        reviewerId: adminId,
        reviewedAt: now,
        validTo: new Date(+now + 365 * 86400000),
      },
    });
    await market.access.run(provider, false, async (tx) => {
      await market.access.owned(tx, provider, 'ORG', orgId);
      assert(
        await market.access.verified(tx, 'ORG', orgId),
        'Demo institution verification is no longer valid',
      );
    });
    const features = await db.siteSetting.findUniqueOrThrow({ where: { key: 'features' } });
    if (!(features.value as Record<string, unknown>).onlinePayment)
      await app.get(SettingsManagement).save(
        'features',
        {
          version: features.version,
          value: { ...(features.value as object), onlinePayment: true },
        },
        actor(adminId),
      );
    const policies = app.get(EcosystemPolicies);
    const mode = await policies.read(admin, 'PLATFORM', 'PLATFORM', 'matching.dealMode');
    if (mode.value.choice !== 'PLATFORM_PAY')
      await policies.save(
        admin,
        'PLATFORM',
        'PLATFORM',
        'matching.dealMode',
        {
          version: mode.version,
          value: { kind: 'ENUM', choice: 'PLATFORM_PAY' },
          reason: '本机模拟平台代收联调，原只撮合成交保持原样。',
        },
        actor(adminId),
      );
    const settlements = app.get(Settlements);
    let account = await db.matchingPayoutAccount.findUnique({ where: { orgId } });
    if (!account) {
      await settlements.applyAccount(provider, orgId, actor(orgId));
      account = await db.matchingPayoutAccount.findUniqueOrThrow({ where: { orgId } });
    }
    if (account.status === 'PENDING')
      await settlements.accountAction(
        admin,
        orgId,
        {
          version: account.version,
          action: 'ACTIVATE',
          reason: '本机 MOCK 收款开户，非真实商户。',
        },
        actor(adminId),
      );
    await settlements.run(provider, false, (tx) => settlements.accountReady(tx, orgId));

    const template = await db.rfqTemplate.findUniqueOrThrow({
      where: { categoryCode: 'DEMO_ARRANGEMENT', enabled: true },
    });
    const requestId = demoId('commerce-preview:platform-request');
    await db.matchingRequest.upsert({
      where: { id: requestId },
      update: {},
      create: {
        id: requestId,
        buyerType: 'TEAM',
        buyerId: teamId,
        createdBy: buyer.id,
        categoryCode: template.categoryCode,
        templateVersion: template.version,
        templateSnapshot: {
          fields: template.fields,
          requiredAttachments: template.requiredAttachments,
        } as Prisma.InputJsonObject,
        fields: [
          { key: 'duration', number: 3 },
          {
            key: 'requirements',
            text: '平台代收演示：三分钟编配，供付款、交付、收货与评价联调。非真实采购。',
          },
        ],
        quantity: 1,
        deliveryDate: until,
        budgetMin: 100000,
        budgetMax: 200000,
        currency: 'CNY',
        regionCode: 'CN-BJ',
        attachments: [],
        audience: 'ALL',
        selectedOrgIds: [],
        anonymous: false,
        displayName: '示范学校行进乐团（平台代收演示）',
        status: 'OPEN',
        expiresAt: until,
        publishedAt: now,
      },
    });
    let deal = await db.matchingDeal.findUnique({ where: { requestId } });
    if (!deal) {
      let quote = await db.matchingQuote.findFirst({
        where: { requestId, providerType: 'ORG', providerId: orgId },
      });
      if (!quote) {
        await app.get(Matching).saveQuote(
          provider,
          {
            providerType: 'ORG',
            providerId: orgId,
            amount: 188000,
            currency: 'CNY',
            leadTimeDays: 7,
            sampleOffered: false,
            notes: '本机模拟报价；不产生真实付款。',
            attachments: [],
            validUntil: until.toISOString(),
          },
          actor(orgId),
          requestId,
        );
        quote = await db.matchingQuote.findFirstOrThrow({
          where: { requestId, providerType: 'ORG', providerId: orgId },
        });
      }
      const current = await db.matchingRequest.findUniqueOrThrow({ where: { id: requestId } });
      await app.get(MatchingDeals).award(
        buyer,
        requestId,
        {
          quoteId: quote.id,
          expectedAmount: quote.amount,
          mode: 'PLATFORM_PAY',
          version: current.version,
        },
        actor(buyer.id),
      );
      deal = await db.matchingDeal.findUniqueOrThrow({ where: { requestId } });
    }
    // Check purchase readiness without creating an order or consuming the frontend scenario.
    const item = await db.marketItem.findUniqueOrThrow({ where: { id: demoId('market:item') } });
    const season = await db.season.findFirstOrThrow({
      where: { status: 'PUBLISHED', deletedAt: null },
      orderBy: { year: 'desc' },
    });
    await db.$transaction((tx) =>
      app.get(MarketOrders).quote(tx, buyer.id, item.id, {
        itemVersion: item.version,
        expectedAmount: item.price,
        teamId,
        seasonId: season.id,
      }),
    );
    process.stdout.write(
      JSON.stringify({
        creatorId: creator.id,
        creatorPayoutReady: true,
        orgId,
        orgVerified: true,
        orgCreatorProfileExists: !!(await db.creatorProfile.count({
          where: { ownerType: 'ORG', ownerId: orgId },
        })),
        requestId,
        dealId: deal.id,
        dealMode: deal.mode,
        dealStatus: deal.status,
        amount: deal.amount,
        paymentDeadlineAt: deal.paymentDeadlineAt,
        marketPurchaseReady: true,
      }) + '\n',
    );
  } finally {
    await app.close();
  }
}
if (require.main === module)
  main().catch((error: unknown) => {
    process.stderr.write(
      'Local commerce preview failed: ' +
        (error instanceof Error ? error.message : 'unknown error') +
        '\n',
    );
    process.exitCode = 1;
  });
