import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';
import { Payments } from '../src/domain/payments/payments';
import { PaymentGateway } from '../src/domain/payments/gateway-types';
import { MockPayments } from '../src/domain/payments/mock-payments';
import { LearningOrders } from '../src/domain/courses/learning-orders';
import { curriculumAccess } from '../src/domain/courses/curriculum-access';
import { FeatureFlag, Prisma } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';

describe('learning access: codes, group seats, consent and payment receipts', () => {
  let app: INestApplication,
    db: Db,
    contract: ResponseContract,
    flags: FeatureFlag[],
    originalFeatures: Prisma.JsonValue;
  const run = ulid(),
    admin = ulid(),
    role = ulid(),
    course = ulid(),
    school = ulid(),
    team = ulid(),
    binding = ulid();
  const users = Array.from({ length: 6 }, () => ulid()),
    cookies: Record<string, string[]> = {},
    packages: string[] = [];
  const ua = 'learning-commerce-e2e',
    ios = 'learning-commerce-e2e iPhone MicroMessenger';
  const validFrom = new Date(Date.now() - 60000).toISOString(),
    validTo = new Date(Date.now() + 86400000 * 28).toISOString();
  let pkg: string;
  function http(
    who: string | null,
    method: 'get' | 'post' | 'patch',
    path: string,
    body?: object,
    agent = ua,
    key = randomUUID(),
  ) {
    const back = who === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path;
    const req = request(app.getHttpServer())
      [method](url)
      .set('Cookie', who ? cookies[who] : [])
      .set({
        Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
        'Idempotency-Key': key,
        'User-Agent': agent,
      });
    if (body) req.send(body);
    if (path.endsWith('/export'))
      req.buffer(true).parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => done(null, Buffer.concat(chunks)));
        res.on('error', done);
      });
    return req.expect((res) => {
      if (res.status < 300) contract.assert(method, url, res);
    });
  }
  async function addPackage() {
    const r = (
      await http(admin, 'post', 'learn-packages', {
        code: 'test-' + ulid(),
        name: 'Learning test ' + run,
        resourceType: 'COURSE',
        resourceIds: [course],
        monthlyPrice: 100,
        currency: 'CNY',
        enabled: true,
      }).expect(200)
    ).body.data;
    packages.push(r.id);
    return r.id as string;
  }
  async function entitled(user: string) {
    return (await http(user, 'get', 'me/entitlements').expect(200)).body.data as {
      source: string;
      sourceId: string;
      packageId: string;
    }[];
  }
  async function complete(url: string, decision = 'PAID') {
    const u = new URL(url);
    return request(app.getHttpServer())
      .post(u.pathname)
      .type('form')
      .send({ ticket: u.searchParams.get('ticket'), decision })
      .expect(303);
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    flags = await db.client.featureFlag.findMany({
      where: { key: { in: ['learning', 'schools', 'identity'] } },
    });
    for (const key of ['learning', 'schools', 'identity'])
      await db.client.featureFlag.upsert({
        where: { key },
        create: { key, enabled: true },
        update: { enabled: true },
      });
    const features = await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'features' } });
    originalFeatures = features.value;
    await db.client.siteSetting.update({
      where: { key: 'features' },
      data: { value: { ...(features.value as object), onlinePayment: true } },
    });
    await db.client.admin.create({
      data: {
        id: admin,
        username: 'learn_' + run,
        displayName: 'Learning test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: role,
        code: 'learn_' + run,
        name: 'Learning test',
        builtIn: false,
        permissions: [
          'ecosystem_learning:read',
          'ecosystem_learning:write',
          'ecosystem_schools:read',
          'ecosystem_schools:write',
        ],
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    for (const [i, id] of users.entries())
      await db.client.user.create({
        data: {
          id,
          nickname: 'Learning ' + i,
          locale: 'zh-CN',
          status: 'ACTIVE',
          birthDate: new Date(i === 0 ? '2014-01-01' : '1990-01-01'),
          isMinor: i === 0,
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
    await db.client.course.create({
      data: {
        id: course,
        slug: 'learning-' + run,
        track: 'test',
        title: { 'zh-CN': 'Learning test' },
        status: 'PUBLISHED',
        publishedAt: new Date(),
        level: 'BEGINNER',
        learnAccess: 'PAID',
      },
    });
    await db.client.school.create({
      data: {
        id: school,
        name: 'Learning school ' + run,
        aliases: [],
        regionCode: 'CN',
        type: 'OTHER',
        status: 'ACTIVE',
        source: 'ADMIN',
      },
    });
    await db.client.team.create({
      data: {
        id: team,
        schoolId: school,
        slug: 'learning-' + run,
        name: { 'zh-CN': 'Learning team' },
        country: 'CN',
        city: { 'zh-CN': '北京' },
        type: 'SCHOOL',
        socials: [],
        status: 'PUBLISHED',
      },
    });
    await db.client.scopeRole.create({
      data: {
        id: ulid(),
        userId: users[2],
        role: 'SCHOOL_ADMIN',
        assignedBy: admin,
        scopeType: 'SCHOOL',
        scopeId: school,
        status: 'ACTIVE',
      },
    });
    await db.client.guardianBinding.create({
      data: {
        id: binding,
        childUserId: users[0],
        guardianUserId: users[1],
        relationship: 'PARENT',
        status: 'APPROVED',
        boundAt: new Date(),
      },
    });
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
    pkg = await addPackage();
  });
  afterAll(async () => {
    try {
      const orders = await db.client.learnOrder.findMany({
        where: { userId: { in: users } },
        select: { id: true },
      });
      const ids = orders.map((o) => o.id);
      const payments = await db.client.payment.findMany({
        where: { businessType: 'LEARN_ORDER', businessId: { in: ids } },
        select: { id: true },
      });
      const paymentIds = payments.map((p) => p.id);
      await db.client.mockPaymentLedger.deleteMany({ where: { paymentId: { in: paymentIds } } });
      await db.client.payment.deleteMany({ where: { id: { in: paymentIds } } });
      await db.client.statusLog.deleteMany({
        where: { entityType: 'LEARN_ORDER', entityId: { in: ids } },
      });
      await db.client.learnOrder.deleteMany({ where: { id: { in: ids } } });
      const groups = await db.client.groupActivation.findMany({
        where: { packageId: { in: packages } },
        select: { id: true },
      });
      await db.client.groupSeat.deleteMany({ where: { groupId: { in: groups.map((g) => g.id) } } });
      await db.client.groupActivation.deleteMany({
        where: { id: { in: groups.map((g) => g.id) } },
      });
      const batches = await db.client.redeemCodeBatch.findMany({
        where: { packageId: { in: packages } },
        select: { id: true },
      });
      await db.client.redeemCode.deleteMany({
        where: { batchId: { in: batches.map((b) => b.id) } },
      });
      await db.client.redeemCodeBatch.deleteMany({
        where: { id: { in: batches.map((b) => b.id) } },
      });
      await db.client.entitlement.deleteMany({ where: { packageId: { in: packages } } });
      await db.client.learnPackage.deleteMany({ where: { id: { in: packages } } });
      await db.client.guardianRequest.deleteMany({ where: { childUserId: { in: users } } });
      await db.client.guardianBinding.deleteMany({ where: { id: binding } });
      await db.client.teamInviteUse.deleteMany({ where: { userId: { in: users } } });
      await db.client.teamInvite.deleteMany({ where: { teamId: team } });
      await db.client.teamMember.deleteMany({ where: { teamId: team } });
      await db.client.scopeRole.deleteMany({ where: { userId: { in: users } } });
      await db.client.team.deleteMany({ where: { id: team } });
      await db.client.schoolAffiliation.deleteMany({ where: { schoolId: school } });
      await db.client.school.deleteMany({ where: { id: school } });
      await db.client.course.deleteMany({ where: { id: course } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.consent.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.auditLog.deleteMany({ where: { ua: { startsWith: ua } } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.adminRole.deleteMany({ where: { roleId: role } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      for (const key of ['learning', 'schools', 'identity']) {
        const prior = flags.find((f) => f.key === key);
        if (prior)
          await db.client.featureFlag.update({ where: { key }, data: { enabled: prior.enabled } });
        else await db.client.featureFlag.deleteMany({ where: { key } });
      }
      await db.client.siteSetting.update({
        where: { key: 'features' },
        data: { value: originalFeatures as Prisma.InputJsonValue },
      });
    } finally {
      await app.close();
    }
  });
  test('private encrypted batches: one-use redemption, replay, revocation and export', async () => {
    const b = (
      await http(admin, 'post', 'redeem-code-batches', {
        packageId: pkg,
        count: 2,
        months: 3,
        validTo,
        channel: 'test',
      }).expect(200)
    ).body.data;
    const codes = (await http(admin, 'get', `redeem-code-batches/${b.id}/codes`).expect(200)).body
      .data.items;
    const stored = await db.client.redeemCode.findFirstOrThrow({ where: { batchId: b.id } });
    expect(stored.codeCipher).not.toContain(codes[0].code);
    await http(admin, 'get', `redeem-code-batches/${b.id}/codes/export`)
      .expect('Content-Type', /spreadsheetml/)
      .expect(200);
    await request(app.getHttpServer())
      .get(`/api/admin/v1/redeem-code-batches/${b.id}/codes`)
      .set('Cookie', cookies[users[3]])
      .expect(401);
    const attempts = await Promise.all(
      users.slice(3, 5).map((u) => http(u, 'post', 'redeem', { code: codes[0].code })),
    );
    expect(attempts.map((r) => r.status).sort()).toEqual([200, 404]);
    const winner = users[attempts[0].status === 200 ? 3 : 4];
    expect(
      (await http(winner, 'post', 'redeem', { code: codes[0].code }).expect(200)).body.data
        .alreadyRedeemed,
    ).toBe(true);
    expect(await db.client.entitlement.count({ where: { userId: winner, packageId: pkg } })).toBe(
      1,
    );
    expect(
      await db.client.$transaction(async (tx) =>
        curriculumAccess(tx, await tx.course.findUniqueOrThrow({ where: { id: course } }), winner),
      ),
    ).toBe('OK');
    await http(admin, 'patch', `redeem-code-batches/${b.id}`, {
      version: 1,
      status: 'REVOKED',
    }).expect(200);
    await http(users[5], 'post', 'redeem', { code: codes[1].code }).expect(404);
    expect((await entitled(winner)).some((e) => e.packageId === pkg)).toBe(true);
    const logs = await db.client.auditLog.findMany({ where: { ua } });
    expect(JSON.stringify(logs)).not.toContain(codes[0].code);
  });
  test('school grants follow affiliations; team grants follow membership, with bounded seats', async () => {
    const gp = await addPackage();
    const g = (
      await http(admin, 'post', 'group-activations', {
        buyerType: 'SCHOOL',
        buyerId: school,
        packageId: gp,
        seats: 1,
        validFrom,
        validTo,
        reason: '学习授权测试',
      }).expect(200)
    ).body.data;
    const invite = (
      await http(users[2], 'post', `teams/${team}/invites`, {
        maxUses: 5,
        expiresAt: validTo,
        autoConfirm: true,
      }).expect(200)
    ).body.data;
    const first = (await http(users[3], 'post', `invites/${invite.code}/join`, {}).expect(200)).body
      .data;
    const second = (await http(users[4], 'post', `invites/${invite.code}/join`, {}).expect(200))
      .body.data;
    if (second.status === 'PENDING')
      await http(admin, 'post', `schools/members/${second.id}/confirm`, {
        reason: '审核入团测试',
      }).expect(200);
    expect((await entitled(users[3])).some((e) => e.sourceId === g.id)).toBe(true);
    expect((await entitled(users[4])).some((e) => e.sourceId === g.id)).toBe(false);
    await http(users[5], 'get', `group-activations/${g.id}`).expect(403);
    await http(admin, 'post', `schools/members/${first.id}/remove`, { reason: '退出测试' }).expect(
      200,
    );
    // Leaving one team does not revoke a still-approved school affiliation.
    expect((await entitled(users[3])).some((e) => e.sourceId === g.id)).toBe(true);
    expect((await entitled(users[4])).some((e) => e.sourceId === g.id)).toBe(false);
    expect(
      (await http(admin, 'get', `group-activations/${g.id}`).expect(200)).body.data.usedSeats,
    ).toBe(1);
    await http(admin, 'patch', `group-activations/${g.id}`, {
      version: 1,
      status: 'CANCELLED',
      reason: '撤回测试授权',
    }).expect(200);
    expect((await entitled(users[3])).some((e) => e.sourceId === g.id)).toBe(false);
    const tg = (
      await http(admin, 'post', 'group-activations', {
        buyerType: 'TEAM',
        buyerId: team,
        packageId: gp,
        seats: 1,
        validFrom,
        validTo,
        reason: '团体授权测试',
      }).expect(200)
    ).body.data;
    expect((await entitled(users[4])).some((e) => e.sourceId === tg.id)).toBe(true);
    expect((await entitled(users[3])).some((e) => e.sourceId === tg.id)).toBe(false);
  });
  test('online receipts grant once; full refund revokes; owner, quarter and iOS gates hold', async () => {
    const pp = await addPackage(),
      body = { packageId: pp, months: 1, expectedAmount: 100 },
      key = randomUUID();
    await http(users[5], 'post', 'learn-orders', {
      ...body,
      months: 4,
      expectedAmount: 400,
    }).expect(400);
    await http(users[5], 'post', 'learn-orders', body, ios).expect(403);
    const o = (await http(users[5], 'post', 'learn-orders', body, ua, key).expect(200)).body.data;
    const hidden = (await http(users[5], 'post', 'learn-orders', body, ios, key).expect(200)).body
      .data;
    expect(hidden.priceHidden).toBe(true);
    expect(hidden).not.toHaveProperty('amount');
    const catalog = (await http(users[5], 'get', 'learn-packages', undefined, ios).expect(200)).body
      .data.items;
    expect(
      catalog.every(
        (p: { monthlyPrice?: number; purchaseAllowed: boolean }) =>
          p.monthlyPrice === undefined && !p.purchaseAllowed,
      ),
    ).toBe(true);
    await http(users[4], 'get', `learn-orders/${o.id}`).expect(404);
    const denied = await http(
      users[5],
      'post',
      `learn-orders/${o.id}/pay`,
      { method: 'MOCK' },
      ios,
    ).expect(403);
    expect(denied.body.error).toMatchObject({
      code: 'POLICY_DENIED',
      details: { key: 'pay.iosWechatHidePrice' },
    });
    const payment = (
      await http(users[5], 'post', `learn-orders/${o.id}/pay`, { method: 'MOCK' }).expect(200)
    ).body.data;
    await http(admin, 'post', `learn-orders/${o.id}/confirm-offline`, {
      version: 1,
      amount: 100,
      currency: 'CNY',
      paidAt: new Date().toISOString(),
      reference: 'bad',
      reason: 'duplicate',
    }).expect(422);
    const p = await db.client.payment.findUniqueOrThrow({ where: { id: payment.id } });
    const callback = await app.get(MockPayments).settle(p, 'PAID');
    const raw = JSON.stringify(callback);
    for (let i = 0; i < 2; i++)
      await request(app.getHttpServer())
        .post('/api/v1/payments/callback/' + p.provider)
        .set('Content-Type', 'application/json')
        .set('X-Signature', app.get(MockPayments).signature(raw))
        .send(raw)
        .expect(200);
    expect(
      await db.client.entitlement.count({ where: { source: 'PURCHASE', sourceId: o.id } }),
    ).toBe(1);
    await http(admin, 'post', `learn-orders/${o.id}/payment/refund`, {
      amount: 50,
      remark: 'Partial blocked',
    }).expect(400);
    const refund = (
      await http(admin, 'post', `learn-orders/${o.id}/payment/refund`, {
        amount: 100,
        remark: 'Full refund test',
      }).expect(200)
    ).body.data;
    await complete(refund.mockUrl, 'REFUNDED');
    expect((await http(users[5], 'get', `learn-orders/${o.id}`).expect(200)).body.data.status).toBe(
      'REFUNDED',
    );
    expect((await entitled(users[5])).some((e) => e.sourceId === o.id)).toBe(false);
  });
  test('guardian approves the exact package quote; offline receipt and refund preserve consent boundaries', async () => {
    const pp = await addPackage(),
      body = { packageId: pp, months: 1, expectedAmount: 100 };
    await http(users[0], 'post', 'learn-orders', body).expect(403);
    const consent = (
      await http(users[0], 'post', 'me/guardian-requests', {
        guardianUserId: users[1],
        kind: 'PURCHASE',
        purchase: body,
      }).expect(200)
    ).body.data;
    expect(consent.purchase.amount).toBe(100);
    await http(users[5], 'post', `guardian-requests/${consent.id}/approve`, {
      reason: 'stranger',
    }).expect(404);
    await http(users[1], 'post', `guardian-requests/${consent.id}/approve`, {
      reason: '确认购买测试',
    }).expect(200);
    await http(users[0], 'post', 'learn-orders', {
      ...body,
      months: 2,
      expectedAmount: 200,
      guardianConsentId: consent.id,
    }).expect(403);
    const o = (
      await http(users[0], 'post', 'learn-orders', {
        ...body,
        guardianConsentId: consent.id,
      }).expect(200)
    ).body.data;
    const approvals = (await http(users[0], 'get', 'me/guardian-requests').expect(200)).body.data;
    expect(approvals).toContainEqual(expect.objectContaining({ id: consent.id, consumed: true }));
    const before = await db.client.user.findUniqueOrThrow({
      where: { id: users[0] },
      select: { username: true, realName: true },
    });
    try {
      await db.client.user.update({
        where: { id: users[0] },
        data: { username: ('student_' + users[0]).toLowerCase(), realName: null },
      });
      const incomplete = await http(users[0], 'post', `learn-orders/${o.id}/pay`, {
        method: 'MOCK',
      }).expect(422);
      expect(incomplete.body.error).toMatchObject({
        code: 'PROFILE_INCOMPLETE',
        details: { fields: ['realName'] },
      });
    } finally {
      await db.client.user.update({ where: { id: users[0] }, data: before });
    }
    const paidAt = new Date().toISOString();
    const paid = (
      await http(admin, 'post', `learn-orders/${o.id}/confirm-offline`, {
        version: o.version,
        amount: 100,
        currency: 'CNY',
        paidAt,
        reference: 'bank-test',
        reason: '人工核对到账测试',
      }).expect(200)
    ).body.data;
    expect((await entitled(users[0])).some((e) => e.sourceId === o.id)).toBe(true);
    await http(admin, 'post', `learn-orders/${o.id}/refund-offline`, {
      version: paid.version,
      amount: 100,
      currency: 'CNY',
      refundedAt: new Date().toISOString(),
      reference: 'refund-test',
      reason: '已完成线下退款测试',
    }).expect(200);
    expect((await entitled(users[0])).some((e) => e.sourceId === o.id)).toBe(false);
    await http(users[0], 'post', 'learn-orders', { ...body, guardianConsentId: consent.id }).expect(
      409,
    );
  });
  test('group checkout rechecks manager permission; iOS cancellation and deadline expiry remain available', async () => {
    const pp = await addPackage();
    const g = (
      await http(users[2], 'post', 'group-activations', {
        buyerType: 'SCHOOL',
        buyerId: school,
        packageId: pp,
        seats: 2,
        expectedAmount: 200,
        validFrom,
        validTo,
      }).expect(200)
    ).body.data;
    await db.client.scopeRole.updateMany({
      where: { userId: users[2], scopeId: school },
      data: { status: 'REVOKED' },
    });
    await http(users[2], 'post', `learn-orders/${g.learnOrderId}/pay`, { method: 'MOCK' }).expect(
      403,
    );
    await db.client.scopeRole.updateMany({
      where: { userId: users[2], scopeId: school },
      data: { status: 'ACTIVE' },
    });
    const pay = (
      await http(users[2], 'post', `learn-orders/${g.learnOrderId}/pay`, { method: 'MOCK' }).expect(
        200,
      )
    ).body.data;
    await complete(pay.url);
    expect(
      (await http(admin, 'get', `group-activations/${g.id}`).expect(200)).body.data.usedSeats,
    ).toBe(2);
    const refund = (
      await http(admin, 'post', `learn-orders/${g.learnOrderId}/payment/refund`, {
        amount: 200,
        remark: 'Group refund',
      }).expect(200)
    ).body.data;
    await complete(refund.mockUrl, 'REFUNDED');
    expect(
      (await http(admin, 'get', `group-activations/${g.id}`).expect(200)).body.data.usedSeats,
    ).toBe(0);
    const o = (
      await http(users[5], 'post', 'learn-orders', {
        packageId: pp,
        months: 1,
        expectedAmount: 100,
      }).expect(200)
    ).body.data;
    await http(users[5], 'post', `learn-orders/${o.id}/pay`, { method: 'MOCK' }).expect(200);
    await http(users[5], 'post', `learn-orders/${o.id}/payment/close`, undefined, ios).expect(200);
    const cancelled = (
      await http(
        users[5],
        'post',
        `learn-orders/${o.id}/cancel`,
        { version: o.version },
        ios,
      ).expect(200)
    ).body.data;
    expect(cancelled.status).toBe('CANCELLED');
    expect(cancelled).not.toHaveProperty('amount');
    const late = (
      await http(users[5], 'post', 'learn-orders', {
        packageId: pp,
        months: 1,
        expectedAmount: 100,
      }).expect(200)
    ).body.data;
    await db.client.learnOrder.update({
      where: { id: late.id },
      data: { paymentDeadlineAt: new Date(Date.now() - 1000) },
    });
    await app.get(LearningOrders).expire();
    expect(
      (await http(users[5], 'get', `learn-orders/${late.id}`).expect(200)).body.data.status,
    ).toBe('CANCELLED');
  });
  test('revoked parental approval after checkout isolates the receipt for refund without access', async () => {
    const pp = await addPackage(),
      input = { packageId: pp, months: 1, expectedAmount: 100 };
    const consent = (
      await http(users[0], 'post', 'me/guardian-requests', {
        guardianUserId: users[1],
        kind: 'PURCHASE',
        purchase: input,
      }).expect(200)
    ).body.data;
    await http(users[1], 'post', `guardian-requests/${consent.id}/approve`, {
      reason: '同意测试',
    }).expect(200);
    const order = (
      await http(users[0], 'post', 'learn-orders', {
        ...input,
        guardianConsentId: consent.id,
      }).expect(200)
    ).body.data;
    const pay = (
      await http(users[0], 'post', `learn-orders/${order.id}/pay`, { method: 'MOCK' }).expect(200)
    ).body.data;
    await db.client.guardianBinding.update({ where: { id: binding }, data: { status: 'REVOKED' } });
    await complete(pay.url);
    const receipt = await db.client.payment.findUniqueOrThrow({ where: { id: pay.id } });
    expect(receipt.status).toBe('PAID');
    expect(receipt.exception).toBe('LATE_RECEIPT');
    expect(
      (await http(users[0], 'get', `learn-orders/${order.id}`).expect(200)).body.data.status,
    ).toBe('CANCELLED');
    expect((await entitled(users[0])).some((e) => e.sourceId === order.id)).toBe(false);
    const refund = (
      await http(admin, 'post', `learn-orders/${order.id}/payment/refund`, {
        paymentId: pay.id,
        amount: 100,
        remark: '授权撤销后退款',
      }).expect(200)
    ).body.data;
    await complete(refund.mockUrl, 'REFUNDED');
    expect((await db.client.payment.findUniqueOrThrow({ where: { id: pay.id } })).exception).toBe(
      'LATE_RECEIPT_REFUNDED',
    );
  });

  test('verified CNY settlement preserves a foreign package quote and refunds its full access', async () => {
    const pp = await addPackage();
    await http(admin, 'patch', `learn-packages/${pp}`, { version: 1, currency: 'USD' }).expect(200);
    const o = (
      await http(users[5], 'post', 'learn-orders', {
        packageId: pp,
        months: 1,
        expectedAmount: 100,
      }).expect(200)
    ).body.data;
    const pay = (
      await http(users[5], 'post', `learn-orders/${o.id}/pay`, { method: 'MOCK' }).expect(200)
    ).body.data;
    const gateway = {
      provider: 'ALIPAY',
      mode: 'SANDBOX',
      merchantKey: 'learning-fx-fixture',
    } as PaymentGateway;
    await db.client.payment.update({
      where: { id: pay.id },
      data: {
        provider: 'ALIPAY',
        channelMode: gateway.mode,
        merchantKey: gateway.merchantKey,
        amount: o.amountBase,
        currency: 'CNY',
      },
    });
    // The payment protocol suite verifies signatures. Here we exercise its verified-event boundary.
    const event = {
      paymentId: pay.id,
      transactionId: 'fx:' + pay.id,
      status: 'PAID' as const,
      amount: o.amountBase,
      currency: 'CNY',
      timestamp: Math.floor(Date.now() / 1000),
    };
    await app.get(Payments)['applyMovement']('ALIPAY', event, gateway);
    const paid = await db.client.learnOrder.findUniqueOrThrow({ where: { id: o.id } });
    expect(paid).toMatchObject({ status: 'PAID', amount: 100, currency: 'USD' });
    expect(paid.receipt).toMatchObject({
      amount: 100,
      currency: 'USD',
      settlement: { amount: o.amountBase, currency: 'CNY' },
    });
    await db.client.payment.update({
      where: { id: pay.id },
      data: {
        status: 'REFUNDING',
        refundAmount: o.amountBase,
        refundRequestNo: pay.id,
        refundRemark: 'Verified FX refund',
      },
    });
    await app.get(Payments)['applyMovement'](
      'ALIPAY',
      {
        ...event,
        status: 'REFUNDED',
        transactionId: 'fx-refund:' + pay.id,
        refundRequestNo: pay.id,
      },
      gateway,
    );
    expect((await http(users[5], 'get', `learn-orders/${o.id}`).expect(200)).body.data.status).toBe(
      'REFUNDED',
    );
    expect((await entitled(users[5])).some((e) => e.sourceId === o.id)).toBe(false);
  });
});
