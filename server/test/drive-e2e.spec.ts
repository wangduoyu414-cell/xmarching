import 'reflect-metadata';
import { ulid } from 'ulid';
import { INestApplication } from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import { Env } from '../src/config/env';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Providers } from '../src/infra/providers';
import { retireAccountFiles } from '../src/domain/files/account-files';
import { Jobs } from '../src/jobs/jobs';
import { DriveSettings } from '../src/domain/drive/settings';
import { DriveFiles, transitionFile } from '../src/domain/drive/files';
import { DriveOrders } from '../src/domain/drive/orders';
import { DriveSettingsDto } from '../src/domain/drive/drive.dto';
import { UploadPolicyDto } from '../src/domain/files/dto';
import { Prisma } from '../src/generated/prisma/client';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('Personal project drive with MinIO, membership review and payment receipts', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    owner: string[],
    other: string[],
    admin: string[],
    ownerId: string,
    original: Prisma.JsonObject;
  const users: string[] = [],
    run = randomUUID().replaceAll('-', '').slice(0, 10),
    username = 'drive_' + run,
    password = 'DriveTestPassword123';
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
    const features = await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'features' } });
    original = features.value as Prisma.JsonObject;
    await db.client.siteSetting.update({
      where: { key: 'features' },
      data: { value: { ...original, onlinePayment: true } },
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

    await api
      .put('/api/admin/v1/auth/password')
      .set(back)
      .set('Cookie', admin)
      .send({ oldPassword: password, newPassword: 'ChangedMemberPassword456' })
      .expect(204);
  });
  const root = '/api/v1/me/drive',
    ops = '/api/admin/v1/drive',
    MiB = 1024 * 1024;
  const get = (path = '', cookies = owner) => api.get(root + path).set('Cookie', cookies);
  const post = (path: string, body: object = {}, cookies = owner, key = randomUUID()) =>
    api
      .post(root + path)
      .set(web)
      .set('Cookie', cookies)
      .set('Idempotency-Key', key)
      .send(body);
  const adminGet = (path: string) =>
    api
      .get(ops + path)
      .set(back)
      .set('Cookie', admin);
  const save = (input: DriveSettingsDto) =>
    api
      .put(ops + '/settings')
      .set(back)
      .set('Cookie', admin)
      .send(input);
  const reserve = (name: string, size: number) => post('/uploads', { name, size });
  const upload = async (p: UploadPolicyDto, bytes: Buffer) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(p.fields)) form.append(k, v);
    form.append(
      'file',
      new Blob([new Uint8Array(bytes)], { type: 'application/octet-stream' }),
      'project',
    );
    expect((await fetch(p.uploadUrl, { method: 'POST', body: form })).ok).toBe(true);
  };
  const settle = async (url: string, decision = 'PAID') => {
    const u = new URL(url);
    await request(app.getHttpServer())
      .post(u.pathname)
      .type('form')
      .send({ ticket: u.searchParams.get('ticket'), decision })
      .expect(303);
  };
  const driveSchedules = async () => {
    const names = await app.get(RedisStore).client.zrange('bull:xmarching:repeat', 0, '-1');
    return names.filter((name) => name.startsWith('drive.')).sort();
  };
  const configure = async (patch: Partial<DriveSettingsDto> = {}) => {
    const settings = (await adminGet('/settings').expect(200)).body.data.settings;
    const result = await save({
      ...settings,
      baseMiB: 1,
      memberMiB: 2,
      levels: [],
      maxFileMiB: 4,
      enabled: true,
      salesEnabled: true,
      packs: [{ name: '排练季', amount: 600, days: 30, sizeMiB: 3 }],
      ...patch,
    }).expect(200);
    return result.body.data.settings as DriveSettingsDto;
  };
  const clean = async () => {
    await db.client.driveFile.updateMany({
      where: { userId: { in: users } },
      data: { status: 'REMOVED', uploadUntil: new Date(0), cleanupAt: new Date(0) },
    });
    await app.get(DriveFiles).cleanup();
    await db.client.payment.deleteMany({
      where: { userId: { in: users }, businessType: 'DRIVE_ORDER' },
    });
    await db.client.driveOrder.deleteMany({ where: { userId: { in: users } } });
  };
  afterEach(clean);
  afterAll(async () => {
    if (db) {
      await db.client.siteSetting.update({
        where: { key: 'features' },
        data: { value: original as Prisma.InputJsonValue },
      });
      await db.client.driveConfig.deleteMany({ where: { id: 1 } });
      await db.client.membership.deleteMany({ where: { userId: { in: users } } });
    }
    await app?.close();
  });
  test('read-only acceptance site isolates file actions, storage and accounting', async () => {
    const env = app.get(Env).values;
    const previous = {
      ACCEPTANCE_SITE: env.ACCEPTANCE_SITE,
      USER_WRITE_MODE: env.USER_WRITE_MODE,
      DRIVE_TRIAL_IDS: env.DRIVE_TRIAL_IDS,
    };
    try {
      await db.client.driveConfig.create({
        data: { id: 1, updatedBy: ownerId, value: { enabled: false, salesEnabled: false } },
      });
      Object.assign(env, {
        ACCEPTANCE_SITE: 'true',
        USER_WRITE_MODE: 'READ_ONLY',
        DRIVE_TRIAL_IDS: ownerId,
      });
      expect((await get().expect(200)).body.data).toMatchObject({
        trialFileAccess: true,
        enabled: true,
        baseMiB: 16,
        extraMiB: 0,
        packs: [],
      });
      expect((await get('', other).expect(200)).body.data).toMatchObject({
        trialFileAccess: false,
        enabled: false,
        baseMiB: 0,
      });
      await post('/uploads', { name: 'other.drill', size: 2 }, other).expect(403);
      await post('/orders').expect(403);
      await submit(input()).expect(403);
      const policy = (await reserve('试用.drill', 2).expect(200)).body.data;
      const path = '/files/' + policy.fileId;
      await upload(policy, Buffer.from('{}'));
      await post(path + '/complete').expect(200);
      await get(path + '/download', other).expect(404);
      await post(path + '/rename', { version: 1, name: '已核对.drill' }).expect(200);
      await post(path + '/remove', { version: 2 }).expect(200);
      await reserve('full.zip', 16 * MiB).expect(409);
      await reserve('remaining.zip', 16 * MiB - 2).expect(200);
      await reserve('excess.zip', 1).expect(409);
      env.DRIVE_TRIAL_IDS = '';
      await reserve('closed.zip', 1).expect(403);
    } finally {
      Object.assign(env, previous);
      const prior = await db.client.driveConfig.delete({ where: { id: 1 } });
      expect(prior.value).toEqual({ enabled: false, salesEnabled: false });
    }
  });
  test('closed by default, versioned rules, no invalid member demotion', async () => {
    expect((await get().expect(200)).body.data).toMatchObject({
      enabled: false,
      baseMiB: 512,
      packs: [],
    });
    await reserve('draft.drill', 24).expect(403);
    expect(await driveSchedules()).toEqual([]);
    const settings = app.get(DriveSettings);
    const defaults = await settings.get(db.client);
    await expect(
      settings.save(defaults, { adminId: 'x'.repeat(27), ip: '', ua: '' }),
    ).rejects.toMatchObject({ code: 'P2000' });
    expect(await db.client.driveConfig.count()).toBe(0);
    expect(await driveSchedules()).toEqual([]);
    const config = await configure();
    expect(await driveSchedules()).toEqual(['drive.cleanup', 'drive.expire']);
    await save({ ...config, version: 0 }).expect(409);
    await save({ ...config, baseMiB: 3 }).expect(400);
    await save({ ...config, formats: ['exe'] }).expect(400);
    await save({ ...config, packs: [config.packs[0], config.packs[0]] }).expect(400);
    await api
      .get(ops + '/orders')
      .set('Cookie', owner)
      .expect(401);
  });
  test('restart restores missing schedules even when uploads have been paused', async () => {
    const jobs = app.get(Jobs);
    await jobs.unschedule('drive.expire');
    await configure({ enabled: false, salesEnabled: false });
    expect(await driveSchedules()).toEqual(['drive.cleanup', 'drive.expire']);
    await jobs.unschedule('drive.cleanup');
    await jobs.unschedule('drive.expire');
    expect(await driveSchedules()).toEqual([]);
    await app.close();
    app = await createApp();
    db = app.get(Db);
    await app.init();
    api = contractRequest(app);
    expect(await driveSchedules()).toEqual(['drive.cleanup', 'drive.expire']);
    expect((await get().expect(200)).body.data.enabled).toBe(false);
  });
  test('parallel reservations, expiry, cancellation and immutable private copy', async () => {
    await configure();
    await reserve('bad.exe', 100).expect(400);
    await reserve('x.zip', 4 * MiB + 1).expect(400);
    const pair = await Promise.all(['A', 'B'].map((n) => reserve(n + '.drill', MiB)));
    expect(pair.map((r) => r.status).sort()).toEqual([200, 409]);
    const p = pair.find((r) => r.status === 200)!.body.data;
    expect((await get().expect(200)).body.data.reservedBytes).toBe(MiB);
    await post('/files/' + p.fileId + '/remove', { version: 0 }).expect(200);
    const policy = (await reserve('第一稿.drill', 11).expect(200)).body.data;
    const file = '/files/' + policy.fileId;
    const bytes = Buffer.from('{"count":1}');
    await upload(policy, bytes);
    await post(file + '/complete', {}, other).expect(404);
    const [first, second] = await Promise.all([
      post(file + '/complete').expect(200),
      post(file + '/complete').expect(200),
    ]);
    const row = first.body.data;
    expect(row).toMatchObject({ status: 'READY', version: 1 });
    expect(second.body.data).toEqual(row);
    await upload(policy, Buffer.from('{"count":2}'));
    await get(file + '/download', other).expect(404);
    await post(file + '/remove', { version: 1 }, other).expect(404);
    await post(file + '/rename', { name: '新.drill', version: 1 }, other).expect(404);
    await reserve('第一稿.drill', 11).expect(409);
    await post(file + '/rename', { name: '新.zip', version: 1 }).expect(400);
    await post(file + '/rename', { name: '第二稿.drill', version: row.version }).expect(200);
    await post(file + '/remove', { version: row.version }).expect(409);
    expect((await get('?q=' + encodeURIComponent('二稿')).expect(200)).body.data.total).toBe(1);
    const url = (await get(file + '/download').expect(200)).body.data.url;
    const download = await fetch(url);
    expect(download.headers.get('content-disposition')).toContain(
      encodeURIComponent('第二稿.drill'),
    );
    expect(await download.text()).toBe(bytes.toString());
    await post(file + '/remove', { version: 2 }).expect(200);
    await get(file + '/download').expect(404);
    const invalid = (await reserve('invalid.zip', 11).expect(200)).body.data;
    await upload(invalid, bytes);
    const pending = await db.client.driveFile.findFirstOrThrow({
      where: { id: invalid.fileId, userId: ownerId, status: 'PENDING' },
    });
    await post('/files/' + invalid.fileId + '/complete').expect(400);
    for (const status of ['READY', 'REMOVED'] as const) {
      await expect(
        db.client.$transaction((tx) => transitionFile(tx, pending, status, new Date())),
      ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    }
    expect(await db.client.driveFile.findUnique({ where: { id: invalid.fileId } })).toMatchObject({
      status: 'REMOVED',
      version: 1,
    });
    expect((await get().expect(200)).body.data.reservedBytes).toBe(0);
    await reserve('invalid.zip', 11).expect(200);
    await db.client.driveFile.updateMany({
      where: { userId: ownerId },
      data: { uploadUntil: new Date(0), cleanupAt: new Date(0) },
    });
    await post('/files/' + invalid.fileId + '/complete').expect(404);
    await app.get(DriveFiles).cleanup();
    expect((await get().expect(200)).body.data).toMatchObject({
      total: 0,
      reservedBytes: 0,
      usedBytes: 0,
    });
    expect(
      await app.get(Providers).storage.headObject('PRIVATE', 'drive/files/' + policy.fileId),
    ).toBeNull();
  });
  test('cleanup frees storage promptly and rechecks temporary objects after the POST expires', async () => {
    await configure();
    const storage = app.get(Providers).storage;
    const files = app.get(DriveFiles);
    const invalid = (await reserve('空格.zip', 5).expect(200)).body.data;
    await upload(invalid, Buffer.from(' PK\x03\x04'));
    await post('/files/' + invalid.fileId + '/complete').expect(400);
    const p = (await reserve('排练.drill', 2).expect(200)).body.data;
    const finished = 'drive/files/' + p.fileId;
    await upload(p, Buffer.from('{}'));
    const pending = await db.client.driveFile.findFirstOrThrow({
      where: { id: p.fileId, userId: ownerId, status: 'PENDING' },
    });
    await post('/files/' + p.fileId + '/complete').expect(200);
    await files.cleanup();
    expect(await storage.headObject('PRIVATE', invalid.fields.key)).toBeNull();
    expect(await storage.headObject('PRIVATE', p.fields.key)).toBeNull();
    expect(await storage.headObject('PRIVATE', finished)).toMatchObject({ size: 2 });
    await post('/files/' + p.fileId + '/complete', {}, other).expect(404);
    const late = await files.confirmationSource(ownerId, pending);
    expect(late.archived).toMatchObject({
      id: p.fileId,
      userId: ownerId,
      status: 'READY',
      version: 1,
    });
    const retry = await post('/files/' + p.fileId + '/complete').expect(200);
    expect(retry.body.data).toMatchObject({ id: p.fileId, status: 'READY', version: 1 });
    expect((await get().expect(200)).body.data).toMatchObject({ usedBytes: 2, reservedBytes: 0 });
    await post('/files/' + p.fileId + '/remove', { version: 1 }).expect(200);
    await files.cleanup();
    expect(await storage.headObject('PRIVATE', finished)).toBeNull();
    const row = await db.client.driveFile.findUniqueOrThrow({ where: { id: p.fileId } });
    expect(row.cleanupAt!.getTime()).toBeGreaterThan(row.uploadUntil.getTime());
    await upload(p, Buffer.from('{}'));
    await db.client.driveFile.update({
      where: { id: p.fileId },
      data: { uploadUntil: new Date(0), cleanupAt: new Date(0) },
    });
    await files.cleanup();
    expect(await storage.headObject('PRIVATE', p.fields.key)).toBeNull();
    expect(await db.client.driveFile.count({ where: { id: p.fileId } })).toBe(0);
  });
  test('literal searches and competing completions keep one immutable project', async () => {
    await configure();
    const p = (await reserve('春季_第2稿.drill', 2).expect(200)).body.data;
    await upload(p, Buffer.from('{}'));
    await Promise.all([1, 2].map(() => post('/files/' + p.fileId + '/complete').expect(200)));
    await reserve('春季A第2稿.drill', 2).expect(200);
    const result = await get('?q=' + encodeURIComponent('_第2稿')).expect(200);
    expect(result.body.data.total).toBe(1);
    expect(result.body.data.items[0].id).toBe(p.fileId);
    expect(result.body.data.usedBytes).toBe(2);
  });
  test('only effective membership grants the selected tier and pending uploads are checked again', async () => {
    const level = await db.client.membershipLevel.findUniqueOrThrow({ where: { code: 'REGULAR' } });
    await configure({ levels: [{ levelId: level.id, sizeMiB: 4 }] });
    const id = (await submit(input()).expect(201)).body.data.id;
    expect((await get().expect(200)).body.data.baseMiB).toBe(1);
    await review(id, { action: 'APPROVE' }).expect(200);
    expect((await get().expect(200)).body.data.baseMiB).toBe(4);
    await db.client.membershipLevel.update({ where: { id: level.id }, data: { enabled: false } });
    try {
      expect((await get().expect(200)).body.data.baseMiB).toBe(4);
    } finally {
      await db.client.membershipLevel.update({
        where: { id: level.id },
        data: { enabled: level.enabled },
      });
    }
    await configure();
    expect((await get().expect(200)).body.data.baseMiB).toBe(2);
    const p = (await reserve('排练.drill', 2 * MiB).expect(200)).body.data;
    await upload(p, Buffer.alloc(2 * MiB, '{'));
    await db.client.membership.update({ where: { id }, data: { validTo: new Date(0) } });
    expect((await get().expect(200)).body.data.baseMiB).toBe(1);
    await post('/files/' + p.fileId + '/complete').expect(409);
  });
  test('snapshot, duplicate receipts, stacking, expiry, full refund and non-destructive overage', async () => {
    let config = await configure();
    const order = () => ({ version: config.version, packIndex: 0, expectedAmount: 600 });
    expect((await get().expect(200)).body.data.packs).toHaveLength(1);
    await post('/orders', { ...order(), expectedAmount: 1 }).expect(409);
    const key = randomUUID();
    const first = (await post('/orders', order(), owner, key).expect(200)).body.data;
    expect((await post('/orders', order(), owner, key).expect(200)).body.data.id).toBe(first.id);
    await post('/orders', order()).expect(409);
    const pay = (id: string, cookies = owner) =>
      post(
        '/orders/' + id + '/pay',
        { method: 'NATIVE', returnUrl: '/learn/me/drive', expectedAmountBase: 600 },
        cookies,
      );
    await pay(first.id, other).expect(404);
    await configure({ enabled: false, packs: [], salesEnabled: false });
    expect(await driveSchedules()).toEqual(['drive.cleanup', 'drive.expire']);
    await pay(first.id).expect(403);
    expect((await get().expect(200)).body.data.methods).toEqual([]);
    await configure({ packs: [], salesEnabled: false });
    const bill = (await pay(first.id).expect(200)).body.data;
    expect(bill.amount).toBe(600);
    expect(new URL(bill.url).origin).toBe(web.Origin);
    await settle(bill.url);
    await settle(bill.url);
    expect((await get().expect(200)).body.data.extraMiB).toBe(3);
    config = await configure();
    const second = (await post('/orders', order()).expect(200)).body.data;
    const bill2 = (await pay(second.id).expect(200)).body.data;
    await settle(bill2.url);
    expect((await get().expect(200)).body.data.extraMiB).toBe(6);
    await db.client.driveOrder.update({
      where: { id: second.id },
      data: { expiresAt: new Date(0) },
    });
    expect((await get().expect(200)).body.data.extraMiB).toBe(3);
    const p = (await reserve('乐谱.drill', 2 * MiB).expect(200)).body.data;
    await upload(p, Buffer.alloc(2 * MiB, '{'));
    await post('/files/' + p.fileId + '/complete').expect(200);
    const refund = (amount: number) =>
      api
        .post(ops + '/orders/' + first.id + '/payment/refund')
        .set(back)
        .set('Cookie', admin)
        .send({ paymentId: bill.id, amount, remark: '测试原路退回' });
    await refund(100).expect(400);
    const receipt = (await refund(600).expect(200)).body.data;
    expect((await get().expect(200)).body.data.extraMiB).toBe(3);
    await settle(receipt.mockUrl, 'REFUNDED');
    await settle(receipt.mockUrl, 'REFUNDED');
    expect((await get().expect(200)).body.data).toMatchObject({ extraMiB: 0, usedBytes: 2 * MiB });
    await reserve('next.zip', 5).expect(409);
    await configure({ enabled: false, salesEnabled: false });
    await get('/files/' + p.fileId + '/download').expect(200);
    await post('/files/' + p.fileId + '/remove', { version: 1 }).expect(200);
    expect((await adminGet('/orders?q=' + first.id).expect(200)).body.data.items[0].status).toBe(
      'REFUNDED',
    );
    await api.get(root + '/orders').expect(401);
    expect((await get('/orders', other).expect(200)).body.data.total).toBe(0);
  });
  test('lost purchase eligibility keeps the receipt separate and allows full refund', async () => {
    const config = await configure();
    const order = { version: config.version, packIndex: 0, expectedAmount: 600 };
    const first = (await post('/orders', order).expect(200)).body.data;
    const bill = (
      await post('/orders/' + first.id + '/pay', {
        method: 'NATIVE',
        returnUrl: '/learn/me/drive',
        expectedAmountBase: 600,
      }).expect(200)
    ).body.data;
    const before = await api.get('/api/v1/me/deletion').set('Cookie', owner).expect(200);
    expect(before.body.data.blockers).toContainEqual(
      expect.objectContaining({ type: 'ORDER', refNo: first.id, driveOrder: true }),
    );
    await db.client.user.update({ where: { id: ownerId }, data: { isMinor: true } });
    try {
      expect((await get().expect(200)).body.data.packs).toEqual([]);
      await post('/orders', order).expect(403);
      await settle(bill.url);
      expect((await get().expect(200)).body.data.extraMiB).toBe(0);
      const paid = await adminGet('/orders/' + first.id + '/payments').expect(200);
      expect(paid.body.data[0].exception).toBe('LATE_RECEIPT');
      const refund = await api
        .post(ops + '/orders/' + first.id + '/payment/refund')
        .set(back)
        .set('Cookie', admin)
        .send({ paymentId: bill.id, amount: 600, remark: '异常回执全额退还' })
        .expect(200);
      await settle(refund.body.data.mockUrl, 'REFUNDED');
      const refunded = await adminGet('/orders/' + first.id + '/payments').expect(200);
      expect(refunded.body.data[0].exception).toBe('LATE_RECEIPT_REFUNDED');
      expect((await get().expect(200)).body.data.extraMiB).toBe(0);
    } finally {
      await db.client.user.update({ where: { id: ownerId }, data: { isMinor: false } });
    }
  });
  test('account retirement keeps both temporary and final objects scheduled for removal', async () => {
    await configure();
    const first = (await reserve('finished.drill', 2).expect(200)).body.data;
    await upload(first, Buffer.from('{}'));
    await post('/files/' + first.fileId + '/complete').expect(200);
    await db.client.driveFile.update({
      where: { id: first.fileId },
      data: { cleanupAt: new Date(0), uploadUntil: new Date(0) },
    });
    await app.get(DriveFiles).cleanup();
    const second = (await reserve('pending.drill', 2).expect(200)).body.data;
    await upload(second, Buffer.from('{}'));
    await db.client.$transaction((tx) => retireAccountFiles(tx, ownerId));
    expect(
      await db.client.driveFile.count({
        where: { userId: ownerId, status: 'REMOVED', cleanupAt: { not: null } },
      }),
    ).toBe(2);
    await get('/files/' + first.fileId + '/download').expect(404);
    await app.get(DriveFiles).cleanup();
    expect(
      await app.get(Providers).storage.headObject('PRIVATE', 'drive/files/' + first.fileId),
    ).toBeNull();
    expect(await db.client.driveFile.count({ where: { userId: ownerId } })).toBe(1);
    await db.client.driveFile.update({
      where: { id: second.fileId },
      data: { cleanupAt: new Date(0), uploadUntil: new Date(0) },
    });
    await app.get(DriveFiles).cleanup();
    expect(await app.get(Providers).storage.headObject('PRIVATE', second.fields.key)).toBeNull();
  });
  test('expiry isolates a failed page, retries with backoff and shares capacity fairly', async () => {
    const orders = db.client.driveOrder;
    const job = app.get(DriveOrders);
    const failed = Array.from({ length: 100 }, () => ulid());
    const fresh = Array.from({ length: 101 }, () => ulid());
    const recovered = ulid(),
      pending = ulid(),
      paid = ulid(),
      refunded = ulid();
    const ids = [...failed, ...fresh, recovered, pending, paid, refunded];
    const sentinel = 'DriveExpiryTrial_' + run;
    const row = (id: string, time: number) => ({
      id,
      userId: ownerId,
      packName: sentinel,
      days: 30,
      sizeMiB: 3,
      amount: 600,
      paymentDeadlineAt: new Date(time),
    });
    const retryState = (id: string) => orders.findUniqueOrThrow({ where: { id } });
    const count = (group: string[], status: 'CANCELLED' | 'AWAITING_PAYMENT') =>
      orders.count({ where: { id: { in: group }, status } });
    try {
      await orders.createMany({
        data: [
          ...failed.map((id, i) => row(id, i)),
          { ...row(recovered, 200), packName: '排练季' },
          row(pending, Date.now() + 3600000),
          {
            ...row(paid, 0),
            status: 'PAID',
            paidAt: new Date(),
            expiresAt: new Date(Date.now() + 3600000),
          },
          { ...row(refunded, 0), status: 'REFUNDED', refundedAt: new Date() },
        ],
      });
      await db.client
        .$executeRaw`ALTER TABLE drive_orders ADD CONSTRAINT drive_expiry_trial CHECK (pack_name NOT LIKE 'DriveExpiryTrial_%' OR status <> 'CANCELLED')`;
      try {
        const start = Date.now();
        await job.expire();
        const first = await retryState(failed[0]);
        expect(first.expiryFailures).toBe(1);
        expect(first.expiryRetryAt!.getTime()).toBeGreaterThanOrEqual(start + 600000);
        expect(
          await orders.count({
            where: { id: { in: failed }, expiryFailures: 1, status: 'AWAITING_PAYMENT' },
          }),
        ).toBe(100);
        expect((await retryState(recovered)).status).toBe('AWAITING_PAYMENT');
        await job.expire();
        expect((await retryState(recovered)).status).toBe('CANCELLED');
        expect((await retryState(failed[0])).expiryRetryAt).toEqual(first.expiryRetryAt);
        await orders.updateMany({
          where: { id: { in: failed } },
          data: { expiryRetryAt: new Date(0) },
        });
        await orders.update({ where: { id: failed[1] }, data: { expiryFailures: 9 } });
        await orders.createMany({
          data: fresh.map((id, i) => ({ ...row(id, i + 300), packName: '常规容量包' })),
        });
        const secondStart = Date.now();
        await job.expire();
        expect(await count(fresh, 'CANCELLED')).toBe(80);
        expect(
          await orders.count({ where: { id: { in: failed }, expiryRetryAt: { gt: new Date() } } }),
        ).toBe(20);
        const second = await retryState(failed[0]);
        expect(second.expiryFailures).toBe(2);
        expect(second.expiryRetryAt!.getTime()).toBeGreaterThanOrEqual(secondStart + 1200000);
        const capped = (await retryState(failed[1])).expiryRetryAt!.getTime();
        expect(capped).toBeGreaterThanOrEqual(secondStart + 21600000);
        expect(capped).toBeLessThanOrEqual(Date.now() + 21600000);
      } finally {
        await db.client.$executeRaw`ALTER TABLE drive_orders DROP CHECK drive_expiry_trial`;
      }
      await post('/orders/' + failed[0] + '/cancel').expect(200);
      expect(await retryState(failed[0])).toMatchObject({
        status: 'CANCELLED',
        expiryRetryAt: null,
      });
      await orders.updateMany({
        where: { id: { in: failed }, status: 'AWAITING_PAYMENT' },
        data: { expiryRetryAt: new Date(0) },
      });
      await Promise.all([job.expire(), job.expire()]);
      await job.expire();
      expect(await count([...failed, ...fresh], 'CANCELLED')).toBe(201);
      expect(await orders.count({ where: { id: { in: ids }, expiryRetryAt: { not: null } } })).toBe(
        0,
      );
      expect((await retryState(pending)).status).toBe('AWAITING_PAYMENT');
      expect((await retryState(paid)).status).toBe('PAID');
      expect((await retryState(refunded)).status).toBe('REFUNDED');
    } finally {
      await orders.deleteMany({ where: { id: { in: ids } } });
    }
  }, 120000);
  test('unpaid, cancelled and timed out purchases never grant space', async () => {
    const config = await configure();
    const order = { version: config.version, packIndex: 0, expectedAmount: 600 };
    const first = (await post('/orders', order).expect(200)).body.data;
    await post('/orders/' + first.id + '/cancel').expect(200);
    const second = (await post('/orders', order).expect(200)).body.data;
    await db.client.driveOrder.update({
      where: { id: second.id },
      data: { paymentDeadlineAt: new Date(0) },
    });
    await app.get(DriveOrders).expire();
    expect(
      (await get('/orders').expect(200)).body.data.items.map((r: { status: string }) => r.status),
    ).toEqual(['CANCELLED', 'CANCELLED']);
    expect((await get().expect(200)).body.data.extraMiB).toBe(0);
  });
});
