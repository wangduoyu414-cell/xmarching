import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Sessions } from '../src/domain/auth/sessions';
import { Notifications } from '../src/domain/notifications/notifications';
import { User } from '../src/generated/prisma/client';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';

describe('P2 account addresses and inbox', () => {
  let app: INestApplication, db: Db, api: ReturnType<typeof contractRequest>;
  const users: User[] = [],
    cookies: string[][] = [];
  const front = { Origin: 'http://localhost:3001', 'X-Requested-With': 'xmarching-web' };
  const address = {
    receiverName: '收货人',
    phone: { countryCode: '+86', number: '13800000000' },
    country: 'CN',
    province: '广东',
    city: '深圳',
    addressLine: '测试地址1号',
  };
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    await app.init();
    api = contractRequest(app);
    for (let i = 0; i < 2; i++) {
      const user = await db.client.user.create({
        data: {
          id: ulid(),
          nickname: 'P2 reader',
          locale: 'ja',
          status: 'ACTIVE',
          isMinor: false,
          email: `unverified-${ulid()}@example.test`,
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      users.push(user);
      const cookie: string[] = [];
      await app.get(Sessions).issue(
        'user',
        user.id,
        {
          cookie: (name: string, value: string) => cookie.push(`${name}=${value}`),
        } as unknown as Response,
        '127.0.0.1',
        'P2 test',
      );
      cookies.push(cookie);
    }
  });
  afterAll(async () => {
    if (db) {
      const ids = users.map((u) => u.id);
      await db.client.userAddress.deleteMany({ where: { userId: { in: ids } } });
      await db.client.notification.deleteMany({ where: { userId: { in: ids } } });
      await db.client.notificationDelivery.deleteMany({ where: { userId: { in: ids } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: ids } } });
      await db.client.user.deleteMany({ where: { id: { in: ids } } });
    }
    await app?.close();
  });
  test('addresses validate contact data, enforce ownership and serialize default selection', async () => {
    await api.get('/api/v1/me/addresses').expect(401);
    await api
      .post('/api/v1/me/addresses')
      .set(front)
      .set('Cookie', cookies[0])
      .send({ ...address, phone: undefined })
      .expect(400);
    await api
      .post('/api/v1/me/addresses')
      .set(front)
      .set('Cookie', cookies[0])
      .send({ ...address, country: 'XX' })
      .expect(400);
    const created = await api
      .post('/api/v1/me/addresses')
      .set(front)
      .set('Cookie', cookies[0])
      .send(address)
      .expect(201);
    const id = created.body.data.id;
    expect(created.body.data).toMatchObject({ ...address, isDefault: false });
    await api
      .patch('/api/v1/me/addresses/' + id)
      .set(front)
      .set('Cookie', cookies[1])
      .send({ city: 'other' })
      .expect(404);
    await api
      .delete('/api/v1/me/addresses/' + id)
      .set(front)
      .set('Cookie', cookies[1])
      .expect(404);
    await api
      .patch('/api/v1/me/addresses/' + id)
      .set(front)
      .set('Cookie', cookies[0])
      .send({ receiverName: null })
      .expect(400);
    const added = await Promise.all(
      [0, 1].map((i) =>
        api
          .post('/api/v1/me/addresses')
          .set(front)
          .set('Cookie', cookies[0])
          .send({ ...address, city: `city${i}`, isDefault: true })
          .expect(201),
      ),
    );
    const rows = await api.get('/api/v1/me/addresses').set('Cookie', cookies[0]).expect(200);
    expect(rows.body.data).toHaveLength(3);
    expect(rows.body.data.filter((a: { isDefault: boolean }) => a.isDefault)).toHaveLength(1);
    await api
      .patch('/api/v1/me/addresses/' + id)
      .set(front)
      .set('Cookie', cookies[0])
      .send({ isDefault: true, postcode: '518000' })
      .expect(200);
    expect(
      await db.client.userAddress.count({ where: { userId: users[0].id, isDefault: true } }),
    ).toBe(1);
    await api
      .delete('/api/v1/me/addresses/' + added[0].body.data.id)
      .set(front)
      .set('Cookie', cookies[0])
      .expect(204);
    await api
      .get('/api/v1/me/addresses')
      .set('Cookie', cookies[1])
      .expect(200)
      .expect((r) => expect(r.body.data).toEqual([]));
  });
  test('A2-17/18 inbox language fallback, unverified contacts, unread and ownership-safe marking', async () => {
    const notifications = app.get(Notifications);
    const memberNo = 'XM-2026-123456';
    const validityEn = '2027-11-08';
    for (const user of users)
      await notifications.user('MEMBERSHIP_APPROVED', user, {
        link: '/me/membership',
        memberNo,
        validityEn,
      });
    await notifications.user('MEMBERSHIP_SUBMITTED', users[0]);
    expect(
      await db.client.notificationDelivery.count({
        where: { userId: { in: users.map((u) => u.id) } },
      }),
    ).toBe(0);
    const template = await db.client.notificationTemplate.findUniqueOrThrow({
      where: { key_channel_locale: { key: 'MEMBERSHIP_APPROVED', channel: 'INBOX', locale: 'en' } },
    });
    const list = await api
      .get('/api/v1/me/notifications?unreadOnly=true')
      .set('Cookie', cookies[0])
      .expect(200);
    expect(list.body.data.total).toBe(2);
    expect(
      list.body.data.items.find((n: { key: string }) => n.key === 'MEMBERSHIP_APPROVED'),
    ).toMatchObject({
      title: template.subject,
      body: `Your member number is ${memberNo}. Validity: ${validityEn}.`,
      link: '/me/membership',
    });
    const own = list.body.data.items[0];
    const foreign = await db.client.notification.findFirstOrThrow({
      where: { userId: users[1].id },
    });
    await api
      .post('/api/v1/me/notifications/read')
      .set(front)
      .set('Cookie', cookies[0])
      .send({ ids: [own.id, foreign.id] })
      .expect(204);
    const firstRead = await db.client.notification.findUniqueOrThrow({ where: { id: own.id } });
    await api
      .post('/api/v1/me/notifications/read')
      .set(front)
      .set('Cookie', cookies[0])
      .send({ ids: [own.id] })
      .expect(204);
    expect(
      (await db.client.notification.findUniqueOrThrow({ where: { id: own.id } })).readAt,
    ).toEqual(firstRead.readAt);
    expect(
      (await db.client.notification.findUniqueOrThrow({ where: { id: foreign.id } })).readAt,
    ).toBeNull();
    await api
      .get('/api/v1/me/notifications/unread-count')
      .set('Cookie', cookies[0])
      .expect(200)
      .expect((r) => expect(r.body.data.count).toBe(1));
    for (const body of [{}, { all: false }, { all: true, ids: [own.id] }])
      await api
        .post('/api/v1/me/notifications/read')
        .set(front)
        .set('Cookie', cookies[0])
        .send(body)
        .expect(400);
    await api
      .post('/api/v1/me/notifications/read')
      .set(front)
      .set('Cookie', cookies[0])
      .send({ all: true })
      .expect(204);
    await api
      .get('/api/v1/me/notifications?unreadOnly=true')
      .set('Cookie', cookies[0])
      .expect(200)
      .expect((r) => expect(r.body.data.total).toBe(0));
    await api
      .get('/api/v1/me/notifications?unreadOnly=invalid')
      .set('Cookie', cookies[0])
      .expect(400);
  });
  test('inbox is transactional and inactive accounts cannot mutate saved resources', async () => {
    const count = await db.client.notification.count({ where: { userId: users[0].id } });
    await expect(
      db.client.$transaction(async (tx) => {
        await app.get(Notifications).user('MEMBERSHIP_APPROVED', users[0], {}, tx);
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    expect(await db.client.notification.count({ where: { userId: users[0].id } })).toBe(count);
    await db.client.user.update({
      where: { id: users[0].id },
      data: { status: 'DELETION_PENDING' },
    });
    try {
      await api
        .post('/api/v1/me/addresses')
        .set(front)
        .set('Cookie', cookies[0])
        .send(address)
        .expect(403);
      await api
        .post('/api/v1/me/notifications/read')
        .set(front)
        .set('Cookie', cookies[0])
        .send({ all: true })
        .expect(403);
    } finally {
      await db.client.user.update({ where: { id: users[0].id }, data: { status: 'ACTIVE' } });
    }
  });
});
