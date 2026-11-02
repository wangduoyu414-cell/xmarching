import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { Workbook } from 'exceljs';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Providers, EmailProvider } from '../src/infra/providers';
import { Jobs } from '../src/jobs/jobs';
import { Sessions } from '../src/domain/auth/sessions';
import { Newsletter } from '../src/domain/messages/newsletter';
import { SubscriberQueryDto } from '../src/domain/messages/newsletter.dto';
import { sha256 } from '../src/common/crypto';
import { User, Prisma } from '../src/generated/prisma/client';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('P2 messages and double opt-in newsletter', () => {
  let app: INestApplication, db: Db, api: ReturnType<typeof contractRequest>, admin: string[];
  const run = ulid().toLowerCase(),
    users: User[] = [],
    cookies: string[][] = [],
    emails: Parameters<EmailProvider['send']>[0][] = [],
    originals: Record<string, Prisma.JsonValue> = {};
  const front = { Origin: 'http://localhost:3001', 'X-Requested-With': 'xmarching-web' },
    back = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const submit = (i = 0, extra: object = {}, key = randomUUID()) =>
    api
      .post('/api/v1/messages')
      .set(front)
      .set('Cookie', cookies[i])
      .set('Idempotency-Key', key)
      .send({
        category: 'GENERAL',
        subject: 'Question about registration',
        content: 'Please explain the process.',
        ...extra,
      });
  const reply = (id: string, content = 'Reply from support') =>
    api
      .post('/api/admin/v1/messages/' + id + '/reply')
      .set(back)
      .set('Cookie', admin)
      .send({ reply: content });
  const subscribe = (email: string) =>
    api
      .post('/api/v1/newsletter/subscriptions')
      .set(front)
      .send({ email, locale: 'en', captchaTicket: 'dev-pass', source: 'test-' + run });
  const confirm = (token: string) =>
    api.post('/api/v1/newsletter/confirm').set(front).send({ token });
  const unsubscribe = (token: string) =>
    api.post('/api/v1/newsletter/unsubscribe').set(front).send({ token });
  async function delivered(to: string, match: string) {
    await app.get(Jobs).recoverNotifications();
    for (let i = 0; i < 150; i++) {
      const email = emails.find((e) => e.to === to && e.html.includes(match));
      if (email) return email;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error('Expected SMTP message was not sent');
  }
  function proof(html: string, kind: 'confirm' | 'unsubscribe') {
    const value = html.match(new RegExp('/newsletter/' + kind + '\\?token=([A-Za-z0-9_-]+)'));
    expect(value).not.toBeNull();
    return value![1];
  }
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = 'message_' + run.slice(-12);
    process.env.ADMIN_BOOTSTRAP_PASSWORD = 'MessageTestPassword123';
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    const transport = app.get(Providers).email,
      send = transport.send.bind(transport);
    jest.spyOn(transport, 'send').mockImplementation(async (p) => {
      const result = await send(p);
      emails.push(p);
      return result;
    });
    await app.init();
    api = contractRequest(app);
    const a = await db.client.admin.update({
      where: { username: process.env.ADMIN_BOOTSTRAP_USERNAME },
      data: { mustChangePassword: false },
    });
    async function session(type: 'admin' | 'user', id: string) {
      const value: string[] = [];
      await app
        .get(Sessions)
        .issue(
          type,
          id,
          { cookie: (n: string, v: string) => value.push(`${n}=${v}`) } as unknown as Response,
          '127.0.0.1',
          'P2 message test',
        );
      return value;
    }
    admin = await session('admin', a.id);
    for (const key of ['features', 'message.config', 'moderation.config'])
      originals[key] = (await db.client.siteSetting.findUniqueOrThrow({ where: { key } })).value;
    await db.client.siteSetting.update({
      where: { key: 'message.config' },
      data: { value: { adminNotifyEmails: [run + '.ops@example.test'] } },
    });
    for (let i = 0; i < 2; i++) {
      const id = ulid(),
        email = run + '.user' + i + '@example.test';
      users.push(
        await db.client.user.create({
          data: {
            id,
            nickname: 'Message user',
            locale: 'en',
            status: 'ACTIVE',
            isMinor: false,
            email,
            verifiedEmailKey: i === 0 ? email : null,
            emailVerifiedAt: i === 0 ? new Date() : null,
            registerChannel: 'EMAIL',
            registeredIp: '127.0.0.1',
          },
        }),
      );
      cookies.push(await session('user', id));
      await db.client.consent.createMany({
        data: (['USER_AGREEMENT', 'PRIVACY_POLICY'] as const).map((docKey) => ({
          id: ulid(),
          userId: id,
          docKey,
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
    const keys = [
      ...users.map((u) => ['message', u.id]),
      ...['::ffff:127.0.0.1', '127.0.0.1', '::1'].map((ip) => ['newsletter', 'ip:' + ip]),
    ].flatMap(([scope, id]) =>
      ['minute', 'day'].map((window) => 'limit:' + sha256(`submission:${scope}:${id}:${window}`)),
    );
    await app.get(RedisStore).client.del(...keys);
  });
  afterAll(async () => {
    if (db) {
      for (const [key, value] of Object.entries(originals))
        await db.client.siteSetting.update({
          where: { key },
          data: { value: value as Prisma.InputJsonValue },
        });
      const ids = users.map((u) => u.id);
      await db.client.message.deleteMany({ where: { userId: { in: ids } } });
      await db.client.newsletterSubscriber.deleteMany({ where: { source: 'test-' + run } });
      await db.client.consent.deleteMany({ where: { userId: { in: ids } } });
      await db.client.notification.deleteMany({ where: { userId: { in: ids } } });
      await db.client.notificationDelivery.deleteMany({ where: { userId: { in: ids } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: ids } } });
      await db.client.user.deleteMany({ where: { id: { in: ids } } });
    }
    await app?.close();
    jest.restoreAllMocks();
  });
  test('A2-15 message submission and reply send real SMTP mail and inbox notifications, enforcing ownership and idempotency', async () => {
    const key = randomUUID(),
      created = (await submit(0, {}, key).expect(201)).body.data;
    expect((await submit(0, {}, key).expect(201)).body.data.id).toBe(created.id);
    await delivered(run + '.ops@example.test', created.id);
    await api
      .get('/api/v1/messages/' + created.id)
      .set('Cookie', cookies[1])
      .expect(404);
    expect(
      (await api.get('/api/v1/me/messages?lang=en').set('Cookie', cookies[0]).expect(200)).body.data
        .total,
    ).toBe(1);
    const processed = (await reply(created.id).expect(200)).body.data;
    expect(processed).toMatchObject({
      status: 'REPLIED',
      reply: 'Reply from support',
      contactEmail: users[0].email,
    });
    await delivered(users[0].email!, 'Reply from support');
    const inbox = await api
      .get('/api/v1/me/notifications?lang=en&unreadOnly=true')
      .set('Cookie', cookies[0])
      .expect(200);
    expect(
      inbox.body.data.items.some((n: { link: string }) => n.link === '/me/messages/' + created.id),
    ).toBe(true);
    await api
      .post('/api/admin/v1/messages/' + created.id + '/close')
      .set(back)
      .set('Cookie', admin)
      .send({})
      .expect(200);
    await reply(created.id).expect(422);
    const unverified = (await submit(1, { contactEmail: 'arbitrary@example.test' }).expect(201))
      .body.data;
    await reply(unverified.id).expect(200);
    expect(
      await db.client.notificationDelivery.count({
        where: { userId: users[1].id, key: 'MESSAGE_REPLIED', channel: 'EMAIL' },
      }),
    ).toBe(0);
    expect(
      await db.client.notification.count({
        where: { userId: users[1].id, key: 'MESSAGE_REPLIED' },
      }),
    ).toBe(1);
  });
  test('message feature, sensitive subject and relation checks reject invalid writes', async () => {
    await db.client.siteSetting.update({
      where: { key: 'moderation.config' },
      data: { value: { sensitiveWords: ['blockedword'] } },
    });
    await submit(0, { subject: 'BLOCKEDWORD in title' }).expect(400);
    await submit(0, { relatedType: 'ORDER', relatedId: ulid() }).expect(404);
    await submit(0, { relatedType: 'EVENT' }).expect(400);
    await db.client.siteSetting.update({
      where: { key: 'features' },
      data: { value: { ...(originals.features as object), messages: false } },
    });
    try {
      await submit().expect(403);
    } finally {
      await db.client.siteSetting.update({
        where: { key: 'features' },
        data: { value: originals.features as Prisma.InputJsonValue },
      });
    }
  });
  test('A2-16 SMTP confirmation activates once; unsubscribe and resubscribe require fresh confirmation', async () => {
    const email = run + '.newsletter@example.test';
    expect((await subscribe(email).expect(200)).body.data.status).toBe('PENDING');
    const sent = await delivered(email, '/newsletter/confirm?token='),
      token = proof(sent.html, 'confirm'),
      leave = proof(sent.html, 'unsubscribe');
    expect(sent.html).toContain('<a href="http://localhost:3001/en/newsletter/confirm?token=');
    expect((await confirm(token).expect(200)).body.data.status).toBe('ACTIVE');
    await confirm(token).expect(400);
    expect((await subscribe(email.toUpperCase()).expect(200)).body.data.status).toBe('ACTIVE');
    await unsubscribe(leave).expect(200);
    await unsubscribe(leave).expect(200);
    expect(
      (await db.client.newsletterSubscriber.findUniqueOrThrow({ where: { email } })).status,
    ).toBe('UNSUBSCRIBED');
    expect((await subscribe(email).expect(200)).body.data.status).toBe('PENDING');
    await confirm(token).expect(400);
    const listed = await api
      .get('/api/admin/v1/newsletter-subscribers?q=' + run + '&lang=en')
      .set('Cookie', admin)
      .expect(200);
    expect(JSON.stringify(listed.body)).not.toContain(leave);
    expect(JSON.stringify(listed.body)).not.toContain('confirmTokenHash');
    const result = await app
        .get(Newsletter)
        .export(Object.assign(new SubscriberQueryDto(), { q: run }), 'en'),
      book = new Workbook();
    await book.xlsx.load(result.buffer as never);
    expect(book.worksheets[0].columnCount).toBe(6);
    expect(result.count).toBe(1);
  });
  test('newsletter rejects bad CAPTCHA and expired proof; accent-distinct email identities stay separate', async () => {
    await api
      .post('/api/v1/newsletter/subscriptions')
      .set(front)
      .send({ email: run + '.invalid@example.test', locale: 'en', captchaTicket: 'wrong' })
      .expect(400);
    const plain = 'resume.' + run + '@example.test',
      accent = 'résumé.' + run + '@example.test';
    await subscribe(plain).expect(200);
    await subscribe(accent).expect(200);
    expect(
      await db.client.newsletterSubscriber.count({ where: { email: { in: [plain, accent] } } }),
    ).toBe(2);
    const sent = await delivered(plain, '/newsletter/confirm?token='),
      token = proof(sent.html, 'confirm');
    await app.get(RedisStore).client.del('newsletter:confirm:' + sha256(token));
    await confirm(token).expect(400);
    expect(
      (await db.client.newsletterSubscriber.findUniqueOrThrow({ where: { email: plain } })).status,
    ).toBe('PENDING');
  });
});
