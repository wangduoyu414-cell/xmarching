import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { createHmac, randomInt, randomUUID } from 'node:crypto';
import { plainToInstance } from 'class-transformer';
import { MembershipInputDto } from '../src/domain/memberships/dto';
import { Workbook } from 'exceljs';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Env } from '../src/config/env';
import { Audit } from '../src/common/audit';
import { canonical } from '../src/common/redis-tools';
import { decrypt, sha256 } from '../src/common/crypto';
import { Memberships } from '../src/domain/memberships/memberships';
import { identityHash } from '../src/domain/memberships/identity';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('P1 memberships with database, consent and audit boundaries', () => {
  let app: INestApplication,
    api: ReturnType<typeof contractRequest>,
    db: Db,
    owner: string[],
    other: string[],
    admin: string[],
    ownerId: string,
    adminId: string;
  const users: string[] = [],
    run = randomUUID().replaceAll('-', '').slice(0, 10),
    password = 'MemberPassword123',
    username = 'member_' + run;
  const web = { Origin: 'http://localhost:3001', 'X-Requested-With': 'xmarching-web' },
    back = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const input = (document = 'P' + run.toUpperCase()) => ({
    type: 'INDIVIDUAL',
    role: 'ENTHUSIAST',
    realName: 'Test Member',
    idType: 'PASSPORT',
    idNumber: document,
    country: 'CN',
    region: 'Shanghai',
    occupation: 'Musician',
    consents: [
      { key: 'MEMBERSHIP_NOTICE', version: 1 },
      { key: 'ID_INFO_NOTICE', version: 1 },
    ],
  });
  const submit = (body: object, cookies = owner, key = randomUUID()) =>
    api
      .post('/api/v1/memberships')
      .set(web)
      .set('Cookie', cookies)
      .set('Idempotency-Key', key)
      .send(body);
  const withdraw = (id: string) =>
    api
      .post('/api/v1/memberships/' + id + '/withdraw')
      .set(web)
      .set('Cookie', owner);
  const review = (id: string, body: object) =>
    api
      .post('/api/admin/v1/memberships/' + id + '/review')
      .set(back)
      .set('Cookie', admin)
      .send(body);
  const register = async () => {
    const email = run + randomUUID().slice(0, 6) + '@example.test';
    await api
      .post('/api/v1/auth/codes')
      .set(web)
      .send({ channel: 'EMAIL', email, scene: 'REGISTER', captchaTicket: 'dev-pass' })
      .expect(200);
    const r = await api
      .post('/api/v1/auth/register')
      .set(web)
      .send({
        verify: { channel: 'EMAIL', code: '123456' },
        realName: 'Member Tester',
        nickname: 'Member Tester',
        phone: { countryCode: '+86', number: '138' + randomInt(10000000, 99999999) },
        email,
        birthDate: '1990-01-01',
        occupation: 'Musician',
        password,
        consents: [
          { key: 'USER_AGREEMENT', version: 1 },
          { key: 'PRIVACY_POLICY', version: 1 },
        ],
      })
      .expect(201);
    users.push(r.body.data.user.id);
    return r.headers['set-cookie'] as unknown as string[];
  };
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = username;
    process.env.ADMIN_BOOTSTRAP_PASSWORD = password;
    process.env.DEV_FIXED_VERIFY_CODE = '123456';
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    for (const key of ['USER_AGREEMENT', 'PRIVACY_POLICY', 'MEMBERSHIP_NOTICE', 'ID_INFO_NOTICE'])
      await db.client.page.update({
        where: { key },
        data: { currentVersion: 1, publishedAt: new Date() },
      });
    await app.init();
    api = contractRequest(app);
    owner = await register();
    ownerId = users[0];
    other = await register();
    const r = await api
      .post('/api/admin/v1/auth/login')
      .set(back)
      .send({ username, password, captchaTicket: 'dev-pass' })
      .expect(200);
    admin = r.headers['set-cookie'] as unknown as string[];
    adminId = r.body.data.admin.id;
    await api
      .put('/api/admin/v1/auth/password')
      .set(back)
      .set('Cookie', admin)
      .send({ oldPassword: password, newPassword: 'ChangedMemberPassword456' })
      .expect(204);
  });
  beforeEach(async () => {
    const keys = users.flatMap((id) =>
      ['minute', 'day'].map((window) => 'limit:' + sha256(`submission:membership:${id}:${window}`)),
    );
    if (keys.length) await app.get(RedisStore).client.del(...keys);
  });
  afterAll(async () => {
    if (db) {
      const rows = await db.client.membership.findMany({ where: { userId: { in: users } } });
      await db.client.statusLog.deleteMany({
        where: { entityType: 'MEMBERSHIP', entityId: { in: rows.map((r) => r.id) } },
      });
      await db.client.membership.deleteMany({ where: { userId: { in: users } } });
    }
    await app?.close();
  });
  test('A1-30 validates IDs and stores only ciphertext, keyed hash and masked number', async () => {
    await api
      .get('/api/v1/me/membership')
      .set('Cookie', owner)
      .expect(200)
      .expect((r) => expect(r.body.data).toBeNull());
    await api
      .get('/api/v1/membership-levels?lang=en')
      .expect(200)
      .expect((r) =>
        expect(r.body.data).toContainEqual(
          expect.objectContaining({
            code: 'REGULAR',
            name: 'Standard Member',
            registrationDiscountRate: 0.85,
          }),
        ),
      );
    await submit({ ...input(), idType: 'ID_CARD', idNumber: '110105194912310021' }).expect(400);
    const id = '11010519491231002X',
      r = await submit({ ...input(id), idType: 'ID_CARD' }).expect(201),
      row = await db.client.membership.findUniqueOrThrow({ where: { id: r.body.data.id } });
    expect(row.status).toBe('PENDING');
    expect(row.idNumberCipher).not.toContain(id);
    expect(row.idNumberHash).toBe(identityHash('ID_CARD', id, app.get(Env)));
    expect(row.idNumberMasked).toBe('1101**********002X');
    expect(decrypt(row.idNumberKeyVersion + ':' + row.idNumberCipher, app.get(Env))).toBe(id);
    expect(JSON.stringify(r.body)).not.toContain(id);
    expect(r.body.data.phone).toBeNull();
    expect(r.body.data.email).toMatch(/@example.test$/);
    await withdraw(row.id).expect(200);
  });
  test('A1-31 one document has one live claimant; idempotency and owner races are deterministic', async () => {
    const key = randomUUID(),
      r = await submit(input(), owner, key).expect(201),
      id = r.body.data.id;
    const cached = JSON.parse(
      (await app.get(RedisStore).client.get(`idem:membership:${ownerId}:${key}`))!,
    );
    expect(cached.requestHash).toBe(
      createHmac('sha256', app.get(Env).get('HASH_PEPPER'))
        .update('idempotency:v1:')
        .update(canonical(plainToInstance(MembershipInputDto, input())))
        .digest('hex'),
    );
    expect(JSON.stringify(cached)).not.toContain(input().idNumber);
    await submit(input(), owner, key)
      .expect(201)
      .expect((r) => expect(r.body.data.id).toBe(id));
    await submit({ ...input(), remark: 'changed' }, owner, key)
      .expect(409)
      .expect((r) => expect(r.body.error.code).toBe('IDEMPOTENCY_CONFLICT'));
    await submit(input())
      .expect(409)
      .expect((r) => expect(r.body.error.code).toBe('MEMBERSHIP_EXISTS'));
    await submit(input(), other)
      .expect(409)
      .expect((r) => expect(r.body.error.code).toBe('ID_NUMBER_IN_USE'));
    await api
      .post('/api/v1/memberships/' + id + '/withdraw')
      .set(web)
      .set('Cookie', other)
      .expect(404);
    await withdraw(id).expect(200);
    const results = await Promise.all([submit(input('R' + run)), submit(input('S' + run))]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const live = await db.client.membership.findUniqueOrThrow({ where: { activeKey: ownerId } });
    await withdraw(live.id).expect(200);
    const claim = await Promise.all([submit(input('C' + run)), submit(input('C' + run), other)]);
    expect(claim.map((r) => r.status).sort()).toEqual([201, 409]);
    const winner = claim.find((r) => r.status === 201)!;
    const winnerUser = await db.client.membership.findUniqueOrThrow({
      where: { id: winner.body.data.id },
    });
    await api
      .post('/api/v1/memberships/' + winner.body.data.id + '/withdraw')
      .set(web)
      .set('Cookie', winnerUser.userId === ownerId ? owner : other)
      .expect(200);
  });
  test('A1-32 review, rollback, member number, revoke and reapplication', async () => {
    const first = await submit(input()).expect(201),
      id = first.body.data.id;
    await review(id, { action: 'REJECT' }).expect(400);
    await review(id, { action: 'REJECT', reason: 'Incomplete data' })
      .expect(200)
      .expect((r) => expect(r.body.data.status).toBe('REJECTED'));
    await review(id, { action: 'APPROVE' }).expect(422);
    const next = await submit(input()).expect(201),
      nextId = next.body.data.id;
    const failure = jest
      .spyOn(app.get(Audit), 'write')
      .mockRejectedValueOnce(new Error('Audit unavailable'));
    try {
      await review(nextId, { action: 'APPROVE' }).expect(500);
    } finally {
      failure.mockRestore();
    }
    expect((await db.client.membership.findUniqueOrThrow({ where: { id: nextId } })).status).toBe(
      'PENDING',
    );
    const approved = await review(nextId, { action: 'APPROVE' }).expect(200);
    expect(approved.body.data.memberNo).toMatch(/^XM-\d{4}-\d{6}$/);
    expect(approved.body.data.validTo).toMatch(/T15:59:59.000Z$/);
    const approvalNotice = await db.client.notification.findFirstOrThrow({
      where: {
        userId: ownerId,
        key: 'MEMBERSHIP_APPROVED',
        body: { contains: approved.body.data.memberNo },
      },
    });
    expect(approvalNotice.body).toContain(approved.body.data.validTo.slice(0, 10));
    expect(approved.body.data.statusLogs.map((l: { status: string }) => l.status)).toEqual([
      'PENDING',
      'APPROVED',
    ]);
    await api
      .get('/api/v1/me/membership')
      .set('Cookie', owner)
      .expect(200)
      .expect((r) => expect(r.body.data.id).toBe(nextId));
    await api
      .post('/api/admin/v1/memberships/' + nextId + '/revoke')
      .set(back)
      .set('Cookie', admin)
      .send({ reason: 'Test revocation' })
      .expect(200);
  });
  test('A1-33 reveals only with permission and records reason without the document', async () => {
    const r = await submit(input()).expect(201),
      id = r.body.data.id;
    const role = await db.client.role.create({
      data: {
        id: ulid(),
        code: 'MEMBER_TEST_' + run,
        name: 'Member reader',
        permissions: ['membership:read'],
        builtIn: false,
      },
    });
    const original = await db.client.adminRole.findMany({ where: { adminId } });
    await db.client.adminRole.deleteMany({ where: { adminId } });
    await db.client.adminRole.create({ data: { adminId, roleId: role.id } });
    const reveal = () =>
      api
        .post('/api/admin/v1/memberships/' + id + '/reveal-id-number')
        .set(back)
        .set('Cookie', admin)
        .send({ reason: 'Verify application identity' });
    try {
      await reveal().expect(403);
      await db.client.role.update({
        where: { id: role.id },
        data: { permissions: ['membership:read', 'membership:reveal_id'] },
      });
      await reveal()
        .expect(200)
        .expect('Cache-Control', /no-store/)
        .expect((r) => expect(r.body.data.idNumber).toBe(input().idNumber));
      const logs = await db.client.auditLog.findMany({
        where: { resourceId: id, action: 'membership.reveal_id_number' },
      });
      expect(logs).toHaveLength(1);
      expect(logs[0].reason).toBe('Verify application identity');
      expect(JSON.stringify(logs)).not.toContain(input().idNumber);
      for (let i = 0; i < 19; i++) await reveal().expect(200);
      await reveal().expect(429);
    } finally {
      await db.client.adminRole.deleteMany({ where: { adminId } });
      await db.client.adminRole.createMany({
        data: original.map((r) => ({ adminId: r.adminId, roleId: r.roleId })),
      });
    }
    await withdraw(id).expect(200);
  });
  test('A1-34 reminder is one-time; expiry frees both account and identity', async () => {
    const r = await submit(input()).expect(201),
      id = r.body.data.id;
    await review(id, { action: 'APPROVE' }).expect(200);
    await db.client.membership.update({
      where: { id },
      data: { validTo: new Date(Date.now() + 29 * 86400000) },
    });
    await app.get(Memberships).expire();
    const reminded = await db.client.membership.findUniqueOrThrow({ where: { id } });
    expect(reminded.expiryRemindedAt).not.toBeNull();
    await app.get(Memberships).expire();
    expect(
      (await db.client.membership.findUniqueOrThrow({ where: { id } })).expiryRemindedAt,
    ).toEqual(reminded.expiryRemindedAt);
    await db.client.membership.update({
      where: { id },
      data: { validTo: new Date(Date.now() - 1000) },
    });
    await app.get(Memberships).expire();
    expect(await db.client.membership.findUnique({ where: { activeKey: ownerId } })).toBeNull();
    expect((await db.client.membership.findUniqueOrThrow({ where: { id } })).status).toBe(
      'EXPIRED',
    );
    const fresh = await submit(input()).expect(201);
    await withdraw(fresh.body.data.id).expect(200);
  });
  test('A1-13 current membership agreements and renewed privacy consent are required', async () => {
    await submit({
      ...input(),
      consents: [
        { key: 'MEMBERSHIP_NOTICE', version: 99 },
        { key: 'ID_INFO_NOTICE', version: 1 },
      ],
    }).expect(422);
    const original = await db.client.page.findUniqueOrThrow({ where: { key: 'PRIVACY_POLICY' } }),
      version = 100 + randomInt(1000000),
      snapshot = ulid();
    try {
      await db.client.pageVersion.create({
        data: {
          id: snapshot,
          pageKey: original.key,
          versionNo: version,
          title: { 'zh-CN': '新版隐私政策' },
          content: { 'zh-CN': 'Test' },
          requireReconsent: true,
          publishedAt: new Date(),
          publishedBy: adminId,
        },
      });
      await db.client.page.update({
        where: { key: original.key },
        data: { currentVersion: version, publishedAt: new Date() },
      });
      await submit(input())
        .expect(403)
        .expect((r) => expect(r.body.error.code).toBe('CONSENT_REQUIRED'));
      await api
        .post('/api/v1/me/consents')
        .set(web)
        .set('Cookie', owner)
        .send({ items: [{ key: original.key, version }] })
        .expect(204);
      const r = await submit(input()).expect(201);
      await withdraw(r.body.data.id).expect(200);
    } finally {
      await db.client.page.update({
        where: { key: original.key },
        data: { currentVersion: original.currentVersion, publishedAt: original.publishedAt },
      });
      await db.client.pageVersion.delete({ where: { id: snapshot } });
    }
  });
  test('membership levels enforce translations, versions, references and automatic approval', async () => {
    const body = {
      code: 'TEST_' + run.toUpperCase(),
      name: { 'zh-CN': '测试等级', en: 'Test level' },
      description: { 'zh-CN': '说明', en: 'Description' },
      registrationDiscountRate: 0.8,
      validityMonths: null,
      requiresReview: false,
      enabled: true,
    };
    await api
      .post('/api/admin/v1/membership-levels')
      .set(back)
      .set('Cookie', admin)
      .send({ ...body, name: { xx: 'Unknown' } })
      .expect(400);
    await api
      .post('/api/admin/v1/membership-levels')
      .set(back)
      .set('Cookie', admin)
      .send({ ...body, name: { en: 'Missing default' } })
      .expect(400);
    const created = await api
        .post('/api/admin/v1/membership-levels')
        .set(back)
        .set('Cookie', admin)
        .send(body)
        .expect(201),
      id = created.body.data.id;
    expect(created.body.data.translationStatus.en).toBe('REVIEWED');
    const updated = await api
      .patch('/api/admin/v1/membership-levels/' + id)
      .set(back)
      .set('Cookie', admin)
      .send({ version: 0, name: { 'zh-CN': '新名称' } })
      .expect(200);
    expect(updated.body.data.translationStatus.en).toBe('OUTDATED');
    expect(updated.body.data.name.en).toBe('Test level');
    await api
      .patch('/api/admin/v1/membership-levels/' + id)
      .set(back)
      .set('Cookie', admin)
      .send({ version: 0, enabled: false })
      .expect(409)
      .expect((r) => expect(r.body.error.details.version).toBe(1));
    await api
      .get('/api/admin/v1/membership-levels?q=新名称')
      .set('Cookie', admin)
      .expect(200)
      .expect((r) => expect(r.body.data.items.map((x: { id: string }) => x.id)).toContain(id));
    await api
      .put('/api/admin/v1/membership-levels/sort')
      .set(back)
      .set('Cookie', admin)
      .send({ items: [{ id, sort: 9 }] })
      .expect(204);
    await api
      .delete('/api/admin/v1/membership-levels/' + id)
      .set(back)
      .set('Cookie', admin)
      .expect(204);
    await api
      .post('/api/admin/v1/membership-levels/' + id + '/restore')
      .set(back)
      .set('Cookie', admin)
      .expect(200);
    const member = await submit({ ...input(), levelCode: body.code }).expect(201);
    expect(member.body.data.status).toBe('APPROVED');
    expect(member.body.data.validTo).toBeNull();
    const lifetimeNotice = await db.client.notification.findFirstOrThrow({
      where: {
        userId: ownerId,
        key: 'MEMBERSHIP_APPROVED',
        body: { contains: member.body.data.memberNo },
      },
    });
    expect(lifetimeNotice.body).toMatch(/长期有效|No expiration date/);
    await api
      .delete('/api/admin/v1/membership-levels/' + id)
      .set(back)
      .set('Cookie', admin)
      .expect(422);
    await api
      .post('/api/admin/v1/memberships/' + member.body.data.id + '/revoke')
      .set(back)
      .set('Cookie', admin)
      .send({ reason: 'Test complete' })
      .expect(200);
  });
  test('review supports optional idempotency without duplicate audits or member numbers', async () => {
    const r = await submit(input()).expect(201),
      id = r.body.data.id,
      key = randomUUID();
    const call = (action: string) =>
      api
        .post('/api/admin/v1/memberships/' + id + '/review')
        .set(back)
        .set('Cookie', admin)
        .set('Idempotency-Key', key)
        .send({ action });
    const approved = await call('APPROVE').expect(200);
    await call('APPROVE')
      .expect(200)
      .expect((r) => expect(r.body.data).toEqual(approved.body.data));
    await call('REJECT')
      .expect(409)
      .expect((r) => expect(r.body.error.code).toBe('IDEMPOTENCY_CONFLICT'));
    expect(
      await db.client.auditLog.count({ where: { resourceId: id, action: 'membership.review' } }),
    ).toBe(1);
  });
  test('concurrent approvals switching opposite levels use a consistent lock order', async () => {
    const active = await db.client.membership.findUniqueOrThrow({ where: { activeKey: ownerId } });
    await api
      .post('/api/admin/v1/memberships/' + active.id + '/revoke')
      .set(back)
      .set('Cookie', admin)
      .send({ reason: 'Prepare next test' })
      .expect(200);
    const codes = ['A_' + run.toUpperCase(), 'B_' + run.toUpperCase()];
    for (const code of codes)
      await api
        .post('/api/admin/v1/membership-levels')
        .set(back)
        .set('Cookie', admin)
        .send({
          code,
          name: { 'zh-CN': '并发审核等级' },
          description: {},
          registrationDiscountRate: null,
          validityMonths: 12,
          requiresReview: true,
          enabled: true,
        })
        .expect(201);
    const first = await submit({ ...input('X' + run), levelCode: codes[0] }).expect(201),
      second = await submit({ ...input('Y' + run), levelCode: codes[1] }, other).expect(201);
    const results = await Promise.all([
      review(first.body.data.id, { action: 'APPROVE', levelCode: codes[1] }),
      review(second.body.data.id, { action: 'APPROVE', levelCode: codes[0] }),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(new Set(results.map((r) => r.body.data.memberNo)).size).toBe(2);
  });
  test('member export is a genuine workbook with masked documents and audited selection', async () => {
    const r = await api
      .get('/api/admin/v1/memberships/export?q=' + encodeURIComponent('Test Member') + '&lang=en')
      .set('Cookie', admin)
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
      })
      .expect(200);
    expect(r.headers['content-disposition']).toMatch(/memberships-\d{12}.xlsx/);
    const book = new Workbook();
    await book.xlsx.load(r.body);
    const sheet = book.worksheets[0];
    expect(sheet.getCell('H1').value).toBe('Document (masked)');
    expect(JSON.stringify(sheet.getSheetValues())).not.toContain(input().idNumber);
    expect(
      await db.client.auditLog.count({ where: { adminId, action: 'membership.export' } }),
    ).toBe(1);
  });
  test('membership submission applies the shared per-account rate limit', async () => {
    // Invalid document submissions still consume the anti-abuse budget.
    for (let i = 0; i < 5; i++)
      await submit({ ...input(), idType: 'ID_CARD', idNumber: '110105194912310021' }).expect(400);
    const limited = await submit({
      ...input(),
      idType: 'ID_CARD',
      idNumber: '110105194912310021',
    }).expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
  });
});
