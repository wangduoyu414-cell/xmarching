import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { generateKeyPairSync } from 'node:crypto';
import { ulid } from 'ulid';
import request from 'supertest';
import { createApp } from '../src/bootstrap';
import { Env } from '../src/config/env';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { OAuthPlatforms } from '../src/infra/oauth-platforms';
import { AccountDeletion } from '../src/domain/auth/account-deletion';
import { revokeAppleGrant } from '../src/domain/auth/oauth-identity';
import { sha256, token, encrypt, decrypt } from '../src/common/crypto';
import { seed } from '../prisma/seed';
import { contractRequest } from './support/openapi-contract';
import { Prisma } from '../src/generated/prisma/client';

describe('LIVE OAuth protocol fixtures through real database and HTTP boundaries', () => {
  let app: INestApplication,
    db: Db,
    env: Env,
    redis: RedisStore,
    api: ReturnType<typeof contractRequest>;
  let oldEnv: Record<string, string>, features: Prisma.JsonValue;
  const run = ulid(),
    ids: string[] = [],
    front = { Origin: 'https://web.example.test', 'X-Requested-With': 'xmarching-web' };
  const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }),
    ec = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }),
    jwt = new JwtService();
  const privateKey = rsa.privateKey.export({ type: 'pkcs8', format: 'pem' });
  const jwk = {
    ...rsa.publicKey.export({ format: 'jwk' }),
    kid: 'live-fixture',
    alg: 'RS256',
    use: 'sig',
  };
  let activeNonce = '',
    activeProvider = 'GOOGLE',
    subject = run,
    revokeStatus = 200;
  const post = (p: string) => api.post('/api/v1/' + p).set(front);
  const json = (data: unknown) =>
    new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
  async function user(suffix: string) {
    const id = ulid(),
      email = `${run.toLowerCase()}.${suffix}@example.test`;
    ids.push(id);
    await db.client.user.create({
      data: {
        id,
        nickname: 'Live fixture',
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
    return { id, email };
  }
  async function authorize(provider: 'GOOGLE' | 'APPLE', id = run) {
    activeProvider = provider;
    subject = id;
    const r = await api
      .get(`/api/v1/auth/oauth/${provider}/authorize-url`)
      .query({ env: 'PC', redirect: `/auth/${provider}` })
      .expect(200);
    const url = new URL(r.body.data.url);
    activeNonce = url.searchParams.get('nonce')!;
    const input = { state: r.body.data.state, code: 'fixture-code'.repeat(30) };
    const cookies = r.headers['set-cookie'] as unknown as string[];
    return {
      input,
      cookies,
      login: () => post(`auth/oauth/${provider}/login`).set('Cookie', cookies).send(input),
    };
  }
  async function bind(address: string, ticket: string) {
    await post('auth/codes')
      .send({
        channel: 'EMAIL',
        email: address,
        scene: 'BIND',
        bindTicket: ticket,
        captchaTicket: 'dev-pass',
      })
      .expect(200);
    return post('auth/oauth/bind')
      .send({ channel: 'EMAIL', email: address, bindTicket: ticket, code: '123456' })
      .expect(200);
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    redis = app.get(RedisStore);
    env = app.get(Env);
    await redis.client.flushdb();
    await seed(db.client);
    await app.init();
    api = contractRequest(app);
    oldEnv = { ...env.values };
    Object.assign(env.values, {
      OAUTH_MODE: 'LIVE',
      WEB_ORIGIN: front.Origin,
      OAUTH_APPLE_TEAM_ID: 'TEAM123456',
      OAUTH_APPLE_KEY_ID: 'KEY1234567',
      OAUTH_APPLE_PRIVATE_KEY: ec.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    });
    for (const p of ['GOOGLE', 'APPLE', 'WECHAT_MP'])
      Object.assign(env.values, {
        [`OAUTH_${p}_CLIENT_ID`]: p + '-app',
        [`OAUTH_${p}_CLIENT_SECRET`]: 'fixture-secret',
        [`OAUTH_${p}_REDIRECT_URI`]: front.Origin + '/auth/' + p,
      });
    features = (await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'features' } }))
      .value;
    await db.client.siteSetting.update({
      where: { key: 'features' },
      data: { value: { ...(features as object), googleLogin: true, appleLogin: true } },
    });
    const realFetch = globalThis.fetch;
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const u = new URL(String(url));
      if (
        u.hostname === 'www.googleapis.com' ||
        (u.hostname === 'appleid.apple.com' && u.pathname === '/auth/keys')
      )
        return json({ keys: [jwk] });
      if (u.hostname === 'appleid.apple.com' && u.pathname === '/auth/revoke')
        return new Response(null, { status: revokeStatus });
      if (
        u.hostname === 'oauth2.googleapis.com' ||
        (u.hostname === 'appleid.apple.com' && u.pathname === '/auth/token')
      )
        return json({
          refresh_token: 'secret-refresh-' + subject,
          id_token: jwt.sign(
            { nonce: activeNonce, email: 'not-auto-linked@example.test' },
            {
              privateKey,
              keyid: jwk.kid,
              algorithm: 'RS256',
              issuer:
                activeProvider === 'APPLE'
                  ? 'https://appleid.apple.com'
                  : 'https://accounts.google.com',
              audience: activeProvider + '-app',
              subject,
              expiresIn: 600,
            },
          ),
        });
      if (u.hostname === 'api.weixin.qq.com')
        return json(
          u.pathname.endsWith('/getticket')
            ? { errcode: 0, ticket: 'private-wechat-ticket', expires_in: 7200 }
            : { access_token: 'private-access', expires_in: 7200 },
        );
      return realFetch(url, init);
    });
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    if (env && oldEnv) {
      for (const k of Object.keys(env.values)) delete env.values[k];
      Object.assign(env.values, oldEnv);
    }
    if (db) {
      await db.client.siteSetting.update({
        where: { key: 'features' },
        data: { value: features as Prisma.InputJsonValue },
      });
      await db.client.accountDeletion.deleteMany({ where: { userId: { in: ids } } });
      await db.client.userIdentity.deleteMany({ where: { userId: { in: ids } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: ids } } });
      await db.client.notificationDelivery.deleteMany({ where: { userId: { in: ids } } });
      await db.client.user.deleteMany({ where: { id: { in: ids } } });
    }
    if (app) await app.close();
  });
  test('LIVE Google completes production-mode BIND code, verified contact binding and one-time login', async () => {
    const account = await user('google');
    // Exercise production request guards with fixture transports; this does not validate a live deployment.
    env.values.NODE_ENV = 'production';
    try {
      const g = await authorize('GOOGLE'),
        r = await g.login().expect(200);
      expect(r.body.data.needBind).toBe(true);
      const linked = await bind(account.email, r.body.data.bindTicket);
      expect(linked.body.data.user.id).toBe(account.id);
      expect(JSON.stringify(linked.body)).not.toContain('tokenCipher');
      await g.login().expect(400);
      const again = await authorize('GOOGLE');
      expect((await again.login().expect(200)).body.data.user.id).toBe(account.id);
      await request(app.getHttpServer())
        .get('/api/internal/mock-oauth/GOOGLE')
        .query({ state: token(), account: 'attacker' })
        .expect(403);
    } finally {
      env.values.NODE_ENV = oldEnv.NODE_ENV;
    }
  });
  test('pre-switch MOCK bind and registration tickets cannot enter LIVE, including code sending', async () => {
    const proof = {
      provider: 'GOOGLE',
      openId: 'mock:old',
      unionId: null,
      profile: { nickname: null, avatarUrl: null },
    };
    const ticket = token(),
      email = run.toLowerCase() + '.stale@example.test';
    await redis.client.set('oauth:bind:' + sha256(ticket), JSON.stringify(proof), 'EX', 60);
    await post('auth/codes')
      .send({
        channel: 'EMAIL',
        email,
        scene: 'BIND',
        bindTicket: ticket,
        captchaTicket: 'dev-pass',
      })
      .expect(400);
    await post('auth/oauth/bind')
      .send({ channel: 'EMAIL', email, code: '123456', bindTicket: ticket })
      .expect(400);
    const registerTicket = token();
    await redis.client.set(
      'register:' + sha256(registerTicket),
      JSON.stringify({ channel: 'EMAIL', value: email, oauth: proof }),
      'EX',
      60,
    );
    const pages = await db.client.page.findMany({
      where: { key: { in: ['USER_AGREEMENT', 'PRIVACY_POLICY'] } },
    });
    const r = await post('auth/register')
      .send({
        registerTicket,
        realName: 'Fixture',
        nickname: 'Fixture',
        email,
        phone: { countryCode: '+86', number: '13812345678' },
        birthDate: '1990-01-01',
        occupation: 'Musician',
        password: 'FixturePassword123!',
        consents: pages.map((p) => ({ key: p.key, version: p.currentVersion })),
      })
      .expect(400);
    expect(r.body.error.code).toBe('VERIFY_CODE_INVALID');
    expect(await db.client.userIdentity.count({ where: { openId: 'mock:old' } })).toBe(0);
  });
  test('Apple binding stores only encrypted refresh material; failed revocation keeps identity for retry', async () => {
    const account = await user('apple'),
      g = await authorize('APPLE', run + '-apple');
    const initial = await g.login().expect(200);
    expect(JSON.stringify(initial.body)).not.toMatch(/tokenCipher|secret-refresh/);
    const linked = await bind(account.email, initial.body.data.bindTicket);
    const cookies = linked.headers['set-cookie'] as unknown as string[];
    const row = await db.client.userIdentity.findFirstOrThrow({ where: { userId: account.id } });
    expect(row.tokenCipher).not.toContain('secret-refresh');
    revokeStatus = 503;
    await api.delete('/api/v1/me/identities/APPLE').set(front).set('Cookie', cookies).expect(503);
    expect(await db.client.userIdentity.count({ where: { id: row.id } })).toBe(1);
    revokeStatus = 200;
    await api.delete('/api/v1/me/identities/APPLE').set(front).set('Cookie', cookies).expect(204);
    expect(await db.client.userIdentity.count({ where: { id: row.id } })).toBe(0);
  });
  test('Apple signed revocations ignore old grants, revoke current sessions and do not replay onto a later binding', async () => {
    const account = await user('notify'),
      g = await authorize('APPLE', run + '-notify');
    const initial = await g.login().expect(200),
      linked = await bind(account.email, initial.body.data.bindTicket);
    const row = await db.client.userIdentity.findFirstOrThrow({ where: { userId: account.id } });
    const issued = app.get(OAuthPlatforms).appleIssuedAt(row.tokenCipher!);
    const callback = (id: string, time: number) =>
      jwt.sign(
        { jti: id, events: { type: 'consent-revoked', sub: row.openId, event_time: time } },
        {
          privateKey,
          keyid: jwk.kid,
          algorithm: 'RS256',
          issuer: 'https://appleid.apple.com',
          audience: 'APPLE-app',
        },
      );
    const notify = (payload: string) =>
      api.post('/api/internal/oauth/apple/notifications').send({ payload });
    await notify('bad').expect(401);
    await notify(callback(run + '-old', issued - 1)).expect(200);
    expect(await db.client.userIdentity.count({ where: { id: row.id } })).toBe(1);
    const event = callback(run + '-current', issued);
    // Deterministically re-encrypt after the transaction reads the identity but before deletion.
    const original = db.client.$transaction.bind(db.client);
    const spy = jest.spyOn(db.client, '$transaction').mockImplementation((async (
      fn: (tx: Prisma.TransactionClient) => Promise<unknown>,
      options: object,
    ) =>
      original(async (tx) => {
        const wrapped = new Proxy(tx, {
          get(target, key) {
            if (key !== 'userIdentity') return Reflect.get(target, key);
            return new Proxy(target.userIdentity, {
              get(model, op) {
                if (op !== 'findUnique') return Reflect.get(model, op);
                return async (args: Parameters<typeof model.findUnique>[0]) => {
                  const found = await model.findUnique(args);
                  if (found?.id === row.id && found.tokenCipher)
                    await db.client.userIdentity.update({
                      where: { id: row.id },
                      data: { tokenCipher: encrypt(decrypt(found.tokenCipher, env), env) },
                    });
                  return found;
                };
              },
            });
          },
        });
        return fn(wrapped);
      }, options)) as typeof db.client.$transaction);
    try {
      await notify(event).expect(200);
    } finally {
      spy.mockRestore();
    }
    expect(await db.client.userIdentity.count({ where: { id: row.id } })).toBe(0);
    await api
      .get('/api/v1/me')
      .set('Cookie', linked.headers['set-cookie'] as unknown as string[])
      .expect(401);
    await db.client.userIdentity.create({
      data: {
        ...row,
        profile: {},
        id: ulid(),
        tokenCipher: encrypt(
          JSON.stringify({
            clientId: 'APPLE-app',
            refreshToken: 'new-grant',
            issuedAt: issued + 1,
          }),
          env,
        ),
      },
    });
    await notify(event).expect(200);
    expect(await db.client.userIdentity.count({ where: { userId: account.id } })).toBe(1);
  });
  test('Apple revocation before binding or registration prevents old proof from creating a local identity', async () => {
    for (const stage of ['bind', 'register']) {
      const g = await authorize('APPLE', run + '-pending-' + stage),
        initial = await g.login().expect(200);
      const email = `${run.toLowerCase()}.pending-${stage}@example.test`,
        ticket = initial.body.data.bindTicket;
      let registerTicket = '';
      if (stage === 'register')
        registerTicket = (await bind(email, ticket)).body.data.registerTicket;
      const event = jwt.sign(
        {
          jti: run + '-pending-' + stage,
          events: {
            type: 'consent-revoked',
            sub: run + '-pending-' + stage,
            event_time: Math.floor(Date.now() / 1000),
          },
        },
        {
          privateKey,
          keyid: jwk.kid,
          algorithm: 'RS256',
          issuer: 'https://appleid.apple.com',
          audience: 'APPLE-app',
        },
      );
      await api
        .post('/api/internal/oauth/apple/notifications')
        .send({ payload: event })
        .expect(200);
      if (stage === 'bind') {
        const existing = await user('pending-bind');
        await post('auth/codes')
          .send({
            channel: 'EMAIL',
            email: existing.email,
            scene: 'BIND',
            bindTicket: ticket,
            captchaTicket: 'dev-pass',
          })
          .expect(200);
        await post('auth/oauth/bind')
          .send({ channel: 'EMAIL', email: existing.email, bindTicket: ticket, code: '123456' })
          .expect(401);
      } else {
        const pages = await db.client.page.findMany({
          where: { key: { in: ['USER_AGREEMENT', 'PRIVACY_POLICY'] } },
        });
        await post('auth/register')
          .send({
            registerTicket,
            realName: 'Fixture',
            nickname: 'Fixture',
            email,
            phone: { countryCode: '+86', number: '13887654321' },
            birthDate: '1990-01-01',
            occupation: 'Musician',
            password: 'FixturePassword123!',
            consents: pages.map((p) => ({ key: p.key, version: p.currentVersion })),
          })
          .expect(401);
        expect(await db.client.user.count({ where: { email } })).toBe(0);
      }
      expect(
        await db.client.userIdentity.count({ where: { openId: run + '-pending-' + stage } }),
      ).toBe(0);
    }
  });
  test('Apple notification waits for the account lock before the revocation watermark', async () => {
    const account = await user('lock-order'),
      openId = run + '-lock-order',
      time = Math.floor(Date.now() / 1000);
    await db.client.userIdentity.create({
      data: {
        id: ulid(),
        userId: account.id,
        provider: 'APPLE',
        openId,
        profile: {},
        tokenCipher: encrypt(
          JSON.stringify({
            clientId: 'APPLE-app',
            refreshToken: 'lock-order-token',
            issuedAt: time,
          }),
          env,
        ),
      },
    });
    const payload = jwt.sign(
      {
        jti: run + '-lock-order',
        events: { type: 'consent-revoked', sub: openId, event_time: time },
      },
      {
        privateKey,
        keyid: jwk.kid,
        algorithm: 'RS256',
        issuer: 'https://appleid.apple.com',
        audience: 'APPLE-app',
      },
    );
    let reached!: () => void;
    const waitingForUser = new Promise<void>((resolve) => {
      reached = resolve;
    });
    const original = db.client.$transaction.bind(db.client);
    const spy = jest.spyOn(db.client, '$transaction').mockImplementation((async (
      fn: (tx: Prisma.TransactionClient) => Promise<unknown>,
      options: object,
    ) =>
      original(
        async (tx) =>
          fn(
            new Proxy(tx, {
              get(target, key) {
                if (key !== '$queryRaw') return Reflect.get(target, key);
                return (...args: unknown[]) => {
                  if (
                    Array.isArray(args[0]) &&
                    args[0].join('').includes('FROM users') &&
                    args[1] === account.id
                  )
                    reached();
                  return target.$queryRaw(...(args as Parameters<typeof target.$queryRaw>));
                };
              },
            }),
          ),
        options,
      )) as typeof db.client.$transaction);
    let response: Promise<request.Response> | undefined;
    try {
      await original(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM users WHERE id=${account.id} FOR UPDATE`;
          response = api
            .post('/api/internal/oauth/apple/notifications')
            .send({ payload })
            .then((r) => r);
          await waitingForUser;
          await revokeAppleGrant(tx, openId, time);
        },
        { isolationLevel: 'ReadCommitted', timeout: 5000 },
      );
      expect((await response!).status).toBe(200);
    } finally {
      spy.mockRestore();
      if (response) await response;
    }
  });
  test('account finalization revokes Apple before dropping credentials; WeChat signatures reuse cached ticket', async () => {
    const account = await user('delete');
    await db.client.userIdentity.create({
      data: {
        id: ulid(),
        userId: account.id,
        provider: 'APPLE',
        openId: run + '-delete',
        profile: {},
        tokenCipher: encrypt(
          JSON.stringify({
            clientId: 'APPLE-app',
            refreshToken: 'delete-grant',
            issuedAt: Math.floor(Date.now() / 1000),
          }),
          env,
        ),
      },
    });
    await db.client.userIdentity.create({
      data: {
        id: ulid(),
        userId: account.id,
        provider: 'APPLE',
        openId: run + '-delete-second',
        profile: {},
        tokenCipher: encrypt(
          JSON.stringify({
            clientId: 'APPLE-app',
            refreshToken: 'delete-second-grant',
            issuedAt: Math.floor(Date.now() / 1000),
          }),
          env,
        ),
      },
    });
    await db.client.user.update({
      where: { id: account.id },
      data: { status: 'DELETION_PENDING' },
    });
    await db.client.accountDeletion.create({
      data: {
        id: ulid(),
        userId: account.id,
        status: 'PENDING',
        requestedAt: new Date(Date.now() - 1000),
        scheduledAt: new Date(Date.now() - 1000),
      },
    });
    revokeStatus = 503;
    await expect(app.get(AccountDeletion).completeDue()).rejects.toThrow('UPSTREAM_UNAVAILABLE');
    expect((await db.client.user.findUniqueOrThrow({ where: { id: account.id } })).status).toBe(
      'DELETION_PENDING',
    );
    expect(await db.client.userIdentity.count({ where: { userId: account.id } })).toBe(2);
    revokeStatus = 200;
    await app.get(AccountDeletion).completeDue();
    expect((await db.client.user.findUniqueOrThrow({ where: { id: account.id } })).status).toBe(
      'DELETED',
    );
    expect(await db.client.userIdentity.count({ where: { userId: account.id } })).toBe(0);
    const first = await api
      .get('/api/v1/wechat/jssdk-config')
      .query({ url: front.Origin + '/en/works/example#part' })
      .expect(200);
    const second = await api
      .get('/api/v1/wechat/jssdk-config')
      .query({ url: front.Origin + '/en/works/example' })
      .expect(200);
    expect(first.body.data.appId).toBe('WECHAT_MP-app');
    expect(first.body.data.nonceStr).not.toBe(second.body.data.nonceStr);
    expect(
      (globalThis.fetch as jest.Mock).mock.calls.filter(([u]) => String(u).includes('/getticket')),
    ).toHaveLength(1);
  });
});
