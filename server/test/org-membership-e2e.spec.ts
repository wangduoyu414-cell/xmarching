import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Sessions } from '../src/domain/auth/sessions';
import { OrgBilling } from '../src/domain/ecosystem/org-billing';
import { MockPayments } from '../src/domain/payments/mock-payments';
import { pendingObjectKey } from '../src/domain/files/files';
import { FeatureFlag, Prisma } from '../src/generated/prisma/client';
import { Db } from '../src/infra/prisma';
import { Providers } from '../src/infra/providers';
import { ResponseContract } from './support/openapi-contract';

describe('organization membership, billing and products', () => {
  let app: INestApplication,
    db: Db,
    contract: ResponseContract,
    flags: FeatureFlag[],
    features: Prisma.JsonValue;
  let charging: Prisma.PolicySettingGetPayload<object> | null;
  const run = ulid(),
    admin = ulid(),
    role = ulid(),
    owner = ulid(),
    staff = ulid(),
    stranger = ulid();
  const orgs = [ulid(), ulid(), ulid()],
    users = [owner, staff, stranger],
    cookies: Record<string, string[]> = {};
  const ua = 'org-membership-e2e',
    keys = ['organizations', 'graph', 'community'];
  let plan: string, promotion: string;
  const benefits = {
    monthlyQuotes: 10,
    products: 1,
    weeklyBrandPosts: 1,
    memberSeats: 2,
    analyticsTier: 'BASIC',
    publishOpportunities: true,
  };
  const chargingKey = { key: 'org.membershipCharging', scopeType: 'PLATFORM', scopeId: 'PLATFORM' };
  function http(
    who: string | null,
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    body?: object,
  ) {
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
      if (res.status < 300) contract.assert(method, url.split('?')[0], res);
    });
  }
  async function complete(url: string, decision = 'PAID') {
    const u = new URL(url);
    await request(app.getHttpServer())
      .post(u.pathname)
      .type('form')
      .send({ ticket: u.searchParams.get('ticket'), decision })
      .expect(303);
  }
  async function setCharging(enabled: boolean) {
    await db.client.policySetting.upsert({
      where: { key_scopeType_scopeId: chargingKey },
      create: {
        id: ulid(),
        ...chargingKey,
        value: { kind: 'BOOL', boolean: enabled },
        updatedBy: admin,
      },
      update: { value: { kind: 'BOOL', boolean: enabled } },
    });
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    flags = await db.client.featureFlag.findMany({ where: { key: { in: keys } } });
    for (const key of keys)
      await db.client.featureFlag.upsert({
        where: { key },
        create: { key, enabled: true },
        update: { enabled: true },
      });
    features = (await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'features' } }))
      .value;
    await db.client.siteSetting.update({
      where: { key: 'features' },
      data: { value: { ...(features as object), onlinePayment: true } },
    });
    charging = await db.client.policySetting.findUnique({
      where: { key_scopeType_scopeId: chargingKey },
    });
    await setCharging(true);
    await db.client.admin.create({
      data: {
        id: admin,
        username: 'org_' + run,
        displayName: 'Org test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: role,
        code: 'org_' + run,
        name: 'Org test',
        builtIn: false,
        permissions: [
          'file:write',
          'ecosystem_organizations:read',
          'ecosystem_organizations:write',
        ],
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    for (const id of users)
      await db.client.user.create({
        data: {
          id,
          nickname: 'Org test',
          realName: 'Test',
          locale: 'zh-CN',
          status: 'ACTIVE',
          birthDate: new Date('1990-01-01'),
          isMinor: false,
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
    const pages = await db.client.page.findMany({
      where: { key: { in: ['USER_AGREEMENT', 'PRIVACY_POLICY'] } },
    });
    await db.client.consent.createMany({
      data: users.flatMap((userId) =>
        pages.map((p) => ({
          id: ulid(),
          userId,
          docKey: p.key as 'USER_AGREEMENT' | 'PRIVACY_POLICY',
          version: p.currentVersion!,
          locale: 'zh-CN',
          acceptedAt: new Date(),
          ip: '127.0.0.1',
          ua,
        })),
      ),
    });
    for (const [i, id] of orgs.entries()) {
      await db.client.organization.create({
        data: {
          id,
          slug: 'org-' + id.toLowerCase(),
          name: { 'zh-CN': 'Org test' },
          type: i ? 'SERVICE' : 'FACTORY',
          categories: [],
          regionCode: 'CN-BJ',
          status: 'PUBLISHED',
          claimStatus: 'CLAIMED',
        },
      });
      await db.client.orgMember.create({
        data: { id: ulid(), orgId: id, userId: owner, role: 'OWNER', status: 'ACTIVE' },
      });
    }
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
    plan = (
      await http(admin, 'post', 'org-plans', {
        code: 'org-' + run,
        name: 'Test plan',
        annualPrice: 12000,
        currency: 'CNY',
        benefits,
        enabled: true,
        sort: 0,
      }).expect(200)
    ).body.data.id;
    promotion = (
      await http(admin, 'post', 'org-promotions', {
        name: 'First year',
        kind: 'FREE',
        value: 0,
        durationMonths: 12,
        joinFrom: new Date(Date.now() - 86400000).toISOString(),
        joinTo: new Date(Date.now() + 86400000).toISOString(),
        orgTypes: ['FACTORY'],
        regionCodes: ['CN-BJ'],
        foundingPartnerOnly: false,
        autoApply: true,
        priority: 100,
        enabled: true,
      }).expect(200)
    ).body.data.id;
  });
  afterAll(async () => {
    try {
      const subs = (
        await db.client.orgSubscription.findMany({
          where: { orgId: { in: orgs } },
          select: { id: true },
        })
      ).map((s) => s.id);
      const invoices = (
        await db.client.orgInvoiceRequest.findMany({
          where: { subscriptionId: { in: subs } },
          select: { id: true },
        })
      ).map((s) => s.id);
      const payments = (
        await db.client.payment.findMany({
          where: { businessType: 'ORG_SUBSCRIPTION', businessId: { in: subs } },
          select: { id: true },
        })
      ).map((s) => s.id);
      await db.client.mockPaymentLedger.deleteMany({ where: { paymentId: { in: payments } } });
      await db.client.payment.deleteMany({ where: { id: { in: payments } } });
      await db.client.opsTask.deleteMany({ where: { refId: { in: [...subs, ...invoices] } } });
      await db.client.orgInvoiceRequest.deleteMany({ where: { subscriptionId: { in: subs } } });
      await db.client.orgSubscription.deleteMany({ where: { id: { in: subs } } });
      await db.client.orgPromotion.deleteMany({ where: { id: promotion } });
      await db.client.orgPlan.deleteMany({ where: { id: plan } });
      await db.client.orgProduct.deleteMany({ where: { orgId: { in: orgs } } });
      await db.client.orgMember.deleteMany({ where: { orgId: { in: orgs } } });
      await db.client.metricSnapshot.deleteMany({ where: { scope: { in: orgs } } });
      await db.client.organization.deleteMany({ where: { id: { in: orgs } } });
      for (const f of await db.client.file.findMany({
        where: { ownerType: 'ADMIN', ownerId: admin },
      })) {
        for (const key of [f.objectKey, pendingObjectKey(f.objectKey)])
          await app.get(Providers).storage.deleteObject(f.bucket, key);
        await db.client.file.delete({ where: { id: f.id } });
      }
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.communityPost.deleteMany({ where: { authorUserId: { in: users } } });
      await db.client.activityEvent.deleteMany({ where: { userId: { in: users } } });
      await db.client.consent.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.auditLog.deleteMany({ where: { OR: [{ ua }, { adminId: admin }] } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.adminRole.deleteMany({ where: { adminId: admin } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      await db.client.siteSetting.update({
        where: { key: 'features' },
        data: { value: features as Prisma.InputJsonValue },
      });
      if (charging)
        await db.client.policySetting.update({
          where: { id: charging.id },
          data: { value: charging.value as Prisma.InputJsonValue, updatedBy: charging.updatedBy },
        });
      else await db.client.policySetting.deleteMany({ where: chargingKey });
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
  test('FR-47 lists only the current user’s effective organization entries', async () => {
    const path = 'me/org-memberships?lang=en',
      scope = ulid();
    await http(null, 'get', path).expect(401);
    expect((await http(stranger, 'get', path).expect(200)).body.data).toEqual([]);
    try {
      await db.client.organization.update({
        where: { id: orgs[0] },
        data: { status: 'DRAFT', name: { 'zh-CN': '机构测试', en: 'Member studio' } },
      });
      await db.client.orgMember.createMany({
        data: [
          { id: ulid(), orgId: orgs[0], userId: staff, role: 'STAFF', status: 'ACTIVE' },
          { id: ulid(), orgId: orgs[2], userId: staff, role: 'ADMIN', status: 'INVITED' },
        ],
      });
      await db.client.scopeRole.create({
        data: {
          id: scope,
          userId: staff,
          role: 'ORG_ADMIN',
          scopeType: 'ORG',
          scopeId: orgs[1],
          status: 'ACTIVE',
          assignedBy: admin,
        },
      });
      const own = await http(owner, 'get', path).expect(200);
      expect(own.headers['cache-control']).toBe('no-store');
      expect(own.body.data).toHaveLength(3);
      expect(own.body.data.find((o: { orgId: string }) => o.orgId === orgs[0])).toMatchObject({
        orgId: orgs[0],
        name: 'Member studio',
        slug: 'org-' + orgs[0].toLowerCase(),
        logo: null,
        role: 'OWNER',
        status: 'ACTIVE',
        claimStatus: 'CLAIMED',
        membershipStatus: 'NONE',
        locale: 'en',
        isFallback: false,
      });
      const entries = (await http(staff, 'get', path).expect(200)).body.data;
      expect(entries).toHaveLength(2);
      expect(entries.map((o: { orgId: string; role: string }) => [o.orgId, o.role])).toEqual(
        expect.arrayContaining([
          [orgs[0], 'STAFF'],
          [orgs[1], 'ADMIN'],
        ]),
      );
      await http(staff, 'get', 'org-center/' + orgs[0]).expect(200);
      await http(staff, 'get', 'org-center/' + orgs[1]).expect(200);
      await db.client.orgMember.updateMany({
        where: { userId: staff },
        data: { status: 'REVOKED' },
      });
      await db.client.scopeRole.update({
        where: { id: scope },
        data: { endsAt: new Date(Date.now() - 1000) },
      });
      expect((await http(staff, 'get', path).expect(200)).body.data).toEqual([]);
      await db.client.organization.update({
        where: { id: orgs[1] },
        data: { deletedAt: new Date() },
      });
      await db.client.organization.update({
        where: { id: orgs[2] },
        data: { mergedIntoId: orgs[0] },
      });
      expect(
        (await http(owner, 'get', path).expect(200)).body.data.map(
          (o: { orgId: string }) => o.orgId,
        ),
      ).toEqual([orgs[0]]);
      await db.client.featureFlag.update({
        where: { key: 'organizations' },
        data: { enabled: false },
      });
      await http(owner, 'get', path).expect(403);
    } finally {
      await db.client.featureFlag.update({
        where: { key: 'organizations' },
        data: { enabled: true },
      });
      await db.client.scopeRole.deleteMany({ where: { id: scope } });
      await db.client.orgMember.deleteMany({ where: { userId: staff, orgId: { in: orgs } } });
      await db.client.organization.updateMany({
        where: { id: { in: orgs } },
        data: {
          status: 'PUBLISHED',
          name: { 'zh-CN': 'Org test' },
          deletedAt: null,
          mergedIntoId: null,
        },
      });
    }
  });
  test('introductory access cannot stack; quotas, private billing and expiry retain published products', async () => {
    const org = orgs[0],
      base = 'org-center/' + org;
    await db.client.featureFlag.update({
      where: { key: 'organizations' },
      data: { enabled: false },
    });
    await http(null, 'get', 'org-plans').expect(403);
    await db.client.featureFlag.update({
      where: { key: 'organizations' },
      data: { enabled: true },
    });
    const offers = (await http(owner, 'get', 'org-plans?orgId=' + org).expect(200)).body.data;
    expect(offers.find((p: { plan: { id: string } }) => p.plan.id === plan).payableAmount).toBe(0);
    const sub = (
      await http(owner, 'post', base + '/subscriptions', {
        planId: plan,
        expectedAmount: 0,
      }).expect(200)
    ).body.data;
    expect(sub.status).toBe('ACTIVE');
    const square = await db.client.space.findUniqueOrThrow({ where: { code: 'general' } });
    const brand = {
      spaceId: square.id,
      type: 'UPDATE',
      body: 'Organization brand update',
      visibility: 'PUBLIC',
      isBrandContent: true,
      sponsorOrgId: org,
      draft: true,
    };
    await http(owner, 'post', 'posts', brand).expect(200);
    await http(owner, 'post', 'posts', brand).expect(403);
    await setCharging(false);
    await http(owner, 'post', base + '/subscriptions', { planId: plan, expectedAmount: 0 }).expect(
      409,
    );
    expect(await db.client.orgSubscription.count({ where: { orgId: org } })).toBe(1);
    await setCharging(true);
    const renewal = (await http(owner, 'get', 'org-plans?orgId=' + org).expect(200)).body.data;
    expect(renewal.find((p: { plan: { id: string } }) => p.plan.id === plan).payableAmount).toBe(
      12000,
    );
    await http(owner, 'post', base + '/members', { userId: staff, role: 'STAFF' }).expect(200);
    await http(owner, 'post', base + '/members', { userId: stranger, role: 'STAFF' }).expect(403);
    expect((await http(staff, 'get', base).expect(200)).body.data.subscription).toBeUndefined();
    await http(staff, 'get', base + '/subscriptions').expect(403);
    await http(stranger, 'get', base).expect(403);
    const product = (
      await http(owner, 'post', base + '/products', {
        name: { 'zh-CN': 'Test product' },
        imageFileIds: [],
        enabled: true,
      }).expect(200)
    ).body.data;
    await http(owner, 'post', base + '/products', {
      name: { 'zh-CN': 'Extra' },
      imageFileIds: [],
      enabled: true,
    }).expect(403);
    const published = 'orgs/' + org + '/products?pageSize=1';
    const page = (await http(null, 'get', published).expect(200)).body.data;
    expect(page).toMatchObject({ total: 1, items: [{ id: product.id, teamCount: 0, images: [] }] });
    expect((await http(null, 'get', published + '&page=2').expect(200)).body.data).toMatchObject({
      total: 1,
      items: [],
    });
    expect((await http(null, 'get', published + '&q=test').expect(200)).body.data.items).toEqual(
      page.items,
    );
    expect((await http(null, 'get', published + '&q=unknown').expect(200)).body.data.total).toBe(0);
    await http(null, 'get', 'orgs/' + org + '/products/' + product.id).expect(200);
    await http(null, 'get', 'orgs/org-' + org.toLowerCase()).expect(200);
    const stats = (await http(owner, 'get', base + '/stats').expect(200)).body.data;
    expect(stats).toMatchObject({ profileViews: 1, productViews: 1, matchedRequests: null });
    const now = new Date();
    now.setUTCHours(4, 0, 0, 0);
    await db.client.orgSubscription.update({
      where: { id: sub.id },
      data: {
        startAt: new Date(+now - 86400000),
        endAt: new Date(+now + 86400000),
        graceUntil: new Date(+now + 31 * 86400000),
      },
    });
    await app.get(OrgBilling).tick(now);
    await app.get(OrgBilling).tick(now);
    expect(
      await db.client.notification.count({
        where: { userId: owner, key: 'subscription_renewal' },
      }),
    ).toBe(1);
    await app.get(OrgBilling).tick(new Date(+now + 2 * 86400000));
    expect(
      (await db.client.orgSubscription.findUniqueOrThrow({ where: { id: sub.id } })).status,
    ).toBe('GRACE');
    await db.client.orgSubscription.update({
      where: { id: sub.id },
      data: {
        endAt: new Date(Date.now() - 32 * 86400000),
        graceUntil: new Date(Date.now() - 86400000),
      },
    });
    await app.get(OrgBilling).tick();
    expect(
      (await http(null, 'get', 'orgs/org-' + org.toLowerCase()).expect(200)).body.data
        .membershipStatus,
    ).toBe('EXPIRED');
    await http(owner, 'patch', base + '/products/' + product.id, {
      version: product.version,
      enabled: false,
    }).expect(403);
    await http(null, 'get', 'orgs/' + org + '/products/' + product.id).expect(200);
  });
  test('offline and mock online receipts freeze prices; private invoices and refunds respect current membership', async () => {
    const base = 'org-center/' + orgs[1];
    const sub = (
      await http(owner, 'post', base + '/subscriptions', {
        planId: plan,
        expectedAmount: 12000,
      }).expect(200)
    ).body.data;
    await http(admin, 'patch', 'org-plans/' + plan, { version: 1, annualPrice: 15000 }).expect(200);
    const paid = (
      await http(admin, 'post', 'org-subscriptions/' + sub.id + '/confirm-offline', {
        version: sub.version,
        amount: 12000,
        currency: 'CNY',
        paidAt: new Date().toISOString(),
        reference: 'test-bank',
        reason: 'verified receipt',
      }).expect(200)
    ).body.data;
    expect(paid).toMatchObject({ status: 'ACTIVE', payAmount: 12000, paidOffline: true, benefits });
    const invoice = (
      await http(owner, 'post', 'org-subscriptions/' + sub.id + '/invoice-requests', {
        title: 'Test company',
        taxNo: 'test-tax-number',
        type: 'NORMAL',
        email: 'invoice@example.test',
      }).expect(200)
    ).body.data;
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const bytes = await pdf.save();
    const policy = (
      await http(admin, 'post', 'uploads/policy', {
        purpose: 'ORG_INVOICE',
        fileName: 'invoice.pdf',
        contentType: 'application/pdf',
        size: bytes.length,
      }).expect(200)
    ).body.data;
    const form = new FormData();
    for (const [k, v] of Object.entries(policy.fields)) form.append(k, String(v));
    form.append(
      'file',
      new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
      'invoice.pdf',
    );
    expect((await fetch(policy.uploadUrl, { method: 'POST', body: form })).ok).toBe(true);
    const file = (await http(admin, 'post', 'uploads/' + policy.fileId + '/complete').expect(200))
      .body.data;
    await http(admin, 'post', 'org-invoice-requests/' + invoice.id + '/issue', {
      version: invoice.version,
      fileId: file.id,
    }).expect(200);
    const invoices = (await http(owner, 'get', base + '/invoice-requests').expect(200)).body.data
      .items;
    expect((await fetch(invoices[0].fileUrl)).ok).toBe(true);
    await http(staff, 'get', base + '/invoice-requests').expect(403);
    await db.client.orgMember.update({
      where: { orgId_userId: { orgId: orgs[1], userId: owner } },
      data: { status: 'REVOKED' },
    });
    await http(owner, 'get', base + '/invoice-requests').expect(403);
    await http(admin, 'post', 'org-subscriptions/' + sub.id + '/refund-offline', {
      version: paid.version,
      amount: 12000,
      currency: 'CNY',
      refundedAt: new Date().toISOString(),
      reference: 'bank-refund',
      reason: 'full refund',
    }).expect(200);
    expect(
      (await db.client.organization.findUniqueOrThrow({ where: { id: orgs[1] } })).membershipStatus,
    ).toBe('NONE');
    expect(
      await db.client.opsTask.count({
        where: { refType: 'ORG_INVOICE_REFUND', refId: invoice.id, status: 'OPEN' },
      }),
    ).toBe(1);
    const online = (
      await http(owner, 'post', 'org-center/' + orgs[2] + '/subscriptions', {
        planId: plan,
        expectedAmount: 15000,
      }).expect(200)
    ).body.data;
    const payment = (
      await http(owner, 'post', 'org-subscriptions/' + online.id + '/pay', {
        method: 'NATIVE',
        returnUrl: 'http://localhost:3001/learn/org',
      }).expect(200)
    ).body.data;
    const p = await db.client.payment.findUniqueOrThrow({ where: { id: payment.id } });
    const event = await app.get(MockPayments).settle(p, 'PAID'),
      raw = JSON.stringify(event);
    for (let i = 0; i < 2; i++)
      await request(app.getHttpServer())
        .post('/api/v1/payments/callback/' + p.provider)
        .set('Content-Type', 'application/json')
        .set('X-Signature', app.get(MockPayments).signature(raw))
        .send(raw)
        .expect(200);
    expect(
      (await http(owner, 'get', 'org-subscriptions/' + online.id).expect(200)).body.data.version,
    ).toBe(2);
    await http(admin, 'post', 'org-subscriptions/' + online.id + '/payment/refund', {
      paymentId: p.id,
      amount: 7500,
      remark: 'partial',
      restock: false,
    }).expect(400);
    const refund = (
      await http(admin, 'post', 'org-subscriptions/' + online.id + '/payment/refund', {
        paymentId: p.id,
        amount: 15000,
        remark: 'full',
        restock: false,
      }).expect(200)
    ).body.data;
    await complete(refund.mockUrl, 'REFUNDED');
    expect(
      (await http(owner, 'get', 'org-subscriptions/' + online.id).expect(200)).body.data.status,
    ).toBe('CANCELLED');
    const late = (
      await http(owner, 'post', 'org-center/' + orgs[2] + '/subscriptions', {
        planId: plan,
        expectedAmount: 15000,
      }).expect(200)
    ).body.data;
    const pending = (
      await http(owner, 'post', 'org-subscriptions/' + late.id + '/pay', {
        method: 'NATIVE',
        returnUrl: 'http://localhost:3001/learn/org',
      }).expect(200)
    ).body.data;
    await db.client.orgMember.update({
      where: { orgId_userId: { orgId: orgs[2], userId: owner } },
      data: { status: 'REVOKED' },
    });
    await complete(pending.mockUrl);
    expect(
      (await db.client.orgSubscription.findUniqueOrThrow({ where: { id: late.id } })).status,
    ).toBe('CANCELLED');
    expect(
      (await db.client.payment.findUniqueOrThrow({ where: { id: pending.id } })).exception,
    ).toBe('LATE_RECEIPT');
  });
});
