import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Providers, EmailProvider, SmsProvider } from '../src/infra/providers';
import { Jobs } from '../src/jobs/jobs';
import { Notifications } from '../src/domain/notifications/notifications';
import { Prisma } from '../src/generated/prisma/client';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('P1 notification template administration', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    admin: string[],
    adminId: string,
    originalBasic: Prisma.JsonValue,
    emailId: string;
  const run = randomUUID().slice(0, 8),
    prefix = 'TEST_' + run.toUpperCase(),
    username = 'templates_' + run,
    password = 'TemplatePassword123',
    fileId = ulid();
  const headers = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const emails: Parameters<EmailProvider['send']>[0][] = [],
    sms: Parameters<SmsProvider['send']>[0][] = [];
  const get = (path = '') =>
    api.get('/api/admin/v1/notification-templates' + path).set('Cookie', admin);
  const post = (body: object) =>
    api.post('/api/admin/v1/notification-templates').set(headers).set('Cookie', admin).send(body);
  const test = (id: string, to: string) =>
    api
      .post('/api/admin/v1/notification-templates/' + id + '/test')
      .set(headers)
      .set('Cookie', admin)
      .send({ to });
  const body = (channel = 'EMAIL', suffix = '') => ({
    key: prefix + suffix,
    channel,
    locale: 'en',
    subject: 'Preview {{name}}',
    body: '<p>Hello {{name}}</p>',
    enabled: false,
  });
  const delivered = async (id: string) => {
    await app.get(Jobs).recoverNotifications();
    for (let i = 0; i < 250; i++) {
      const row = await db.client.notificationDelivery.findUniqueOrThrow({ where: { id } });
      if (row.status === 'SENT') return row;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error('Expected queued test delivery to reach SENT');
  };
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = username;
    process.env.ADMIN_BOOTSTRAP_PASSWORD = password;
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    originalBasic = (
      await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'site.basic' } })
    ).value;
    jest.spyOn(app.get(Providers).email, 'send').mockImplementation(async (p) => {
      emails.push(p);
      return { messageId: 'test-' + ulid() };
    });
    jest.spyOn(app.get(Providers).sms, 'send').mockImplementation(async (p) => {
      sms.push(p);
      return { messageId: 'test-' + ulid() };
    });
    await app.init();
    api = contractRequest(app);
    const r = await api
      .post('/api/admin/v1/auth/login')
      .set(headers)
      .send({ username, password, captchaTicket: 'dev-pass' })
      .expect(200);
    admin = r.headers['set-cookie'] as unknown as string[];
    adminId = r.body.data.admin.id;
    await api
      .put('/api/admin/v1/auth/password')
      .set(headers)
      .set('Cookie', admin)
      .send({ oldPassword: password, newPassword: 'TemplateChanged456' })
      .expect(204);
    await db.client.file.create({
      data: {
        id: fileId,
        bucket: 'PUBLIC',
        objectKey: 'test-logos/' + fileId + '.png',
        purpose: 'CONTENT_IMAGE',
        originalName: 'logo.png',
        mime: 'image/png',
        size: 128,
        ownerType: 'ADMIN',
        ownerId: adminId,
        status: 'READY',
        readyAt: new Date(),
      },
    });
    await db.client.siteSetting.update({
      where: { key: 'site.basic' },
      data: {
        value: {
          ...(originalBasic as Prisma.JsonObject),
          logoFileId: fileId,
        } as Prisma.InputJsonObject,
      },
    });
  });
  afterAll(async () => {
    if (app) await app.close();
    jest.restoreAllMocks();
    if (db) {
      await db.client.$connect();
      if (originalBasic)
        await db.client.siteSetting.update({
          where: { key: 'site.basic' },
          data: { value: originalBasic as Prisma.InputJsonValue },
        });
      await db.client.notificationDelivery.deleteMany({ where: { key: { startsWith: prefix } } });
      await db.client.notificationTemplate.deleteMany({ where: { key: { startsWith: prefix } } });
      await db.client.file.deleteMany({ where: { id: fileId } });
      await db.client.$disconnect();
    }
  });
  it('supports strict CRUD and canonical locales, rejects duplicate keys and sanitizes template HTML', async () => {
    await api.get('/api/admin/v1/notification-templates').expect(401);
    const originalRoles = await db.client.adminRole.findMany({ where: { adminId } });
    const viewer = await db.client.role.findUniqueOrThrow({ where: { code: 'VIEWER' } });
    await db.client.adminRole.deleteMany({ where: { adminId } });
    await db.client.adminRole.create({ data: { adminId, roleId: viewer.id } });
    try {
      await get().expect(200);
      await post(body('EMAIL', '_DENIED')).expect(403);
    } finally {
      await db.client.adminRole.deleteMany({ where: { adminId } });
      await db.client.adminRole.createMany({
        data: originalRoles.map((r) => ({ adminId, roleId: r.roleId })),
      });
    }

    await post({ ...body(), locale: 'unknown' }).expect(400);
    const created = await post({
      ...body(),
      locale: 'EN',
      body: '<p>Hello {{name}}</p><script>alert(1)</script>',
    }).expect(201);
    emailId = created.body.data.id;
    expect(created.body.data.locale).toBe('en');
    expect(created.body.data.body).toBe('<p>Hello {{name}}</p>');
    expect(created.body.data.providerTemplateCode).toBeNull();
    await post(body()).expect(400);
    await api
      .patch('/api/admin/v1/notification-templates/' + emailId)
      .set(headers)
      .set('Cookie', admin)
      .send({ body: '界'.repeat(23000) })
      .expect(400);
    await api
      .patch('/api/admin/v1/notification-templates/' + emailId)
      .set(headers)
      .set('Cookie', admin)
      .send({ body: null })
      .expect(400);
    const list = await get('?key=' + prefix + '&channel=EMAIL&locale=en').expect(200);
    expect(list.body.data.total).toBe(1);
    await get('/' + emailId).expect(200);
  });
  it('queues the exact disabled template and includes the localized site name, logo and footer', async () => {
    const to = run + '.preview@example.test';
    await test(emailId, 'invalid-address').expect(400);
    const result = await test(emailId, to).expect(200);
    expect(result.body.data.skipped).toBe(false);
    const row = await delivered(result.body.data.jobId);
    expect(row.payloadCipher).toBeNull();
    expect(row.toMasked).not.toBe(to);
    const sent = emails.find((e) => e.to === to)!;
    expect(sent.subject).toBe('Preview Test value');
    expect(sent.html).toContain('<p>Hello Test value</p>');
    expect(sent.html).toContain(fileId + '.png');
    expect(sent.html).toContain('International Marching Arts Alliance');
    expect(sent.html).toContain('info@xmarching.org');
    const audit = await db.client.auditLog.findFirstOrThrow({
      where: { action: 'notification-template.test', resourceId: emailId },
    });
    expect(JSON.stringify(audit)).not.toContain(to);
  });
  it('uses provider template codes for SMS while retaining the business key in delivery records', async () => {
    const created = await post({
      ...body('SMS'),
      subject: null,
      body: 'Code {{code}}, {{minutes}} minutes',
      providerTemplateCode: 'SMS_APPROVED_TEST',
    }).expect(201);
    await test(created.body.data.id, '13900000000').expect(400);
    const result = await test(created.body.data.id, '+8613900000000').expect(200),
      row = await delivered(result.body.data.jobId);
    expect(row.key).toBe(prefix);
    expect(
      sms.some(
        (s) =>
          s.templateKey === 'SMS_APPROVED_TEST' &&
          s.params.code === '000000' &&
          s.params.minutes === '5',
      ),
    ).toBe(true);
  });
  it('escapes template variables and delivers INBOX previews to an active user', async () => {
    const raw = await db.client.notificationTemplate.findUniqueOrThrow({ where: { id: emailId } });
    const to = run + '.escape@example.test';
    const result = await app
      .get(Notifications)
      .deliverTemplate(raw, to, { name: '<script>alert("x")</script>' });
    expect(result.jobId).not.toBeNull();
    await delivered(result.jobId!);
    const sent = emails.find((e) => e.to === to)!;
    expect(sent.html).toContain('&lt;script&gt;');
    expect(sent.html).not.toContain('<script>');
    const inbox = await post(body('INBOX')).expect(201);
    await test(inbox.body.data.id, 'test-recipient').expect(404);
    const user = await db.client.user.create({
      data: {
        id: ulid(),
        nickname: 'Template test',
        locale: 'en',
        status: 'ACTIVE',
        isMinor: false,
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
      },
    });
    try {
      const sentInbox = await test(inbox.body.data.id, user.id).expect(200);
      expect(sentInbox.body.data).toEqual({ jobId: null, skipped: false });
      expect(await db.client.notification.findFirst({ where: { userId: user.id } })).toMatchObject({
        key: prefix,
        title: 'Preview Test value',
        body: '<p>Hello Test value</p>',
      });
    } finally {
      await db.client.notification.deleteMany({ where: { userId: user.id } });
      await db.client.user.delete({ where: { id: user.id } });
    }
    await api
      .delete('/api/admin/v1/notification-templates/' + inbox.body.data.id)
      .set(headers)
      .set('Cookie', admin)
      .expect(204);
    await get('/' + inbox.body.data.id).expect(404);
    expect(await db.client.notificationTemplate.count({ where: { id: inbox.body.data.id } })).toBe(
      0,
    );
  });
});
