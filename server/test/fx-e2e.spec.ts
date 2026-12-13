import { TaggedCache } from '../src/common/redis-tools';
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Providers } from '../src/infra/providers';
import { Jobs } from '../src/jobs/jobs';
import { Env } from '../src/config/env';
import { Prisma } from '../src/generated/prisma/client';
import { ExchangeRates } from '../src/domain/site/fx';
import { Prices } from '../src/domain/site/prices';
import { Notifications } from '../src/domain/notifications/notifications';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('P1 exchange rate management', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    admin: string[],
    adminId: string,
    originalConfig: Prisma.JsonValue,
    rates: Record<string, string>,
    manualId: string;
  const run = randomUUID().replaceAll('-', '').slice(0, 8),
    username = 'fx_' + run,
    password = 'ExchangePassword123',
    extraIds: string[] = [],
    orderIds: string[] = [],
    registrationIds: string[] = [];
  const headers = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const post = (path: string, body: object = {}) =>
    api
      .post('/api/admin/v1/fx/' + path)
      .set(headers)
      .set('Cookie', admin)
      .send(body);
  const get = (path: string) => api.get('/api/admin/v1/fx/' + path).set('Cookie', admin);
  const config = async (locked: boolean) =>
    db.client.siteSetting.update({
      where: { key: 'fx.config' },
      data: { value: { refreshMinutes: 10, staleAfterCycles: 3, locked } },
    });
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = username;
    process.env.ADMIN_BOOTSTRAP_PASSWORD = password;
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    originalConfig = (
      await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'fx.config' } })
    ).value;
    await config(false);
    await app.init();
    api = contractRequest(app);
    const r = await api
      .post('/api/admin/v1/auth/login')
      .set(headers)
      .send({ username, password, captchaTicket: 'dev-pass' })
      .expect(200);
    admin = r.headers['set-cookie'] as unknown as string[];
    adminId = r.body.data.admin.id;
    await api
      .put('/api/admin/v1/auth/password')
      .set(headers)
      .set('Cookie', admin)
      .send({ oldPassword: password, newPassword: 'ChangedExchangePassword456' })
      .expect(204);
    rates = Object.fromEntries(
      (await db.client.currency.findMany({ where: { enabled: true, code: { not: 'CNY' } } })).map(
        (c) => [c.code, c.code === 'USD' ? '0.123456789' : '1.25'],
      ),
    );
    await app.get(ExchangeRates).refresh(false);
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    if (app) await app.close();
    if (db) {
      await db.client.$connect();
      await db.client.order.deleteMany({ where: { id: { in: orderIds } } });
      await db.client.registration.deleteMany({ where: { id: { in: registrationIds } } });
      await db.client.exchangeRateSnapshot.deleteMany({
        where: { OR: [{ createdBy: adminId }, { id: { in: extraIds } }] },
      });
      if (originalConfig)
        await db.client.siteSetting.update({
          where: { key: 'fx.config' },
          data: { value: originalConfig as Prisma.InputJsonValue },
        });
      await db.client.$disconnect();
    }
  });
  it('disables all FX endpoints, cancels refresh and serves only CNY without a snapshot', async () => {
    const env = app.get(Env),
      fx = app.get(ExchangeRates),
      jobs = app.get(Jobs),
      prices = app.get(Prices);
    const previous = env.values.FX_ENABLED;
    const fetchRates = jest.spyOn(app.get(Providers).fx, 'fetchRates');
    const readSnapshot = jest.spyOn(prices, 'snapshot');
    const unschedule = jest.spyOn(jobs, 'unschedule');
    try {
      const site = () => api.get('/api/v1/site?lang=en').expect(200);
      expect((await site()).body.data.features.exchangeRates).toBe(true);
      env.values.FX_ENABLED = 'false';
      await fx.reschedule();
      expect(unschedule).toHaveBeenCalledWith('fx.refresh');
      const disabled = (await site()).body.data;
      expect(disabled.features.exchangeRates).toBe(false);
      expect(
        disabled.locales.every((l: { defaultCurrency: string }) => l.defaultCurrency === 'CNY'),
      ).toBe(true);
      const dashboard = await api.get('/api/admin/v1/dashboard').set('Cookie', admin).expect(200);
      expect(dashboard.body.data).not.toHaveProperty('fx');
      await api.get('/api/v1/exchange-rates').expect(404);
      await get('current').expect(404);
      await get('snapshots').expect(404);
      await post('refresh').expect(404);
      await post('manual', { rates }).expect(404);
      await api.get('/api/admin/v1/settings/fx.config').set('Cookie', admin).expect(404);
      expect((await prices.view(1250, { USD: 65 })).display).toEqual({ CNY: 1250 });
      expect(readSnapshot).not.toHaveBeenCalled();
      expect(fetchRates).not.toHaveBeenCalled();
    } finally {
      env.values.FX_ENABLED = previous;
      fetchRates.mockRestore();
      readSnapshot.mockRestore();
      unschedule.mockRestore();
      await fx.reschedule();
    }
  });
  it('requires every enabled currency, positive decimal strings and records eight significant digits', async () => {
    await api.post('/api/admin/v1/fx/manual').set(headers).send({ rates }).expect(401);
    await post('manual', { rates: { USD: '1' } }).expect(400);
    await post('manual', { rates: { ...rates, USD: '-1' } }).expect(400);
    await post('manual', { rates: { ...rates, USD: '0' } }).expect(400);
    await post('manual', { rates: { ...rates, USD: 1 } }).expect(400);
    await post('manual', { rates: { ...rates, USD: '9007199254740993' } }).expect(400);
    await post('manual', { rates: { ...rates, XXX: '1' } }).expect(400);
    const r = (await post('manual', { rates }).expect(201)).body.data;
    manualId = r.id;
    expect(r.rates.USD).toBe('0.12345679');
    expect(r.isManual).toBe(true);
    expect(r.source).toBe('MANUAL');
    const pub = (await api.get('/api/v1/exchange-rates').expect(200)).body.data;
    expect(pub.rates.USD).toBe('0.12345679');
    expect(pub.rounding.JPY).toBe(10);
    expect(pub.exponents.JPY).toBe(0);
    expect(pub.stale).toBe(false);
    const list = (await get('snapshots').expect(200)).body.data;
    expect(list.items.map((i: { id: string }) => i.id)).toContain(manualId);
    expect(
      await db.client.auditLog.count({ where: { action: 'fx.manual', resourceId: manualId } }),
    ).toBe(1);
  });
  it('A1-25 locks to the latest manual snapshot and skips provider fetches, including an audited refresh', async () => {
    await post('refresh').expect(200);
    await config(true);
    const provider = jest.spyOn(app.get(Providers).fx, 'fetchRates');
    const r = (await get('current').expect(200)).body.data;
    expect(r.snapshotId).toBe(manualId);
    expect(r.isManual).toBe(true);
    expect((await app.get(Prices).view(10000)).display.USD).toBe(1200);
    expect((await post('refresh').expect(200)).body.data.id).toBe(manualId);
    expect(provider).not.toHaveBeenCalled();
    expect(
      await db.client.auditLog.count({ where: { action: 'fx.refresh', resourceId: manualId } }),
    ).toBe(1);
    provider.mockRestore();
    await config(false);
  });
  it('A1-25 retains last rates on provider failures and alerts once after three stale cycles', async () => {
    const snapshot = await app.get(Prices).snapshot(),
      before = await db.client.exchangeRateSnapshot.count();
    await db.client.exchangeRateSnapshot.update({
      where: { id: snapshot.snapshot.id },
      data: { asOf: new Date(Date.now() - 1800001) },
    });
    const provider = jest
        .spyOn(app.get(Providers).fx, 'fetchRates')
        .mockRejectedValue(new Error('mock outage')),
      alert = jest.spyOn(app.get(Notifications), 'adminAlert').mockResolvedValue(undefined);
    try {
      for (let i = 0; i < 3; i++)
        expect((await post('refresh').expect(503)).body.error.code).toBe('UPSTREAM_UNAVAILABLE');
      const r = (await api.get('/api/v1/exchange-rates').expect(200)).body.data;
      expect(r.stale).toBe(true);
      expect(await db.client.exchangeRateSnapshot.count()).toBe(before);
      expect(alert).toHaveBeenCalledTimes(1);
      await app.get(RedisStore).client.del('fx-stale-alert');
      alert.mockRejectedValueOnce(new Error('alert unavailable'));
      await app.get(TaggedCache).invalidate(['fx']);
      expect((await api.get('/api/v1/exchange-rates').expect(200)).body.data.stale).toBe(true);
      expect(alert).toHaveBeenCalledTimes(2);
      expect((await app.get(Prices).snapshot()).snapshot.id).toBe(snapshot.snapshot.id);
    } finally {
      provider.mockRestore();
      alert.mockRestore();
      await db.client.exchangeRateSnapshot.update({
        where: { id: snapshot.snapshot.id },
        data: { asOf: snapshot.snapshot.asOf },
      });
    }
    expect((await post('refresh').expect(200)).body.data.isManual).toBe(false);
    expect((await api.get('/api/v1/exchange-rates').expect(200)).body.data.stale).toBe(false);
  });
  it('switches to daily rates and keeps dashboard and exchange-rate expiry consistent', async () => {
    const env = app.get(Env),
      old = env.values.FX_PROVIDER;
    const provider = jest
      .spyOn(app.get(Providers).fx, 'fetchRates')
      .mockResolvedValue({ rates, asOf: new Date(Date.now() - 2 * 3600000) });
    try {
      env.values.FX_PROVIDER = 'FRANKFURTER';
      const first = await app.get(ExchangeRates).refresh(false);
      extraIds.push(first.id);
      expect(first.source).toBe('FRANKFURTER');
      expect((await app.get(ExchangeRates).refresh(false)).id).toBe(first.id);
      expect(provider).toHaveBeenCalledTimes(1);
      const assertExpiry = async (stale: boolean) => {
        const publicRates = (await api.get('/api/v1/exchange-rates').expect(200)).body.data;
        const dashboard = (
          await api.get('/api/admin/v1/dashboard').set('Cookie', admin).expect(200)
        ).body.data;
        expect(publicRates.stale).toBe(stale);
        expect(dashboard.fx.stale).toBe(publicRates.stale);
        expect(dashboard.fx.updatedAt).toBe(publicRates.updatedAt);
      };
      await assertExpiry(false);
      await db.client.exchangeRateSnapshot.update({
        where: { id: first.id },
        data: { asOf: new Date(Date.now() - 4 * 86400000) },
      });
      await assertExpiry(true);
      await config(true);
      await assertExpiry(false);
    } finally {
      await config(false);
      env.values.FX_PROVIDER = old;
      provider.mockRestore();
    }
  });
  it('retention preserves order and registration references plus latest automatic/manual snapshots', async () => {
    const make = async () => {
      const id = ulid();
      extraIds.push(id);
      return db.client.exchangeRateSnapshot.create({
        data: {
          id,
          createdAt: new Date('2000-01-01'),
          asOf: new Date('2000-01-01'),
          base: 'CNY',
          rates: { USD: '0.1' },
          source: 'MOCK',
          isManual: false,
          createdBy: adminId,
        },
      });
    };
    const unused = await make(),
      ordered = await make(),
      registered = await make(),
      orderId = ulid(),
      registrationId = ulid();
    orderIds.push(orderId);
    registrationIds.push(registrationId);
    await db.client.order.create({
      data: {
        id: orderId,
        orderNo: 'FXO' + run,
        userId: ulid(),
        status: 'PENDING_CONFIRM',
        subtotalBase: 0,
        shippingFeeBase: 0,
        discountBase: 0,
        totalBase: 0,
        displayCurrency: 'USD',
        displayTotal: 0,
        rateSnapshotId: ordered.id,
        contact: {},
        shipping: {},
        stockLocked: false,
        restocked: false,
        locale: 'zh-CN',
      },
    });
    await db.client.registration.create({
      data: {
        id: registrationId,
        no: 'FXR' + run,
        targetType: 'EVENT',
        targetId: ulid(),
        userId: ulid(),
        teamName: 'Fixture',
        teamNameKey: 'fixture' + run,
        country: 'CN',
        city: 'Beijing',
        leaderName: 'Fixture',
        leaderPhoneCountryCode: '+86',
        leaderPhone: '13800138000',
        leaderEmail: 'fx@example.test',
        memberCount: 1,
        needInvitationLetter: false,
        attachments: [],
        quote: { rateSnapshotId: registered.id },
        status: 'SUBMITTED',
        locale: 'zh-CN',
        submittedAt: new Date(),
      },
    });
    // More than one batch of protected oldest rows must not hide later eligible rows.
    const protectedSnapshots = Array.from({ length: 500 }, () => ulid());
    extraIds.push(...protectedSnapshots);
    const protectedOrders = protectedSnapshots.map((rateSnapshotId, i) => ({
      id: ulid(),
      orderNo: 'FXP' + run + i,
      userId: ulid(),
      status: 'PENDING_CONFIRM' as const,
      subtotalBase: 0,
      shippingFeeBase: 0,
      discountBase: 0,
      totalBase: 0,
      displayCurrency: 'USD',
      displayTotal: 0,
      rateSnapshotId,
      contact: {},
      shipping: {},
      stockLocked: false,
      restocked: false,
      locale: 'zh-CN',
    }));
    orderIds.push(...protectedOrders.map((o) => o.id));
    await db.client.exchangeRateSnapshot.createMany({
      data: protectedSnapshots.map((id) => ({
        id,
        createdAt: new Date('1999-01-01'),
        asOf: new Date('1999-01-01'),
        base: 'CNY',
        rates: { USD: '0.1' },
        source: 'MOCK',
        isManual: false,
        createdBy: adminId,
      })),
    });
    await db.client.order.createMany({ data: protectedOrders });
    const latest = (await app.get(Prices).snapshot()).snapshot.id;
    await app.get(ExchangeRates).cleanup();
    expect(
      await db.client.exchangeRateSnapshot.findUnique({ where: { id: unused.id } }),
    ).toBeNull();
    expect(
      await db.client.exchangeRateSnapshot.count({ where: { id: { in: protectedSnapshots } } }),
    ).toBe(500);
    for (const id of [ordered.id, registered.id, latest, manualId])
      expect(await db.client.exchangeRateSnapshot.findUnique({ where: { id } })).not.toBeNull();
  });
});
