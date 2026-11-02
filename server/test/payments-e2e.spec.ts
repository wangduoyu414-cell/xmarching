import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Sessions } from '../src/domain/auth/sessions';
import { Payments } from '../src/domain/payments/payments';
import { MockPayments } from '../src/domain/payments/mock-payments';
import { PaymentCallbackDto } from '../src/domain/payments/payment.dto';
import { OrderTransitions } from '../src/domain/orders/transitions';
import { businessDate } from '../src/domain/site/settings';
import { Payment, Prisma } from '../src/generated/prisma/client';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('P4 local online payment receipt, refund and reconciliation', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    admin: string[],
    original: Prisma.JsonValue,
    snapshotId: string;
  const run = ulid(),
    users: string[] = [],
    cookies: string[][] = [],
    orders: string[] = [],
    regs: string[] = [],
    seasonId = ulid(),
    eventId = ulid(),
    categoryId = ulid(),
    productId = ulid(),
    skuId = ulid();
  const front = { Origin: 'http://localhost:3001', 'X-Requested-With': 'xmarching-web' },
    back = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const adminPost = (path: string) =>
    api
      .post('/api/admin/v1/' + path)
      .set(back)
      .set('Cookie', admin);
  const post = (path: string, i = 0) =>
    api
      .post('/api/v1/' + path)
      .set(front)
      .set('Cookie', cookies[i]);
  const pay = (no: string, method = 'NATIVE', i = 0) =>
    post(`orders/${no}/pay`, i).send({ method, returnUrl: '/en/me/orders' });
  async function order(currency = 'CNY', base = 1000, amount = 1000) {
    const id = ulid();
    orders.push(id);
    const o = await db.client.order.create({
      data: {
        id,
        orderNo: 'O' + id.slice(-18),
        userId: users[0],
        status: 'PENDING_CONFIRM',
        subtotalBase: base,
        shippingFeeBase: 0,
        discountBase: 0,
        totalBase: base,
        displayCurrency: currency,
        displayTotal: amount,
        rateSnapshotId: snapshotId,
        contact: {
          name: 'Buyer',
          phone: { countryCode: '+86', number: '13800000000' },
          email: 'buyer@example.test',
        },
        shipping: {
          receiverName: 'Buyer',
          phone: { countryCode: '+86', number: '13800000000' },
          country: 'CN',
          province: '上海',
          city: '上海',
          addressLine: 'Test road',
        },
        stockLocked: false,
        restocked: false,
        locale: 'en',
      },
    });
    await db.client.orderItem.create({
      data: {
        id: ulid(),
        orderId: id,
        productId,
        skuId,
        productName: { en: 'Payment product' },
        specText: { en: 'Default' },
        unitPriceBase: base,
        quantity: 1,
        subtotalBase: base,
      },
    });
    await adminPost(`orders/${id}/transition`)
      .send({ action: 'CONFIRM', shippingFeeBase: 0 })
      .expect(200);
    return o;
  }
  async function callback(
    p: Pick<Payment, 'id' | 'provider' | 'amount' | 'currency'>,
    extra: Partial<PaymentCallbackDto> = {},
    signature?: string,
  ) {
    const input: PaymentCallbackDto = {
        paymentId: p.id,
        transactionId: 'test:' + p.id,
        status: 'PAID',
        amount: p.amount,
        currency: p.currency,
        timestamp: Math.floor(Date.now() / 1000),
        ...extra,
      },
      raw = JSON.stringify(input);
    return api
      .post('/api/v1/payments/callback/' + p.provider)
      .set('Content-Type', 'application/json')
      .set('X-Signature', signature ?? app.get(MockPayments).signature(raw))
      .send(raw);
  }
  async function complete(url: string, decision = 'PAID') {
    const u = new URL(url);
    const malformed = new URL(url);
    malformed.searchParams.set(
      'ticket',
      u.searchParams.get('ticket') + ':\"><script>alert(1)</script>',
    );
    await request(app.getHttpServer())
      .get(malformed.pathname + malformed.search)
      .expect(401);
    const page = await request(app.getHttpServer())
      .get(u.pathname + u.search)
      .expect(200);
    expect(page.text).toContain('不收取或退还真实资金');
    return request(app.getHttpServer())
      .post(u.pathname)
      .type('form')
      .send({ ticket: u.searchParams.get('ticket'), decision });
  }
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = 'payments_' + run.slice(-12);
    process.env.ADMIN_BOOTSTRAP_PASSWORD = 'PaymentTest123!';
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    await app.init();
    api = contractRequest(app);
    original = (await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'features' } }))
      .value;
    await db.client.siteSetting.update({
      where: { key: 'features' },
      data: { value: { ...(original as object), onlinePayment: true } },
    });
    async function session(type: 'admin' | 'user', id: string) {
      const out: string[] = [];
      await app
        .get(Sessions)
        .issue(
          type,
          id,
          { cookie: (n: string, v: string) => out.push(`${n}=${v}`) } as unknown as Response,
          '127.0.0.1',
          'P4 payment',
        );
      return out;
    }
    const a = await db.client.admin.update({
      where: { username: process.env.ADMIN_BOOTSTRAP_USERNAME },
      data: { mustChangePassword: false },
    });
    admin = await session('admin', a.id);
    const pages = await db.client.page.findMany({
      where: { key: { in: ['USER_AGREEMENT', 'PRIVACY_POLICY'] } },
    });
    for (let i = 0; i < 2; i++) {
      const id = ulid();
      users.push(id);
      await db.client.user.create({
        data: {
          id,
          nickname: 'Payment user',
          birthDate: new Date('1990-01-01'),
          isMinor: false,
          locale: 'en',
          status: 'ACTIVE',
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      cookies.push(await session('user', id));
      await db.client.consent.createMany({
        data: pages.map((p) => ({
          id: ulid(),
          userId: id,
          docKey: p.key as 'USER_AGREEMENT' | 'PRIVACY_POLICY',
          version: p.currentVersion!,
          locale: 'en',
          acceptedAt: new Date(),
          ip: '',
          ua: 'P4',
        })),
      });
    }
    snapshotId = (await db.client.exchangeRateSnapshot.findFirstOrThrow()).id;
    await db.client.productCategory.create({
      data: {
        id: categoryId,
        slug: 'pay-' + run.toLowerCase(),
        name: { en: 'Payment' },
        enabled: true,
      },
    });
    await db.client.product.create({
      data: {
        id: productId,
        slug: 'pay-' + run.toLowerCase(),
        categoryId,
        name: { en: 'Payment product' },
        description: {},
        images: [],
        badges: [],
        specs: [],
        status: 'ON_SALE',
        minPriceBase: 1000,
        seo: {},
      },
    });
    await db.client.productSku.create({
      data: {
        id: skuId,
        productId,
        skuCode: skuId,
        specValues: {},
        specKey: '',
        priceBase: 1000,
        priceOverrides: {},
        stock: 50,
        enabled: true,
      },
    });
    const used = (await db.client.season.findMany()).map((s) => s.year);
    await db.client.season.create({
      data: {
        id: seasonId,
        year: [...Array(200)].map((_, i) => 2000 + i).find((y) => !used.includes(y))!,
        name: {},
        notice: {},
        scheduleNote: {},
        isCurrent: false,
        status: 'PUBLISHED',
      },
    });
    await db.client.event.create({
      data: {
        id: eventId,
        slug: 'pay-' + run.toLowerCase(),
        seasonId,
        name: { en: 'Payment event' },
        summary: {},
        description: {},
        startAt: new Date(Date.now() + 86400000 * 10),
        endAt: new Date(Date.now() + 86400000 * 11),
        timezone: 'Asia/Shanghai',
        country: 'CN',
        city: {},
        venue: {},
        divisions: [],
        priceOverrides: {},
        allowInvitationLetter: false,
        notes: {},
        featured: false,
        status: 'PUBLISHED',
        seo: {},
      },
    });
  });
  afterAll(async () => {
    if (db) {
      await db.client.siteSetting.update({
        where: { key: 'features' },
        data: { value: original as Prisma.InputJsonValue },
      });
      const payments = await db.client.payment.findMany({
        where: { userId: { in: users } },
        select: { id: true },
      });
      await db.client.mockPaymentLedger.deleteMany({
        where: { paymentId: { in: payments.map((p) => p.id) } },
      });
      await db.client.payment.deleteMany({ where: { userId: { in: users } } });
      await db.client.orderItem.deleteMany({ where: { orderId: { in: orders } } });
      await db.client.order.deleteMany({ where: { id: { in: orders } } });
      await db.client.registration.deleteMany({ where: { id: { in: regs } } });
      await db.client.statusLog.deleteMany({ where: { entityId: { in: [...orders, ...regs] } } });
      await db.client.inventoryLog.deleteMany({ where: { skuId } });
      await db.client.productSku.deleteMany({ where: { id: skuId } });
      await db.client.product.deleteMany({ where: { id: productId } });
      await db.client.productCategory.deleteMany({ where: { id: categoryId } });
      await db.client.event.deleteMany({ where: { id: eventId } });
      await db.client.season.deleteMany({ where: { id: seasonId } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.consent.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
    }
    await app?.close();
  });
  test('P4-P1 owner and feature gates; one active payment; verified callback records receipt once', async () => {
    const o = await order();
    await pay(o.orderNo, 'NATIVE', 1).expect(404);
    await db.client.siteSetting.update({
      where: { key: 'features' },
      data: { value: { ...(original as object), onlinePayment: false } },
    });
    await pay(o.orderNo).expect(403);
    await db.client.siteSetting.update({
      where: { key: 'features' },
      data: { value: { ...(original as object), onlinePayment: true } },
    });
    const attempts = await Promise.all(Array.from({ length: 4 }, () => pay(o.orderNo).expect(200)));
    expect(new Set(attempts.map((r) => r.body.data.id)).size).toBe(1);
    const p = attempts[0].body.data;
    expect((await callback(p, {}, 'bad')).status).toBe(401);
    expect((await callback(p, { amount: p.amount + 1 })).status).toBe(400);
    expect((await callback(p, { timestamp: 1 })).status).toBe(401);
    const responses = await Promise.all(Array.from({ length: 5 }, () => callback(p)));
    expect(responses.every((r) => r.status === 200)).toBe(true);
    expect((await db.client.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe('PAID');
    expect(
      await db.client.statusLog.count({ where: { entityId: o.id, action: 'MARK_PAID' } }),
    ).toBe(1);
    const status = (
      await api
        .get(`/api/v1/orders/${o.orderNo}/payment-status`)
        .set('Cookie', cookies[0])
        .expect(200)
    ).body.data;
    expect(status.status).toBe('PAID');
    expect(status.mockUrl).toBeNull();
    await adminPost(`orders/${o.id}/transition`)
      .send({ action: 'REFUND', refund: { amount: 1000, remark: 'wrong path', restock: true } })
      .expect(422);
  });
  test('P4-P2 real mock checkout, partial foreign refund and replay preserve stock and original CNY ratio', async () => {
    const stock = (await db.client.productSku.findUniqueOrThrow({ where: { id: skuId } })).stock;
    const o = await order('USD', 7000, 1000),
      p = (await pay(o.orderNo, 'PAYPAL').expect(200)).body.data;
    expect((await complete(p.mockUrl)).status).toBe(303);
    const refund = (
      await adminPost(`orders/${o.id}/payment/refund`)
        .send({ amount: 500, remark: 'Partial mock refund', restock: true })
        .expect(200)
    ).body.data;
    expect(refund.status).toBe('REFUNDING');
    expect((await db.client.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe('PAID');
    expect((await complete(refund.mockUrl, 'REFUNDED')).status).toBe(303);
    expect((await complete(refund.mockUrl, 'REFUNDED')).status).toBe(303);
    const row = await db.client.order.findUniqueOrThrow({ where: { id: o.id } });
    expect(row.status).toBe('REFUNDED');
    expect(row.refundAmountBase).toBe(3500);
    expect(row.restocked).toBe(true);
    expect((await db.client.productSku.findUniqueOrThrow({ where: { id: skuId } })).stock).toBe(
      stock,
    );
    expect(
      await db.client.inventoryLog.count({
        where: { refId: o.id, reason: 'ORDER_REFUND_RESTOCK' },
      }),
    ).toBe(1);
  });
  test('P4-P3 event payment and full refund follow the registration state machine', async () => {
    const id = ulid();
    regs.push(id);
    const no = 'R' + id.slice(-18);
    await db.client.registration.create({
      data: {
        id,
        no,
        targetType: 'EVENT',
        targetId: eventId,
        userId: users[0],
        teamName: 'Payment team',
        teamNameKey: id,
        country: 'CN',
        city: 'Shanghai',
        leaderName: 'Leader',
        leaderPhoneCountryCode: '+86',
        leaderPhone: '13800000000',
        leaderEmail: 'leader@example.test',
        memberCount: 10,
        needInvitationLetter: false,
        attachments: [],
        quote: {
          feeUnit: 'PER_TEAM',
          unitPriceBase: 1000,
          quantity: 1,
          subtotalBase: 1000,
          discountRate: null,
          discountSource: 'NONE',
          finalBase: 1000,
          display: { currency: 'CNY', amount: 1000 },
          rateSnapshotId: snapshotId,
          rateUpdatedAt: new Date().toISOString(),
        },
        status: 'AWAITING_PAYMENT',
        approvedAt: new Date(),
        paymentDeadlineAt: new Date(Date.now() + 86400000),
        locale: 'en',
        submittedAt: new Date(),
      },
    });
    const p = (
      await post(`registrations/${no}/pay`)
        .send({ method: 'PC', returnUrl: '/en/me/registrations' })
        .expect(200)
    ).body.data;
    expect((await complete(p.mockUrl)).status).toBe(303);
    expect((await db.client.registration.findUniqueOrThrow({ where: { id } })).status).toBe(
      'CONFIRMED',
    );
    const refund = (
      await adminPost(`registrations/${id}/payment/refund`)
        .send({ amount: 1000, remark: 'Full mock refund' })
        .expect(200)
    ).body.data;
    expect((await complete(refund.mockUrl, 'REFUNDED')).status).toBe(303);
    const row = await db.client.registration.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe('REFUNDED');
    expect(row.paidAmountBase).toBe(row.refundAmountBase);
    const actions = (await db.client.statusLog.findMany({ where: { entityId: id } })).map(
      (l) => l.action,
    );
    expect(actions).toEqual(expect.arrayContaining(['CONFIRM_PAYMENT', 'REFUND']));
    expect(actions).not.toContain('PAYMENT_TIMEOUT');
    await api.get(`/api/admin/v1/registrations/${id}/payment`).set('Cookie', admin).expect(200);
  });
  test('P4-P4 failed payment can retry; cancellation rejects late receipt and reconciliation exposes it', async () => {
    const o = await order(),
      first = (await pay(o.orderNo).expect(200)).body.data;
    expect((await complete(first.mockUrl, 'FAILED')).status).toBe(303);
    const second = (await pay(o.orderNo).expect(200)).body.data;
    expect(second.id).not.toBe(first.id);
    await db.client.payment.update({
      where: { id: second.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await app.get(Payments).expire();
    expect((await db.client.payment.findUniqueOrThrow({ where: { id: second.id } })).status).toBe(
      'CLOSED',
    );
    const third = (await pay(o.orderNo).expect(200)).body.data,
      saved = await db.client.payment.findUniqueOrThrow({ where: { id: third.id } }),
      receipt = await app.get(MockPayments).settle(saved, 'PAID');
    await adminPost(`orders/${o.id}/transition`)
      .send({ action: 'CANCEL', reason: 'Cancelled before callback' })
      .expect(200);
    expect((await callback(saved, receipt)).status).toBe(422);
    const report = await app.get(Payments).reconcile(businessDate(), true);
    expect(report.differences).toContainEqual({
      paymentId: third.id,
      reason: 'STATUS_OR_TRANSACTION_MISMATCH',
    });
    expect(
      (await db.client.order.findUniqueOrThrow({ where: { id: o.id } })).paidAmount,
    ).toBeNull();
  });
  test('P4-P5 independent mock ledger detects missing callback and resolves after receipt replay', async () => {
    const o = await order(),
      p = (await pay(o.orderNo).expect(200)).body.data,
      saved = await db.client.payment.findUniqueOrThrow({ where: { id: p.id } }),
      receipt = await app.get(MockPayments).settle(saved, 'PAID');
    const before = (
      await api
        .get('/api/admin/v1/payments/reconciliation?date=' + businessDate())
        .set('Cookie', admin)
        .expect(200)
    ).body.data;
    expect(before.differences.some((d: { paymentId: string }) => d.paymentId === p.id)).toBe(true);
    expect((await callback(saved, receipt)).status).toBe(200);
    expect(
      (await app.get(Payments).reconcile(businessDate())).differences.some(
        (d) => d.paymentId === p.id,
      ),
    ).toBe(false);
    await api
      .get('/api/admin/v1/payments/reconciliation?date=2026-02-30')
      .set('Cookie', admin)
      .expect(400);
  });
  test('P4-P6 rollback after business mutation leaves no receipt, status log or sales change', async () => {
    const o = await order(),
      p = (await pay(o.orderNo).expect(200)).body.data,
      transitions = app.get(OrderTransitions),
      originalApply = transitions.apply.bind(transitions),
      sales = (await db.client.product.findUniqueOrThrow({ where: { id: productId } })).salesCount;
    const spy = jest.spyOn(transitions, 'apply').mockImplementation(async (...args) => {
      await originalApply(...args);
      throw new Error('Injected transaction rollback');
    });
    try {
      expect((await callback(p)).status).toBe(500);
    } finally {
      spy.mockRestore();
    }
    expect((await db.client.payment.findUniqueOrThrow({ where: { id: p.id } })).status).toBe(
      'CREATED',
    );
    expect((await db.client.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe(
      'AWAITING_PAYMENT',
    );
    expect(
      await db.client.statusLog.count({ where: { entityId: o.id, action: 'MARK_PAID' } }),
    ).toBe(0);
    expect(
      (await db.client.product.findUniqueOrThrow({ where: { id: productId } })).salesCount,
    ).toBe(sales);
    expect((await callback(p)).status).toBe(200);
  });
});
