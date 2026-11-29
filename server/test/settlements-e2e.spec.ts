import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Sessions } from '../src/domain/auth/sessions';
import { mergeMatchingParty } from '../src/domain/ecosystem/matching-merge';
import { MockPayments } from '../src/domain/payments/mock-payments';
import { SettlementWorker } from '../src/domain/ecosystem/settlement-worker';
import { Settlements } from '../src/domain/ecosystem/settlements';
import { FeatureFlag, Prisma } from '../src/generated/prisma/client';
import { Db } from '../src/infra/prisma';
import { ResponseContract } from './support/openapi-contract';

describe('platform-held payment, split settlement and dispute refunds', () => {
  let originalFeatures: Prisma.JsonValue,
    originalMode: Prisma.JsonValue | undefined,
    originalModeId: string | undefined,
    runTick: () => Promise<void>;
  let app: INestApplication,
    db: Db,
    contract: ResponseContract,
    flags: FeatureFlag[],
    _template: string;
  const run = ulid(),
    admin = ulid(),
    role = ulid(),
    buyer = ulid(),
    provider = ulid(),
    other = ulid(),
    third = ulid(),
    minor = ulid(),
    team = ulid(),
    plan = ulid(),
    category = 'match-' + run;
  const org = ulid(),
    otherOrg = ulid(),
    thirdOrg = ulid(),
    users = [buyer, provider, other, third, minor],
    cookies: Record<string, string[]> = {},
    keys = ['matching', 'organizations', 'community', 'graph'];
  const ua = 'settlement-e2e-' + run,
    files: string[] = [];
  const tomorrow = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const fields = [
    { key: 'description', label: '需求说明', type: 'TEXT', required: true },
    { key: 'size', label: '尺寸', type: 'DIMENSIONS', required: false },
  ];
  function http(who: string | null, method: 'get' | 'post' | 'patch', path: string, body?: object) {
    const back = who === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path;
    const r = request(app.getHttpServer())
      [method](url)
      .set('Cookie', who ? cookies[who] : [])
      .set({
        Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
        'Idempotency-Key': randomUUID(),
        'User-Agent': ua,
      });
    if (body) r.send(body);
    return r.expect((res) => {
      if (res.status < 300 && !path.includes('/comparison'))
        contract.assert(method, url.split('?')[0], res);
    });
  }
  async function draft(extra: object = {}) {
    return (
      await http(buyer, 'post', 'requests', {
        buyerType: 'TEAM',
        buyerId: team,
        categoryCode: category,
        templateVersion: 1,
        fields: [{ key: 'description', text: '春季演出旗面' }],
        quantity: 20,
        deliveryDate: tomorrow,
        currency: 'CNY',
        regionCode: 'CN-BJ',
        attachments: [],
        audience: 'ALL',
        anonymous: true,
        ...extra,
      }).expect(200)
    ).body.data;
  }
  async function publish(r: { id: string; version: number }) {
    return (
      await http(buyer, 'post', 'requests/' + r.id + '/publish', { version: r.version }).expect(200)
    ).body.data;
  }
  async function quote(
    requestId: string,
    who = provider,
    providerId = org,
    attachments: string[] = [],
  ) {
    return (
      await http(who, 'post', 'requests/' + requestId + '/quotes', {
        providerType: 'ORG',
        providerId,
        amount: 125000,
        currency: 'CNY',
        leadTimeDays: 7,
        sampleOffered: true,
        notes: '按样品确认',
        attachments,
        validUntil: new Date(Date.now() + 86400000).toISOString(),
      }).expect(200)
    ).body.data;
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    flags = await db.client.featureFlag.findMany({ where: { key: { in: keys } } });
    for (const key of keys)
      await db.client.featureFlag.upsert({
        where: { key },
        create: { key, enabled: key !== 'community' },
        update: { enabled: key !== 'community' },
      });
    await db.client.admin.create({
      data: {
        id: admin,
        username: 'matching-' + run,
        displayName: 'Matching test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: role,
        code: 'matching-' + run,
        name: 'Matching test',
        builtIn: false,
        permissions: [
          'ecosystem_matching:read',
          'ecosystem_matching:write',
          'ecosystem_moderation:read',
          'ecosystem_moderation:write',
          'ecosystem_organizations:read',
          'file:write',
        ],
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    for (const id of users) {
      await db.client.user.create({
        data: {
          id,
          nickname: id === buyer ? '私密采购老师' : '对接测试',
          realName: 'Test',
          locale: 'zh-CN',
          status: 'ACTIVE',
          birthDate: new Date(id === minor ? '2012-01-01' : '1990-01-01'),
          isMinor: id === minor,
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      await db.client.userPersona.create({
        data: {
          id: ulid(),
          userId: id,
          persona: 'ENTHUSIAST',
          primary: true,
          status: 'SELF_DECLARED',
        },
      });
    }
    const pages = await db.client.page.findMany({
      where: { key: { in: ['USER_AGREEMENT', 'PRIVACY_POLICY'] } },
    });
    await db.client.consent.createMany({
      data: users.flatMap((userId) =>
        pages.map((p) => ({
          id: ulid(),
          userId,
          docKey: p.key as 'USER_AGREEMENT' | 'PRIVACY_POLICY',
          version: p.currentVersion,
          locale: 'zh-CN',
          acceptedAt: new Date(),
          ip: '127.0.0.1',
          ua,
        })),
      ),
    });
    await db.client.team.create({
      data: {
        id: team,
        slug: 'matching-' + run.toLowerCase(),
        name: { 'zh-CN': '需求测试团' },
        country: 'CN',
        city: { 'zh-CN': '北京' },
        type: 'SCHOOL',
        socials: [],
        status: 'PUBLISHED',
      },
    });
    for (const userId of [buyer, minor])
      await db.client.scopeRole.create({
        data: {
          id: ulid(),
          userId,
          role: 'TEAM_ADMIN',
          scopeType: 'TEAM',
          scopeId: team,
          status: 'ACTIVE',
          assignedBy: admin,
        },
      });
    await db.client.orgCategory.create({
      data: { id: ulid(), code: category, name: { 'zh-CN': '对接测试' }, defaultLeadDays: 7 },
    });
    const benefits = {
      monthlyQuotes: 10,
      products: 5,
      weeklyBrandPosts: 1,
      memberSeats: 5,
      analyticsTier: 'BASIC',
      publishOpportunities: true,
    };
    await db.client.orgPlan.create({
      data: {
        id: plan,
        code: 'matching-' + run,
        name: 'Test plan',
        annualPrice: 0,
        currency: 'CNY',
        benefits,
        enabled: true,
      },
    });
    for (const [id, userId] of [
      [org, provider],
      [otherOrg, other],
      [thirdOrg, third],
    ]) {
      await db.client.organization.create({
        data: {
          id,
          slug: 'matching-' + id.toLowerCase(),
          name: { 'zh-CN': id === org ? '旗面工作室' : '演出服工作室' },
          type: 'SERVICE',
          categories: [category],
          regionCode: 'CN-BJ',
          status: 'PUBLISHED',
          claimStatus: 'CLAIMED',
        },
      });
      await db.client.orgMember.create({
        data: { id: ulid(), orgId: id, userId, role: 'OWNER', status: 'ACTIVE' },
      });
      await db.client.orgSubscription.create({
        data: {
          id: ulid(),
          orgId: id,
          userId,
          planId: plan,
          status: 'ACTIVE',
          paidAt: new Date(),
          startAt: new Date(Date.now() - 86400000),
          endAt: new Date(Date.now() + 30 * 86400000),
          graceUntil: new Date(Date.now() + 60 * 86400000),
          months: 12,
          graceDays: 30,
          listPrice: 0,
          payAmount: 0,
          amountBase: 0,
          currency: 'CNY',
          snapshot: { benefits },
          paymentDeadlineAt: new Date(),
          remindedAt: [],
        },
      });
    }
    const features = await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'features' } });
    originalFeatures = features.value;
    await db.client.siteSetting.update({
      where: { key: 'features' },
      data: { value: { ...(features.value as object), onlinePayment: true } },
    });
    const mode = await db.client.policySetting.findFirst({
      where: { scopeType: 'PLATFORM', scopeId: 'PLATFORM', key: 'matching.dealMode' },
    });
    originalMode = mode?.value;
    originalModeId = mode?.id;
    if (mode)
      await db.client.policySetting.update({
        where: { id: mode.id },
        data: { value: { kind: 'ENUM', choice: 'MATCH_ONLY' } },
      });
    runTick = app.get(SettlementWorker).tick.bind(app.get(SettlementWorker));
    jest.spyOn(app.get(SettlementWorker), 'tick').mockResolvedValue(undefined);
    await app.init();
    contract = new ResponseContract(document(app));
    for (const id of [admin, ...users]) {
      cookies[id] = [];
      await app.get(Sessions).issue(
        id === admin ? 'admin' : 'user',
        id,
        {
          cookie(n: string, v: string) {
            cookies[id].push(n + '=' + v);
            return this;
          },
        } as Response,
        '127.0.0.1',
        ua,
      );
    }
    _template = (
      await http(admin, 'post', 'rfq-templates', {
        categoryCode: category,
        fields,
        requiredAttachments: [],
        enabled: true,
      }).expect(200)
    ).body.data.id;
  });
  afterAll(async () => {
    try {
      const requests = await db.client.matchingRequest.findMany({
          where: { buyerId: team },
          select: { id: true },
        }),
        ids = requests.map((r) => r.id);
      const quotes = await db.client.matchingQuote.findMany({
          where: { requestId: { in: ids } },
          select: { id: true },
        }),
        qids = quotes.map((q) => q.id);
      const deals = await db.client.matchingDeal.findMany({
          where: { requestId: { in: ids } },
          select: { id: true },
        }),
        dids = deals.map((d) => d.id);
      const comments = await db.client.comment.findMany({
        where: { targetType: 'QUOTE', targetId: { in: qids } },
        select: { id: true },
      });
      const reviews = await db.client.dealReview.findMany({
        where: { dealId: { in: dids } },
        select: { id: true },
      });
      const cases = await db.client.moderationCase.findMany({
          where: { targetId: { in: [...comments.map((c) => c.id), ...reviews.map((r) => r.id)] } },
          select: { id: true },
        }),
        cids = cases.map((c) => c.id);
      await db.client.communityAppeal.deleteMany({ where: { caseId: { in: cids } } });
      await db.client.communityReport.deleteMany({ where: { caseId: { in: cids } } });
      await db.client.opsTask.deleteMany({ where: { refId: { in: cids } } });
      await db.client.moderationCase.deleteMany({ where: { id: { in: cids } } });
      await db.client.comment.deleteMany({ where: { id: { in: comments.map((c) => c.id) } } });
      await db.client.dealReview.deleteMany({ where: { dealId: { in: dids } } });
      const settlements = await db.client.matchingSettlement.findMany({
          where: { dealId: { in: dids } },
          select: { id: true },
        }),
        disputes = await db.client.matchingDispute.findMany({
          where: { dealId: { in: dids } },
          select: { id: true },
        }),
        payments = await db.client.payment.findMany({
          where: { businessType: 'MATCHING_DEAL', businessId: { in: dids } },
          select: { id: true },
        });
      await db.client.opsTask.deleteMany({
        where: { refId: { in: [...settlements, ...disputes].map((r) => r.id) } },
      });
      await db.client.matchingSettlement.deleteMany({ where: { dealId: { in: dids } } });
      await db.client.matchingDispute.deleteMany({ where: { dealId: { in: dids } } });
      await db.client.mockPaymentLedger.deleteMany({
        where: { paymentId: { in: payments.map((p) => p.id) } },
      });
      await db.client.payment.deleteMany({ where: { id: { in: payments.map((p) => p.id) } } });
      await db.client.sequence.deleteMany({
        where: { name: { in: payments.map((p) => 'mock-pay:' + p.id) } },
      });
      await db.client.auditLog.deleteMany({
        where: {
          resourceId: {
            in: [...payments.map((p) => p.id), ...settlements.map((s) => s.id), ...dids],
          },
        },
      });
      await db.client.matchingPayoutAccount.deleteMany({
        where: { orgId: { in: [org, otherOrg, thirdOrg] } },
      });
      await db.client.policySetting.deleteMany({
        where: {
          OR: [
            { scopeType: 'CATEGORY', scopeId: category },
            { scopeType: 'ORG', scopeId: org },
          ],
        },
      });
      if (originalModeId)
        await db.client.policySetting.update({
          where: { id: originalModeId },
          data: { value: originalMode as Prisma.InputJsonValue },
        });
      else
        await db.client.policySetting.deleteMany({
          where: { scopeType: 'PLATFORM', scopeId: 'PLATFORM', key: 'matching.dealMode' },
        });
      await db.client.siteSetting.update({
        where: { key: 'features' },
        data: { value: originalFeatures as Prisma.InputJsonValue },
      });
      await db.client.matchingDeal.deleteMany({ where: { id: { in: dids } } });
      await db.client.matchingQuote.deleteMany({ where: { id: { in: qids } } });
      await db.client.matchingRequest.deleteMany({ where: { id: { in: ids } } });
      await db.client.orgCategory.update({
        where: { code: category },
        data: { rfqTemplateId: null },
      });
      await db.client.rfqTemplate.deleteMany({ where: { categoryCode: category } });
      await db.client.orgCategory.deleteMany({ where: { code: category } });
      await db.client.orgSubscription.deleteMany({ where: { planId: plan } });
      await db.client.orgPlan.deleteMany({ where: { id: plan } });
      await db.client.orgMember.deleteMany({ where: { orgId: { in: [org, otherOrg, thirdOrg] } } });
      await db.client.organization.deleteMany({ where: { id: { in: [org, otherOrg, thirdOrg] } } });
      await db.client.scopeRole.deleteMany({ where: { scopeType: 'TEAM', scopeId: team } });
      await db.client.team.deleteMany({ where: { id: team } });
      await db.client.file.deleteMany({ where: { id: { in: files } } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.activityEvent.deleteMany({
        where: {
          OR: [
            { userId: { in: users } },
            { targetId: { in: [...ids, ...qids, ...dids, ...reviews.map((r) => r.id)] } },
          ],
        },
      });
      await db.client.contributionLedger.deleteMany({ where: { userId: { in: users } } });
      await db.client.person.deleteMany({ where: { userId: { in: users } } });
      await db.client.verification.deleteMany({ where: { applicantId: { in: users } } });
      await db.client.userPersona.deleteMany({ where: { userId: { in: users } } });
      await db.client.consent.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.auditLog.deleteMany({ where: { OR: [{ ua }, { adminId: admin }] } });
      await db.client.adminRole.deleteMany({ where: { adminId: admin } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      for (const key of keys) {
        const old = flags.find((f) => f.key === key);
        if (old)
          await db.client.featureFlag.update({ where: { key }, data: { enabled: old.enabled } });
        else await db.client.featureFlag.deleteMany({ where: { key } });
      }
    } finally {
      await app?.close();
    }
  });
  async function setting(
    scopeType: string,
    scopeId: string,
    key: string,
    value: Prisma.InputJsonValue,
  ) {
    const old = await db.client.policySetting.findFirst({ where: { scopeType, scopeId, key } });
    if (old) await db.client.policySetting.update({ where: { id: old.id }, data: { value } });
    else
      await db.client.policySetting.create({
        data: { id: ulid(), scopeType, scopeId, key, value, updatedBy: admin },
      });
  }
  async function award() {
    const r = await publish(await draft()),
      q = await quote(r.id),
      latest = (await http(buyer, 'get', 'requests/' + r.id).expect(200)).body.data;
    return (
      await http(buyer, 'post', 'requests/' + r.id + '/award', {
        quoteId: q.id,
        expectedAmount: q.amount,
        mode: 'PLATFORM_PAY',
        version: latest.version,
      }).expect(200)
    ).body.data;
  }
  async function callback(id: string, status: 'PAID' | 'REFUNDED', repeat = false) {
    const payment = await db.client.payment.findUniqueOrThrow({ where: { id } }),
      event = await app.get(MockPayments).settle(payment, status),
      raw = JSON.stringify(event);
    for (let n = 0; n < (repeat ? 2 : 1); n++)
      await request(app.getHttpServer())
        .post('/api/v1/payments/callback/' + payment.provider)
        .set('Content-Type', 'application/json')
        .set('X-Signature', app.get(MockPayments).signature(raw))
        .send(raw)
        .expect(200);
  }
  async function pay(id: string) {
    const payment = (await http(buyer, 'post', `deals/${id}/pay`, { method: 'MOCK' }).expect(200))
      .body.data;
    await callback(payment.id, 'PAID', true);
    return payment;
  }
  async function deal(id: string) {
    return (await http(buyer, 'get', 'deals/' + id).expect(200)).body.data;
  }
  test('account and policy gates, immutable fees, manual confirmation and safe split retry', async () => {
    const r = await publish(await draft()),
      q = await quote(r.id),
      latest = (await http(buyer, 'get', 'requests/' + r.id).expect(200)).body.data,
      input = {
        quoteId: q.id,
        expectedAmount: q.amount,
        mode: 'PLATFORM_PAY',
        version: latest.version,
      };
    await http(buyer, 'post', 'requests/' + r.id + '/award', input).expect(403);
    await setting('PLATFORM', 'PLATFORM', 'matching.dealMode', {
      kind: 'ENUM',
      choice: 'PLATFORM_PAY',
    });
    await setting('CATEGORY', category, 'matching.commissionRate', { kind: 'NUMBER', number: 2.5 });
    await setting('ORG', org, 'matching.commissionRate', { kind: 'NUMBER', number: 5 });
    let account = (await http(provider, 'post', 'orgs/' + org + '/payout-account').expect(200)).body
      .data;
    await http(buyer, 'post', 'requests/' + r.id + '/award', input).expect(409);
    account = (
      await http(admin, 'post', `payout-accounts/${org}/action`, {
        version: account.version,
        action: 'ACTIVATE',
        reason: 'Mock account verified',
      }).expect(200)
    ).body.data;
    let d = (await http(buyer, 'post', 'requests/' + r.id + '/award', input).expect(200)).body.data;
    expect(d).toMatchObject({
      status: 'AWAITING_PAYMENT',
      commissionRate: 5,
      commissionAmount: 6250,
    });
    await http(provider, 'post', `deals/${d.id}/deliver`, {
      version: d.version,
      note: 'Too early',
      attachmentIds: [],
    }).expect(422);
    await http(other, 'post', `deals/${d.id}/pay`, { method: 'MOCK' }).expect(403);
    const payment = await pay(d.id);
    d = await deal(d.id);
    expect(d.status).toBe('PAID_HELD');
    expect(
      await db.client.payment.count({ where: { businessType: 'MATCHING_DEAL', businessId: d.id } }),
    ).toBe(1);
    await setting('ORG', org, 'matching.commissionRate', { kind: 'NUMBER', number: 10 });
    d = (
      await http(provider, 'post', `deals/${d.id}/deliver`, {
        version: d.version,
        note: 'Delivered agreed work',
        attachmentIds: [],
      }).expect(200)
    ).body.data;
    expect(new Date(d.autoConfirmAt).getTime() - new Date(d.deliveredAt).getTime()).toBeGreaterThan(
      6.99 * 86400000,
    );
    await http(provider, 'post', `deals/${d.id}/confirm`, { version: d.version }).expect(403);
    d = (await http(buyer, 'post', `deals/${d.id}/confirm`, { version: d.version }).expect(200))
      .body.data;
    account = (
      await http(admin, 'post', `payout-accounts/${org}/action`, {
        version: account.version,
        action: 'SUSPEND',
        reason: 'Check payout failure handling',
      }).expect(200)
    ).body.data;
    await app.get(Settlements).process(d.settlementId);
    const failed = (await http(admin, 'get', 'settlements/' + d.settlementId).expect(200)).body
      .data;
    expect(failed.status).toBe('FAILED');
    await http(admin, 'post', `payout-accounts/${org}/action`, {
      version: account.version,
      action: 'ACTIVATE',
      reason: 'Account ready again',
    }).expect(200);
    const settled = (
      await http(admin, 'post', `settlements/${d.settlementId}/retry`, {
        reason: 'Retry same provider request',
      }).expect(200)
    ).body.data;
    expect(settled).toMatchObject({
      status: 'SUCCEEDED',
      grossAmount: 125000,
      commission: 6250,
      netAmount: 118750,
      splitRequestNo: failed.splitRequestNo,
      provider: 'MOCK',
    });
    await app.get(Settlements).process(settled.id);
    expect(await db.client.matchingSettlement.count({ where: { dealId: d.id } })).toBe(1);
    expect((await deal(d.id)).status).toBe('SETTLED');
    await http(admin, 'post', `deals/${d.id}/payments/refund`, {
      amount: 125000,
      remark: 'Must not refund already split money',
    }).expect(409);
    expect((await http(buyer, 'get', `deals/${d.id}/payment`).expect(200)).body.data.id).toBe(
      payment.id,
    );
    await expect(
      db.client.$transaction((tx) => mergeMatchingParty(tx, 'ORG', org, otherOrg)),
    ).rejects.toThrow();
  });
  test('dispute freezes automatic completion; approved full refund, automatic confirmation and expiry', async () => {
    let d = await award();
    const payment = await pay(d.id);
    d = await deal(d.id);
    d = (
      await http(provider, 'post', `deals/${d.id}/deliver`, {
        version: d.version,
        note: 'Delivered',
        attachmentIds: [],
      }).expect(200)
    ).body.data;
    d = (
      await http(buyer, 'post', `deals/${d.id}/dispute`, {
        version: d.version,
        reason: 'Delivery does not match agreement',
      }).expect(200)
    ).body.data;
    await db.client.matchingDeal.update({
      where: { id: d.id },
      data: { autoConfirmAt: new Date(Date.now() - 1000) },
    });
    await runTick();
    expect((await deal(d.id)).status).toBe('DISPUTED');
    expect(
      (await http(provider, 'get', `deals/${d.id}/dispute`).expect(200)).body.data.reason,
    ).toContain('agreement');
    await http(admin, 'post', `deals/${d.id}/resolve-dispute`, {
      version: d.version,
      decision: 'REFUND',
      amount: 1,
      reason: 'Partial refund is unsupported',
    }).expect(400);
    d = (
      await http(admin, 'post', `deals/${d.id}/resolve-dispute`, {
        version: d.version,
        decision: 'REFUND',
        reason: 'Evidence supports full refund',
      }).expect(200)
    ).body.data;
    expect(d.status).toBe('REFUNDING');
    await callback(payment.id, 'REFUNDED', true);
    expect((await deal(d.id)).status).toBe('REFUNDED');
    expect(await db.client.matchingSettlement.count({ where: { dealId: d.id } })).toBe(0);
    let automatic = await award();
    await pay(automatic.id);
    automatic = await deal(automatic.id);
    await http(provider, 'post', `deals/${automatic.id}/deliver`, {
      version: automatic.version,
      note: 'Accepted delivery',
      attachmentIds: [],
    }).expect(200);
    await db.client.matchingDeal.update({
      where: { id: automatic.id },
      data: { autoConfirmAt: new Date(Date.now() - 1000) },
    });
    await runTick();
    expect((await deal(automatic.id)).status).toBe('SETTLED');
    const expired = await award();
    await db.client.matchingDeal.update({
      where: { id: expired.id },
      data: { paymentDeadlineAt: new Date(Date.now() - 1000) },
    });
    await runTick();
    expect((await deal(expired.id)).status).toBe('CANCELLED');
    const late = await award(),
      pending = (await http(buyer, 'post', `deals/${late.id}/pay`, { method: 'MOCK' }).expect(200))
        .body.data;
    await setting('ORG', org, 'matching.dealMode', { kind: 'ENUM', choice: 'MATCH_ONLY' });
    await callback(pending.id, 'PAID');
    expect(
      (await db.client.payment.findUniqueOrThrow({ where: { id: pending.id } })).exception,
    ).toBe('LATE_RECEIPT');
    expect((await deal(late.id)).status).toBe('CANCELLED');
    await http(admin, 'post', `deals/${late.id}/payments/refund`, {
      paymentId: pending.id,
      amount: 125000,
      remark: 'Refund payment received after policy withdrawal',
    }).expect(200);
    await callback(pending.id, 'REFUNDED');
  });
});
