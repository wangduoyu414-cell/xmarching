import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Providers } from '../src/infra/providers';
import { AccountDeletion } from '../src/domain/auth/account-deletion';
import { Verification } from '../src/domain/auth/verification';
import * as accountState from '../src/domain/auth/account-state';
import { UserAuth } from '../src/domain/auth/user-auth';
import { Notifications } from '../src/domain/notifications/notifications';
import { Jobs } from '../src/jobs/jobs';
import { Consents } from '../src/domain/auth/consents';
import { seed } from '../prisma/seed';
import { contractRequest } from './support/openapi-contract';
import { sha256 } from '../src/common/crypto';
import { renderTemplate } from '../src/domain/notifications/notifications';

describe('P1 accounts with real database, Redis, queue and OpenAPI responses', () => {
  let app: INestApplication, db: Db, redis: RedisStore, api: ReturnType<typeof contractRequest>;
  const run = randomUUID().replaceAll('-', '').slice(0, 10);
  const password = 'AccountPassword123';
  const headers = { Origin: 'http://localhost:3001', 'X-Requested-With': 'xmarching-web' };
  const phone = () => ({
    countryCode: '+86',
    number: '139' + String(randomInt(10000000, 99999999)),
  });
  const email = () => `${run}.${randomUUID().slice(0, 8)}@example.test`;
  const send = (
    target: { phone?: ReturnType<typeof phone>; email?: string; username?: string },
    scene = 'REGISTER',
    cookies?: string[],
  ) => {
    const r = api.post('/api/v1/auth/codes').set(headers);
    if (cookies) r.set('Cookie', cookies);
    return r.send({
      channel: target.phone ? 'SMS' : 'EMAIL',
      ...target,
      scene,
      captchaTicket: 'dev-pass',
    });
  };
  const body = (p = phone(), e = email()) => ({
    realName: '测试用户',
    nickname: 'Test User',
    phone: p,
    email: e,
    birthDate: '1990-01-01',
    occupation: 'Musician',
    password,
    consents: [
      { key: 'USER_AGREEMENT', version: 1 },
      { key: 'PRIVACY_POLICY', version: 1 },
    ],
  });
  const register = async (channel: 'SMS' | 'EMAIL' = 'EMAIL', input = body()) => {
    await send(channel === 'SMS' ? { phone: input.phone } : { email: input.email }).expect(200);
    const r = await api
      .post('/api/v1/auth/register')
      .set(headers)
      .send({ ...input, verify: { channel, code: '123456' } })
      .expect(201);
    return {
      id: r.body.data.user.id as string,
      cookies: r.headers['set-cookie'] as unknown as string[],
      input,
      user: r.body.data.user,
    };
  };
  const passwordLogin = (address: string, secret = password, captchaTicket?: string) =>
    api
      .post('/api/v1/auth/login')
      .set(headers)
      .send({
        method: 'PASSWORD',
        identifier: { type: 'EMAIL', email: address },
        password: secret,
        captchaTicket,
      });
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = 'auth_' + run;
    process.env.ADMIN_BOOTSTRAP_PASSWORD = 'BootstrapPassword123';
    process.env.DEV_FIXED_VERIFY_CODE = '123456';
    app = await createApp();
    db = app.get(Db);
    redis = app.get(RedisStore);
    await redis.client.flushdb();
    await seed(db.client);
    // Prior runs may publish test versions: restore only these fixture protocol versions in the isolated test database.
    for (const key of ['USER_AGREEMENT', 'PRIVACY_POLICY', 'GUARDIAN_NOTICE'])
      await db.client.page.update({
        where: { key },
        data: { currentVersion: 1, publishedAt: new Date() },
      });
    await app.init();
    api = contractRequest(app);
  });
  afterAll(async () => {
    await app?.close();
  });
  beforeEach(async () => {
    // Independent scenarios share a loopback IP; reset only rate-limit fixtures, never the verification codes or sessions.
    const keys = await redis.client.keys('code-limit:*');
    if (keys.length) await redis.client.del(...keys);
  });
  test('A1-1 captcha, malformed phone and unauthorized verification scenes', async () => {
    const p = phone();
    await api
      .post('/api/v1/auth/codes')
      .set(headers)
      .send({ channel: 'SMS', phone: p, scene: 'LOGIN' })
      .expect(400)
      .expect((r) => expect(r.body.error.code).toBe('CAPTCHA_FAILED'));
    await send({ phone: { countryCode: '+86', number: '1234' } }, 'LOGIN').expect(400);
    await send({ phone: p }, 'VERIFY_OLD').expect(401);
    await send({ phone: p }, 'LOGIN')
      .expect(200)
      .expect((r) => expect(r.body.data.cooldownSeconds).toBe(60));
    expect(
      await db.client.verificationLog.count({
        where: { blockReason: 'CAPTCHA_FAILED', scene: 'LOGIN' },
      }),
    ).toBeGreaterThan(0);
  });
  test('A1-2 limits are target-wide across scenes and return Retry-After', async () => {
    const p = phone();
    await send({ phone: p }, 'LOGIN').expect(200);
    await send({ phone: p }, 'REGISTER')
      .expect(429)
      .expect((r) => expect(Number(r.headers['retry-after'])).toBeGreaterThan(0));
    for (let n = 0; n < 4; n++) {
      await redis.client.del(
        'code-limit:SMS:target:' + sha256(p.countryCode + p.number) + ':interval',
      );
      await send({ phone: p }, 'LOGIN').expect(200);
    }
    await redis.client.del(
      'code-limit:SMS:target:' + sha256(p.countryCode + p.number) + ':interval',
    );
    await send({ phone: p }, 'LOGIN').expect(429);
  });
  test('SMS global cap alerts once and daily Retry-After ends at the business day boundary', async () => {
    const original = await db.client.siteSetting.findUniqueOrThrow({
      where: { key: 'sms.limits' },
    });
    const alerts = jest.spyOn(app.get(Notifications), 'adminAlert').mockResolvedValue(undefined);
    const existing = await redis.client.keys('sms-alert:*');
    if (existing.length) await redis.client.del(...existing);
    try {
      await db.client.siteSetting.update({
        where: { key: 'sms.limits' },
        data: { value: { ...(original.value as object), globalDaily: 3, alertRatio: 0.5 } },
      });
      for (let n = 0; n < 3; n++) await send({ phone: phone() }, 'LOGIN').expect(200);
      expect(alerts).toHaveBeenCalledTimes(1);
      await send({ phone: phone() }, 'LOGIN')
        .expect(429)
        .expect((r) => expect(Number(r.headers['retry-after'])).toBeLessThanOrEqual(86400));
    } finally {
      alerts.mockRestore();
      await db.client.siteSetting.update({
        where: { key: 'sms.limits' },
        data: { value: original.value! },
      });
    }
  });
  test('A1-3 five wrong attempts burn the code; concurrent consumption has one winner', async () => {
    const p = phone();
    await send({ phone: p }, 'LOGIN').expect(200);
    for (let n = 0; n < 5; n++)
      await api
        .post('/api/v1/auth/login')
        .set(headers)
        .send({ method: 'SMS_CODE', phone: p, code: '000000' })
        .expect(400);
    await api
      .post('/api/v1/auth/login')
      .set(headers)
      .send({ method: 'SMS_CODE', phone: p, code: '123456' })
      .expect(400);
    const e = email();
    await send({ email: e }, 'LOGIN').expect(200);
    const results = await Promise.all(
      Array.from({ length: 4 }, () =>
        api
          .post('/api/v1/auth/login')
          .set(headers)
          .send({ method: 'EMAIL_CODE', email: e, code: '123456' }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 400, 400, 400]);
  });
  test('A1-4/9 SMS login ticket, registration, /me, CSRF and refresh reuse', async () => {
    const input = body();
    await send({ phone: input.phone }, 'LOGIN').expect(200);
    const ticket = await api
      .post('/api/v1/auth/login')
      .set(headers)
      .send({ method: 'SMS_CODE', phone: input.phone, code: '123456' })
      .expect(200);
    expect(ticket.body.data.needRegister).toBe(true);
    const r = await api
      .post('/api/v1/auth/register')
      .set(headers)
      .send({ ...input, registerTicket: ticket.body.data.registerTicket })
      .expect(201);
    expect(r.body.data.user.phone.verified).toBe(true);
    expect(r.body.data.user.email.verified).toBe(false);
    expect(r.body.data.pendingConsents).toEqual([]);
    const cookies = r.headers['set-cookie'] as unknown as string[];
    await api.get('/api/v1/me').set('Cookie', cookies).expect(200);
    await api.patch('/api/v1/me').set('Cookie', cookies).send({ nickname: 'Changed' }).expect(403);
    await api
      .patch('/api/v1/me')
      .set(headers)
      .set('Cookie', cookies)
      .send({ nickname: 'Changed' })
      .expect(200);
    await passwordLogin(input.email).expect(401);
    await api
      .post('/api/v1/auth/register')
      .set(headers)
      .send({ ...input, registerTicket: ticket.body.data.registerTicket })
      .expect(400);
    const rotated = await api
      .post('/api/v1/auth/refresh')
      .set(headers)
      .set('Cookie', cookies)
      .expect(200);
    await api.post('/api/v1/auth/refresh').set(headers).set('Cookie', cookies).expect(401);
    await api.get('/api/v1/me').set('Cookie', rotated.headers['set-cookie']).expect(401);
  });
  test('A1-5 stale consent and A1-6 minor guardian/BLOCK rules', async () => {
    let input = body();
    await send({ email: input.email }).expect(200);
    await api
      .post('/api/v1/auth/register')
      .set(headers)
      .send({
        ...input,
        verify: { channel: 'EMAIL', code: '123456' },
        consents: [
          { key: 'USER_AGREEMENT', version: 2 },
          { key: 'PRIVACY_POLICY', version: 1 },
        ],
      })
      .expect(422)
      .expect((r) => expect(r.body.error.code).toBe('CONSENT_OUTDATED'));
    const today = new Date(),
      birthDate = `${today.getUTCFullYear() - 13}-01-01`;
    input = { ...body(), birthDate };
    await send({ email: input.email }).expect(200);
    await api
      .post('/api/v1/auth/register')
      .set(headers)
      .send({ ...input, verify: { channel: 'EMAIL', code: '123456' } })
      .expect(422)
      .expect((r) => expect(r.body.error.code).toBe('MINOR_CONSENT_REQUIRED'));
    const valid = {
      ...body(),
      birthDate,
      guardian: { name: '监护人', phone: phone(), consentVersion: 1 },
    };
    await api
      .post('/api/v1/auth/register')
      .set(headers)
      .send({ ...valid, verify: { channel: 'EMAIL', code: '123456' } })
      .expect(422)
      .expect((r) => expect(r.body.error.code).toBe('MINOR_CONSENT_REQUIRED'));
    await api
      .post('/api/v1/auth/register')
      .set(headers)
      .send({ ...valid, registerTicket: 'X'.repeat(48) })
      .expect(422)
      .expect((r) => expect(r.body.error.code).toBe('MINOR_CONSENT_REQUIRED'));
    const original = await db.client.siteSetting.findUniqueOrThrow({
      where: { key: 'auth.policy' },
    });
    try {
      await db.client.siteSetting.update({
        where: { key: 'auth.policy' },
        data: { value: { ...(original.value as object), minorPolicy: 'BLOCK' } },
      });
      input = { ...body(), birthDate };
      await send({ email: input.email }).expect(200);
      await api
        .post('/api/v1/auth/register')
        .set(headers)
        .send({ ...input, verify: { channel: 'EMAIL', code: '123456' } })
        .expect(422)
        .expect((r) => expect(r.body.error.code).toBe('MINOR_NOT_ALLOWED'));
    } finally {
      await db.client.siteSetting.update({
        where: { key: 'auth.policy' },
        data: { value: original.value! },
      });
    }
  });
  test('E1 an existing teen without a username cannot change age, while ordinary profile updates and adult corrections still work', async () => {
    const birthDate = `${new Date().getUTCFullYear() - 16}-01-01`;
    const legacy = await register('EMAIL', { ...body(), birthDate });
    expect(legacy.user).toMatchObject({ isMinor: false, policyMinor: true });
    expect(legacy.user.username).toBeUndefined();
    const patch = (cookies: string[], data: object) =>
      api.patch('/api/v1/me').set(headers).set('Cookie', cookies).send(data);
    await patch(legacy.cookies, { birthDate: '1990-01-01' })
      .expect(400)
      .expect((r) =>
        expect(r.body.error).toMatchObject({
          code: 'VALIDATION_FAILED',
          details: { field: 'birthDate' },
        }),
      );
    await patch(legacy.cookies, { birthDate, nickname: '新昵称' })
      .expect(200)
      .expect((r) =>
        expect(r.body.data).toMatchObject({ birthDate, nickname: '新昵称', policyMinor: true }),
      );
    const adult = await register();
    await patch(adult.cookies, { birthDate: '1991-01-01' })
      .expect(200)
      .expect((r) =>
        expect(r.body.data).toMatchObject({ birthDate: '1991-01-01', policyMinor: false }),
      );
  });
  test('E1 guardian SMS is bound to purpose and username, parent can register independently, recovery revokes child sessions only', async () => {
    const guardianPhone = phone(),
      username = 'Drum_' + run;
    const student = {
      username,
      nickname: '小鼓手',
      birthDate: `${new Date().getUTCFullYear() - 12}-01-01`,
      password,
      consents: body().consents,
      guardian: { phone: guardianPhone, consentVersion: 1 },
      verify: { channel: 'SMS', code: '123456' },
    };
    const create = (input: object) =>
      api.post('/api/v1/auth/register-student').set(headers).send(input);
    const target = { phone: guardianPhone, username };
    const clearIntervalLimit = () =>
      redis.client.del(
        'code-limit:SMS:target:' +
          sha256(guardianPhone.countryCode + guardianPhone.number) +
          ':interval',
      );
    await send({ phone: guardianPhone }, 'GUARDIAN_REGISTER').expect(400);
    await send(target, 'GUARDIAN_REGISTER').expect(200);
    await create({ ...student, username: 'sibling_' + run })
      .expect(400)
      .expect((r) => expect(r.body.error.code).toBe('VERIFY_CODE_INVALID'));
    await create({ ...student, guardian: undefined, phone: guardianPhone }).expect(422);
    await create({ ...student, verify: undefined, registerTicket: 'X'.repeat(48) }).expect(400);
    const registered = await create(student).expect(201),
      user = registered.body.data.user;
    expect(user).toMatchObject({
      username: username.toLowerCase(),
      isMinor: true,
      policyMinor: true,
      realName: '',
      phone: null,
      email: null,
    });
    expect(
      await db.client.consent.count({ where: { userId: user.id, docKey: 'GUARDIAN_NOTICE' } }),
    ).toBe(1);
    expect(
      await db.client.userPersona.count({
        where: { userId: user.id, persona: 'STUDENT', primary: true },
      }),
    ).toBe(1);
    expect(await db.client.user.findUnique({ where: { id: user.id } })).toMatchObject({
      guardianPhone: guardianPhone.countryCode + guardianPhone.number,
      guardianPhoneVerifiedAt: expect.any(Date),
      verifiedPhoneKey: null,
      verifiedEmailKey: null,
    });
    const cookies = registered.headers['set-cookie'];
    await api
      .patch('/api/v1/me')
      .set(headers)
      .set('Cookie', cookies)
      .send({ birthDate: '1990-01-01' })
      .expect(400);
    await api
      .patch('/api/v1/me')
      .set(headers)
      .set('Cookie', cookies)
      .send({ guardian: { phone: phone(), name: '其他家长', consentVersion: 1 } })
      .expect(400);
    await api
      .patch('/api/v1/me')
      .set(headers)
      .set('Cookie', cookies)
      .send({ realName: '学生姓名' })
      .expect(200);
    await clearIntervalLimit();
    const parent = await register('SMS', body(guardianPhone));
    const login = (secret: string) =>
      api
        .post('/api/v1/auth/login')
        .set(headers)
        .send({ method: 'PASSWORD', identifier: { type: 'USERNAME', username }, password: secret });
    const session = await login(password).expect(200);
    await clearIntervalLimit();
    await send(target, 'GUARDIAN_RESET').expect(200);
    const newPassword = 'NewStudent123';
    const reset = (name?: string) =>
      api.post('/api/v1/auth/password/reset').set(headers).send({
        channel: 'SMS',
        phone: guardianPhone,
        username: name,
        code: '123456',
        newPassword,
      });
    for (const name of [undefined, 'wrong_' + run]) await reset(name).expect(400);
    await reset(username.toLowerCase()).expect(204);
    await reset(username).expect(400);
    for (const cookie of [cookies, session.headers['set-cookie']])
      await api.get('/api/v1/me').set('Cookie', cookie).expect(401);
    await api.get('/api/v1/me').set('Cookie', parent.cookies).expect(200);
    await login(password).expect(401);
    const restored = await login(newPassword).expect(200);
    const restoredCookies = restored.headers['set-cookie'] as unknown as string[];
    await clearIntervalLimit();
    await api
      .post('/api/v1/auth/codes')
      .set(headers)
      .set('Cookie', restoredCookies)
      .send({ channel: 'SMS', scene: 'VERIFY_OLD', captchaTicket: 'dev-pass' })
      .expect(200);
    await api
      .post('/api/v1/me/verify-old')
      .set(headers)
      .set('Cookie', parent.cookies)
      .send({ channel: 'SMS', code: '123456' })
      .expect(400);
    const proof = await api
      .post('/api/v1/me/verify-old')
      .set(headers)
      .set('Cookie', restoredCookies)
      .send({ channel: 'SMS', code: '123456' })
      .expect(200);
    const personal = phone();
    await send({ phone: personal }, 'VERIFY_NEW', restoredCookies).expect(200);
    await api
      .put('/api/v1/me/phone')
      .set(headers)
      .set('Cookie', restoredCookies)
      .send({ phone: personal, ticket: proof.body.data.ticket, code: '123456' })
      .expect(200)
      .expect((r) =>
        expect(r.body.data.phone).toMatchObject({ number: personal.number, verified: true }),
      );
  });
  test('E1 a teen can verify one personal contact, duplicate username and failed invite are atomic', async () => {
    const username = 'teen_' + run,
      owner = email();
    const create = (input: object) =>
      api.post('/api/v1/auth/register-student').set(headers).send(input);
    const profile = {
      username,
      nickname: '学生',
      password,
      consents: body().consents,
      email: owner,
      birthDate: `${new Date().getUTCFullYear() - 16}-01-01`,
      verify: { channel: 'EMAIL', code: '123456' },
    };
    await send({ email: owner }).expect(200);
    await create({ ...profile, username: '13612345678' }).expect(400);
    await create({ ...profile, birthDate: '1990-01-01' }).expect(400);
    const result = await create(profile).expect(201);
    expect(result.body.data.user).toMatchObject({
      policyMinor: true,
      isMinor: false,
      phone: null,
      email: { address: owner, verified: true },
    });
    const duplicate = email();
    await send({ email: duplicate }).expect(200);
    await create({ ...profile, username: username.toUpperCase(), email: duplicate })
      .expect(409)
      .expect((r) => expect(r.body.error.code).toBe('USERNAME_TAKEN'));
    const other = 'other_' + run,
      contact = email();
    await send({ email: contact }).expect(200);
    const flag = await db.client.featureFlag.findUniqueOrThrow({ where: { key: 'schools' } });
    await create({
      ...profile,
      username: other,
      email: contact,
      inviteCode: 'invalid-' + run,
    }).expect(flag.enabled ? 404 : 403);
    expect(await db.client.user.findUnique({ where: { username: other } })).toBeNull();
  });
  test.each([false, true])(
    'E1 teacher invite enrollment is atomic with autoConfirm=%s',
    async (autoConfirm) => {
      const teacher = await register(),
        teamId = ulid(),
        code = ulid(),
        inviteId = ulid(),
        studentPhone = phone();
      await db.client.team.create({
        data: {
          id: teamId,
          slug: 'student-' + teamId,
          name: { 'zh-CN': '报名测试乐团' },
          country: 'CN',
          city: {},
          type: 'SCHOOL',
          socials: [],
          status: 'DRAFT',
        },
      });
      await db.client.scopeRole.create({
        data: {
          id: ulid(),
          userId: teacher.id,
          scopeType: 'TEAM',
          role: 'TEAM_ADMIN',
          scopeId: teamId,
          status: 'ACTIVE',
          assignedBy: teacher.id,
        },
      });
      await db.client.teamInvite.create({
        data: {
          id: inviteId,
          teamId,
          code,
          createdBy: teacher.id,
          creatorType: 'user',
          maxUses: 1,
          autoConfirm,
          expiresAt: new Date(Date.now() + 60000),
        },
      });
      const flags = await db.client.featureFlag.findMany({
        where: { key: { in: ['schools', 'operations'] } },
      });
      const key = 'team.inviteAutoConfirm';
      const previous = await db.client.automationRule.findUnique({ where: { key } });
      try {
        await db.client.featureFlag.updateMany({
          where: { key: { in: ['schools', 'operations'] } },
          data: { enabled: true },
        });
        await db.client.automationRule.upsert({
          where: { key },
          update: { enabled: true },
          create: {
            id: ulid(),
            key,
            enabled: true,
            params: [{ key: 'policyKey', value: key }],
            updatedBy: teacher.id,
          },
        });
        const username = (autoConfirm ? 'drummer_' : 'flute_') + run;
        if (autoConfirm)
          await send({ phone: studentPhone, username }, 'GUARDIAN_REGISTER').expect(200);
        else await send({ phone: studentPhone }).expect(200);
        const student = {
          username,
          nickname: '小号手',
          password,
          consents: body().consents,
          ...(autoConfirm
            ? { guardian: { phone: studentPhone, consentVersion: 1 } }
            : { phone: studentPhone }),
          birthDate: `${new Date().getUTCFullYear() - (autoConfirm ? 13 : 16)}-01-01`,
          verify: { channel: 'SMS', code: '123456' },
          inviteCode: code,
        };
        const result = await api
          .post('/api/v1/auth/register-student')
          .set(headers)
          .send(student)
          .expect(201);
        expect(result.body.data).toMatchObject({
          teamId,
          joinStatus: autoConfirm ? 'CONFIRMED' : 'PENDING',
          user: { phone: autoConfirm ? null : { verified: true }, email: null },
        });
        const userId = result.body.data.user.id,
          member = await db.client.teamMember.findFirstOrThrow({ where: { teamId, userId } });
        expect(member.status).toBe(autoConfirm ? 'CONFIRMED' : 'PENDING');
        expect(
          await db.client.teamInviteUse.count({ where: { inviteId, userId, memberId: member.id } }),
        ).toBe(1);
        expect(
          await db.client.teamInvite.findUniqueOrThrow({ where: { id: inviteId } }),
        ).toMatchObject({ usedCount: 1 });
      } finally {
        for (const flag of flags)
          await db.client.featureFlag.update({
            where: { key: flag.key },
            data: { enabled: flag.enabled },
          });
        if (previous)
          await db.client.automationRule.update({
            where: { key },
            data: { enabled: previous.enabled },
          });
        else await db.client.automationRule.deleteMany({ where: { key } });
      }
    },
  );
  test('A1-7 claiming a contact clears unverified copies and queues notification', async () => {
    const shared = phone();
    const first = await register('EMAIL', body(shared));
    const second = await register('SMS', body(shared));
    expect((await db.client.user.findUniqueOrThrow({ where: { id: first.id } })).phone).toBeNull();
    expect(
      await db.client.notificationDelivery.count({
        where: { userId: first.id, key: 'CONTACT_REMOVED' },
      }),
    ).toBe(1);
    await api
      .get('/api/v1/me')
      .set('Cookie', second.cookies)
      .expect(200)
      .expect((r) => expect(r.body.data.phone.verified).toBe(true));
    // A claimed contact cannot also be assigned as an unverified field during registration.
    const input = body(shared);
    await send({ email: input.email }).expect(200);
    await api
      .post('/api/v1/auth/register')
      .set(headers)
      .send({ ...input, verify: { channel: 'EMAIL', code: '123456' } })
      .expect(409);
  });
  test('different accented email addresses never share identities or clear one another', async () => {
    const normal = `jose.${run}@example.test`,
      accented = `jósé.${run}@example.test`;
    const victim = await register('EMAIL', body(phone(), normal));
    await send({ email: accented }, 'LOGIN').expect(200);
    const attempt = await api
      .post('/api/v1/auth/login')
      .set(headers)
      .send({ method: 'EMAIL_CODE', email: accented, code: '123456' })
      .expect(200);
    expect(attempt.body.data.needRegister).toBe(true);
    expect(attempt.headers['set-cookie']).toBeUndefined();
    await passwordLogin(accented).expect(401);
    await passwordLogin(normal.toUpperCase())
      .expect(200)
      .expect((r) => expect(r.body.data.user.id).toBe(victim.id));
    const unverified = `resume.${run}@example.test`,
      other = `résumé.${run}@example.test`;
    const owner = await register('SMS', body(phone(), unverified));
    await register('EMAIL', body(phone(), other));
    expect((await db.client.user.findUniqueOrThrow({ where: { id: owner.id } })).email).toBe(
      unverified,
    );
  });
  test('A1-8 password failure thresholds and account disabling', async () => {
    const account = await register();
    for (let n = 0; n < 5; n++)
      await passwordLogin(account.input.email, 'WrongPassword123').expect(401);
    await passwordLogin(account.input.email)
      .expect(400)
      .expect((r) => expect(r.body.error.code).toBe('CAPTCHA_REQUIRED'));
    for (let n = 0; n < 4; n++)
      await passwordLogin(account.input.email, 'WrongPassword123', 'dev-pass').expect(401);
    await passwordLogin(account.input.email, 'WrongPassword123', 'dev-pass').expect(429);
    await passwordLogin(account.input.email, password, 'dev-pass').expect(429);
    const other = await register();
    await db.client.user.update({ where: { id: other.id }, data: { status: 'DISABLED' } });
    await passwordLogin(other.input.email).expect(403);
    await api.get('/api/v1/me').set('Cookie', other.cookies).expect(403);
  });
  test('A1-10 old contact proof, new code, global session revocation and original notification', async () => {
    const account = await register(),
      fresh = phone();
    await send({ phone: fresh }, 'VERIFY_NEW', account.cookies).expect(200);
    await api
      .put('/api/v1/me/phone')
      .set(headers)
      .set('Cookie', account.cookies)
      .send({ phone: fresh, code: '123456' })
      .expect(400);
    await redis.client.del('code-limit:EMAIL:target:' + sha256(account.input.email) + ':interval');
    await send({ email: account.input.email }, 'VERIFY_OLD', account.cookies).expect(200);
    const proof = await api
      .post('/api/v1/me/verify-old')
      .set(headers)
      .set('Cookie', account.cookies)
      .send({ channel: 'EMAIL', code: '123456' })
      .expect(200);
    await api
      .put('/api/v1/me/phone')
      .set(headers)
      .set('Cookie', account.cookies)
      .send({ ticket: proof.body.data.ticket, phone: fresh, code: '123456' })
      .expect(200)
      .expect((r) => expect(r.body.data.phone.number).toBe(fresh.number));
    await api.get('/api/v1/me').set('Cookie', account.cookies).expect(401);
    expect(
      await db.client.userSession.count({ where: { userId: account.id, revokedAt: null } }),
    ).toBe(0);
    expect(
      await db.client.notificationDelivery.count({
        where: { userId: account.id, key: 'CONTACT_CHANGED' },
      }),
    ).toBe(1);
  });
  test('A1-11 unregistered reset is opaque; real reset invalidates all sessions', async () => {
    const missing = email();
    await send({ email: missing }, 'RESET_PASSWORD').expect(200);
    expect(await redis.client.get(`vcode:EMAIL:RESET_PASSWORD:${missing}`)).toBeNull();
    expect(
      await db.client.verificationLog.count({
        where: { scene: 'RESET_PASSWORD', blockReason: 'NOT_REGISTERED' },
      }),
    ).toBeGreaterThan(0);
    const a = await register();
    const extra = await passwordLogin(a.input.email).expect(200);
    await redis.client.del('code-limit:EMAIL:target:' + sha256(a.input.email) + ':interval');
    await send({ email: a.input.email }, 'RESET_PASSWORD').expect(200);
    await api
      .post('/api/v1/auth/password/reset')
      .set(headers)
      .send({
        channel: 'EMAIL',
        email: a.input.email,
        code: '123456',
        newPassword: 'ResetPassword456',
      })
      .expect(204);
    for (const cookie of [a.cookies, extra.headers['set-cookie']])
      await api
        .get('/api/v1/me')
        .set('Cookie', Array.isArray(cookie) ? cookie : [cookie])
        .expect(401);
    await passwordLogin(a.input.email, 'ResetPassword456').expect(200);
  });
  test('change password retains this session only; own unverified contact verification', async () => {
    const a = await register();
    const extra = await passwordLogin(a.input.email).expect(200);
    await api
      .put('/api/v1/me/password')
      .set(headers)
      .set('Cookie', a.cookies)
      .send({ oldPassword: password, newPassword: 'ChangedPassword789' })
      .expect(204);
    await api.get('/api/v1/me').set('Cookie', a.cookies).expect(200);
    await api.get('/api/v1/me').set('Cookie', extra.headers['set-cookie']).expect(401);
    await send({ phone: a.input.phone }, 'VERIFY_CONTACT', a.cookies).expect(200);
    await api
      .post('/api/v1/me/contacts/verify')
      .set(headers)
      .set('Cookie', a.cookies)
      .send({ channel: 'SMS', code: '123456' })
      .expect(200)
      .expect((r) => expect(r.body.data.phone.verified).toBe(true));
    await api
      .patch('/api/v1/me')
      .set(headers)
      .set('Cookie', a.cookies)
      .send({ birthDate: '2026-02-30' })
      .expect(400);
    await api
      .patch('/api/v1/me')
      .set(headers)
      .set('Cookie', a.cookies)
      .send({ nickname: null })
      .expect(400);
  });
  test('A1-12 pending allowlist, cancellation and due anonymization', async () => {
    const oldFlag = await db.client.featureFlag.findUnique({ where: { key: 'analytics' } });
    await db.client.featureFlag.upsert({
      where: { key: 'analytics' },
      create: { key: 'analytics', enabled: true },
      update: { enabled: true },
    });
    const a = await register().finally(async () => {
      if (oldFlag)
        await db.client.featureFlag.update({ where: { key: 'analytics' }, data: oldFlag });
      else await db.client.featureFlag.deleteMany({ where: { key: 'analytics' } });
    });
    expect(
      await db.client.activityEvent.count({
        where: { userId: a.id, type: 'signup', origin: 'SERVER' },
      }),
    ).toBe(1);
    await redis.client.del('code-limit:EMAIL:target:' + sha256(a.input.email) + ':interval');
    await send({ email: a.input.email }, 'DELETE_ACCOUNT', a.cookies).expect(200);
    await api
      .post('/api/v1/me/deletion')
      .set(headers)
      .set('Cookie', a.cookies)
      .send({ channel: 'EMAIL', code: '123456', reason: 'Testing' })
      .expect(200);
    await api.get('/api/v1/me').set('Cookie', a.cookies).expect(401);
    const login = await passwordLogin(a.input.email).expect(200),
      cookies = login.headers['set-cookie'];
    await api
      .get('/api/v1/me/deletion')
      .set('Cookie', cookies)
      .expect(200)
      .expect((r) => expect(r.body.data.status).toBe('PENDING'));
    await api
      .patch('/api/v1/me')
      .set(headers)
      .set('Cookie', cookies)
      .send({ nickname: 'Forbidden' })
      .expect(403);
    await api.post('/api/v1/me/deletion/cancel').set(headers).set('Cookie', cookies).expect(204);
    const current = await db.client.user.findUniqueOrThrow({ where: { id: a.id } });
    expect(current.status).toBe('ACTIVE');
    // Expiry fixture represents time passing; the production job performs the actual transaction.
    await db.client.accountDeletion.create({
      data: {
        id: ulid(),
        userId: a.id,
        status: 'PENDING',
        requestedAt: new Date(Date.now() - 8 * 86400000),
        scheduledAt: new Date(Date.now() - 1),
      },
    });
    await db.client.user.update({ where: { id: a.id }, data: { status: 'DELETION_PENDING' } });
    const level = await db.client.membershipLevel.create({
      data: {
        id: ulid(),
        code: 'AUTH_' + run,
        name: { en: 'Test level' },
        description: {},
        requiresReview: true,
        enabled: true,
      },
    });
    const member = await db.client.membership.create({
      data: {
        id: ulid(),
        userId: a.id,
        levelId: level.id,
        type: 'INDIVIDUAL',
        role: 'ENTHUSIAST',
        realName: 'Test Name',
        idType: 'PASSPORT',
        idNumberCipher: 'encrypted-fixture',
        idNumberKeyVersion: 1,
        idNumberHash: sha256(a.id),
        idNumberMasked: 'T***1',
        phoneCountryCode: a.input.phone.countryCode,
        phone: a.input.phone.number,
        email: a.input.email,
        country: 'CN',
        region: 'Shanghai',
        occupation: 'Musician',
        status: 'APPROVED',
        activeKey: a.id,
        activeIdHash: sha256(a.id),
        consentVersions: {},
        submittedAt: new Date(),
      },
    });
    await app.get(AccountDeletion).completeDue();
    expect(
      await db.client.membership.findUniqueOrThrow({ where: { id: member.id } }),
    ).toMatchObject({
      status: 'REVOKED',
      revokeReason: 'ACCOUNT_DELETED',
      realName: null,
      idNumberCipher: null,
      idNumberHash: null,
      idNumberMasked: null,
      phone: null,
      email: null,
      activeKey: null,
      activeIdHash: null,
    });
    expect(await db.client.activityEvent.count({ where: { userId: a.id } })).toBe(0);
    const deleted = await db.client.user.findUniqueOrThrow({ where: { id: a.id } });
    expect(deleted).toMatchObject({
      status: 'DELETED',
      email: null,
      phone: null,
      passwordHash: null,
      realName: null,
      birthDate: null,
      verifiedEmailKey: null,
      guardianName: null,
    });
    expect(await db.client.userSession.count({ where: { userId: a.id } })).toBe(0);
    expect(await db.client.consent.count({ where: { userId: a.id } })).toBe(2);
    await api.get('/api/v1/me').set('Cookie', cookies).expect(401);
  });
  test('A1-13 reconsent appears in login and /me; only current version accepted', async () => {
    const a = await register(),
      key = 'PRIVACY_POLICY';
    const original = await db.client.page.findUniqueOrThrow({ where: { key } });
    const version = 100 + randomInt(1000000);
    try {
      await db.client.pageVersion.create({
        data: {
          id: ulid(),
          pageKey: key,
          versionNo: version,
          title: { 'zh-CN': '新版隐私政策', en: 'Updated privacy policy' },
          content: { 'zh-CN': 'test', en: 'test' },
          requireReconsent: true,
          publishedAt: new Date(),
          publishedBy: ulid(),
        },
      });
      await db.client.page.update({
        where: { key },
        data: { currentVersion: version, publishedAt: new Date() },
      });
      await api
        .get('/api/v1/me/consents/pending?lang=en')
        .set('Cookie', a.cookies)
        .expect(200)
        .expect((r) =>
          expect(r.body.data).toEqual([{ key, version, title: 'Updated privacy policy' }]),
        );
      await api
        .post('/api/v1/me/consents')
        .set(headers)
        .set('Cookie', a.cookies)
        .send({ items: [{ key, version: 1 }] })
        .expect(422);
      const pending = await app.get(Consents).pending(a.id, 'en');
      expect(pending).toHaveLength(1);
      await api
        .post('/api/v1/me/consents')
        .set(headers)
        .set('Cookie', a.cookies)
        .send({ items: [{ key, version }] })
        .expect(204);
      await api
        .get('/api/v1/me')
        .set('Cookie', a.cookies)
        .expect(200)
        .expect((r) => expect(r.body.data.pendingConsents).toEqual([]));
    } finally {
      await db.client.page.update({
        where: { key },
        data: { currentVersion: original.currentVersion, publishedAt: original.publishedAt },
      });
    }
  });
  test('writes that passed the guard cannot cross account deletion or credential revocation', async () => {
    const a = await register();
    for (const path of ['/api/v1/me', '/api/v1/me/consents']) {
      let reached!: () => void, release!: () => void;
      const started = new Promise<void>((r) => {
          reached = r;
        }),
        gate = new Promise<void>((r) => {
          release = r;
        });
      const original = accountState.lockAccount;
      const intercepted = jest
        .spyOn(accountState, 'lockAccount')
        .mockImplementationOnce(async (...args) => {
          reached();
          await gate;
          return original(...args);
        });
      const attempt = (
        path === '/api/v1/me'
          ? api
              .patch(path)
              .set(headers)
              .set('Cookie', a.cookies)
              .send({ nickname: 'Must not change' })
          : api
              .post(path)
              .set(headers)
              .set('Cookie', a.cookies)
              .send({ items: [{ key: 'PRIVACY_POLICY', version: 1 }] })
      ).then((r) => r);
      await started;
      await db.client.user.update({ where: { id: a.id }, data: { status: 'DELETION_PENDING' } });
      release();
      try {
        expect((await attempt).status).toBe(403);
        expect((await db.client.user.findUniqueOrThrow({ where: { id: a.id } })).nickname).toBe(
          a.input.nickname,
        );
      } finally {
        intercepted.mockRestore();
        await db.client.user.update({ where: { id: a.id }, data: { status: 'ACTIVE' } });
      }
    }
  });
  test('changing verification state cannot reuse a proof for the wrong old contact', async () => {
    const a = await register(),
      fresh = phone();
    await redis.client.del('code-limit:EMAIL:target:' + sha256(a.input.email) + ':interval');
    await send({ email: a.input.email }, 'VERIFY_OLD', a.cookies).expect(200);
    const proof = await api
      .post('/api/v1/me/verify-old')
      .set(headers)
      .set('Cookie', a.cookies)
      .send({ channel: 'EMAIL', code: '123456' })
      .expect(200);
    await send({ phone: fresh }, 'VERIFY_NEW', a.cookies).expect(200);
    const codes = app.get(Verification),
      consume = codes.consume.bind(codes);
    let reached!: () => void, release!: () => void;
    const started = new Promise<void>((r) => {
        reached = r;
      }),
      gate = new Promise<void>((r) => {
        release = r;
      });
    const intercepted = jest.spyOn(codes, 'consume').mockImplementationOnce(async (...args) => {
      await consume(...args);
      reached();
      await gate;
    });
    const attempt = api
      .put('/api/v1/me/phone')
      .set(headers)
      .set('Cookie', a.cookies)
      .send({ ticket: proof.body.data.ticket, phone: fresh, code: '123456' })
      .then((r) => r);
    await started;
    await db.client.user.update({
      where: { id: a.id },
      data: {
        verifiedPhoneKey: a.input.phone.countryCode + a.input.phone.number,
        phoneVerifiedAt: new Date(),
      },
    });
    release();
    try {
      expect((await attempt).status).toBe(400);
      expect((await db.client.user.findUniqueOrThrow({ where: { id: a.id } })).phone).toBe(
        a.input.phone.number,
      );
    } finally {
      intercepted.mockRestore();
    }
  });
  test('a contact transaction observes status and proof changes made after its initial reads', async () => {
    for (const stateChange of ['DELETION_PENDING', 'VERIFIED_PHONE']) {
      const a = await register(),
        fresh = phone();
      await redis.client.del('code-limit:EMAIL:target:' + sha256(a.input.email) + ':interval');
      await send({ email: a.input.email }, 'VERIFY_OLD', a.cookies).expect(200);
      const proof = await api
        .post('/api/v1/me/verify-old')
        .set(headers)
        .set('Cookie', a.cookies)
        .send({ channel: 'EMAIL', code: '123456' })
        .expect(200);
      await send({ phone: fresh }, 'VERIFY_NEW', a.cookies).expect(200);
      let reached!: () => void, release!: () => void;
      const started = new Promise<void>((r) => {
          reached = r;
        }),
        gate = new Promise<void>((r) => {
          release = r;
        });
      const auth = app.get(UserAuth);
      const original = auth.contactLocks.bind(auth);
      const intercepted = jest
        .spyOn(auth, 'contactLocks')
        .mockImplementationOnce(async (...args) => {
          reached();
          await gate;
          return original(...args);
        });
      const attempt = api
        .put('/api/v1/me/phone')
        .set(headers)
        .set('Cookie', a.cookies)
        .send({ ticket: proof.body.data.ticket, phone: fresh, code: '123456' })
        .then((r) => r);
      await started;
      await db.client.user.update({
        where: { id: a.id },
        data:
          stateChange === 'DELETION_PENDING'
            ? { status: 'DELETION_PENDING' }
            : {
                verifiedPhoneKey: a.input.phone.countryCode + a.input.phone.number,
                phoneVerifiedAt: new Date(),
              },
      });
      release();
      try {
        expect((await attempt).status).toBe(stateChange === 'DELETION_PENDING' ? 403 : 400);
        expect((await db.client.user.findUniqueOrThrow({ where: { id: a.id } })).phone).toBe(
          a.input.phone.number,
        );
      } finally {
        intercepted.mockRestore();
      }
    }
  });
  test('real concurrent refresh and password change leave only the changing session alive', async () => {
    const a = await register(),
      second = await passwordLogin(a.input.email).expect(200);
    const [refresh, change] = await Promise.all([
      api.post('/api/v1/auth/refresh').set(headers).set('Cookie', a.cookies),
      api
        .put('/api/v1/me/password')
        .set(headers)
        .set('Cookie', second.headers['set-cookie'])
        .send({ oldPassword: password, newPassword: 'ConcurrentPassword456' }),
    ]);
    expect(change.status).toBe(204);
    expect([200, 401]).toContain(refresh.status);
    expect(await db.client.userSession.count({ where: { userId: a.id, revokedAt: null } })).toBe(1);
    await api.get('/api/v1/me').set('Cookie', second.headers['set-cookie']).expect(200);
    if (refresh.status === 200)
      await api.get('/api/v1/me').set('Cookie', refresh.headers['set-cookie']).expect(401);
  });
  test('anonymization and encrypted completion notification commit or roll back together', async () => {
    const a = await register();
    await db.client.user.update({ where: { id: a.id }, data: { status: 'DELETION_PENDING' } });
    await db.client.accountDeletion.create({
      data: {
        id: ulid(),
        userId: a.id,
        status: 'PENDING',
        requestedAt: new Date(Date.now() - 86400000),
        scheduledAt: new Date(Date.now() - 1),
      },
    });
    const jobs = app.get(Jobs),
      failure = jest
        .spyOn(jobs, 'prepare')
        .mockRejectedValueOnce(new Error('Simulated outbox failure'));
    try {
      await expect(app.get(AccountDeletion).completeDue()).rejects.toThrow(
        'Simulated outbox failure',
      );
    } finally {
      failure.mockRestore();
    }
    expect((await db.client.user.findUniqueOrThrow({ where: { id: a.id } })).verifiedEmailKey).toBe(
      a.input.email,
    );
    await app.get(AccountDeletion).completeDue();
    expect((await db.client.user.findUniqueOrThrow({ where: { id: a.id } })).status).toBe(
      'DELETED',
    );
    const deliveries = await db.client.notificationDelivery.findMany({
      where: { userId: a.id, key: 'ACCOUNT_DELETION_COMPLETED' },
    });
    expect(deliveries).toHaveLength(1);
    expect(JSON.stringify(deliveries)).not.toContain(a.input.email);
    await app.get(AccountDeletion).completeDue();
    expect(
      await db.client.notificationDelivery.count({
        where: { userId: a.id, key: 'ACCOUNT_DELETION_COMPLETED' },
      }),
    ).toBe(1);
  });
  test('email substitution escapes untrusted variables', () => {
    expect(renderTemplate('<p>{{name}}</p>', { name: '<img src=x onerror=alert(1)>' }, true)).toBe(
      '<p>&lt;img src=x onerror=alert(1)&gt;</p>',
    );
    expect(app.get(Providers).captcha).toBeDefined();
    expect(app.get(Verification)).toBeDefined();
  });
});
