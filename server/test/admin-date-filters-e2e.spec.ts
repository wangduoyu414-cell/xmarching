import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Workbook } from 'exceljs';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { seed } from '../prisma/seed';
import { contractRequest } from './support/openapi-contract';

describe('Admin date filters use complete business days and explicit instants', () => {
  let app: INestApplication, db: Db, api: ReturnType<typeof contractRequest>, cookies: string[];
  const run = ulid(),
    userId = ulid(),
    seasonId = ulid(),
    ids = Array.from({ length: 4 }, () => ulid()),
    times = [
      '2003-01-01T15:59:59.999Z',
      '2003-01-01T16:00:00.000Z',
      '2003-01-02T15:59:59.999Z',
      '2003-01-02T16:00:00.000Z',
    ],
    username = 'dates_' + run.slice(-12),
    password = 'DateFilterPassword123';
  const headers = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const routes = ['memberships', 'articles', 'events', 'audit-logs'];
  const get = (route: string, range: { from?: string; to?: string }) =>
    api
      .get('/api/admin/v1/' + route)
      .query({ ...(route === 'audit-logs' ? { resourceId: run } : { q: run }), ...range })
      .set('Cookie', cookies);
  const expectIds = async (
    route: string,
    range: { from?: string; to?: string },
    expected: string[],
  ) => {
    const result = await get(route, range).expect(200);
    expect(result.body.data.total).toBe(expected.length);
    expect(result.body.data.items.map((row: { id: string }) => row.id).sort()).toEqual(
      [...expected].sort(),
    );
  };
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
    cookies = login.headers['set-cookie'] as unknown as string[];
    await api
      .put('/api/admin/v1/auth/password')
      .set(headers)
      .set('Cookie', cookies)
      .send({ oldPassword: password, newPassword: 'DateFilterChanged456' })
      .expect(204);
    const level = await db.client.membershipLevel.findUniqueOrThrow({ where: { code: 'REGULAR' } });
    const category = await db.client.articleCategory.findFirstOrThrow({
      where: { channel: 'NEWS' },
    });
    const years = (await db.client.season.findMany({ select: { year: true } })).map(
      (row) => row.year,
    );
    const year = Array.from({ length: 200 }, (_, i) => 2000 + i).find(
      (value) => !years.includes(value),
    )!;
    await db.client.user.create({
      data: {
        id: userId,
        nickname: run,
        locale: 'zh-CN',
        status: 'ACTIVE',
        isMinor: false,
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
      },
    });
    await db.client.season.create({
      data: {
        id: seasonId,
        year,
        name: { 'zh-CN': run },
        isCurrent: false,
        notice: {},
        scheduleNote: {},
        status: 'DRAFT',
      },
    });
    for (const [index, id] of ids.entries()) {
      const at = new Date(times[index]);
      await db.client.membership.create({
        data: {
          id,
          userId,
          levelId: level.id,
          type: 'INDIVIDUAL',
          role: 'ENTHUSIAST',
          realName: run,
          idType: 'PASSPORT',
          idNumberKeyVersion: 1,
          idNumberMasked: 'TE***123',
          country: 'CN',
          region: 'Shanghai',
          occupation: 'Musician',
          status: 'WITHDRAWN',
          consentVersions: [],
          submittedAt: at,
        },
      });
      await db.client.article.create({
        data: {
          id,
          slug: 'date-' + id.toLowerCase(),
          categoryCode: category.code,
          title: { 'zh-CN': run },
          summary: {},
          content: { 'zh-CN': '<p>Test</p>' },
          tags: [],
          pinned: false,
          status: 'DRAFT',
          publishedAt: at,
          seo: { title: {}, description: {} },
        },
      });
      await db.client.event.create({
        data: {
          id,
          seasonId,
          slug: 'date-' + id.toLowerCase(),
          name: { 'zh-CN': run },
          summary: {},
          description: {},
          startAt: at,
          endAt: new Date(+at + 3600000),
          timezone: 'Asia/Shanghai',
          country: 'CN',
          city: {},
          venue: { name: {}, address: {}, lat: null, lng: null },
          divisions: [],
          priceOverrides: {},
          allowInvitationLetter: false,
          notes: {},
          featured: false,
          status: 'DRAFT',
          seo: { title: {}, description: {} },
        },
      });
      await db.client.auditLog.create({
        data: {
          id,
          action: 'date.filter.test',
          resourceType: 'test',
          resourceId: run,
          ip: '127.0.0.1',
          ua: 'date-filter-test',
          createdAt: at,
        },
      });
    }
  });
  afterAll(async () => {
    if (db) {
      const where = { id: { in: ids } };
      await db.client.membership.deleteMany({ where });
      await db.client.article.deleteMany({ where });
      await db.client.event.deleteMany({ where });
      await db.client.auditLog.deleteMany({ where });
      await db.client.user.deleteMany({ where: { id: userId } });
      await db.client.season.deleteMany({ where: { id: seasonId } });
    }
    await app?.close();
  });
  test.each(routes)(
    '%s includes both ends of the selected day, excluding adjacent days',
    async (route) => {
      await expectIds(route, { from: '2003-01-02', to: '2003-01-02' }, ids.slice(1, 3));
      await expectIds(route, { from: times[1], to: times[1] }, [ids[1]]);
      await expectIds(route, { to: '2003-01-02' }, ids.slice(0, 3));
      await expectIds(route, { from: '2003-01-02' }, ids.slice(1));
    },
  );
  test('compares actual instants across different UTC offsets', async () => {
    for (const route of routes) {
      await expectIds(route, { from: '2003-01-02T00:00:00+08:00', to: '2003-01-01T16:00:00Z' }, [
        ids[1],
      ]);
      await get(route, { from: '2003-01-01T16:00:01Z', to: '2003-01-02T00:00:00+08:00' }).expect(
        400,
      );
    }
  });
  test('rejects reversed dates and timestamps without a timezone', async () => {
    for (const route of routes) {
      await get(route, { from: '2003-01-03', to: '2003-01-02' }).expect(400);
      await get(route, { from: '2003-01-02T00:00:00' }).expect(400);
    }
  });
  test('membership XLSX export uses the same day range as the list', async () => {
    const response = await get('memberships/export', { from: '2003-01-02', to: '2003-01-02' })
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const workbook = new Workbook();
    await workbook.xlsx.load(response.body);
    const sheet = workbook.worksheets[0];
    expect(sheet.rowCount).toBe(3);
    expect(sheet.getCell('O2').text).toBe('2003-01-02 23:59:59');
    expect(sheet.getCell('O3').text).toBe('2003-01-02 00:00:00');
  });
  test('audit resource filters accept stored natural keys up to 64 characters', async () => {
    const id = ulid(),
      resourceId = ('PAGE_' + run).padEnd(64, 'X');
    await db.client.auditLog.create({
      data: {
        id,
        resourceId,
        resourceType: 'page',
        action: 'date.filter.test',
        ip: '127.0.0.1',
        ua: 'date-filter-test',
      },
    });
    try {
      const response = await api
        .get('/api/admin/v1/audit-logs')
        .query({ resourceId })
        .set('Cookie', cookies)
        .expect(200);
      expect(response.body.data.items.map((row: { id: string }) => row.id)).toEqual([id]);
      await api
        .get('/api/admin/v1/audit-logs')
        .query({ resourceId: resourceId + 'X' })
        .set('Cookie', cookies)
        .expect(400);
    } finally {
      await db.client.auditLog.delete({ where: { id } });
    }
  });
});
