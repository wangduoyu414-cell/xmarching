import 'reflect-metadata';
import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { contractRequest } from './support/openapi-contract';
import { randomUUID } from 'node:crypto';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { once } from 'node:events';
import { generate } from 'otplib';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Idempotency, TaggedCache, RateLimit } from '../src/common/redis-tools';
import { seed } from '../prisma/seed';
import { PERMISSIONS } from '../src/domain/auth/permissions';
import { nextNumber } from '../src/common/concurrency';
import { optimisticUpdate } from '../src/common/concurrency';
import { Providers } from '../src/infra/providers';
import { Jobs } from '../src/jobs/jobs';

describe('P0 with real MySQL, Redis, Meilisearch and MinIO', () => {
  let app: INestApplication;
  let api: ReturnType<typeof contractRequest>;
  let db: Db;
  let redis: RedisStore;
  let cookies: string[];
  let callback: Server;
  const callbacks: { authenticated: boolean; body: string }[] = [];
  const until = async (check: () => Promise<boolean>) => {
    const deadline = Date.now() + 10000;
    while (!(await check())) {
      if (Date.now() >= deadline) throw new Error('Timed out awaiting integration result');
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  };
  const runId = randomUUID().replaceAll('-', '').slice(0, 12);
  const username = `p0_${runId}`;
  const memberUsername = `p0_member_${runId}`;
  const original = 'P0originalPassword123';
  const changed = 'P0changedPassword456';
  const headers = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const login = (password: string) =>
    api
      .post('/api/admin/v1/auth/login')
      .set(headers)
      .send({ username, password, captchaTicket: 'dev-pass' });
  beforeAll(async () => {
    callback = createServer(async (req, res) => {
      let body = '';
      for await (const chunk of req) body += chunk;
      const secret = process.env.REVALIDATE_SECRET;
      callbacks.push({
        authenticated: !!secret && req.headers['x-revalidate-secret'] === secret,
        body,
      });
      res.end('ok');
    }).listen(0, '127.0.0.1');
    await once(callback, 'listening');
    process.env.REVALIDATE_URL = `http://127.0.0.1:${(callback.address() as AddressInfo).port}/api/revalidate`;
    process.env.ADMIN_BOOTSTRAP_USERNAME = username;
    process.env.ADMIN_BOOTSTRAP_PASSWORD = original;
    app = await createApp();
    db = app.get(Db);
    redis = app.get(RedisStore);
    await redis.client.flushdb();
    await seed(db.client);
    await app.init();
    api = contractRequest(app);
  });
  afterAll(async () => {
    await app?.close();
    if (callback) await new Promise<void>((resolve) => callback.close(() => resolve()));
  });
  test('A0-1 health probes real dependencies', async () => {
    const r = await api.get('/api/v1/health').expect(200);
    expect(r.body.data).toEqual({
      status: 'ok',
      db: 'ok',
      redis: 'ok',
      search: 'ok',
      storage: 'ok',
    });
  });
  test('A0-11 seed is repeatable and retains changed settings', async () => {
    const before = {
      admins: await db.client.admin.count(),
      roles: await db.client.role.count(),
      countries: await db.client.country.count(),
    };
    const setting = await db.client.siteSetting.findFirstOrThrow();
    await db.client.siteSetting.update({
      where: { key: setting.key },
      data: { value: { edited: true } },
    });
    await seed(db.client);
    expect(
      (await db.client.siteSetting.findUniqueOrThrow({ where: { key: setting.key } })).value,
    ).toEqual({ edited: true });
    await db.client.siteSetting.update({
      where: { key: setting.key },
      data: { value: setting.value! },
    });
    expect({
      admins: await db.client.admin.count(),
      roles: await db.client.role.count(),
      countries: await db.client.country.count(),
    }).toEqual(before);
    expect(await db.client.locale.count()).toBe(14);
    expect(await db.client.country.count()).toBe(249);
  });
  test('A0-5 forced password change and permissions', async () => {
    const r = await login(original).expect(200);
    expect(r.body.data.admin.mustChangePassword).toBe(true);
    cookies = r.headers['set-cookie'] as unknown as string[];
    await api.get('/api/admin/v1/roles').set('Cookie', cookies).expect(403);
    await api
      .put('/api/admin/v1/auth/password')
      .set(headers)
      .set('Cookie', cookies)
      .send({ oldPassword: original, newPassword: changed })
      .expect(204);
    const me = await api.get('/api/admin/v1/auth/me').set('Cookie', cookies).expect(200);
    expect(me.body.data.permissions).toEqual([...PERMISSIONS]);
    expect(me.body.data.mustChangePassword).toBe(false);
  });
  test('A0-6 five failures lock correct passwords too', async () => {
    for (let i = 0; i < 4; i++) await login('incorrect').expect(401);
    await login('incorrect').expect(429);
    await login(changed).expect(429);
    await db.client.admin.updateMany({
      where: { username },
      data: { lockedUntil: null, failedLoginCount: 0 },
    });
    const keys = await redis.client.keys('admin-*');
    if (keys.length) await redis.client.del(keys);
  });
  test('A1-38/39 role changes take effect on existing sessions and audit masks credentials', async () => {
    const role = await api
      .post('/api/admin/v1/roles')
      .set(headers)
      .set('Cookie', cookies)
      .send({ code: `P0_${runId.toUpperCase()}`, name: 'P0 test', permissions: ['audit:read'] })
      .expect(201);
    const member = await api
      .post('/api/admin/v1/admins')
      .set(headers)
      .set('Cookie', cookies)
      .send({
        username: memberUsername,
        password: original,
        displayName: 'Test member',
        roleIds: [role.body.data.id],
      })
      .expect(201);
    const auth = await api
      .post('/api/admin/v1/auth/login')
      .set(headers)
      .send({ username: memberUsername, password: original, captchaTicket: 'dev-pass' })
      .expect(200);
    const memberCookies = auth.headers['set-cookie'] as unknown as string[];
    await api
      .put('/api/admin/v1/auth/password')
      .set(headers)
      .set('Cookie', memberCookies)
      .send({ oldPassword: original, newPassword: changed })
      .expect(204);
    await api.get('/api/admin/v1/audit-logs').set('Cookie', memberCookies).expect(200);
    await api
      .patch(`/api/admin/v1/roles/${role.body.data.id}`)
      .set(headers)
      .set('Cookie', cookies)
      .send({ permissions: [] })
      .expect(200);
    await api.get('/api/admin/v1/audit-logs').set('Cookie', memberCookies).expect(403);
    const audit = await db.client.auditLog.findFirstOrThrow({
      where: { action: 'admin.create', resourceId: member.body.data.id },
    });
    expect(JSON.stringify(audit.after)).not.toContain(original);
    expect(audit.after).toMatchObject({ password: '***' });
    await api
      .delete(`/api/admin/v1/admins/${member.body.data.id}`)
      .set(headers)
      .set('Cookie', cookies)
      .expect(204);
    await api.get('/api/admin/v1/auth/me').set('Cookie', memberCookies).expect(401);
    const trash = await api
      .get('/api/admin/v1/admins?deleted=true')
      .set('Cookie', cookies)
      .expect(200);
    expect(trash.body.data.items.map((a: { id: string }) => a.id)).toContain(member.body.data.id);
    const restored = await api
      .post(`/api/admin/v1/admins/${member.body.data.id}/restore`)
      .set(headers)
      .set('Cookie', cookies)
      .expect(200);
    expect(restored.body.data.status).toBe('DISABLED');
  });
  test('A0-6 TOTP setup, invalid code format and one-use login ticket', async () => {
    const setup = await api
      .post('/api/admin/v1/auth/2fa/setup')
      .set(headers)
      .set('Cookie', cookies)
      .expect(200);
    const code = await generate({ secret: setup.body.data.secret });
    await api
      .post('/api/admin/v1/auth/2fa/enable')
      .set(headers)
      .set('Cookie', cookies)
      .send({ code })
      .expect(204);
    const mfa = await login(changed).expect(200);
    expect(mfa.body.data.mfaRequired).toBe(true);
    expect(mfa.headers['set-cookie']).toBeUndefined();
    await api
      .post('/api/admin/v1/auth/login/mfa')
      .set(headers)
      .send({ mfaTicket: mfa.body.data.mfaTicket, code: 'invalid' })
      .expect(400);
    const completed = await api
      .post('/api/admin/v1/auth/login/mfa')
      .set(headers)
      .send({ mfaTicket: mfa.body.data.mfaTicket, code })
      .expect(200);
    cookies = completed.headers['set-cookie'] as unknown as string[];
    await api
      .post('/api/admin/v1/auth/login/mfa')
      .set(headers)
      .send({ mfaTicket: mfa.body.data.mfaTicket, code })
      .expect(401);
  });
  test('refresh replay invalidates the whole family', async () => {
    const old = cookies;
    const rotated = await api
      .post('/api/admin/v1/auth/refresh')
      .set(headers)
      .set('Cookie', old)
      .expect(200);
    const fresh = rotated.headers['set-cookie'] as unknown as string[];
    await api.post('/api/admin/v1/auth/refresh').set(headers).set('Cookie', old).expect(401);
    await api.get('/api/admin/v1/auth/me').set('Cookie', fresh).expect(401);
  });
  test('A0-9 idempotency, conflict and concurrent processing', async () => {
    const service = app.get(Idempotency);
    const key = randomUUID();
    let calls = 0;
    const run = () =>
      service.execute('test:user', key, { a: 1 }, async () => ({
        httpStatus: 201,
        body: { calls: ++calls },
      }));
    expect(await run()).toEqual(await run());
    expect(calls).toBe(1);
    await expect(
      service.execute('test:user', key, { a: 2 }, async () => ({ httpStatus: 201, body: {} })),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    const concurrent = randomUUID();
    let release!: () => void;
    const latch = new Promise<void>((r) => {
      release = r;
    });
    let started!: () => void;
    const running = new Promise<void>((resolve) => {
      started = resolve;
    });
    const first = service.execute('test:user', concurrent, {}, async () => {
      started();
      await latch;
      return { httpStatus: 201, body: {} };
    });
    await running;
    await expect(
      service.execute('test:user', concurrent, {}, async () => ({ httpStatus: 201, body: {} })),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_IN_PROGRESS' });
    release();
    await first;
  });
  test('atomic sequence, rate limiting, cache invalidation and optimistic conflict', async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        db.client.$transaction((tx) => nextNumber(tx, 'order', new Date('2026-10-31T00:00:00Z'))),
      ),
    );
    expect(new Set(results).size).toBe(10);
    const limit = app.get(RateLimit);
    await limit.check('one', 1, 60000);
    await expect(limit.check('one', 1, 60000)).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    const cache = app.get(TaggedCache);
    let value = 0;
    const get = () => cache.remember('path', {}, 'en', ['test'], 60, async () => ++value);
    expect(await get()).toBe(1);
    expect(await get()).toBe(1);
    await cache.invalidate(['test']);
    expect(await get()).toBe(2);
    await expect(
      optimisticUpdate(
        async () => ({ count: 0 }),
        async () => ({ version: 2 }),
      ),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT', details: { version: 2 } });
  });
  test('A0-10 Swagger is accessible', async () => {
    await request(app.getHttpServer()).get('/api/docs/').expect(200);
    await api.get('/api/v1/site').expect(200);
  });
  test('A1-29 complete SiteConfig and localized country names match the live contract', async () => {
    const en = await api.get('/api/v1/site?lang=en').expect(200);
    expect(Object.keys(en.body.data).sort()).toEqual(
      [
        'name',
        'captcha',
        'logo',
        'favicon',
        'contact',
        'social',
        'icp',
        'seo',
        'defaultLocale',
        'locales',
        'currencies',
        'currentSeason',
        'features',
        'shop',
        'legal',
        'auth',
        'publicPageKeys',
        'registrationConsents',
        'membershipConsents',
        'guardianConsent',
        'wechatShare',
      ].sort(),
    );
    const pages = await db.client.page.findMany({
      select: { key: true, currentVersion: true, publishedAt: true },
    });
    const publicKeys = pages
      .filter((page) =>
        ['LEGAL_NOTICE', 'COMMUNITY_RULES', 'COMMUNITY_GOVERNANCE'].includes(page.key),
      )
      .filter(
        ({ currentVersion, publishedAt }) =>
          currentVersion > 0 && publishedAt && publishedAt.getTime() <= Date.now(),
      )
      .map(({ key }) => key)
      .sort();
    expect(en.body.data.publicPageKeys).toEqual(publicKeys);
    expect(en.body.data.name).toContain('International');
    expect(en.body.data.currencies.find((c: { code: string }) => c.code === 'CNY').name).toBe(
      'Chinese Yuan',
    );
    expect(en.body.data.registrationConsents.map((c: { key: string }) => c.key)).toEqual([
      'USER_AGREEMENT',
      'PRIVACY_POLICY',
    ]);
    expect(en.body.data.guardianConsent.key).toBe('GUARDIAN_NOTICE');
    expect(en.body.data.auth).not.toHaveProperty('deletionCoolingOffDays');
    const zh = await api.get('/api/v1/site?lang=zh-CN').expect(200);
    expect(zh.body.data.publicPageKeys).toEqual(publicKeys);
    expect(zh.body.data.name).toContain('国际');
    expect(zh.body.data.currencies.find((c: { code: string }) => c.code === 'CNY').name).toBe(
      '人民币',
    );
    expect(zh.body.data.registrationConsents[0].title).toBe('用户协议');
    for (const [lang, names] of [
      ['zh-CN', ['中国台湾', '中国香港', '中国澳门']],
      ['en', ['Taiwan, China', 'Hong Kong, China', 'Macao, China']],
      ['zh-TW', ['中國臺灣', '中國香港', '中國澳門']],
    ] as const) {
      const r = await api.get('/api/v1/countries?lang=' + lang).expect(200);
      expect(r.body.data).toHaveLength(249);
      for (const [i, code] of ['TW', 'HK', 'MO'].entries())
        expect(r.body.data.find((c: { code: string }) => c.code === code).name).toBe(names[i]);
    }
  });
  test('MinIO signed upload, public/private access, range and deletion', async () => {
    const storage = app.get(Providers).storage;
    for (const bucket of ['PUBLIC', 'PRIVATE'] as const) {
      const key = `document/p0-test/${randomUUID()}.txt`;
      try {
        const policy = await storage.createPostPolicy({
          bucket,
          objectKey: key,
          contentType: 'text/plain',
          maxBytes: 100,
          expiresInSec: 60,
        });
        const form = new FormData();
        for (const [name, value] of Object.entries(policy.fields)) form.append(name, value);
        form.append('file', new Blob(['P0-storage'], { type: 'text/plain' }), 'test.txt');
        expect((await fetch(policy.url, { method: 'POST', body: form })).ok).toBe(true);
        expect(await storage.headObject(bucket, key)).toEqual({
          size: 10,
          contentType: 'text/plain',
          etag: expect.any(String),
        });
        expect((await storage.readRange(bucket, key, 0, 1)).toString()).toBe('P0');
        const signed = await storage.signGetUrl(bucket, key, 60);
        expect(await (await fetch(signed)).text()).toBe('P0-storage');
        const anonymous = new URL(signed);
        anonymous.search = '';
        expect((await fetch(anonymous)).status).toBe(bucket === 'PUBLIC' ? 200 : 403);
      } finally {
        await storage.deleteObject(bucket, key);
      }
      expect(await storage.headObject(bucket, key)).toBeNull();
    }
  });
  test('BullMQ delivers email over SMTP and invokes authenticated revalidation', async () => {
    const jobs = app.get(Jobs);
    const { jobId } = await jobs.notify({
      key: 'p0.integration',
      channel: 'EMAIL',
      locale: 'en',
      to: 'p0@example.test',
      subject: 'P0 integration',
      text: 'Local acceptance only',
    });
    await until(
      async () =>
        (await db.client.notificationDelivery.findUniqueOrThrow({ where: { id: jobId } }))
          .status === 'SENT',
    );
    const delivery = await db.client.notificationDelivery.findUniqueOrThrow({
      where: { id: jobId },
    });
    expect(delivery.attempts).toBe(1);
    expect(delivery.providerMessageId).toBeTruthy();
    expect(delivery.toMasked).not.toBe('p0@example.test');
    for (const tag of [`p0-background-${runId}`, `p0-integration-${runId}`]) {
      const body = JSON.stringify({ tags: [tag] });
      await jobs.revalidate([tag, tag]);
      await until(async () => callbacks.some((entry) => entry.body === body));
      expect(callbacks.filter((entry) => entry.body === body)).toEqual([
        { authenticated: true, body },
      ]);
    }
  });
});
