import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import { GetBucketLifecycleConfigurationCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Providers } from '../src/infra/providers';
import { Env } from '../src/config/env';
import { Files, pendingObjectKey } from '../src/domain/files/files';
import { Audit } from '../src/common/audit';
import { AccountDeletion } from '../src/domain/auth/account-deletion';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a+HkAAAAASUVORK5CYII=',
  'base64',
);
interface Policy {
  fileId: string;
  uploadUrl: string;
  fields: Record<string, string>;
}
describe('P1 file uploads, ownership and object integrity with real MinIO', () => {
  let app: INestApplication, api: ReturnType<typeof contractRequest>, db: Db, providers: Providers;
  let owner: string[], other: string[], admin: string[], adminId: string;
  const created: string[] = [];
  const run = randomUUID().replaceAll('-', '').slice(0, 10),
    username = 'files_' + run,
    password = 'FileTestPassword123';
  const web = { Origin: 'http://localhost:3001', 'X-Requested-With': 'xmarching-web' },
    back = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const upload = async (p: Policy, data: Uint8Array, mime: string) => {
    const form = new FormData();
    for (const [key, value] of Object.entries(p.fields)) form.append(key, value);
    form.append('file', new Blob([new Uint8Array(data)], { type: mime }), 'test');
    expect((await fetch(p.uploadUrl, { method: 'POST', body: form })).ok).toBe(true);
  };
  const policy = async (purpose = 'AVATAR', mime = 'image/png', asAdmin = false) => {
    const r = await api
      .post(asAdmin ? '/api/admin/v1/uploads/policy' : '/api/v1/uploads/policy')
      .set(asAdmin ? back : web)
      .set('Cookie', asAdmin ? admin : owner)
      .send({
        purpose,
        fileName: run + '.' + (mime === 'application/pdf' ? 'pdf' : 'png'),
        contentType: mime,
        size: PNG.length,
      })
      .expect(200);
    const p = r.body.data as Policy;
    created.push(p.fileId);
    return p;
  };
  const complete = (p: Policy, asAdmin = false, cookies?: string[]) =>
    api
      .post((asAdmin ? '/api/admin/v1' : '/api/v1') + '/uploads/' + p.fileId + '/complete')
      .set(asAdmin ? back : web)
      .set('Cookie', cookies ?? (asAdmin ? admin : owner));
  const register = async () => {
    const email = run + randomUUID().slice(0, 8) + '@example.test';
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
        realName: 'File Owner',
        nickname: 'File Owner',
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
    return r.headers['set-cookie'] as unknown as string[];
  };
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = username;
    process.env.ADMIN_BOOTSTRAP_PASSWORD = password;
    process.env.DEV_FIXED_VERIFY_CODE = '123456';
    app = await createApp();
    db = app.get(Db);
    providers = app.get(Providers);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    for (const key of ['USER_AGREEMENT', 'PRIVACY_POLICY'])
      await db.client.page.update({
        where: { key },
        data: { currentVersion: 1, publishedAt: new Date() },
      });
    await app.init();
    api = contractRequest(app);
    owner = await register();
    other = await register();
    const login = await api
      .post('/api/admin/v1/auth/login')
      .set(back)
      .send({ username, password, captchaTicket: 'dev-pass' })
      .expect(200);
    admin = login.headers['set-cookie'] as unknown as string[];
    adminId = login.body.data.admin.id;
    await api
      .put('/api/admin/v1/auth/password')
      .set(back)
      .set('Cookie', admin)
      .send({ oldPassword: password, newPassword: 'ChangedFilePassword456' })
      .expect(204);
  });
  afterAll(async () => {
    if (db && providers)
      for (const id of created) {
        const f = await db.client.file.findUnique({ where: { id } });
        if (f) {
          await providers.storage.deleteObject(f.bucket, pendingObjectKey(f.objectKey));
          await providers.storage.deleteObject(f.bucket, f.objectKey);
          await db.client.file.delete({ where: { id } });
        }
      }
    await app?.close();
  });
  test('A1-35 policy enforces purpose, content type, size and authentication', async () => {
    const input = {
      purpose: 'AVATAR',
      fileName: 'image.svg',
      contentType: 'image/svg+xml',
      size: 100,
    };
    await api.post('/api/v1/uploads/policy').set(web).send(input).expect(401);
    await api
      .post('/api/v1/uploads/policy')
      .set(web)
      .set('Cookie', owner)
      .send(input)
      .expect(400)
      .expect((r) => expect(r.body.error.code).toBe('FILE_TYPE_NOT_ALLOWED'));
    await api
      .post('/api/v1/uploads/policy')
      .set(web)
      .set('Cookie', owner)
      .send({ ...input, contentType: 'image/png', size: 6 * 1024 * 1024 })
      .expect(400)
      .expect((r) => expect(r.body.error.code).toBe('FILE_TOO_LARGE'));
    await api
      .post('/api/v1/uploads/policy')
      .set(web)
      .set('Cookie', owner)
      .send({ ...input, purpose: 'CONTENT_IMAGE', contentType: 'image/png' })
      .expect(400);
  });
  test('student recording uploads require an assignment and reject unrelated purposes', async () => {
    const recording = {
      purpose: 'HOMEWORK_MEDIA',
      contentType: 'audio/aac',
      fileName: 'fixture.aac',
      size: 7,
    };
    for (const input of [
      recording,
      { ...recording, homeworkId: null },
      { ...recording, homeworkId: ulid(), purpose: 'HOMEWORK_FEEDBACK' },
      { ...recording, homeworkId: ulid(), purpose: 'AVATAR', contentType: 'image/png' },
    ])
      await api
        .post('/api/v1/uploads/policy')
        .set(web)
        .set('Cookie', owner)
        .send(input)
        .expect(400)
        .expect((r) => expect(r.body.error.code).toBe('VALIDATION_FAILED'));
  });
  test('A1-35 successful image promotion is immutable under upload-policy replay', async () => {
    const p = await policy(),
      file = await db.client.file.findUniqueOrThrow({ where: { id: p.fileId } });
    expect(p.fields.key).toBe(pendingObjectKey(file.objectKey));
    await upload(p, PNG, 'image/png');
    const pendingUrl = new URL(await providers.storage.signGetUrl('PUBLIC', p.fields.key, 60));
    pendingUrl.search = '';
    expect((await fetch(pendingUrl)).status).toBe(403);
    await complete(p, false, other).expect(404);
    const ready = await complete(p).expect(200);
    expect(ready.body.data).toMatchObject({
      width: 1,
      height: 1,
      mime: 'image/png',
      size: PNG.length,
    });
    const published = new URL(await providers.storage.signGetUrl('PUBLIC', file.objectKey, 60));
    published.search = '';
    expect(Buffer.from(await (await fetch(published)).arrayBuffer())).toEqual(PNG);
    await upload(p, Buffer.from('<script>not a PNG</script>'), 'image/png');
    expect(Buffer.from(await (await fetch(published)).arrayBuffer())).toEqual(PNG);
    await complete(p).expect(422);
    const life = await providers.s3.send(
      new GetBucketLifecycleConfigurationCommand({
        Bucket: app.get(Env).get('STORAGE_PUBLIC_BUCKET'),
      }),
    );
    expect(life.Rules).toContainEqual(
      expect.objectContaining({
        ID: 'xmarching-pending',
        Filter: { Prefix: 'pending/' },
        Expiration: { Days: 1 },
        Status: 'Enabled',
      }),
    );
  });
  test('A1-35 forged image is rejected and both metadata and object are removed', async () => {
    const p = await policy();
    await complete(p).expect(422);
    await upload(p, Buffer.from('arbitrary payload'), 'image/png');
    await complete(p)
      .expect(400)
      .expect((r) => expect(r.body.error.code).toBe('FILE_TYPE_NOT_ALLOWED'));
    expect(await db.client.file.findUnique({ where: { id: p.fileId } })).toBeNull();
    expect(await providers.storage.headObject('PUBLIC', p.fields.key)).toBeNull();
  });
  test('changing the uploaded bytes between inspection and promotion is rejected', async () => {
    const p = await policy();
    await upload(p, PNG, 'image/png');
    const copy = providers.storage.copyObject.bind(providers.storage);
    const intercepted = jest
      .spyOn(providers.storage, 'copyObject')
      .mockImplementationOnce(async (...args) => {
        await upload(p, Buffer.from('replaced after sniff'), 'image/png');
        return copy(...args);
      });
    try {
      await complete(p).expect(422);
    } finally {
      intercepted.mockRestore();
    }
    const f = await db.client.file.findUniqueOrThrow({ where: { id: p.fileId } });
    expect(f.status).toBe('PENDING');
    expect(await providers.storage.headObject('PUBLIC', f.objectKey)).toBeNull();
  });
  test('A1-36 references require a ready file with the right purpose and owner', async () => {
    const pending = await policy();
    await api
      .patch('/api/v1/me')
      .set(web)
      .set('Cookie', owner)
      .send({ avatarFileId: pending.fileId })
      .expect(422);
    const p = await policy();
    await upload(p, PNG, 'image/png');
    await complete(p).expect(200);
    await api
      .patch('/api/v1/me')
      .set(web)
      .set('Cookie', other)
      .send({ avatarFileId: p.fileId })
      .expect(422);
    await api
      .patch('/api/v1/me')
      .set(web)
      .set('Cookie', owner)
      .send({ avatarFileId: p.fileId })
      .expect(200)
      .expect((r) => expect(r.body.data.avatar.id).toBe(p.fileId));
    const doc = await policy('REGISTRATION_ATTACHMENT', 'application/pdf');
    await upload(doc, Buffer.from('%PDF-1.7\nfixture'), 'application/pdf');
    await complete(doc).expect(200);
    await api
      .patch('/api/v1/me')
      .set(web)
      .set('Cookie', owner)
      .send({ avatarFileId: doc.fileId })
      .expect(422);
  });
  test('A1-37 private URLs expire after five minutes and deny other users', async () => {
    const p = await policy('REGISTRATION_ATTACHMENT', 'application/pdf');
    await upload(p, Buffer.from('%PDF-1.7\nprivate'), 'application/pdf');
    await complete(p)
      .expect(200)
      .expect((r) => expect(r.body.data.url).toBeNull());
    await api
      .get('/api/v1/files/' + p.fileId + '/url')
      .set('Cookie', other)
      .expect(404);
    const signed = await api
        .get('/api/v1/files/' + p.fileId + '/url')
        .set('Cookie', owner)
        .expect(200),
      url = new URL(signed.body.data.url);
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(await (await fetch(url)).text()).toContain('%PDF-');
    const file = await db.client.file.findUniqueOrThrow({ where: { id: p.fileId } });
    // Same 300-second storage policy with a past signing time: verify actual MinIO expiry,
    // not just the presence of an expiry parameter in the API response.
    const expired = await getSignedUrl(
      providers.s3,
      new GetObjectCommand({
        Bucket: app.get(Env).get('STORAGE_PRIVATE_BUCKET'),
        Key: file.objectKey,
      }),
      { expiresIn: 300, signingDate: new Date(Date.now() - 301000) },
    );
    const expiredResponse = await fetch(expired);
    expect(expiredResponse.status).toBe(403);
    expect(await expiredResponse.text()).toContain('Request has expired');

    url.search = '';
    expect((await fetch(url)).status).toBe(403);
  });
  test('admin library, localized alt and audit are backed by real storage', async () => {
    const p = await policy('CONTENT_IMAGE', 'image/png', true);
    await upload(p, PNG, 'image/png');
    await complete(p, true).expect(200);
    await api
      .patch('/api/admin/v1/files/' + p.fileId)
      .set(back)
      .set('Cookie', admin)
      .send({ alt: { 'zh-CN': '测试图片', en: 'Test image' } })
      .expect(200);
    await api
      .patch('/api/admin/v1/files/' + p.fileId)
      .set(back)
      .set('Cookie', admin)
      .send({ alt: { xx: 'invalid locale' } })
      .expect(400);
    await api
      .get('/api/admin/v1/files?q=' + run)
      .set('Cookie', admin)
      .expect(200)
      .expect((r) =>
        expect(r.body.data.items.map((f: { id: string }) => f.id)).toContain(p.fileId),
      );
    expect(
      await db.client.auditLog.count({
        where: {
          resourceId: p.fileId,
          action: { in: ['file.create', 'file.complete', 'file.alt'] },
        },
      }),
    ).toBe(3);
    const before = await db.client.file.findUniqueOrThrow({ where: { id: p.fileId } }),
      failure = jest
        .spyOn(app.get(Audit), 'write')
        .mockRejectedValueOnce(new Error('Audit unavailable'));
    try {
      await api
        .patch('/api/admin/v1/files/' + p.fileId)
        .set(back)
        .set('Cookie', admin)
        .send({ alt: { en: 'Must roll back' } })
        .expect(500);
    } finally {
      failure.mockRestore();
    }
    expect((await db.client.file.findUniqueOrThrow({ where: { id: p.fileId } })).alt).toEqual(
      before.alt,
    );
  });
  test('failed promotion audit preserves the source, compensates the copy and permits retry', async () => {
    const p = await policy('CONTENT_IMAGE', 'image/png', true);
    await upload(p, PNG, 'image/png');
    const failure = jest
      .spyOn(app.get(Audit), 'write')
      .mockRejectedValueOnce(new Error('Audit unavailable'));
    try {
      await complete(p, true).expect(500);
    } finally {
      failure.mockRestore();
    }
    const f = await db.client.file.findUniqueOrThrow({ where: { id: p.fileId } });
    expect(f.status).toBe('PENDING');
    expect(await providers.storage.headObject('PUBLIC', f.objectKey)).toBeNull();
    expect(await providers.storage.headObject('PUBLIC', p.fields.key)).not.toBeNull();
    await complete(p, true).expect(200);
    expect(await providers.storage.headObject('PUBLIC', p.fields.key)).toBeNull();
  });
  test('lost commit acknowledgment reconciles READY without deleting the published object', async () => {
    const p = await policy('CONTENT_IMAGE', 'image/png', true);
    await upload(p, PNG, 'image/png');
    const transaction = db.client.$transaction.bind(db.client);
    const failure = jest
      .spyOn(db.client, '$transaction')
      .mockImplementationOnce(async (...args) => {
        await Reflect.apply(transaction, db.client, args);
        throw new Error('Simulated lost commit acknowledgment');
      });
    try {
      await complete(p, true).expect(200);
    } finally {
      failure.mockRestore();
    }
    const f = await db.client.file.findUniqueOrThrow({ where: { id: p.fileId } });
    expect(f.status).toBe('READY');
    expect(await providers.storage.headObject('PUBLIC', f.objectKey)).not.toBeNull();
    expect(await providers.storage.headObject('PUBLIC', p.fields.key)).toBeNull();
    expect(
      await db.client.auditLog.count({ where: { resourceId: p.fileId, action: 'file.complete' } }),
    ).toBe(1);
  });
  test('cleanup repairs a failed compensation while retaining the young retry source', async () => {
    const p = await policy('CONTENT_IMAGE', 'image/png', true);
    await upload(p, PNG, 'image/png');
    const audit = jest
      .spyOn(app.get(Audit), 'write')
      .mockRejectedValueOnce(new Error('Audit unavailable'));
    const storage = jest
      .spyOn(providers.storage, 'deleteObject')
      .mockRejectedValueOnce(new Error('Storage unavailable'));
    try {
      await complete(p, true).expect(500);
    } finally {
      audit.mockRestore();
      storage.mockRestore();
    }
    const f = await db.client.file.findUniqueOrThrow({ where: { id: p.fileId } });
    expect(f.status).toBe('PENDING');
    expect(await providers.storage.headObject('PUBLIC', f.objectKey)).not.toBeNull();
    await app.get(Files).cleanup();
    expect(await providers.storage.headObject('PUBLIC', f.objectKey)).toBeNull();
    expect(await providers.storage.headObject('PUBLIC', p.fields.key)).not.toBeNull();
    expect(await db.client.file.findUnique({ where: { id: p.fileId } })).not.toBeNull();
    await complete(p, true).expect(200);
  });
  test('expired pending upload cleanup removes bytes and database records', async () => {
    const p = await policy();
    await upload(p, PNG, 'image/png');
    await db.client.file.update({
      where: { id: p.fileId },
      data: { createdAt: new Date(Date.now() - 25 * 3600000) },
    });
    await app.get(Files).cleanup();
    expect(await db.client.file.findUnique({ where: { id: p.fileId } })).toBeNull();
    expect(await providers.storage.headObject('PUBLIC', p.fields.key)).toBeNull();
  });
  test('A1-37/38 private business permission changes take effect immediately', async () => {
    const p = await policy('REGISTRATION_ATTACHMENT', 'application/pdf');
    await upload(p, Buffer.from('%PDF-1.7\nrestricted'), 'application/pdf');
    await complete(p).expect(200);
    const role = await db.client.role.create({
      data: {
        id: ulid(),
        code: 'FILES_' + run,
        name: 'File test',
        permissions: ['file:read'],
        builtIn: false,
      },
    });
    await db.client.adminRole.deleteMany({ where: { adminId } });
    await db.client.adminRole.create({ data: { adminId, roleId: role.id } });
    await api.get('/api/admin/v1/files').set('Cookie', admin).expect(200);
    await api
      .get('/api/admin/v1/files/' + p.fileId + '/url')
      .set('Cookie', admin)
      .expect(403);
    await api
      .post('/api/admin/v1/uploads/policy')
      .set(back)
      .set('Cookie', admin)
      .send({
        purpose: 'CONTENT_IMAGE',
        fileName: 'x.png',
        contentType: 'image/png',
        size: PNG.length,
      })
      .expect(403);
    await db.client.role.update({
      where: { id: role.id },
      data: { permissions: ['file:read', 'registration:read'] },
    });
    await api
      .get('/api/admin/v1/files/' + p.fileId + '/url')
      .set('Cookie', admin)
      .expect(200);
  });
  test('account deletion erases current, historical, unreferenced and pending avatars', async () => {
    const me = await api.get('/api/v1/me').set('Cookie', owner).expect(200);
    const p = await policy();
    await upload(p, PNG, 'image/png');
    await complete(p).expect(200);
    const pending = await policy();
    await upload(pending, PNG, 'image/png');
    const avatars = await db.client.file.findMany({
      where: { ownerType: 'USER', ownerId: me.body.data.id, purpose: 'AVATAR' },
    });
    expect(avatars.length).toBeGreaterThan(3);
    expect(avatars.some((f) => f.id === me.body.data.avatar.id)).toBe(true);
    await db.client.accountDeletion.create({
      data: {
        id: ulid(),
        userId: me.body.data.id,
        status: 'PENDING',
        requestedAt: new Date(),
        scheduledAt: new Date(Date.now() - 1000),
      },
    });
    await db.client.user.update({
      where: { id: me.body.data.id },
      data: { status: 'DELETION_PENDING' },
    });
    await app.get(AccountDeletion).completeDue();
    expect(
      await db.client.file.count({
        where: { ownerType: 'USER', ownerId: me.body.data.id, purpose: 'AVATAR' },
      }),
    ).toBe(0);
    for (const f of avatars) {
      expect(await providers.storage.headObject(f.bucket, f.objectKey)).toBeNull();
      expect(
        await providers.storage.headObject(f.bucket, pendingObjectKey(f.objectKey)),
      ).toBeNull();
    }
  });
});
