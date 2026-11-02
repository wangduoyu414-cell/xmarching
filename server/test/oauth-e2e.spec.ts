import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { randomInt } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Env } from '../src/config/env';
import { OAuth } from '../src/domain/auth/oauth';
import { UserAuth } from '../src/domain/auth/user-auth';
import { Prisma } from '../src/generated/prisma/client';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('P4 local OAuth binding and session boundaries', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    features: Prisma.JsonValue,
    userId: string;
  const run = ulid(),
    ids: string[] = [],
    front = { Origin: 'http://localhost:3001', 'X-Requested-With': 'xmarching-web' },
    email = run.toLowerCase() + '@example.test';
  const post = (path: string) => api.post('/api/v1/' + path).set(front);
  async function grant(provider = 'GOOGLE', account = run, redirect = '/en/auth/callback') {
    const r = await api
      .get(`/api/v1/auth/oauth/${provider}/authorize-url`)
      .query({ env: provider === 'WECHAT_MP' ? 'WECHAT' : 'PC', redirect })
      .expect(200);
    const url = new URL(r.body.data.url);
    const page = await request(app.getHttpServer())
      .get(url.pathname + url.search)
      .expect(200);
    expect(page.text).toContain('本地 MOCK');
    const simulated = await request(app.getHttpServer())
      .get(url.pathname + url.search)
      .query({ account })
      .expect(303);
    const back = new URL(simulated.headers.location);
    expect(back.origin).toBe('http://localhost:3001');
    return {
      provider,
      input: { state: back.searchParams.get('state'), code: back.searchParams.get('code') },
      cookie: r.headers['set-cookie'] as unknown as string[],
    };
  }
  async function login(g: Awaited<ReturnType<typeof grant>>) {
    return post(`auth/oauth/${g.provider}/login`).set('Cookie', g.cookie).send(g.input);
  }
  async function bind(ticket: string, address = email) {
    await post('auth/codes')
      .send({
        channel: 'EMAIL',
        email: address,
        scene: 'BIND',
        bindTicket: ticket,
        captchaTicket: 'dev-pass',
      })
      .expect(200);
    return post('auth/oauth/bind').send({
      channel: 'EMAIL',
      email: address,
      code: '123456',
      bindTicket: ticket,
    });
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    await app.init();
    api = contractRequest(app);
    features = (await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'features' } }))
      .value;
    await db.client.siteSetting.update({
      where: { key: 'features' },
      data: {
        value: { ...(features as object), googleLogin: true, wechatLogin: true, qqLogin: true },
      },
    });
    userId = ulid();
    ids.push(userId);
    await db.client.user.create({
      data: {
        id: userId,
        nickname: 'OAuth user',
        birthDate: new Date('1990-01-01'),
        email,
        verifiedEmailKey: email,
        emailVerifiedAt: new Date(),
        isMinor: false,
        locale: 'en',
        status: 'ACTIVE',
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
      },
    });
  });
  afterAll(async () => {
    if (db) {
      await db.client.siteSetting.update({
        where: { key: 'features' },
        data: { value: features as Prisma.InputJsonValue },
      });
      await db.client.userIdentity.deleteMany({ where: { userId: { in: ids } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: ids } } });
      await db.client.consent.deleteMany({ where: { userId: { in: ids } } });
      await db.client.user.deleteMany({ where: { id: { in: ids } } });
    }
    if (app) await app.close();
  });
  test('P4-O1 validates redirect, provider environment, browser-bound state and one-time code', async () => {
    await api
      .get('/api/v1/auth/oauth/GOOGLE/authorize-url')
      .query({ env: 'PC', redirect: 'https://evil.example/callback' })
      .expect(400);
    await api
      .get('/api/v1/auth/oauth/WECHAT_OPEN/authorize-url')
      .query({ env: 'MOBILE', redirect: '/' })
      .expect(403);
    await api
      .get('/api/v1/auth/oauth/APPLE/authorize-url')
      .query({ env: 'PC', redirect: '/' })
      .expect(403);
    const wrong = await grant();
    await post('auth/oauth/GOOGLE/login').send(wrong.input).expect(400);
    const g = await grant(),
      r = await login(g);
    expect(r.status).toBe(200);
    expect(r.body.data.needBind).toBe(true);
    const replay = await post('auth/oauth/GOOGLE/login')
      .set('Cookie', g.cookie)
      .send(g.input)
      .expect(400);
    expect(replay.body.error.code).toBe('VERIFY_CODE_INVALID');
    await post('auth/codes')
      .send({
        channel: 'EMAIL',
        email,
        scene: 'BIND',
        bindTicket: 'missing',
        captchaTicket: 'dev-pass',
      })
      .expect(400);
  });
  test('P4-O2 binds verified existing contact, returns session and allows unlink without account loss', async () => {
    const g = await grant(),
      initial = await login(g),
      bound = await bind(initial.body.data.bindTicket);
    expect(bound.status).toBe(200);
    expect(bound.body.data.user.id).toBe(userId);
    const logged = await login(await grant());
    expect(logged.body.data.user.id).toBe(userId);
    const cookie = logged.headers['set-cookie'] as unknown as string[];
    const rows = (await api.get('/api/v1/me/identities').set('Cookie', cookie).expect(200)).body
      .data;
    expect(rows.map((r: { provider: string }) => r.provider)).toEqual(['GOOGLE']);
    await api.delete('/api/v1/me/identities/GOOGLE').set(front).set('Cookie', cookie).expect(204);
    expect((await login(await grant())).body.data.needBind).toBe(true);
  });
  test('P4-O3 new contact proceeds through full registration and attaches identity atomically', async () => {
    const address = run.toLowerCase() + '.new@example.test',
      g = await grant('QQ', run + '_new'),
      initial = await login(g),
      result = await bind(initial.body.data.bindTicket, address);
    expect(result.body.data.needRegister).toBe(true);
    const consents = await db.client.page.findMany({
      where: { key: { in: ['USER_AGREEMENT', 'PRIVACY_POLICY'] } },
    });
    const registered = await post('auth/register')
      .send({
        registerTicket: result.body.data.registerTicket,
        realName: '演示用户',
        nickname: 'OAuth new user',
        email: address,
        phone: { countryCode: '+86', number: '137' + randomInt(10000000, 99999999) },
        birthDate: '1990-01-01',
        occupation: 'Musician',
        password: 'OAuthPassword123!',
        consents: consents.map((p) => ({ key: p.key, version: p.currentVersion })),
      })
      .expect(201);
    ids.push(registered.body.data.user.id);
    expect((await login(await grant('QQ', run + '_new'))).body.data.user.id).toBe(
      registered.body.data.user.id,
    );
  });
  test('P4-O4 WeChat union identity bridges channels and last login identity cannot be removed', async () => {
    // A distinct verified target avoids the expected 60-second verification send cooldown.
    const address = run.toLowerCase() + '.wx@example.test',
      wxId = ulid();
    ids.push(wxId);
    await db.client.user.create({
      data: {
        id: wxId,
        nickname: 'WeChat user',
        birthDate: new Date('1990-01-01'),
        email: address,
        verifiedEmailKey: address,
        emailVerifiedAt: new Date(),
        isMinor: false,
        locale: 'en',
        status: 'ACTIVE',
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
      },
    });
    const initial = await login(await grant('WECHAT_OPEN'));
    expect((await bind(initial.body.data.bindTicket, address)).body.data.user.id).toBe(wxId);
    const mp = await login(await grant('WECHAT_MP'));
    expect(mp.body.data.user.id).toBe(wxId);
    const cookie = mp.headers['set-cookie'] as unknown as string[];
    await db.client.user.update({
      where: { id: wxId },
      data: { verifiedEmailKey: null, emailVerifiedAt: null },
    });
    await api
      .delete('/api/v1/me/identities/WECHAT_OPEN')
      .set(front)
      .set('Cookie', cookie)
      .expect(204);
    await api
      .delete('/api/v1/me/identities/WECHAT_MP')
      .set(front)
      .set('Cookie', cookie)
      .expect(422);
    await db.client.user.update({ where: { id: wxId }, data: { status: 'DISABLED' } });
    expect((await login(await grant('WECHAT_MP'))).status).toBe(403);
  });
  test('P4-O5 competing bind proofs cannot attach one identity to two accounts', async () => {
    const tickets: string[] = [],
      addresses: string[] = [];
    for (let i = 0; i < 2; i++) {
      const id = ulid(),
        address = `${run.toLowerCase()}.race${i}@example.test`;
      ids.push(id);
      addresses.push(address);
      await db.client.user.create({
        data: {
          id,
          nickname: 'Race user',
          birthDate: new Date('1990-01-01'),
          email: address,
          verifiedEmailKey: address,
          emailVerifiedAt: new Date(),
          isMinor: false,
          locale: 'en',
          status: 'ACTIVE',
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      const result = await login(await grant('QQ', run + '_race'));
      tickets.push(result.body.data.bindTicket);
      await post('auth/codes')
        .send({
          channel: 'EMAIL',
          email: address,
          scene: 'BIND',
          bindTicket: tickets[i],
          captchaTicket: 'dev-pass',
        })
        .expect(200);
    }
    const results = await Promise.all(
      tickets.map((bindTicket, i) =>
        post('auth/oauth/bind').send({
          bindTicket,
          channel: 'EMAIL',
          email: addresses[i],
          code: '123456',
        }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 422]);
    expect(
      await db.client.userIdentity.count({
        where: { provider: 'QQ', openId: 'mock:' + run + '_race' },
      }),
    ).toBe(1);
  });
  test('P4-O6 contact reassignment during bind cannot issue a session for the former owner', async () => {
    const id = ulid(),
      address = run.toLowerCase() + '.moved@example.test';
    ids.push(id);
    await db.client.user.create({
      data: {
        id,
        nickname: 'Moved contact',
        birthDate: new Date('1990-01-01'),
        email: address,
        verifiedEmailKey: address,
        emailVerifiedAt: new Date(),
        isMinor: false,
        locale: 'en',
        status: 'ACTIVE',
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
      },
    });
    const initial = await login(await grant('QQ', run + '_moved'));
    const users = app.get(UserAuth),
      original = users.lockUser.bind(users);
    const spy = jest
      .spyOn(users, 'lockUser')
      .mockImplementation(async (tx, userId, active, sessionId) => {
        if (userId === id)
          await db.client.user.update({
            where: { id },
            data: { email: 'new.' + address, verifiedEmailKey: 'new.' + address },
          });
        return original(tx, userId, active, sessionId);
      });
    try {
      expect((await bind(initial.body.data.bindTicket, address)).status).toBe(400);
    } finally {
      spy.mockRestore();
    }
    expect(await db.client.userIdentity.count({ where: { userId: id } })).toBe(0);
    expect(await db.client.userSession.count({ where: { userId: id } })).toBe(0);
  });
  test('P4-O7 identity removed while login waits for account lock cannot be reattached', async () => {
    const identity = await db.client.userIdentity.findUniqueOrThrow({
      where: { provider_openId: { provider: 'QQ', openId: 'mock:' + run + '_new' } },
    });
    const g = await grant('QQ', run + '_new'),
      users = app.get(UserAuth),
      original = users.lockUser.bind(users);
    const sessions = await db.client.userSession.count({ where: { userId: identity.userId } });
    const spy = jest
      .spyOn(users, 'lockUser')
      .mockImplementation(async (tx, id, active, sessionId) => {
        if (id === identity.userId)
          await db.client.userIdentity.deleteMany({ where: { userId: id, provider: 'QQ' } });
        return original(tx, id, active, sessionId);
      });
    try {
      expect((await login(g)).status).toBe(401);
    } finally {
      spy.mockRestore();
    }
    expect(await db.client.userIdentity.count({ where: { userId: identity.userId } })).toBe(0);
    expect(await db.client.userSession.count({ where: { userId: identity.userId } })).toBe(
      sessions,
    );
  });
  test('P4-O8 share signing accepts only website URLs; production never admits MOCK', async () => {
    const r = await api
      .get('/api/v1/wechat/jssdk-config')
      .query({ url: 'http://localhost:3001/en/works/demo#part' })
      .expect(200);
    expect(r.body.data.appId).toBe('mock-wechat-app');
    expect(r.body.data.signature).toMatch(/^[a-f0-9]{40}$/);
    await api.get('/api/v1/wechat/jssdk-config').query({ url: 'https://evil.example' }).expect(400);
    const env = app.get(Env);
    const old = env.values.NODE_ENV;
    env.values.NODE_ENV = 'production';
    try {
      await expect(app.get(OAuth).jssdk('http://localhost:3001')).rejects.toThrow();
    } finally {
      env.values.NODE_ENV = old;
    }
  });
});
