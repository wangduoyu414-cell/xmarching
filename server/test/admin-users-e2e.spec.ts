import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import { ulid } from 'ulid';
import { Workbook } from 'exceljs';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Prisma, User } from '../src/generated/prisma/client';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('P1 registered user administration', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    admin: string[],
    adminId: string,
    memberId: string;
  const users: User[] = [];
  const run = randomUUID().replaceAll('-', '').slice(0, 8),
    password = 'AdminUserPassword123',
    username = 'users_' + run,
    roleId = ulid(),
    bulkTag = 'limit_' + run;
  const back = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' },
    web = { Origin: 'http://localhost:3001', 'X-Requested-With': 'xmarching-web' };
  const get = (path: string) => api.get('/api/admin/v1/' + path).set('Cookie', admin);
  const patch = (id: string, status: string, reason = 'Support case reviewed') =>
    api
      .patch('/api/admin/v1/users/' + id + '/status')
      .set(back)
      .set('Cookie', admin)
      .send({ status, reason });
  const contact = (id: string, body: object) =>
    api
      .put('/api/admin/v1/users/' + id + '/contact')
      .set(back)
      .set('Cookie', admin)
      .send({ reason: 'Identity verified by support', ...body });
  const login = async (email: string) => {
    const r = await api
      .post('/api/v1/auth/login')
      .set(web)
      .send({ method: 'PASSWORD', identifier: { type: 'EMAIL', email }, password })
      .expect(200);
    return r.headers['set-cookie'] as unknown as string[];
  };
  const download = (query: string) =>
    get('users/export?' + query)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const bytes = Buffer.concat(chunks);
          callback(
            null,
            res.headers['content-type']?.includes('application/json')
              ? JSON.parse(bytes.toString())
              : bytes,
          );
        });
      });
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = username;
    process.env.ADMIN_BOOTSTRAP_PASSWORD = password;
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    await app.init();
    api = contractRequest(app);
    const guest = await api.get('/api/admin/v1/auth/session').expect(200);
    expect(guest.body.data).toEqual({ admin: null });
    expect(guest.headers['cache-control']).toContain('no-store');
    await api.get('/api/admin/v1/auth/me').expect(401);
    const r = await api
      .post('/api/admin/v1/auth/login')
      .set(back)
      .send({ username, password, captchaTicket: 'dev-pass' })
      .expect(200);
    admin = r.headers['set-cookie'] as unknown as string[];
    adminId = r.body.data.admin.id;
    const session = await api.get('/api/admin/v1/auth/session').set('Cookie', admin).expect(200);
    expect(session.body.data.admin.id).toBe(adminId);
    await api.get('/api/admin/v1/auth/session').set('Cookie', 'xm_admin_rt=expired').expect(401);
    await api
      .put('/api/admin/v1/auth/password')
      .set(back)
      .set('Cookie', admin)
      .send({ oldPassword: password, newPassword: 'AdminUserChanged456' })
      .expect(204);
    const hash = await argon2.hash(password);
    for (let i = 0; i < 4; i++) {
      const email = `${run}.${i}@example.test`,
        phone = '139' + String(randomInt(10000000, 99999999));
      users.push(
        await db.client.user.create({
          data: {
            id: ulid(),
            nickname: 'adminuser_' + run + '_' + i,
            realName: 'Test Person',
            phoneCountryCode: '+86',
            phone,
            verifiedPhoneKey: '+86' + phone,
            phoneVerifiedAt: new Date(),
            email,
            verifiedEmailKey: email,
            emailVerifiedAt: new Date(),
            birthDate: new Date('1990-01-01'),
            occupation: 'Musician',
            country: 'CN',
            locale: 'zh-CN',
            currency: 'CNY',
            isMinor: false,
            status: i === 3 ? 'DELETION_PENDING' : 'ACTIVE',
            registerChannel: 'EMAIL',
            registeredIp: '127.0.0.1',
            passwordHash: hash,
            ...(i === 0 ? { createdAt: new Date('2020-01-31T16:15:00Z') } : {}),
          },
        }),
      );
    }
    const level = await db.client.membershipLevel.findUniqueOrThrow({ where: { code: 'REGULAR' } });
    memberId = ulid();
    await db.client.membership.create({
      data: {
        id: memberId,
        userId: users[0].id,
        levelId: level.id,
        type: 'INDIVIDUAL',
        role: 'ENTHUSIAST',
        realName: users[0].realName,
        idType: 'PASSPORT',
        idNumberKeyVersion: 1,
        idNumberMasked: 'PA***01',
        phoneCountryCode: '+86',
        phone: users[0].phone,
        email: users[0].email,
        country: 'CN',
        region: 'Beijing',
        occupation: 'Musician',
        status: 'APPROVED',
        activeKey: users[0].id,
        validFrom: new Date(Date.now() - 86400000),
        validTo: null,
        consentVersions: {},
        submittedAt: new Date(),
      },
    });
    await db.client.consent.create({
      data: {
        id: ulid(),
        userId: users[0].id,
        docKey: 'USER_AGREEMENT',
        version: 1,
        locale: 'zh-CN',
        acceptedAt: new Date(),
        ip: '127.0.0.1',
        ua: 'test',
      },
    });
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    if (app) await app.close();
    if (db) {
      await db.client.$connect();
      const ids = users.map((u) => u.id);
      if (memberId) await db.client.membership.deleteMany({ where: { id: memberId } });
      await db.client.consent.deleteMany({ where: { userId: { in: ids } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: ids } } });
      await db.client.notificationDelivery.deleteMany({ where: { userId: { in: ids } } });
      await db.client.user.deleteMany({
        where: { OR: [{ id: { in: ids } }, { nickname: { startsWith: bulkTag } }] },
      });
      await db.client.adminRole.deleteMany({ where: { roleId } });
      await db.client.role.deleteMany({ where: { id: roleId } });
      await db.client.$disconnect();
    }
  });
  it('filters by identity, membership and date without exposing contacts in lists', async () => {
    await api.get('/api/admin/v1/users').expect(401);
    const r = await get(
      'users?q=' +
        users[0].email +
        '&isMember=true&country=CN&registerChannel=EMAIL&isMinor=false&sort=-createdAt',
    ).expect(200);
    expect(r.body.data.total).toBe(1);
    expect(r.body.data.items[0].isMember).toBe(true);
    expect(JSON.stringify(r.body)).not.toContain(users[0].email);
    expect(JSON.stringify(r.body)).not.toContain(users[0].phone);
    expect(
      (await get('users?q=' + users[0].email + '&isMember=false').expect(200)).body.data.total,
    ).toBe(0);
    const day = await get('users?from=2020-02-01&to=2020-02-01&q=' + run).expect(200);
    expect(day.body.data.items.map((u: { id: string }) => u.id)).toEqual([users[0].id]);
    await get('users?sort=email').expect(400);
    await get('users?from=2020-02-02&to=2020-02-01').expect(400);
  });
  it('A1-40 masks detail and membership contacts until permission is granted, and audits full views and exports', async () => {
    const roles = await db.client.adminRole.findMany({ where: { adminId } });
    await db.client.role.create({
      data: {
        id: roleId,
        code: 'USER_TEST_' + run,
        name: 'User reader',
        builtIn: false,
        permissions: ['user:read', 'user:export'],
      },
    });
    await db.client.adminRole.deleteMany({ where: { adminId } });
    await db.client.adminRole.create({ data: { adminId, roleId } });
    try {
      const detail = await get('users/' + users[0].id).expect(200);
      expect(detail.body.data.phone.number).toContain('*');
      expect(detail.body.data.membership.phone.number).toContain('*');
      expect(JSON.stringify(detail.body)).not.toContain(users[0].email);
      expect(JSON.stringify(detail.body)).not.toContain(users[0].phone);
      expect(detail.body.data.consents[0].key).toBe('USER_AGREEMENT');
      await patch(users[0].id, 'DISABLED').expect(403);
      const masked = await download('lang=en&q=' + users[0].email).expect(200),
        book = new Workbook();
      await book.xlsx.load(masked.body);
      expect(book.worksheets[0].getCell('A1').value).toBe('Registered');
      expect(JSON.stringify(book.worksheets[0].getSheetValues())).not.toContain(users[0].email);
      expect(masked.headers['content-disposition']).toMatch(/users-\d{12}.xlsx/);
      await db.client.role.update({
        where: { id: roleId },
        data: { permissions: ['user:read', 'user:export', 'user:view_contact'] },
      });
      const full = await get('users/' + users[0].id).expect(200);
      expect(full.body.data.email.address).toBe(users[0].email);
      expect(full.body.data.membership.phone.number).toBe(users[0].phone);
      expect(
        await db.client.auditLog.count({
          where: { adminId, action: 'user.view_contact', resourceId: users[0].id },
        }),
      ).toBe(1);
      const exported = await download('q=' + users[0].email).expect(200),
        all = new Workbook();
      await all.xlsx.load(exported.body);
      expect(all.worksheets[0].getCell('A1').value).toBe('注册时间');
      expect(all.worksheets[0].getCell('E2').value).toBe(users[0].email);
      expect(await db.client.auditLog.count({ where: { adminId, action: 'user.export' } })).toBe(2);
    } finally {
      await db.client.adminRole.deleteMany({ where: { adminId } });
      await db.client.adminRole.createMany({
        data: roles.map((r) => ({ adminId, roleId: r.roleId })),
      });
    }
  });
  it('disables and revokes sessions immediately, and cannot overwrite a pending deletion', async () => {
    let cookies = await login(users[0].email!);
    await patch(users[0].id, 'DISABLED', '').expect(400);
    await patch(users[0].id, 'DISABLED').expect(200);
    await api.get('/api/v1/me').set('Cookie', cookies).expect(401);
    await api
      .post('/api/v1/auth/login')
      .set(web)
      .send({ method: 'PASSWORD', identifier: { type: 'EMAIL', email: users[0].email }, password })
      .expect(403);
    await patch(users[0].id, 'ACTIVE').expect(200);
    await api.get('/api/v1/me').set('Cookie', cookies).expect(401);
    cookies = await login(users[0].email!);
    await api
      .post('/api/admin/v1/users/' + users[0].id + '/sessions/revoke')
      .set(back)
      .set('Cookie', admin)
      .send({})
      .expect(204);
    await api.get('/api/v1/me').set('Cookie', cookies).expect(401);
    await patch(users[3].id, 'ACTIVE').expect(422);
    await contact(users[3].id, {
      channel: 'EMAIL',
      email: 'pending@example.test',
      markVerified: true,
    }).expect(422);
  });
  it('changes verified contacts atomically, clears unverified duplicates and revokes old sessions', async () => {
    const next = run + '.new@example.test',
      cookies = await login(users[1].email!);
    await db.client.user.update({
      where: { id: users[2].id },
      data: { email: next, verifiedEmailKey: null, emailVerifiedAt: null },
    });
    const r = await contact(users[1].id, {
      channel: 'EMAIL',
      email: next.toUpperCase(),
      markVerified: true,
    }).expect(200);
    expect(r.body.data.email).toEqual({ address: next, verified: true });
    expect(
      (await db.client.user.findUniqueOrThrow({ where: { id: users[2].id } })).email,
    ).toBeNull();
    await api.get('/api/v1/me').set('Cookie', cookies).expect(401);
    await contact(users[2].id, { channel: 'EMAIL', email: next, markVerified: true }).expect(409);
    const audit = await db.client.auditLog.findFirstOrThrow({
      where: { adminId, action: 'user.contact', resourceId: users[1].id },
    });
    expect(audit.reason).toBe('Identity verified by support');
    expect(JSON.stringify(audit)).not.toContain(next);
    expect(
      await db.client.notificationDelivery.count({
        where: { userId: users[1].id, key: 'CONTACT_CHANGED' },
      }),
    ).toBeGreaterThan(0);
    expect(
      await db.client.notificationDelivery.count({
        where: { userId: users[2].id, key: 'CONTACT_REMOVED' },
      }),
    ).toBeGreaterThan(0);
  });
  it('serializes competing contact claims and distinguishes unverified assignments', async () => {
    const shared = run + '.shared@example.test';
    const results = await Promise.all([
      contact(users[1].id, { channel: 'EMAIL', email: shared, markVerified: true }),
      contact(users[2].id, { channel: 'EMAIL', email: shared, markVerified: true }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await db.client.user.count({ where: { verifiedEmailKey: shared } })).toBe(1);
    const unverified = run + '.unverified@example.test';
    const r = await contact(users[2].id, {
      channel: 'EMAIL',
      email: unverified,
      markVerified: false,
    }).expect(200);
    expect(r.body.data.email.verified).toBe(false);
    expect(
      (await db.client.user.findUniqueOrThrow({ where: { id: users[2].id } })).verifiedEmailKey,
    ).toBeNull();
  });
  it('handles reciprocal claims of two previously unverified email addresses', async () => {
    for (let i = 0; i < 5; i++) {
      const a = run + '.cross' + i + 'a@example.test',
        b = run + '.cross' + i + 'b@example.test';
      await db.client.user.update({
        where: { id: users[1].id },
        data: { email: a, verifiedEmailKey: null, emailVerifiedAt: null },
      });
      await db.client.user.update({
        where: { id: users[2].id },
        data: { email: b, verifiedEmailKey: null, emailVerifiedAt: null },
      });
      const results = await Promise.all([
        contact(users[1].id, { channel: 'EMAIL', email: b, markVerified: true }),
        contact(users[2].id, { channel: 'EMAIL', email: a, markVerified: true }),
      ]);
      expect(results.map((r) => r.status)).toEqual([200, 200]);
      expect(
        (await db.client.user.findUniqueOrThrow({ where: { id: users[1].id } })).verifiedEmailKey,
      ).toBe(b);
      expect(
        (await db.client.user.findUniqueOrThrow({ where: { id: users[2].id } })).verifiedEmailKey,
      ).toBe(a);
    }
  });
  it('groups registration statistics in the business timezone and returns empty ranges safely', async () => {
    const day = await get('stats/users?from=2020-02-01&to=2020-02-01&groupBy=day').expect(200);
    expect(day.body.data.series).toEqual([{ date: '2020-02-01', newUsers: 1 }]);
    expect(day.body.data.byCountry).toEqual([{ country: 'CN', count: 1 }]);
    expect(day.body.data.byOccupation[0]).toEqual({ occupation: 'Musician', count: 1 });
    const month = await get('stats/users?from=2020-02-01&to=2020-02-01&groupBy=month').expect(200);
    expect(month.body.data.series[0].date).toBe('2020-02');
    const empty = await get('stats/users?from=1800-01-01&to=1800-01-01').expect(200);
    expect(empty.body.data.series).toEqual([]);
    expect(empty.body.data.byAgeGroup.every((x: { count: number }) => x.count === 0)).toBe(true);
  });
  it('A1-40 rejects an actual 50,001-row export before constructing the workbook', async () => {
    const data: Prisma.UserCreateManyInput[] = Array.from({ length: 50001 }, (_, i) => ({
      id: ulid(),
      nickname: bulkTag + '_' + i,
      locale: 'en',
      status: 'ACTIVE',
      isMinor: false,
      registerChannel: 'EMAIL',
      registeredIp: '127.0.0.1',
      createdAt: new Date('1999-01-01'),
    }));
    try {
      for (let i = 0; i < data.length; i += 1000)
        await db.client.user.createMany({ data: data.slice(i, i + 1000) });
      const r = await download('q=' + bulkTag).expect(422);
      expect(r.body.error.code).toBe('EXPORT_TOO_LARGE');
    } finally {
      await db.client.user.deleteMany({ where: { nickname: { startsWith: bulkTag } } });
    }
  }, 120000);
});
