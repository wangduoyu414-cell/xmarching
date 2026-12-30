import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { Workbook } from 'exceljs';
import sharp from 'sharp';
import { Providers } from '../src/infra/providers';
import { pendingObjectKey } from '../src/domain/files/files';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Env } from '../src/config/env';
import { RedisStore } from '../src/infra/redis';
import { Sessions } from '../src/domain/auth/sessions';
import { lockConfiguration, lockConfigurationForRead } from '../src/domain/site/configuration';
import { RegistrationTransitions } from '../src/domain/registrations/transitions';
import { RegistrationReports } from '../src/domain/registrations/reports';
import { RegistrationQueryDto } from '../src/domain/registrations/registration.dto';
import { User, Prisma } from '../src/generated/prisma/client';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
import { sha256 } from '../src/common/crypto';

describe('P2 event registration with real database and OpenAPI responses', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    admin: string[],
    seasonId: string;
  const users: User[] = [],
    cookies: string[][] = [],
    eventIds: string[] = [],
    photoIds: string[] = [];
  const run = ulid(),
    front = { Origin: 'http://localhost:3001', 'X-Requested-With': 'xmarching-web' },
    back = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const originals: Record<string, Prisma.JsonValue> = {};
  const at = (ms: number) => new Date(Date.now() + ms);
  async function event(extra: Partial<Prisma.EventCreateInput> = {}) {
    const id = ulid();
    eventIds.push(id);
    return db.client.event.create({
      data: {
        id,
        slug: 'registration-' + id.toLowerCase(),
        seasonId,
        name: { 'zh-CN': '报名测试', en: 'Registration test' },
        summary: {},
        description: {},
        startAt: at(86400000 * 10),
        endAt: at(86400000 * 11),
        timezone: 'Asia/Shanghai',
        country: 'CN',
        city: {},
        venue: {},
        divisions: [],
        priceBase: 10000,
        priceOverrides: {},
        feeUnit: 'PER_TEAM',
        registrationMode: 'ONLINE',
        registrationOpensAt: at(-86400000),
        registrationClosesAt: at(86400000 * 5),
        allowInvitationLetter: true,
        notes: {},
        featured: false,
        status: 'PUBLISHED',
        publishedAt: at(-86400000),
        seo: {},
        ...extra,
      },
    });
  }
  const body = (eventId: string, i = 0, extra: object = {}) => ({
    eventId,
    teamName: 'Test Team ' + i,
    country: 'CN',
    city: '上海',
    leaderName: '领队',
    leaderPhone: { countryCode: '+86', number: '13800000000' },
    leaderEmail: 'leader@example.test',
    memberCount: 20,
    displayCurrency: 'CNY',
    ...extra,
  });
  const submit = (eventId: string, i = 0, extra: object = {}, key = randomUUID()) =>
    api
      .post('/api/v1/registrations')
      .set(front)
      .set('Cookie', cookies[i])
      .set('Idempotency-Key', key)
      .send(body(eventId, i, extra));
  const quote = (eventId: string, i = 0, extra: object = {}) =>
    api
      .post('/api/v1/registrations/quote')
      .set(front)
      .set('Cookie', cookies[i])
      .send({ eventId, memberCount: 20, displayCurrency: 'CNY', ...extra });
  const transition = (id: string, action: string, extra: object = {}) =>
    api
      .post('/api/admin/v1/registrations/' + id + '/transition')
      .set(back)
      .set('Cookie', admin)
      .send({ action, ...extra });
  async function idFor(no: string) {
    return (await db.client.registration.findUniqueOrThrow({ where: { no } })).id;
  }
  beforeAll(async () => {
    process.env.DEV_FIXED_VERIFY_CODE = '123456';
    process.env.ADMIN_BOOTSTRAP_USERNAME = 'reg_' + run.slice(-12);
    process.env.ADMIN_BOOTSTRAP_PASSWORD = 'RegistrationTestPassword123';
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
          'P2 registration test',
        );
      return values;
    }
    admin = await session('admin', a.id);
    for (const key of ['features', 'registration.config'])
      originals[key] = (await db.client.siteSetting.findUniqueOrThrow({ where: { key } })).value;
    await db.client.siteSetting.update({
      where: { key: 'registration.config' },
      data: {
        value: {
          ...(originals['registration.config'] as object),
          adminNotifyEmails: ['registration-ops@example.test'],
        },
      },
    });
    seasonId = ulid();
    const years = (await db.client.season.findMany()).map((s) => s.year);
    await db.client.season.create({
      data: {
        id: seasonId,
        year: [...Array(200)].map((_, i) => 2000 + i).find((y) => !years.includes(y))!,
        name: {},
        isCurrent: false,
        notice: {},
        scheduleNote: {},
        status: 'PUBLISHED',
      },
    });
    for (let i = 0; i < 11; i++) {
      const id = ulid(),
        email = `${id.toLowerCase()}@example.test`;
      users.push(
        await db.client.user.create({
          data: {
            id,
            nickname: 'Registration reader',
            locale: i === 0 ? 'en' : 'zh-CN',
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
        data: ['USER_AGREEMENT', 'PRIVACY_POLICY'].map((docKey) => ({
          id: ulid(),
          userId: id,
          docKey: docKey as 'USER_AGREEMENT' | 'PRIVACY_POLICY',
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
      ['minute', 'day'].map(
        (window) => 'limit:' + sha256(`submission:registration:${u.id}:${window}`),
      ),
    );
    if (keys.length) await app.get(RedisStore).client.del(...keys);
  });
  afterAll(async () => {
    if (db) {
      for (const [key, value] of Object.entries(originals))
        await db.client.siteSetting.update({
          where: { key },
          data: { value: value as Prisma.InputJsonValue },
        });
      const ids = users.map((u) => u.id),
        registrations = await db.client.registration.findMany({
          where: { targetId: { in: eventIds } },
          select: { id: true },
        });
      await db.client.statusLog.deleteMany({
        where: { entityType: 'REGISTRATION', entityId: { in: registrations.map((r) => r.id) } },
      });
      await db.client.registration.deleteMany({ where: { targetId: { in: eventIds } } });
      await db.client.resultDraft.deleteMany({ where: { eventId: { in: eventIds } } });
      await db.client.resultCorrection.deleteMany({ where: { eventId: { in: eventIds } } });
      await db.client.eventResult.deleteMany({ where: { eventId: { in: eventIds } } });
      await db.client.event.deleteMany({ where: { id: { in: eventIds } } });
      if (seasonId) await db.client.season.delete({ where: { id: seasonId } });
      await db.client.membership.deleteMany({ where: { userId: { in: ids } } });
      await db.client.consent.deleteMany({ where: { userId: { in: ids } } });
      await db.client.notification.deleteMany({ where: { userId: { in: ids } } });
      await db.client.notificationDelivery.deleteMany({ where: { userId: { in: ids } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: ids } } });
      await db.client.user.deleteMany({ where: { id: { in: ids } } });
      for (const file of await db.client.file.findMany({ where: { id: { in: photoIds } } }))
        await app.get(Providers).storage.deleteObject(file.bucket, file.objectKey);
      await db.client.file.deleteMany({ where: { id: { in: photoIds } } });
    }
    await app?.close();
    delete process.env.DEV_FIXED_VERIFY_CODE;
  });
  test('CNY-only registration ignores old foreign overrides and rejects a forced foreign quote', async () => {
    const env = app.get(Env),
      previous = env.values.FX_ENABLED;
    const e = await event({ priceOverrides: { USD: 123 } });
    env.values.FX_ENABLED = 'false';
    try {
      const rejected = await quote(e.id, 0, { displayCurrency: 'USD' }).expect(400);
      expect(rejected.body.error.code).toBe('CURRENCY_NOT_SUPPORTED');
      const q = await quote(e.id).expect(200);
      expect(q.body.data.display).toEqual({ currency: 'CNY', amount: 10000 });
      await submit(e.id).expect(201);
    } finally {
      env.values.FX_ENABLED = previous;
    }
  });
  test('A2-1 CONTACT and disabled feature reject submission before creating records', async () => {
    const e = await event({ registrationMode: 'CONTACT' });
    const contact = await submit(e.id).expect(422);
    expect(contact.body.error).toMatchObject({
      code: 'REGISTRATION_CLOSED',
      details: { reason: 'CONTACT_ONLY' },
    });
    await db.client.siteSetting.update({
      where: { key: 'features' },
      data: { value: { ...(originals.features as object), eventOnlineRegistration: false } },
    });
    try {
      const disabled = await submit(e.id).expect(403);
      expect(disabled.body.error.code).toBe('FEATURE_DISABLED');
    } finally {
      await db.client.siteSetting.update({
        where: { key: 'features' },
        data: { value: originals.features as Prisma.InputJsonValue },
      });
    }
    expect(await db.client.registration.count({ where: { targetId: e.id } })).toBe(0);
  });
  test('manual extension accepts entries until the event ends, including rejected resubmissions', async () => {
    const e = await event({
      startAt: at(-3600000),
      endAt: at(3600000),
      registrationClosesAt: at(-7200000),
      registrationStatusOverride: 'OPEN',
      priceBase: 0,
    });
    await quote(e.id).expect(200);
    const { no } = (await submit(e.id).expect(201)).body.data;
    const id = await idFor(no);
    await transition(id, 'REJECT', { reason: 'Please correct the city' }).expect(200);
    await db.client.event.update({ where: { id: e.id }, data: { endAt: at(-1000) } });
    const { eventId, ...update } = body(e.id, 0, { city: '北京' });
    const resubmit = () =>
      api
        .put('/api/v1/registrations/' + no)
        .set(front)
        .set('Cookie', cookies[0])
        .set('Idempotency-Key', randomUUID())
        .send(update);
    for (const request of [() => quote(eventId), () => submit(eventId, 1), resubmit]) {
      const response = await request().expect(422);
      expect(response.body.error).toMatchObject({
        code: 'REGISTRATION_CLOSED',
        details: { reason: 'CLOSED' },
      });
    }
    expect(await db.client.registration.findMany({ where: { targetId: eventId } })).toMatchObject([
      { id, status: 'REJECTED', city: '上海' },
    ]);
  });
  test('A2-2 team/person/division and member discounts; foreign fixed amounts use the same discount', async () => {
    const e = await event();
    expect((await quote(e.id).expect(200)).body.data).toMatchObject({
      quantity: 1,
      finalBase: 10000,
      discountSource: 'NONE',
    });
    await db.client.event.update({
      where: { id: e.id },
      data: {
        feeUnit: 'PER_PERSON',
        divisions: [
          { code: 'junior', name: { en: 'Junior' }, priceBase: 500, priceOverrides: { USD: 100 } },
        ],
      },
    });
    expect((await quote(e.id, 0, { divisionCode: 'junior' }).expect(200)).body.data.finalBase).toBe(
      10000,
    );
    const level = await db.client.membershipLevel.findFirstOrThrow({ where: { enabled: true } });
    await db.client.event.update({ where: { id: e.id }, data: { memberDiscountRate: '0.85' } });
    const memberNo = 'M' + run.slice(-15);
    await db.client.membership.create({
      data: {
        id: ulid(),
        userId: users[0].id,
        levelId: level.id,
        type: 'INDIVIDUAL',
        role: 'ENTHUSIAST',
        idType: 'PASSPORT',
        idNumberKeyVersion: 1,
        country: 'CN',
        region: '上海',
        occupation: '测试',
        status: 'APPROVED',
        memberNo,
        activeKey: users[0].id,
        validFrom: at(-86400000),
        validTo: at(86400000),
        consentVersions: {},
        submittedAt: new Date(),
      },
    });
    expect(
      (await quote(e.id, 0, { divisionCode: 'junior', displayCurrency: 'USD' }).expect(200)).body
        .data,
    ).toMatchObject({
      finalBase: 8500,
      discountSource: 'OWN',
      display: { currency: 'USD', amount: 1700 },
    });
    expect(
      (await quote(e.id, 1, { divisionCode: 'junior', memberNo }).expect(200)).body.data
        .discountSource,
    ).toBe('MEMBER_NO');
    const invalid = await quote(e.id, 0, { divisionCode: 'junior', memberNo: 'invalid' }).expect(
      422,
    );
    expect(invalid.body.error.code).toBe('MEMBER_NO_INVALID');
    await db.client.membership.deleteMany({ where: { userId: users[0].id } });
  });
  test('A2-3/A2-7/A2-8 duplicate keys, ownership and rejection resubmission preserve the registration number', async () => {
    const e = await event(),
      key = randomUUID();
    const created = (await submit(e.id, 0, { teamName: 'ＢＡＮＤ  One' }, key).expect(201)).body
      .data;
    expect(
      (await submit(e.id, 0, { teamName: 'ＢＡＮＤ  One' }, key).expect(201)).body.data,
    ).toEqual(created);
    expect(
      (await submit(e.id, 0, { teamName: 'Other' }).expect(409)).body.error.details.reason,
    ).toBe('USER');
    expect(
      (await submit(e.id, 1, { teamName: ' band one ' }).expect(409)).body.error.details.reason,
    ).toBe('TEAM');
    await api
      .get('/api/v1/registrations/' + created.no)
      .set('Cookie', cookies[1])
      .expect(404);
    await api.get('/api/admin/v1/registrations').set('Cookie', cookies[0]).expect(401);
    const id = await idFor(created.no);
    await transition(id, 'REJECT', { reason: 'Please correct the city' }).expect(200);
    const data = body(e.id, 0, { city: '北京' });
    const { eventId: _eventId, ...update } = data;
    void _eventId;
    const resubmitted = await api
      .put('/api/v1/registrations/' + created.no)
      .set(front)
      .set('Cookie', cookies[0])
      .set('Idempotency-Key', randomUUID())
      .send(update)
      .expect(200);
    expect(resubmitted.body.data).toMatchObject({
      no: created.no,
      status: 'SUBMITTED',
      rejectReason: null,
      city: '北京',
    });
    expect(await db.client.registration.count({ where: { targetId: e.id } })).toBe(1);
    expect(
      (
        await api.get('/api/v1/me/registrations?lang=en').set('Cookie', cookies[0]).expect(200)
      ).body.data.items.some((r: { no: string }) => r.no === created.no),
    ).toBe(true);
  });
  test('submission and approval can run alongside an independent configuration reader', async () => {
    const e = await event();
    await db.client.$transaction(lockConfiguration);
    await db.client.$transaction(
      async (tx) => {
        await lockConfigurationForRead(tx);
        const { no } = (await submit(e.id).expect(201)).body.data;
        await transition(await idFor(no), 'APPROVE').expect(200);
      },
      { isolationLevel: 'ReadCommitted', timeout: 60000 },
    );
  });
  test('A2-4 ten concurrent approvals cannot overbook two remaining places', async () => {
    const e = await event({ quota: 2 }),
      ids: string[] = [];
    for (let i = 0; i < 10; i++)
      ids.push(await idFor((await submit(e.id, i).expect(201)).body.data.no));
    const results = await Promise.all(ids.map((id) => transition(id, 'APPROVE')));
    expect(results.filter((r) => r.status === 200)).toHaveLength(2);
    expect(
      results.filter((r) => r.status === 422 && r.body.error.code === 'REGISTRATION_FULL'),
    ).toHaveLength(8);
    expect(
      await db.client.registration.count({ where: { targetId: e.id, status: 'AWAITING_PAYMENT' } }),
    ).toBe(2);
    const full = await quote(e.id, 10).expect(422);
    expect(full.body.error.code).toBe('REGISTRATION_FULL');
  });
  test('A2-5/A2-19 approval includes deadline/instructions; reminder sends once and expiry cancels', async () => {
    const e = await event(),
      no = (await submit(e.id).expect(201)).body.data.no,
      id = await idFor(no);
    const approved = (await transition(id, 'APPROVE').expect(200)).body.data;
    expect(approved.status).toBe('AWAITING_PAYMENT');
    expect(new Date(approved.paymentDeadlineAt).getTime()).toBeGreaterThan(Date.now());
    await api
      .post('/api/v1/auth/codes')
      .set(front)
      .set('Cookie', cookies[0])
      .send({
        channel: 'EMAIL',
        email: users[0].email,
        scene: 'DELETE_ACCOUNT',
        captchaTicket: 'dev-pass',
      })
      .expect(200);
    const deletion = await api
      .post('/api/v1/me/deletion')
      .set(front)
      .set('Cookie', cookies[0])
      .send({ channel: 'EMAIL', code: '123456' })
      .expect(422);
    expect(deletion.body.error.code).toBe('ACCOUNT_DELETION_BLOCKED');
    expect(JSON.stringify(deletion.body.error.details)).toContain(no);
    const mail = await db.client.notificationDelivery.findFirstOrThrow({
      where: { userId: users[0].id, key: 'REGISTRATION_APPROVED', channel: 'EMAIL' },
      orderBy: { createdAt: 'desc' },
    });
    expect(mail.locale).toBe('en');
    const notice = await db.client.notification.findFirstOrThrow({
      where: { userId: users[0].id, key: 'REGISTRATION_APPROVED', link: '/me/registrations/' + no },
    });
    expect(notice.body).toContain(no);
    expect(notice.body).toContain('Payment deadline:');
    await db.client.registration.update({
      where: { id },
      data: { paymentDeadlineAt: at(3600000) },
    });
    await app.get(RegistrationTransitions).paymentTimeout();
    await app.get(RegistrationTransitions).paymentTimeout();
    expect(
      await db.client.notification.count({
        where: {
          userId: users[0].id,
          key: 'REGISTRATION_PAYMENT_REMINDER',
          link: '/me/registrations/' + no,
        },
      }),
    ).toBe(1);
    await db.client.registration.update({ where: { id }, data: { paymentDeadlineAt: at(-1) } });
    await app.get(RegistrationTransitions).paymentTimeout();
    const row = await db.client.registration.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({
      status: 'CANCELLED',
      cancelledBy: 'SYSTEM',
      cancelReason: 'PAYMENT_TIMEOUT',
      activeKey: null,
      teamActiveKey: null,
    });
  });
  test('A2-6 payment/refund keep money and private remarks correct; stats and bilingual export include all columns', async () => {
    const e = await event(),
      no = (await submit(e.id).expect(201)).body.data.no,
      id = await idFor(no);
    await transition(id, 'APPROVE').expect(200);
    const payment = {
      amount: 333,
      currency: 'USD',
      amountBase: 2401,
      method: 'BANK_TRANSFER',
      paidAt: '2025-12-01T00:00:00.000Z',
      remark: 'internal bank reference',
    };
    await transition(id, 'CONFIRM_PAYMENT', {
      payment: { ...payment, paidAt: at(86400000).toISOString() },
    }).expect(400);
    const receipt = () => db.client.registration.findUniqueOrThrow({ where: { id } });
    expect(await receipt()).toMatchObject({
      status: 'AWAITING_PAYMENT',
      paidAt: null,
      paidAmountBase: null,
    });
    expect(
      (await transition(id, 'CONFIRM_PAYMENT', { payment }).expect(200)).body.data.status,
    ).toBe('CONFIRMED');
    const userView = (
      await api
        .get('/api/v1/registrations/' + no)
        .set('Cookie', cookies[0])
        .expect(200)
    ).body.data;
    expect(JSON.stringify(userView)).not.toContain('internal bank reference');
    await transition(id, 'CONFIRM_PAYMENT', { payment }).expect(422);
    await transition(id, 'REFUND', { refund: { amount: 334, remark: 'too much' } }).expect(400);
    expect(await receipt()).toMatchObject({
      status: 'CONFIRMED',
      paidAmountBase: 2401,
      refundAmount: null,
      refundedAt: null,
    });
    const key = 'REGISTRATION_REFUNDED';
    const template = await db.client.notificationTemplate.findFirstOrThrow({
      where: { key, channel: 'INBOX', locale: 'en' },
    });
    const where = { id: template.id };
    const refund = { amount: 333, remark: 'internal refund note' };
    try {
      await db.client.notificationTemplate.update({
        where,
        data: { body: 'Refund {{no}} [{{reason}}]' },
      });
      await transition(id, 'REFUND', { refund }).expect(200);
      await transition(id, 'REFUND', { refund }).expect(422);
      expect(
        await db.client.notification.findMany({
          where: { key, userId: users[0].id, link: '/me/registrations/' + no },
          select: { body: true },
        }),
      ).toEqual([{ body: `Refund ${no} []` }]);
    } finally {
      await db.client.notificationTemplate.update({ where, data: { body: template.body } });
    }
    expect(await receipt()).toMatchObject({
      status: 'REFUNDED',
      refundRemark: refund.remark,
      refundAmountBase: 2401,
      activeKey: null,
      teamActiveKey: null,
    });
    const stats = await api
      .get('/api/admin/v1/registrations/stats?eventId=' + e.id + '&lang=en')
      .set('Cookie', admin)
      .expect(200);
    expect(stats.body.data).toMatchObject({
      paidBase: 2401,
      refundBase: 2401,
      netBase: 0,
      confirmedTeams: 0,
    });
    await db.client.registration.update({
      where: { id },
      data: { refundedAt: new Date('2025-12-02T00:00:00Z') },
    });
    const revenue = await api
      .get('/api/admin/v1/stats/revenue?source=REGISTRATION&from=2025-12-01&to=2025-12-02')
      .set('Cookie', admin)
      .expect(200);
    expect(revenue.body.data.summary).toMatchObject({
      paidCount: 1,
      paidBase: 2401,
      refundBase: 2401,
      netBase: 0,
    });
    expect(revenue.body.data.items.items[0]).toMatchObject({
      source: 'REGISTRATION',
      refNo: no,
      paidAmountBase: 2401,
    });
    const query = Object.assign(new RegistrationQueryDto(), { eventId: e.id });
    const output = await app.get(RegistrationReports).export(query, 'en'),
      workbook = new Workbook();
    await workbook.xlsx.load(output.buffer as never);
    expect(workbook.worksheets[0].columnCount).toBe(25);
    expect(workbook.worksheets[0].getRow(2).getCell(1).value).toBe(no);
    expect(workbook.worksheets[0].getRow(2).getCell(20).value).toBe('USD 3.33');
  });
  test('A2-6 partial foreign refunds round the original CNY receipt to the nearest cent', async () => {
    const e = await event(),
      no = (await submit(e.id).expect(201)).body.data.no,
      id = await idFor(no);
    await transition(id, 'APPROVE').expect(200);
    await transition(id, 'CONFIRM_PAYMENT', {
      payment: {
        amount: 200,
        currency: 'USD',
        amountBase: 1401,
        method: 'CASH',
        paidAt: at(-1000).toISOString(),
      },
    }).expect(200);
    await transition(id, 'REFUND', { refund: { amount: 100, remark: 'Partial refund' } }).expect(
      200,
    );
    expect(await db.client.registration.findUniqueOrThrow({ where: { id } })).toMatchObject({
      refundAmount: 100,
      refundAmountBase: 701,
    });
  });
  test('free approval confirms immediately; user cancellation releases duplicate keys', async () => {
    const free = await event({ priceBase: 0 }),
      no = (await submit(free.id).expect(201)).body.data.no;
    expect((await transition(await idFor(no), 'APPROVE').expect(200)).body.data).toMatchObject({
      status: 'CONFIRMED',
      paymentDeadlineAt: null,
    });
    await api
      .post('/api/v1/registrations/' + no + '/cancel')
      .set(front)
      .set('Cookie', cookies[0])
      .send({})
      .expect(422);
    const paid = await event(),
      pending = (await submit(paid.id).expect(201)).body.data.no;
    expect(
      (
        await api
          .post('/api/v1/registrations/' + pending + '/cancel')
          .set(front)
          .set('Cookie', cookies[0])
          .send({})
          .expect(200)
      ).body.data.status,
    ).toBe('CANCELLED');
    await submit(paid.id).expect(201);
  });
  test('a team can be corrected before a grant, and cannot be reassigned after a grant or withdrawal', async () => {
    const free = await event({ priceBase: 0 });
    const approve = async (index: number) => {
      const { no } = (await submit(free.id, index).expect(201)).body.data;
      return (await transition(await idFor(no), 'APPROVE').expect(200)).body.data;
    };
    const first = await approve(8);
    const second = await approve(9);
    const path = '/api/admin/v1/registrations/' + first.id;
    const patch = (teamId: string | null) =>
      api.patch(path).set(back).set('Cookie', admin).send({ teamId, adminRemark: 'Reviewed' });
    const read = () => db.client.registration.findUniqueOrThrow({ where: { id: first.id } });
    await patch(second.teamId).expect(200);
    expect(await read()).toMatchObject({ teamId: second.teamId, publication: { mode: 'NONE' } });
    await patch(first.teamId).expect(200);
    for (const mode of ['NAME', 'NONE']) {
      const original = await read();
      await api
        .put(path + '/publication')
        .set(back)
        .set('Cookie', admin)
        .send({
          mode,
          reference: 'Signed decision',
          expectedUpdatedAt: original.updatedAt.toISOString(),
        })
        .expect(200);
      const decided = await read();
      expect(decided.publication).toMatchObject({ mode, decidedAt: expect.any(String) });
      await patch(second.teamId).expect(422);
      await patch(null).expect(422);
      expect(await read()).toEqual(decided);
      await patch(first.teamId.toLowerCase()).expect(200);
      expect((await read()).publication).toEqual(decided.publication);
    }
  });
  test('closed paid intake keeps free registration independent; approval, permission and publication are separate', async () => {
    const free = await event({ priceBase: 0 }),
      paid = await event();
    const env = app.get(Env),
      previous = env.values.ORDER_INTAKE_CLOSED;
    const graph = await db.client.featureFlag.findUnique({ where: { key: 'graph' } });
    await db.client.featureFlag.upsert({
      where: { key: 'graph' },
      create: { key: 'graph', enabled: true },
      update: { enabled: true },
    });
    env.values.ORDER_INTAKE_CLOSED = 'REGISTRATION';
    let approved: { id: string; teamId: string; updatedAt: string };
    try {
      expect((await submit(paid.id, 10).expect(503)).body.error.details.reason).toBe(
        'ORDER_INTAKE_CLOSED',
      );
      const no = (await submit(free.id, 10, { teamIntro: 'Reviewers only' }).expect(201)).body.data
        .no;
      approved = (await transition(await idFor(no), 'APPROVE').expect(200)).body.data;
      expect(approved).toMatchObject({
        status: 'CONFIRMED',
        publication: { mode: 'NONE' },
        showId: null,
      });
      expect(
        await db.client.team.findUniqueOrThrow({ where: { id: approved.teamId } }),
      ).toMatchObject({ status: 'DRAFT', logoFileId: null, intro: null });
      expect(await db.client.teamMember.count({ where: { teamId: approved.teamId } })).toBe(0);
      expect(
        await db.client.scopeRole.count({ where: { scopeType: 'TEAM', scopeId: approved.teamId } }),
      ).toBe(0);
    } finally {
      env.values.ORDER_INTAKE_CLOSED = previous;
      if (graph)
        await db.client.featureFlag.update({
          where: { key: 'graph' },
          data: { enabled: graph.enabled },
        });
      else await db.client.featureFlag.delete({ where: { key: 'graph' } });
    }
    const entry = { teamId: approved!.teamId, place: 1, totalScore: 88, captions: [] };
    const resultUrl = '/api/admin/v1/events/' + free.id + '/results';
    await api
      .put(resultUrl)
      .set(back)
      .set('Cookie', admin)
      .send({ items: [entry], published: true })
      .expect(400);
    await api
      .put(resultUrl)
      .set(back)
      .set('Cookie', admin)
      .send({ items: [entry], published: false })
      .expect(200);
    const permissionUrl = '/api/admin/v1/registrations/' + approved!.id + '/publication';
    const granted = (
      await api
        .put(permissionUrl)
        .set(back)
        .set('Cookie', admin)
        .send({
          mode: 'NAME',
          reference: 'Organizer written permission',
          expectedUpdatedAt: approved!.updatedAt,
        })
        .expect(200)
    ).body.data;
    const results = (
      await api
        .get(resultUrl + '/workspace')
        .set('Cookie', admin)
        .expect(200)
    ).body.data;
    await api
      .put(resultUrl)
      .set(back)
      .set('Cookie', admin)
      .send({ items: [entry], published: true, expectedRevision: results.revision })
      .expect(200);
    const publicUrl = '/api/v1/events/' + free.slug + '/results';
    expect((await api.get(publicUrl).expect(200)).body.data.divisions[0].entries[0].team).toEqual({
      name: 'Test Team 10',
      logo: null,
      publicProfile: false,
    });
    const detach = () =>
      api
        .patch('/api/admin/v1/registrations/' + approved!.id)
        .set(back)
        .set('Cookie', admin)
        .send({ teamId: null });
    await detach().expect(422);
    const readPublication = () =>
      db.client.registration.findUniqueOrThrow({ where: { id: approved!.id } });
    const beforeStaleDecision = await readPublication();
    await api
      .put(permissionUrl)
      .set(back)
      .set('Cookie', admin)
      .send({ mode: 'NONE', reference: 'Outdated window', expectedUpdatedAt: approved!.updatedAt })
      .expect(409);
    expect(await readPublication()).toEqual(beforeStaleDecision);
    const revisions = async () =>
      (
        await app
          .get(RedisStore)
          .client.mget(
            ['rankings', 'works', 'teams', 'events', 'archive', 'community', 'home', 'seasons'].map(
              (tag) => 'tag:' + tag,
            ),
          )
      ).map(Number);
    const beforeWithdrawal = await revisions();
    await api
      .put(permissionUrl)
      .set(back)
      .set('Cookie', admin)
      .send({ mode: 'NONE', reference: 'Written withdrawal', expectedUpdatedAt: granted.updatedAt })
      .expect(200);
    const refreshed = await revisions();
    refreshed.forEach((revision, i) => expect(revision).toBeGreaterThan(beforeWithdrawal[i]));
    await detach().expect(422);
    expect(
      (await api.get(publicUrl).expect(200)).body.data.divisions.flatMap(
        (d: { entries: unknown[] }) => d.entries,
      ),
    ).toEqual([]);
    expect(
      await db.client.eventResult.count({ where: { eventId: free.id, published: true } }),
    ).toBe(1);
  });
  test('new registration photos use private uploads while original legacy references remain editable', async () => {
    const bytes = await sharp({
      create: { width: 16, height: 16, channels: 3, background: '#123456' },
    })
      .png()
      .toBuffer();
    const upload = async (purpose: 'AVATAR' | 'REGISTRATION_ATTACHMENT') => {
      const policy = (
        await api
          .post('/api/v1/uploads/policy')
          .set(front)
          .set('Cookie', cookies[10])
          .set('Idempotency-Key', randomUUID())
          .send({ purpose, fileName: 'team.png', contentType: 'image/png', size: bytes.length })
          .expect(200)
      ).body.data;
      photoIds.push(policy.fileId);
      const file = await db.client.file.findUniqueOrThrow({ where: { id: policy.fileId } });
      expect(file.bucket).toBe(purpose === 'AVATAR' ? 'PUBLIC' : 'PRIVATE');
      await app
        .get(Providers)
        .storage.putObject(file.bucket, pendingObjectKey(file.objectKey), bytes, 'image/png');
      await api
        .post('/api/v1/uploads/' + file.id + '/complete')
        .set(front)
        .set('Cookie', cookies[10])
        .expect(200);
      return file.id;
    };
    const privateId = await upload('REGISTRATION_ATTACHMENT'),
      oldId = await upload('AVATAR');
    const fixture = await event({ priceBase: 0 });
    expect(
      (await submit(fixture.id, 10, { teamPhotoFileId: oldId }).expect(422)).body.error.code,
    ).toBe('FILE_NOT_READY');
    const created = (await submit(fixture.id, 10, { teamPhotoFileId: privateId }).expect(201)).body
      .data;
    expect(created.teamPhoto).toMatchObject({ id: privateId });
    expect(created.teamPhoto.url).toContain('?');
    await api
      .get('/api/v1/registrations/' + created.no)
      .set('Cookie', cookies[0])
      .expect(404);
    await api
      .get('/api/v1/files/' + privateId + '/url')
      .set('Cookie', cookies[0])
      .expect(404);
    const id = await idFor(created.no);
    expect(
      (
        await api
          .get('/api/admin/v1/registrations/' + id)
          .set('Cookie', admin)
          .expect(200)
      ).body.data.teamPhoto.id,
    ).toBe(privateId);
    // Emulate a pre-migration record; retaining it does not grant reuse on a different entry.
    await db.client.registration.update({ where: { id }, data: { teamPhotoFileId: oldId } });
    const { eventId: _eventId, ...update } = body(fixture.id, 10, { teamPhotoFileId: oldId });
    void _eventId;
    await api
      .put('/api/v1/registrations/' + created.no)
      .set(front)
      .set('Cookie', cookies[10])
      .set('Idempotency-Key', randomUUID())
      .send(update)
      .expect(200);
    expect(
      (await db.client.registration.findUniqueOrThrow({ where: { id } })).teamPhotoFileId,
    ).toBe(oldId);
    const another = await event({ priceBase: 0 });
    await submit(another.id, 10, { teamPhotoFileId: oldId }).expect(422);
  });
  test('only pending entries keep their place when repriced', async () => {
    const key = 'registration.config';
    const { value } = await db.client.siteSetting.findUniqueOrThrow({ where: { key } });
    await db.client.siteSetting.update({
      where: { key },
      data: { value: { ...(value as object), quotaCountsSubmitted: true, maxAttachments: 8 } },
    });
    try {
      const e = await event({ quota: 1, feeUnit: 'PER_PERSON', priceBase: 200 });
      const { no } = (await submit(e.id).expect(201)).body.data;
      expect((await api.get('/api/v1/events/' + e.slug).expect(200)).body.data).toMatchObject({
        maxAttachments: 8,
        venue: { lat: null, lng: null },
        remainingQuota: 0,
      });
      expect((await quote(e.id).expect(422)).body.error.code).toBe('REGISTRATION_FULL');
      const edit = { registrationNo: no, memberCount: 3 };
      expect((await quote(e.id, 0, edit).expect(200)).body.data.quantity).toBe(3);
      await quote(e.id, 1, edit).expect(404);
      await quote((await event()).id, 0, edit).expect(404);
      await submit(e.id, 0, edit).expect(400);
      await db.client.event.update({
        where: { id: e.id },
        data: { registrationClosesAt: at(-1000) },
      });
      const { eventId, ...update } = body(e.id, 0, { memberCount: 3 });
      const repriced = (await quote(eventId, 0, edit).expect(200)).body.data;
      const updated = await api
        .put('/api/v1/registrations/' + no)
        .set(front)
        .set('Cookie', cookies[0])
        .set('Idempotency-Key', randomUUID())
        .send(update)
        .expect(200);
      expect(updated.body.data).toMatchObject({
        no,
        status: 'SUBMITTED',
        memberCount: 3,
        quote: { quantity: 3, finalBase: repriced.finalBase },
      });
      await transition(await idFor(no), 'REJECT', { reason: 'Correct the roster' }).expect(200);
      expect((await quote(eventId, 0, edit).expect(422)).body.error).toMatchObject({
        code: 'REGISTRATION_CLOSED',
        details: { reason: 'CLOSED' },
      });
    } finally {
      await db.client.siteSetting.update({
        where: { key },
        data: { value: value as Prisma.InputJsonValue },
      });
    }
  });
  test('a confirmed entry cannot be repriced as an edit', async () => {
    const e = await event({ priceBase: 0 });
    const { no } = (await submit(e.id).expect(201)).body.data;
    await transition(await idFor(no), 'APPROVE').expect(200);
    expect((await quote(e.id, 0, { registrationNo: no }).expect(422)).body.error.code).toBe(
      'INVALID_STATE_TRANSITION',
    );
  });
});
