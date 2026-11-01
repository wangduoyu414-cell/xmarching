import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { businessDate } from '../src/domain/site/settings';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('P1 dashboard', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    admin: string[],
    adminId: string;
  const run = ulid(),
    username = 'dash_' + run.slice(-12),
    password = 'DashboardPassword123',
    pageKey = 'DASH_' + run;
  const ids: string[] = [],
    roleId = ulid();
  const id = () => {
    const v = ulid();
    ids.push(v);
    return v;
  };
  const headers = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const get = (q = '') => api.get('/api/admin/v1/dashboard' + q).set('Cookie', admin);
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = username;
    process.env.ADMIN_BOOTSTRAP_PASSWORD = password;
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    await app.init();
    api = contractRequest(app);
    const login = await api
      .post('/api/admin/v1/auth/login')
      .set(headers)
      .send({ username, password, captchaTicket: 'dev-pass' })
      .expect(200);
    admin = login.headers['set-cookie'] as unknown as string[];
    adminId = login.body.data.admin.id;
    await api
      .put('/api/admin/v1/auth/password')
      .set(headers)
      .set('Cookie', admin)
      .send({ oldPassword: password, newPassword: 'DashboardChanged456' })
      .expect(204);
  });
  afterAll(async () => {
    if (db) {
      const where = { id: { in: ids } };
      await db.client.notificationDelivery.deleteMany({ where });
      await db.client.membership.deleteMany({ where });
      await db.client.user.deleteMany({ where });
      await db.client.article.deleteMany({ where });
      await db.client.pageVersion.deleteMany({ where: { pageKey } });
      await db.client.page.deleteMany({ where: { key: pageKey } });
      await db.client.adminRole.deleteMany({ where: { adminId } });
      await db.client.role.deleteMany({ where: { id: roleId } });
    }
    if (app) await app.close();
  });
  test('counts users by Shanghai day and successful SMS deliveries, keeps future-phase fields zero', async () => {
    const before = (await get('?from=2003-01-02&to=2003-01-02').expect(200)).body.data;
    for (const createdAt of [
      '2003-01-01T15:59:59.999Z',
      '2003-01-01T16:00:00Z',
      '2003-01-02T15:59:59.999Z',
      '2003-01-02T16:00:00Z',
    ])
      await db.client.user.create({
        data: {
          id: id(),
          nickname: 'dashboard',
          locale: 'zh-CN',
          status: 'ACTIVE',
          isMinor: false,
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
          createdAt: new Date(createdAt),
        },
      });
    const day = new Date(businessDate() + 'T00:00:00+08:00');
    for (const [channel, status, sentAt] of [
      ['SMS', 'SENT', day],
      ['SMS', 'SENT', new Date(+day - 1)],
      ['EMAIL', 'SENT', day],
      ['SMS', 'FAILED', null],
    ] as const)
      await db.client.notificationDelivery.create({
        data: {
          id: id(),
          key: 'DASH_TEST',
          channel,
          status,
          locale: 'zh-CN',
          toMasked: '***',
          toHash: '0'.repeat(64),
          sentAt,
        },
      });
    const level = await db.client.membershipLevel.findUniqueOrThrow({ where: { code: 'REGULAR' } });
    for (const status of ['PENDING', 'APPROVED', 'REJECTED'] as const)
      await db.client.membership.create({
        data: {
          id: id(),
          userId: ids[0],
          levelId: level.id,
          type: 'INDIVIDUAL',
          role: 'ENTHUSIAST',
          idType: 'PASSPORT',
          idNumberKeyVersion: 1,
          country: 'CN',
          region: '',
          occupation: '',
          status,
          consentVersions: {},
          submittedAt: new Date(),
        },
      });
    const after = (await get('?from=2003-01-02&to=2003-01-02').expect(200)).body.data;
    expect(after.users).toEqual({
      total: before.users.total + 4,
      newInRange: before.users.newInRange + 2,
    });
    expect(after.memberships).toEqual({
      pending: before.memberships.pending + 1,
      approved: before.memberships.approved + 1,
    });
    expect(after.sms.sentToday).toBe(before.sms.sentToday + 1);
    expect(after.sms.dailyCap).toBe(5000);
    expect(after.registrations).toEqual({ submitted: 0, awaitingPayment: 0, confirmedInRange: 0 });
    expect(after.orders).toEqual({ pendingConfirm: 0, awaitingPayment: 0, paidInRange: 0 });
    expect(after.revenue).toEqual({ ordersNetBase: 0, registrationsNetBase: 0 });
    await get('?from=2003-01-03&to=2003-01-02').expect(400);
    await get('?from=2003-01-02T12:00:00').expect(400);
    await get('?from=not-a-date').expect(400);
  });
  test('translation counts include public articles and immutable published page metadata only', async () => {
    const en = async () =>
      (await get().expect(200)).body.data.translations.find(
        (l: { locale: string }) => l.locale === 'en',
      );
    const before = await en();
    const category = await db.client.articleCategory.findFirstOrThrow({
      where: { channel: 'NEWS' },
    });
    for (const status of ['DRAFT', 'PUBLISHED'] as const)
      await db.client.article.create({
        data: {
          id: id(),
          slug: 'dash-' + ulid(),
          categoryCode: category.code,
          title: { 'zh-CN': '缺翻译' },
          summary: {},
          content: { 'zh-CN': '正文' },
          tags: [],
          pinned: false,
          status,
          publishedAt: new Date(),
          seo: {},
        },
      });
    await db.client.page.create({
      data: {
        key: pageKey,
        title: { 'zh-CN': '标题', en: 'Old translation' },
        content: { 'zh-CN': '<p>内容</p>', en: '<p>Old content</p>' },
        requiresConsent: false,
        translationMeta: {
          en: {
            source: 'MANUAL',
            reviewed: true,
            outdated: true,
            updatedAt: new Date().toISOString(),
          },
        },
      },
    });
    expect((await en()).missing).toBe(before.missing + 1);
    expect((await en()).outdated).toBe(before.outdated);
    const publish = () =>
      api
        .post('/api/admin/v1/pages/' + pageKey + '/publish')
        .set(headers)
        .set('Cookie', admin)
        .send({ requireReconsent: false });
    const published = (await publish().expect(200)).body.data;
    expect((await en()).outdated).toBe(before.outdated + 1);
    await api
      .patch('/api/admin/v1/pages/' + pageKey)
      .set(headers)
      .set('Cookie', admin)
      .send({
        version: published.version,
        title: { en: 'Reviewed title' },
        content: { en: '<p>Reviewed content</p>' },
      })
      .expect(200);
    expect((await en()).outdated).toBe(before.outdated + 1);
    // All version endpoints continue to match their existing DTO without leaking internal metadata.
    await api
      .get('/api/admin/v1/pages/' + pageKey + '/versions')
      .set('Cookie', admin)
      .expect(200);
    await publish().expect(200);
    expect((await en()).outdated).toBe(before.outdated);
  });
  test('dashboard requires its explicit permission and responds to role changes immediately', async () => {
    await api.get('/api/admin/v1/dashboard').expect(401);
    const previous = await db.client.adminRole.findMany({ where: { adminId } });
    await db.client.role.create({
      data: {
        id: roleId,
        code: 'DASH_' + run.slice(-12),
        name: 'Dashboard test',
        builtIn: false,
        permissions: [],
      },
    });
    await db.client.adminRole.deleteMany({ where: { adminId } });
    await db.client.adminRole.create({ data: { adminId, roleId } });
    try {
      await get().expect(403);
      await db.client.role.update({
        where: { id: roleId },
        data: { permissions: ['dashboard:view'] },
      });
      await get().expect(200);
    } finally {
      await db.client.adminRole.deleteMany({ where: { adminId } });
      await db.client.adminRole.createMany({ data: previous });
    }
  });
});
