import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { Workbook } from 'exceljs';
import { createApp } from '../src/bootstrap';
import { Env } from '../src/config/env';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Sessions } from '../src/domain/auth/sessions';
import { OrderTransitions } from '../src/domain/orders/transitions';
import { OrderReports } from '../src/domain/orders/reports';
import { OrderQueryDto } from '../src/domain/orders/order.dto';
import { Revenue } from '../src/domain/orders/revenue';
import { RevenueQueryDto } from '../src/domain/orders/revenue.dto';
import { User, Prisma } from '../src/generated/prisma/client';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
import { sha256 } from '../src/common/crypto';

describe('P2 orders, inventory and revenue', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    admin: string[],
    categoryId: string,
    original: Prisma.JsonValue;
  const users: User[] = [],
    cookies: string[][] = [],
    products: string[] = [],
    run = ulid();
  const front = { Origin: 'http://localhost:3001', 'X-Requested-With': 'xmarching-web' },
    back = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const address = {
    receiverName: 'Receiver',
    phone: { countryCode: '+86', number: '13800000000' },
    country: 'CN',
    province: '上海',
    city: '上海',
    addressLine: '测试地址 1 号',
  };
  const at = (ms: number) => new Date(Date.now() + ms);
  async function sku(stock = 10, priceBase = 1000, overrides: Record<string, number> = {}) {
    const id = ulid(),
      skuId = ulid();
    products.push(id);
    await db.client.product.create({
      data: {
        id,
        slug: 'order-' + id.toLowerCase(),
        categoryId,
        name: { 'zh-CN': '测试商品', en: 'Original product' },
        description: {},
        images: [],
        badges: [],
        specs: [
          {
            code: 'color',
            name: { en: 'Color', 'zh-CN': '颜色' },
            values: [{ code: 'red', name: { en: 'Red', 'zh-CN': '红' } }],
          },
        ],
        status: 'ON_SALE',
        minPriceBase: priceBase,
        seo: {},
      },
    });
    return db.client.productSku.create({
      data: {
        id: skuId,
        productId: id,
        skuCode: skuId,
        specValues: { color: 'red' },
        specKey: 'color=red',
        priceBase,
        priceOverrides: overrides,
        stock,
        enabled: true,
      },
    });
  }
  const input = (skuId: string, extra: object = {}) => ({
    items: [{ skuId, quantity: 1 }],
    displayCurrency: 'CNY',
    expectedSubtotalBase: 1000,
    contact: { name: 'Buyer', phone: address.phone, email: 'buyer@example.test' },
    shipping: address,
    ...extra,
  });
  const submit = (skuId: string, i = 0, extra: object = {}, key = randomUUID()) =>
    api
      .post('/api/v1/orders?lang=en')
      .set(front)
      .set('Cookie', cookies[i])
      .set('Idempotency-Key', key)
      .send(input(skuId, extra));
  const transition = (id: string, action: string, extra: object = {}) =>
    api
      .post('/api/admin/v1/orders/' + id + '/transition')
      .set(back)
      .set('Cookie', admin)
      .send({ action, ...extra });
  const row = (no: string) => db.client.order.findUniqueOrThrow({ where: { orderNo: no } });
  async function create(skuId: string, i = 0, extra: object = {}) {
    return row((await submit(skuId, i, extra).expect(201)).body.data.orderNo);
  }
  const pay = (id: string, extra: object = {}) =>
    transition(id, 'MARK_PAID', {
      payment: {
        amount: 1000,
        currency: 'CNY',
        method: 'CASH',
        paidAt: at(-1000).toISOString(),
        ...extra,
      },
    });
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = 'order_' + run.slice(-12);
    process.env.ADMIN_BOOTSTRAP_PASSWORD = 'OrderTestPassword123';
    process.env.DEV_FIXED_VERIFY_CODE = '123456';
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    await app.init();
    api = contractRequest(app);
    const a = await db.client.admin.update({
      where: { username: process.env.ADMIN_BOOTSTRAP_USERNAME },
      data: { mustChangePassword: false },
    });
    async function session(type: 'user' | 'admin', id: string) {
      const values: string[] = [];
      await app
        .get(Sessions)
        .issue(
          type,
          id,
          { cookie: (n: string, v: string) => values.push(`${n}=${v}`) } as unknown as Response,
          '127.0.0.1',
          'P2 order test',
        );
      return values;
    }
    admin = await session('admin', a.id);
    original = (await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'order.config' } }))
      .value;
    categoryId = ulid();
    await db.client.productCategory.create({
      data: {
        id: categoryId,
        slug: 'orders-' + run.toLowerCase(),
        name: { en: 'Orders' },
        enabled: true,
      },
    });
    for (let i = 0; i < 2; i++) {
      const id = ulid(),
        email = id.toLowerCase() + '@example.test';
      users.push(
        await db.client.user.create({
          data: {
            id,
            nickname: 'Order buyer',
            locale: 'en',
            status: 'ACTIVE',
            isMinor: false,
            email,
            verifiedEmailKey: email,
            emailVerifiedAt: new Date(),
            registerChannel: 'EMAIL',
            registeredIp: '127.0.0.1',
          },
        }),
      );
      cookies.push(await session('user', id));
      await db.client.consent.createMany({
        data: (['USER_AGREEMENT', 'PRIVACY_POLICY'] as const).map((docKey) => ({
          id: ulid(),
          userId: id,
          docKey,
          version: 1,
          locale: 'en',
          acceptedAt: new Date(),
          ip: '127.0.0.1',
          ua: 'P2 test',
        })),
      });
    }
  });
  beforeEach(async () => {
    // Each scenario owns fresh quota state for its isolated fixture accounts.
    const keys = users.flatMap((u) =>
      ['minute', 'day'].map((window) => 'limit:' + sha256(`submission:order:${u.id}:${window}`)),
    );
    if (keys.length) await app.get(RedisStore).client.del(...keys);
  });
  afterAll(async () => {
    if (db) {
      if (original)
        await db.client.siteSetting.update({
          where: { key: 'order.config' },
          data: { value: original as Prisma.InputJsonValue },
        });
      const ids = users.map((u) => u.id),
        orders = await db.client.order.findMany({
          where: { userId: { in: ids } },
          select: { id: true },
        }),
        orderIds = orders.map((o) => o.id),
        skus = await db.client.productSku.findMany({
          where: { productId: { in: products } },
          select: { id: true },
        });
      await db.client.inventoryLog.deleteMany({ where: { skuId: { in: skus.map((s) => s.id) } } });
      await db.client.statusLog.deleteMany({
        where: { entityType: 'ORDER', entityId: { in: orderIds } },
      });
      await db.client.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
      await db.client.order.deleteMany({ where: { id: { in: orderIds } } });
      await db.client.productSku.deleteMany({ where: { productId: { in: products } } });
      await db.client.product.deleteMany({ where: { id: { in: products } } });
      if (categoryId) await db.client.productCategory.delete({ where: { id: categoryId } });
      await db.client.userAddress.deleteMany({ where: { userId: { in: ids } } });
      await db.client.consent.deleteMany({ where: { userId: { in: ids } } });
      await db.client.notification.deleteMany({ where: { userId: { in: ids } } });
      await db.client.notificationDelivery.deleteMany({ where: { userId: { in: ids } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: ids } } });
      await db.client.user.deleteMany({ where: { id: { in: ids } } });
    }
    await app?.close();
    delete process.env.DEV_FIXED_VERIFY_CODE;
  });
  const setup = async (key: string, value: object, status = 200) => {
    const { version } = await db.client.siteSetting.findUniqueOrThrow({ where: { key } });
    await api
      .put('/api/admin/v1/settings/' + key)
      .set(back)
      .set('Cookie', admin)
      .send({ version, value })
      .expect(status);
  };
  const quote = (id: string) =>
    api
      .post('/api/v1/orders/quote')
      .set(front)
      .set('Cookie', cookies[0])
      .send({ items: [{ skuId: id, quantity: 1 }], displayCurrency: 'CNY' });
  const detail = (no: string, i = 0) => api.get('/api/v1/orders/' + no).set('Cookie', cookies[i]);
  const bank = {
    bankTransferEnabled: true,
    bankAccountName: 'Test Company',
    bankName: 'Test Bank',
    bankAccountNumber: '0000123456789',
  };
  test('Order rules validate bank details, include fixed shipping and only disclose the confirmed account on an owned payable order', async () => {
    const s = await sku(2);
    const options = {
      ...(original as object),
      ...bank,
      shippingMode: 'FIXED_SHIPPING',
      fixedShippingFeeBase: 550,
    };
    try {
      await setup('order.config', { ...options, bankAccountName: '  ' }, 400);
      await setup('order.config', { ...options, fixedShippingFeeBase: undefined }, 400);
      await setup('order.config', options);
      const q = (await quote(s.id).expect(200)).body.data;
      expect(q).toMatchObject({
        shippingFeeBase: 550,
        totalBase: 1550,
        paymentRoutes: ['BANK_TRANSFER'],
      });
      expect(JSON.stringify(q)).not.toContain(bank.bankAccountNumber);
      expect(
        (await submit(s.id, 0, { expectedShippingFeeBase: 0 }).expect(409)).body.error.code,
      ).toBe('PRICE_CHANGED');
      const o = await create(s.id, 0, {
        expectedShippingFeeBase: 550,
        paymentRoute: 'BANK_TRANSFER',
      });
      expect(o).toMatchObject({ status: 'AWAITING_PAYMENT', stockLocked: true, totalBase: 1550 });
      await detail(o.orderNo, 1).expect(404);
      await setup('order.config', { ...options, bankAccountNumber: '99999999' });
      expect((await detail(o.orderNo).expect(200)).body.data.bankTransfer.bankAccountNumber).toBe(
        bank.bankAccountNumber,
      );
      expect(JSON.stringify((await api.get('/api/v1/site').expect(200)).body)).not.toContain(
        '99999999',
      );
      await pay(o.id, { amount: 1550 }).expect(400);
      await pay(o.id, { method: 'BANK_TRANSFER', amount: 1500 }).expect(400);
      await pay(o.id, { method: 'BANK_TRANSFER', amount: 1550 }).expect(200);
      expect((await detail(o.orderNo).expect(200)).body.data).toMatchObject({
        status: 'PAID',
        bankTransfer: null,
      });
      await pay(o.id, { method: 'BANK_TRANSFER', amount: 1550 }).expect(422);
    } finally {
      await setup('order.config', original as object);
    }
  });
  test('Free shipping locks inventory, honours provider switches and keeps online and bank orders separate', async () => {
    const s = await sku(2);
    const features = (await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'features' } }))
      .value as object;
    const options = {
      ...(original as object),
      ...bank,
      mode: 'ONLINE_PAYMENT',
      shippingMode: 'FREE_SHIPPING',
      wechatPayEnabled: false,
    };
    try {
      await setup('features', { ...features, onlinePayment: true });
      await setup('order.config', options);
      const q = (await quote(s.id).expect(200)).body.data;
      expect(q).toMatchObject({
        totalBase: 1000,
        shippingFeeBase: 0,
        paymentRoutes: ['ONLINE_PAYMENT', 'BANK_TRANSFER'],
      });
      const buyerOptions = await api
        .get('/api/v1/payment-options?businessType=ORDER')
        .expect('Cache-Control', /no-store/)
        .expect(200);
      const adminPath = '/api/admin/v1/payments/order-options';
      await api.get(adminPath).expect(401);
      await api.get(adminPath).set('Cookie', cookies[0]).expect(401);
      const adminOptions = await api
        .get(adminPath)
        .set('Cookie', admin)
        .expect('Cache-Control', /no-store/)
        .expect(200);
      expect(adminOptions.body.data).toEqual(buyerOptions.body.data);
      expect(adminOptions.body.data.methods).toEqual(q.onlineMethods);
      expect(q.onlineMethods).toContain('PC');
      expect(q.onlineMethods).not.toContain('NATIVE');
      await submit(s.id, 0, { expectedShippingFeeBase: 0 }).expect(409);
      const o = await create(s.id, 0, {
        expectedShippingFeeBase: 0,
        paymentRoute: 'ONLINE_PAYMENT',
      });
      expect((await detail(o.orderNo).expect(200)).body.data.bankTransfer).toBeNull();
      await pay(o.id, { method: 'BANK_TRANSFER' }).expect(422);
      const b = await create(s.id, 1, {
        expectedShippingFeeBase: 0,
        paymentRoute: 'BANK_TRANSFER',
      });
      await api
        .post('/api/v1/orders/' + b.orderNo + '/pay')
        .set(front)
        .set('Cookie', cookies[1])
        .send({ method: 'PC', returnUrl: '/me/orders' })
        .expect(422);
      expect((await db.client.productSku.findUniqueOrThrow({ where: { id: s.id } })).stock).toBe(0);
      await transition(b.id, 'CANCEL', { reason: 'test cancellation' }).expect(200);
      expect((await db.client.productSku.findUniqueOrThrow({ where: { id: s.id } })).stock).toBe(1);
      await setup('order.config', { ...options, alipayEnabled: false, bankTransferEnabled: false });
      expect((await quote(s.id).expect(200)).body.data.paymentRoutes).toEqual([]);
    } finally {
      await setup('order.config', original as object);
      await setup('features', features);
    }
  });
  test('CNY orders accept freight without rates while existing foreign orders retain their quote', async () => {
    const env = app.get(Env),
      previous = env.values.FX_ENABLED;
    const s = await sku(5, 1000, { USD: 250 });
    const historical = await create(s.id, 0, { displayCurrency: 'USD' });
    env.values.FX_ENABLED = 'false';
    try {
      const rejected = await submit(s.id, 0, { displayCurrency: 'USD' }).expect(400);
      expect(rejected.body.error.code).toBe('CURRENCY_NOT_SUPPORTED');
      const fresh = await create(s.id);
      const confirmed = await transition(fresh.id, 'CONFIRM', { shippingFeeBase: 125 }).expect(200);
      expect(confirmed.body.data.display).toEqual({ currency: 'CNY', total: 1125 });
      const original = await transition(historical.id, 'CONFIRM', { shippingFeeBase: 0 }).expect(
        200,
      );
      expect(original.body.data.display).toEqual({ currency: 'USD', total: 250 });
    } finally {
      env.values.FX_ENABLED = previous;
    }
  });
  test('A2-8/A2-10 quote merges SKUs; changed prices and invalid shipping reject; successful idempotent submission stores snapshots', async () => {
    const s = await sku();
    const quoted = await api
      .post('/api/v1/orders/quote?lang=en')
      .set(front)
      .set('Cookie', cookies[0])
      .send({
        items: [
          { skuId: s.id, quantity: 1 },
          { skuId: s.id.toLowerCase(), quantity: 2 },
        ],
        displayCurrency: 'CNY',
      })
      .expect(200);
    expect(quoted.body.data).toMatchObject({
      subtotalBase: 3000,
      items: [{ quantity: 3, specText: 'Color: Red' }],
    });
    const changed = await submit(s.id, 0, { expectedSubtotalBase: 900 }).expect(409);
    expect(changed.body.error).toMatchObject({
      code: 'PRICE_CHANGED',
      details: { subtotalBase: 1000 },
    });
    await submit(s.id, 0, { shipping: { country: 'CN' } }).expect(400);
    const key = randomUUID(),
      a = await submit(s.id, 0, { saveAddress: true }, key).expect(201),
      b = await submit(s.id, 0, { saveAddress: true }, key).expect(201);
    expect(b.body.data).toEqual(a.body.data);
    const created = await row(a.body.data.orderNo);
    expect(created.stockLocked).toBe(false);
    const saved = await db.client.userAddress.findFirstOrThrow({ where: { userId: users[0].id } });
    await submit(s.id, 1, { shipping: { addressId: saved.id } }).expect(404);
    await db.client.product.update({
      where: { id: s.productId },
      data: { name: { en: 'Edited name' } },
    });
    await db.client.userAddress.update({ where: { id: saved.id }, data: { city: '北京' } });
    const detail = await api
      .get('/api/v1/orders/' + created.orderNo + '?lang=en')
      .set('Cookie', cookies[0])
      .expect(200);
    expect(detail.body.data.items[0].productName).toBe('Original product');
    expect(detail.body.data.shipping.city).toBe('上海');
    await api
      .get('/api/v1/orders/' + created.orderNo)
      .set('Cookie', cookies[1])
      .expect(404);
    expect(await db.client.productSku.findUniqueOrThrow({ where: { id: s.id } })).toMatchObject({
      stock: 10,
    });
  });
  test('A2-9 two concurrent confirmations compete for the last unit, without partial deductions', async () => {
    const s = await sku(1),
      a = await create(s.id),
      b = await create(s.id, 1);
    const results = await Promise.all(
      [a, b].map((o) => transition(o.id, 'CONFIRM', { shippingFeeBase: 0 })),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(
      results.filter((r) => r.status === 422 && r.body.error.code === 'OUT_OF_STOCK'),
    ).toHaveLength(1);
    expect((await db.client.productSku.findUniqueOrThrow({ where: { id: s.id } })).stock).toBe(0);
    expect(
      await db.client.inventoryLog.count({ where: { skuId: s.id, reason: 'ORDER_CONFIRM' } }),
    ).toBe(1);
    expect((await submit(s.id).expect(422)).body.error.code).toBe('OUT_OF_STOCK');
    const available = await sku(2),
      empty = await sku(1),
      multi = await create(available.id, 0, {
        items: [
          { skuId: available.id, quantity: 1 },
          { skuId: empty.id, quantity: 1 },
        ],
        expectedSubtotalBase: 2000,
      });
    await db.client.productSku.update({ where: { id: empty.id }, data: { stock: 0 } });
    await transition(multi.id, 'CONFIRM', { shippingFeeBase: 0 }).expect(422);
    expect(
      (await db.client.productSku.findUniqueOrThrow({ where: { id: available.id } })).stock,
    ).toBe(2);
    expect(await db.client.inventoryLog.count({ where: { refId: multi.id } })).toBe(0);
  });
  test('A2-11 reminders deduplicate; timeout restores stock exactly once', async () => {
    const s = await sku(2),
      o = await create(s.id);
    await transition(o.id, 'CONFIRM', { shippingFeeBase: 0 }).expect(200);
    await db.client.order.update({ where: { id: o.id }, data: { paymentDeadlineAt: at(3600000) } });
    await app.get(OrderTransitions).paymentTimeout();
    await app.get(OrderTransitions).paymentTimeout();
    expect(
      await db.client.notification.count({
        where: { userId: o.userId, key: 'ORDER_PAYMENT_REMINDER', link: '/me/orders/' + o.orderNo },
      }),
    ).toBe(1);
    await db.client.order.update({ where: { id: o.id }, data: { paymentDeadlineAt: at(-1) } });
    await app.get(OrderTransitions).paymentTimeout();
    await app.get(OrderTransitions).paymentTimeout();
    expect(await row(o.orderNo)).toMatchObject({
      status: 'CANCELLED',
      stockLocked: false,
      cancelReason: 'PAYMENT_TIMEOUT',
    });
    expect((await db.client.productSku.findUniqueOrThrow({ where: { id: s.id } })).stock).toBe(2);
    expect(
      await db.client.inventoryLog.count({
        where: { refId: o.id, reason: 'ORDER_CANCEL', delta: 1 },
      }),
    ).toBe(1);
  });
  test('A2-12 payment, shipping, receipt and partial refund preserve private notes and restore sales/stock', async () => {
    const s = await sku(5, 1000, { USD: 250 }),
      o = await create(s.id, 0, { displayCurrency: 'USD' });
    const confirmed = await transition(o.id, 'CONFIRM', { shippingFeeBase: 0 }).expect(200);
    expect(confirmed.body.data.display).toEqual({ currency: 'USD', total: 250 });
    await pay(o.id, {
      amount: 250,
      currency: 'USD',
      amountBase: 1801,
      remark: 'Private receipt',
    }).expect(200);
    expect(
      (await db.client.product.findUniqueOrThrow({ where: { id: s.productId } })).salesCount,
    ).toBe(1);
    await transition(o.id, 'SHIP', {
      shipping: { carrier: 'Local', trackingNo: 'TRACK-1' },
    }).expect(200);
    const received = await api
      .post('/api/v1/orders/' + o.orderNo + '/receive')
      .set(front)
      .set('Cookie', cookies[0])
      .send({})
      .expect(200);
    expect(received.body.data.status).toBe('COMPLETED');
    expect(JSON.stringify(received.body.data)).not.toContain('Private receipt');
    await transition(o.id, 'REFUND', {
      refund: { amount: 125, remark: 'Part returned', restock: true },
    }).expect(200);
    expect(await row(o.orderNo)).toMatchObject({
      status: 'REFUNDED',
      refundAmountBase: 901,
      restocked: true,
    });
    expect(
      (await db.client.product.findUniqueOrThrow({ where: { id: s.productId } })).salesCount,
    ).toBe(0);
    expect((await db.client.productSku.findUniqueOrThrow({ where: { id: s.id } })).stock).toBe(5);
    await transition(o.id, 'REFUND', {
      refund: { amount: 125, remark: 'Duplicate', restock: true },
    }).expect(422);
    const auto = await create(s.id);
    await transition(auto.id, 'CONFIRM', { shippingFeeBase: 0 }).expect(200);
    await pay(auto.id).expect(200);
    await transition(auto.id, 'SHIP', {
      shipping: {
        carrier: 'Local',
        trackingNo: 'AUTO',
        shippedAt: at(-86400000 * 20).toISOString(),
      },
    }).expect(200);
    await app.get(OrderTransitions).autoComplete();
    expect((await row(auto.orderNo)).status).toBe('COMPLETED');
  });
  test('A2-13 income follows paidAt in Shanghai and refunds follow refund day; export columns and phone masks', async () => {
    const s = await sku(),
      o = await create(s.id);
    await transition(o.id, 'CONFIRM', { shippingFeeBase: 200 }).expect(200);
    await pay(o.id, { amount: 1200, paidAt: '2026-01-01T16:30:00.000Z' }).expect(200);
    await transition(o.id, 'REFUND', {
      refund: { amount: 300, remark: 'Partial adjustment', restock: false },
    }).expect(200);
    await db.client.order.update({
      where: { id: o.id },
      data: { refundedAt: new Date('2026-01-03T00:00:00Z') },
    });
    const income = (
      await api
        .get('/api/admin/v1/stats/revenue?source=ORDER&from=2026-01-02&to=2026-01-02')
        .set('Cookie', admin)
        .expect(200)
    ).body.data;
    expect(income.summary).toMatchObject({
      paidCount: 1,
      paidBase: 1200,
      refundBase: 0,
      netBase: 1200,
    });
    expect(income.series).toEqual([
      { date: '2026-01-02', paidBase: 1200, refundBase: 0, netBase: 1200, paidCount: 1 },
    ]);
    expect(income.items.items[0].buyerPhoneMasked).not.toContain('13800000000');
    const refund = (
      await api
        .get('/api/admin/v1/stats/revenue?source=ORDER&from=2026-01-03&to=2026-01-03')
        .set('Cookie', admin)
        .expect(200)
    ).body.data;
    expect(refund.summary).toMatchObject({
      paidCount: 0,
      paidBase: 0,
      refundBase: 300,
      netBase: -300,
    });
    expect(refund.items.total).toBe(0);
    const path = '/api/admin/v1/stats/revenue/movements';
    const events = (
      await api
        .get(path + '?source=ORDER&from=2026-01-03&to=2026-01-03')
        .set('Cookie', admin)
        .expect(200)
    ).body.data;
    expect(events.summary).toEqual(refund.summary);
    expect(events.items.total).toBe(1);
    expect(events.items.items[0]).toMatchObject({
      direction: 'REFUND',
      amountBase: -300,
      refNo: income.items.items[0].refNo,
    });
    expect(events.items.items[0].buyerName).toBeUndefined();
    await db.client.order.update({
      where: { id: o.id },
      data: { refundedAt: new Date('2026-01-31T16:00:00Z') },
    });
    const query = {
      source: 'ORDER',
      from: '2026-02-01',
      to: '2026-02-28',
      direction: 'REFUND',
      currency: 'CNY',
    };
    const cross = (await api.get(path).query(query).set('Cookie', admin).expect(200)).body.data;
    expect(cross.summary.netBase).toBe(-300);
    expect(cross.items.items.map((item: { amountBase: number }) => item.amountBase)).toEqual([
      -300,
    ]);
    const bookResponse = await api
      .get(path + '/export')
      .query(query)
      .set('Cookie', admin)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.from(c)));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const movementBook = new Workbook();
    await movementBook.xlsx.load(bookResponse.body);
    const sheet = movementBook.worksheets[0];
    expect(sheet.rowCount).toBe(2);
    expect(sheet.getCell('B2').value).toBe(o.orderNo);
    expect(sheet.getCell('D2').value).toBe('REFUND');
    expect(sheet.getCell('G2').value).toBe(cross.summary.netBase / 100);
    expect(bookResponse.headers['content-type']).toContain('spreadsheetml');
    await db.client.order.update({
      where: { id: o.id },
      data: { refundedAt: new Date('2026-01-03T00:00:00Z') },
    });
    const month = (
      await api
        .get('/api/admin/v1/stats/revenue?source=ORDER&from=2026-01-01&to=2026-01-31&groupBy=month')
        .set('Cookie', admin)
        .expect(200)
    ).body.data;
    expect(month.series[0]).toMatchObject({
      date: '2026-01',
      paidBase: 1200,
      refundBase: 300,
      netBase: 900,
    });
    for (const [result, count] of [
      [
        await app
          .get(OrderReports)
          .export(Object.assign(new OrderQueryDto(), { q: o.orderNo }), 'en'),
        21,
      ],
      [
        await app.get(Revenue).export(
          Object.assign(new RevenueQueryDto(), {
            source: 'ORDER',
            from: '2026-01-01',
            to: '2026-01-31',
          }),
          'en',
        ),
        10,
      ],
    ] as const) {
      const book = new Workbook();
      await book.xlsx.load(result.buffer as never);
      expect(book.worksheets[0].columnCount).toBe(count);
      expect(result.count).toBe(1);
    }
  });
  test('A2-14 contact-only mode blocks order quote and submission', async () => {
    const s = await sku();
    await db.client.siteSetting.update({
      where: { key: 'order.config' },
      data: { value: { ...(original as object), mode: 'CONTACT_ONLY' } },
    });
    try {
      expect((await submit(s.id).expect(403)).body.error.code).toBe('FEATURE_DISABLED');
      await api
        .post('/api/v1/orders/quote')
        .set(front)
        .set('Cookie', cookies[0])
        .send({ items: [{ skuId: s.id, quantity: 1 }], displayCurrency: 'CNY' })
        .expect(403);
    } finally {
      await db.client.siteSetting.update({
        where: { key: 'order.config' },
        data: { value: original as Prisma.InputJsonValue },
      });
    }
  });
  test('A2-19 awaiting payment blocks verified account deletion and lists the order number', async () => {
    const s = await sku(),
      o = await create(s.id, 1);
    await transition(o.id, 'CONFIRM', { shippingFeeBase: 0 }).expect(200);
    await api
      .post('/api/v1/auth/codes')
      .set(front)
      .set('Cookie', cookies[1])
      .send({
        channel: 'EMAIL',
        email: users[1].email,
        scene: 'DELETE_ACCOUNT',
        captchaTicket: 'dev-pass',
      })
      .expect(200);
    const result = await api
      .post('/api/v1/me/deletion')
      .set(front)
      .set('Cookie', cookies[1])
      .send({ channel: 'EMAIL', code: '123456' })
      .expect(422);
    expect(result.body.error.code).toBe('ACCOUNT_DELETION_BLOCKED');
    expect(JSON.stringify(result.body.error.details)).toContain(o.orderNo);
    expect((await db.client.user.findUniqueOrThrow({ where: { id: users[1].id } })).status).toBe(
      'ACTIVE',
    );
  });
  test('submission quota rejects the sixth new request but preserves successful idempotent replay', async () => {
    const s = await sku(),
      key = randomUUID();
    const first = await submit(s.id, 0, {}, key).expect(201);
    for (let i = 0; i < 4; i++) await submit(s.id).expect(201);
    const limited = await submit(s.id).expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    expect((await submit(s.id, 0, {}, key).expect(201)).body.data.orderNo).toBe(
      first.body.data.orderNo,
    );
  });
});
