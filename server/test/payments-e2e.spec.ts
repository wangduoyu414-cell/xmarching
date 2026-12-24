import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { createCipheriv, generateKeyPairSync, sign } from 'node:crypto';
import { Env } from '../src/config/env';
import { WechatPayGateway } from '../src/domain/payments/wechat-pay';
import { AlipayGateway } from '../src/domain/payments/alipay';
import { Movement } from '../src/domain/payments/gateway-types';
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
    orderConfig: Prisma.JsonValue,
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
    orderConfig = (
      await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'order.config' } })
    ).value;
    await db.client.siteSetting.update({
      where: { key: 'order.config' },
      data: { value: { ...(orderConfig as object), mode: 'ONLINE_PAYMENT' } },
    });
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
        where: { key: 'order.config' },
        data: { value: orderConfig as Prisma.InputJsonValue },
      });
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
  test('signed Alipay receipt posts once, preserves CNY, and separately refunds a late receipt by its own attempt ID', async () => {
    const env = app.get(Env),
      settings = env.values,
      adminSite = await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'order.config' } });
    const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const config = {
      PAYMENT_MODE: 'GATEWAY',
      ALIPAY_ENV: 'SANDBOX',
      ALIPAY_APP_ID: '2026000000000001',
      ALIPAY_SELLER_ID: '2088000000000001',
      ALIPAY_METHODS: 'PC,WAP',
      ALIPAY_BUSINESSES: 'ORDER,REGISTRATION',
      APP_BASE_URL: 'https://api.example.test',
      ALIPAY_PRIVATE_KEY: keys.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      ALIPAY_PUBLIC_KEY: keys.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
    };
    const saved = Object.fromEntries(Object.keys(config).map((k) => [k, settings[k]]));
    Object.assign(settings, config);
    async function notify(rowId: string, trade: string) {
      const body: Record<string, string> = {
        app_id: config.ALIPAY_APP_ID,
        seller_id: config.ALIPAY_SELLER_ID,
        out_trade_no: rowId,
        trade_no: trade,
        trade_status: 'TRADE_SUCCESS',
        total_amount: '10.00',
      };
      const sig = sign(
        'RSA-SHA256',
        Buffer.from(
          Object.keys(body)
            .sort()
            .map((k) => k + '=' + body[k])
            .join('&'),
        ),
        keys.privateKey,
      ).toString('base64');
      return request(app.getHttpServer())
        .post('/api/v1/payments/notify/alipay')
        .type('form')
        .send({ ...body, sign_type: 'RSA2', sign: sig });
    }
    try {
      const g = app.get(AlipayGateway),
        o = await order('USD', 1000, 155);
      const buy = (no: string, confirmed: boolean) =>
        post('orders/' + no + '/pay').send({
          method: 'PC',
          returnUrl: '/en/me/orders',
          ...(confirmed ? { expectedAmountBase: 1000 } : {}),
        });
      await db.client.siteSetting.update({
        where: { key: 'order.config' },
        data: { value: { ...(adminSite.value as object), mode: 'OFFLINE_CONFIRM' } },
      });
      await buy(o.orderNo, true).expect(403);
      await db.client.siteSetting.update({
        where: { key: 'order.config' },
        data: { value: { ...(adminSite.value as object), mode: 'ONLINE_PAYMENT' } },
      });
      await buy(o.orderNo, false).expect(400);
      const p = (await buy(o.orderNo, true).expect(200)).body.data;
      expect(p).toMatchObject({
        amount: 1000,
        currency: 'CNY',
        channelMode: 'SANDBOX',
        mockUrl: null,
        checkout: { kind: 'redirect' },
      });
      expect((await notify(p.id, 'ali-' + p.id)).text).toBe('success');
      expect((await notify(p.id, 'ali-' + p.id)).text).toBe('success');
      expect(await db.client.order.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({
        status: 'PAID',
        paidAmount: 1000,
        paidCurrency: 'CNY',
      });
      expect(
        await db.client.statusLog.count({
          where: { entityId: o.id, entityType: 'ORDER', toStatus: 'PAID' },
        }),
      ).toBe(1);
      await db.client.payment.update({
        where: { id: p.id },
        data: { status: 'REFUNDING', exception: 'REFUND_ABNORMAL' },
      });
      await adminPost('orders/' + o.id + '/transition')
        .send({
          action: 'REFUND',
          refund: { amount: 1000, remark: 'offline bypass', restock: true },
        })
        .expect(422);
      expect(await db.client.order.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({
        status: 'PAID',
        refundAmount: null,
        restocked: false,
      });
      const other = await order(),
        late = (await buy(other.orderNo, true).expect(200)).body.data;
      const query = jest.spyOn(g, 'query').mockResolvedValue(null),
        close = jest.spyOn(g, 'close').mockResolvedValue(false);
      await post('orders/' + other.orderNo + '/payment/close')
        .send({})
        .expect(409);
      expect(await db.client.payment.findUniqueOrThrow({ where: { id: late.id } })).toMatchObject({
        status: 'CREATED',
      });
      query.mockRestore();
      close.mockRestore();
      await adminPost('orders/' + other.id + '/transition')
        .send({ action: 'CANCEL', reason: 'before receipt' })
        .expect(200);
      expect((await notify(late.id, 'ali-' + late.id)).text).toBe('success');
      expect(await db.client.payment.findUniqueOrThrow({ where: { id: late.id } })).toMatchObject({
        status: 'PAID',
        exception: 'LATE_RECEIPT',
      });
      const movement: Movement = {
        paymentId: late.id,
        transactionId: late.id,
        status: 'REFUNDED',
        amount: 1000,
        currency: 'CNY',
        timestamp: Math.floor(Date.now() / 1000),
      };
      jest.spyOn(g, 'queryRefund').mockResolvedValue(null);
      jest.spyOn(g, 'refund').mockResolvedValue(movement);
      await adminPost('orders/' + other.id + '/payment/refund')
        .send({ paymentId: late.id, amount: 1000, remark: 'late receipt' })
        .expect(200);
      expect(await db.client.order.findUniqueOrThrow({ where: { id: other.id } })).toMatchObject({
        status: 'CANCELLED',
        paidAmount: null,
      });
      expect(await db.client.payment.findUniqueOrThrow({ where: { id: late.id } })).toMatchObject({
        status: 'REFUNDED',
        exception: 'LATE_RECEIPT_REFUNDED',
      });
    } finally {
      jest.restoreAllMocks();
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete settings[k];
        else settings[k] = v;
      }
      await db.client.siteSetting.update({
        where: { key: 'order.config' },
        data: { value: adminSite.value as Prisma.InputJsonValue },
      });
    }
  });
  test('lost JSAPI response retains the verified payer, and the encrypted provider notification credits the payment once', async () => {
    const env = app.get(Env),
      pair = generateKeyPairSync('rsa', { modulusLength: 2048 }),
      liveApp = 'wx123456abcdef7890';
    const setup = {
      PAYMENT_MODE: 'GATEWAY',
      ALIPAY_ENV: 'OFF',
      WX_PAY_APP_ID: liveApp,
      WX_PAY_MCH_ID: '1000000001',
      WX_PAY_SERIAL: 'AB12',
      WX_PAY_PUBLIC_KEY_ID: 'PUB_KEY_ID_123',
      WX_PAY_PRIVATE_KEY: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
      WX_PAY_PUBLIC_KEY: pair.publicKey.export({ type: 'spki', format: 'pem' }).toString(),
      WX_PAY_API_V3_KEY: 'w'.repeat(32),
      WX_PAY_METHODS: 'JSAPI',
      WX_PAY_BUSINESSES: 'ORDER',
      APP_BASE_URL: 'https://api.example.test',
    };
    const previous = Object.fromEntries(Object.keys(setup).map((k) => [k, env.values[k]]));
    const config = await db.client.siteSetting.findUniqueOrThrow({
      where: { key: 'order.config' },
    });
    Object.assign(env.values, setup);
    const ids = [ulid(), ulid()];
    try {
      await db.client.siteSetting.update({
        where: { key: 'order.config' },
        data: { value: { ...(config.value as object), mode: 'ONLINE_PAYMENT' } },
      });
      const logins: string[][] = [];
      for (const id of ids) {
        await db.client.userIdentity.create({
          data: {
            id,
            userId: users[0],
            provider: 'WECHAT_MP',
            openId: 'test-' + id,
            verifiedAppId: liveApp,
            profile: {},
          },
        });
        const c: string[] = [];
        await app
          .get(Sessions)
          .issue(
            'user',
            users[0],
            { cookie: (n: string, v: string) => c.push(n + '=' + v) } as unknown as Response,
            '127.0.0.1',
            'test',
            db.client,
            id,
          );
        logins.push(c);
      }
      const o = await order(),
        g = app.get(WechatPayGateway);
      const start = jest
        .spyOn(g, 'start')
        .mockRejectedValueOnce(new Error('fixture: provider reply lost'))
        .mockResolvedValue({ kind: 'jsapi', parameters: { timeStamp: '123' } });
      const create = (i: number) =>
        api
          .post('/api/v1/orders/' + o.orderNo + '/pay')
          .set(front)
          .set('Cookie', logins[i])
          .send({ method: 'JSAPI', returnUrl: '/en/me/orders', expectedAmountBase: 1000 });
      await create(0).expect(500);
      await create(1).expect(422);
      expect(start).toHaveBeenCalledTimes(1);
      const p = (await create(0).expect(200)).body.data;
      expect(start.mock.calls[1][2]).toBe('test-' + ids[0]);
      const now = String(Math.floor(Date.now() / 1000)),
        nonce = 'abcdefghijkl',
        data = {
          appid: liveApp,
          mchid: setup.WX_PAY_MCH_ID,
          out_trade_no: p.id,
          transaction_id: 'wx-' + p.id,
          trade_state: 'SUCCESS',
          amount: { total: 1000, currency: 'CNY' },
        };
      const aes = createCipheriv(
        'aes-256-gcm',
        Buffer.from(setup.WX_PAY_API_V3_KEY),
        Buffer.from(nonce),
      );
      aes.setAAD(Buffer.from('transaction'));
      const raw = JSON.stringify({
        event_type: 'TRANSACTION.SUCCESS',
        resource: {
          algorithm: 'AEAD_AES_256_GCM',
          nonce,
          associated_data: 'transaction',
          ciphertext: Buffer.concat([
            aes.update(JSON.stringify(data)),
            aes.final(),
            aes.getAuthTag(),
          ]).toString('base64'),
        },
      });
      const verified = {
        'wechatpay-timestamp': now,
        'wechatpay-nonce': nonce,
        'wechatpay-serial': setup.WX_PAY_PUBLIC_KEY_ID,
        'wechatpay-signature': sign(
          'RSA-SHA256',
          Buffer.from([now, nonce, raw, ''].join('\n')),
          pair.privateKey,
        ).toString('base64'),
      };
      for (let i = 0; i < 2; i++)
        await request(app.getHttpServer())
          .post('/api/v1/payments/notify/wechat')
          .type('json')
          .set(verified)
          .send(raw)
          .expect(204);
      expect(await db.client.order.findUniqueOrThrow({ where: { id: o.id } })).toMatchObject({
        status: 'PAID',
        paidAmount: 1000,
        paymentMethod: 'WECHAT_PAY',
      });
      expect(
        await db.client.statusLog.count({
          where: { entityType: 'ORDER', entityId: o.id, toStatus: 'PAID' },
        }),
      ).toBe(1);
    } finally {
      jest.restoreAllMocks();
      await db.client.userIdentity.deleteMany({ where: { id: { in: ids } } });
      for (const [k, v] of Object.entries(previous)) {
        if (v === undefined) delete env.values[k];
        else env.values[k] = v;
      }
      await db.client.siteSetting.update({
        where: { key: 'order.config' },
        data: { value: config.value as Prisma.InputJsonValue },
      });
    }
  });
});
