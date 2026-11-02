import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Sessions } from '../src/domain/auth/sessions';
import { AccountDeletion } from '../src/domain/auth/account-deletion';
import { Interactions } from '../src/domain/review/interactions';
import { Prisma } from '../src/generated/prisma/client';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('P3 work interactions', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    seasonId: string,
    features: Prisma.JsonValue;
  const users: string[] = [],
    cookies: string[][] = [],
    ids: string[] = [],
    headers = { Origin: 'http://localhost:3001', 'X-Requested-With': 'xmarching-web' };
  const work = async () => {
    const id = ulid();
    ids.push(id);
    return db.client.work.create({
      data: {
        id,
        title: { 'zh-CN': '互动作品', en: 'Interaction work' },
        seasonId,
        video: {
          provider: 'MOCK',
          videoId: ulid(),
          status: 'READY',
          durationSec: 4,
          uploadStartedAt: new Date().toISOString(),
        },
        featured: true,
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    });
  };
  const put = (path: string, i = 0) =>
    api
      .put('/api/v1/' + path)
      .set(headers)
      .set('Cookie', cookies[i]);
  const del = (path: string, i = 0) =>
    api
      .delete('/api/v1/' + path)
      .set(headers)
      .set('Cookie', cookies[i]);
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    await app.init();
    api = contractRequest(app);
    features = (await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'features' } }))
      .value;
    seasonId = ulid();
    const used = (await db.client.season.findMany()).map((s) => s.year);
    await db.client.season.create({
      data: {
        id: seasonId,
        year: [...Array(200)].map((_, i) => 2000 + i).find((y) => !used.includes(y))!,
        name: { 'zh-CN': '互动赛季' },
        notice: {},
        scheduleNote: {},
        isCurrent: false,
        status: 'PUBLISHED',
      },
    });
    for (let i = 0; i < 3; i++) {
      const id = ulid();
      users.push(id);
      await db.client.user.create({
        data: {
          id,
          nickname: 'Interaction user',
          locale: 'en',
          status: 'ACTIVE',
          isMinor: false,
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      const c: string[] = [];
      await app
        .get(Sessions)
        .issue(
          'user',
          id,
          { cookie: (n: string, v: string) => c.push(`${n}=${v}`) } as unknown as Response,
          '127.0.0.1',
          'P3 interaction',
        );
      cookies.push(c);
      if (i < 2)
        await db.client.consent.createMany({
          data: (['USER_AGREEMENT', 'PRIVACY_POLICY'] as const).map((docKey) => ({
            id: ulid(),
            userId: id,
            docKey,
            version: 1,
            locale: 'en',
            acceptedAt: new Date(),
            ip: '127.0.0.1',
            ua: 'P3 interaction',
          })),
        });
    }
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    if (db) {
      await db.client.siteSetting.update({
        where: { key: 'features' },
        data: { value: features as Prisma.InputJsonValue },
      });
      await db.client.workLike.deleteMany({ where: { workId: { in: ids } } });
      await db.client.favorite.deleteMany({ where: { targetId: { in: ids } } });
      await db.client.work.deleteMany({ where: { id: { in: ids } } });
      await db.client.season.deleteMany({ where: { id: seasonId } });
      for (const model of [
        db.client.userSession,
        db.client.consent,
        db.client.accountDeletion,
        db.client.notification,
        db.client.notificationDelivery,
      ])
        await (model as { deleteMany: (args: object) => Promise<unknown> }).deleteMany({
          where: { userId: { in: users } },
        });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
    }
    await app?.close();
  });
  test('A3-3 simultaneous duplicate likes add one, repeated unlike subtracts once; auth, consent and features enforced', async () => {
    const w = await work();
    await api.put(`/api/v1/works/${w.id}/like`).set(headers).expect(401);
    await put(`works/${w.id}/like`, 2).expect(403);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => put(`works/${w.id}/like`).expect(200)),
    );
    expect(results.every((r) => r.body.data.liked && r.body.data.likeCount === 1)).toBe(true);
    expect((await put(`works/${w.id}/like`, 1).expect(200)).body.data.likeCount).toBe(2);
    await del(`works/${w.id}/like`).expect(200);
    expect((await del(`works/${w.id}/like`).expect(200)).body.data.likeCount).toBe(1);
    const changed = await db.client.work.findUniqueOrThrow({ where: { id: w.id } });
    expect(changed.version).toBe(w.version);
    expect(changed.updatedAt).toEqual(w.updatedAt);
    await db.client.siteSetting.update({
      where: { key: 'features' },
      data: { value: { ...(features as object), likes: false } },
    });
    await put(`works/${w.id}/like`).expect(403);
    await del(`works/${w.id}/like`, 1).expect(200);
    await db.client.siteSetting.update({
      where: { key: 'features' },
      data: { value: features as Prisma.InputJsonValue },
    });
  });
  test('A3-11 favorites are private, idempotent and omit offline works; details expose only the current reader state', async () => {
    const w = await work();
    await put(`favorites/WORK/${w.id}`).expect(200);
    expect((await put(`favorites/WORK/${w.id}`).expect(200)).body.data.favoriteCount).toBe(1);
    expect(
      (
        await api
          .get('/api/v1/me/favorites?type=WORK&lang=en')
          .set('Cookie', cookies[0])
          .expect(200)
      ).body.data.items.map((r: { id: string }) => r.id),
    ).toContain(w.id);
    expect(
      (await api.get('/api/v1/me/favorites').set('Cookie', cookies[1]).expect(200)).body.data.total,
    ).toBe(0);
    expect(
      (
        await api
          .get('/api/v1/works/' + w.id)
          .set('Cookie', cookies[0])
          .expect(200)
      ).body.data.favorited,
    ).toBe(true);
    expect((await api.get('/api/v1/works/' + w.id).expect(200)).body.data.favorited).toBe(false);
    await db.client.work.update({ where: { id: w.id }, data: { status: 'OFFLINE' } });
    expect(
      (await api.get('/api/v1/me/favorites').set('Cookie', cookies[0]).expect(200)).body.data.total,
    ).toBe(0);
    await db.client.work.update({ where: { id: w.id }, data: { status: 'PUBLISHED' } });
    await del(`favorites/WORK/${w.id}`).expect(200);
    expect((await del(`favorites/WORK/${w.id}`).expect(200)).body.data.favoriteCount).toBe(0);
  });
  test('views deduplicate for ten minutes, flush in a batch and recover a failed DB write without losing the batch', async () => {
    const w = await work(),
      service = app.get(Interactions);
    for (let i = 0; i < 3; i++)
      await api.post(`/api/v1/works/${w.id}/views`).set(headers).expect(204);
    await api
      .post(`/api/v1/works/${w.id}/views`)
      .set(headers)
      .set('Cookie', cookies[0])
      .expect(204);
    expect((await db.client.work.findUniqueOrThrow({ where: { id: w.id } })).viewCount).toBe(0);
    const failure = jest
      .spyOn(db.client, '$transaction')
      .mockRejectedValueOnce(new Error('temporary test outage'));
    await expect(service.flushViews()).rejects.toThrow('temporary test outage');
    failure.mockRestore();
    expect(await service.flushViews()).toEqual({ views: 2 });
    expect(await service.flushViews()).toEqual({ views: 0 });
    const row = await db.client.work.findUniqueOrThrow({ where: { id: w.id } });
    expect(row.viewCount).toBe(2);
    expect(row.updatedAt).toEqual(w.updatedAt);
  });
  test('account deletion removes favorites and decrements counts, while preserving anonymous likes', async () => {
    const w = await work();
    await put(`favorites/WORK/${w.id}`, 1).expect(200);
    await put(`works/${w.id}/like`, 1).expect(200);
    await db.client.user.update({ where: { id: users[1] }, data: { status: 'DELETION_PENDING' } });
    await db.client.accountDeletion.create({
      data: {
        id: ulid(),
        userId: users[1],
        status: 'PENDING',
        requestedAt: new Date(Date.now() - 8 * 86400000),
        scheduledAt: new Date(Date.now() - 1000),
      },
    });
    await app.get(AccountDeletion).completeDue();
    expect((await db.client.user.findUniqueOrThrow({ where: { id: users[1] } })).status).toBe(
      'DELETED',
    );
    const row = await db.client.work.findUniqueOrThrow({ where: { id: w.id } });
    expect(row.favoriteCount).toBe(0);
    expect(row.likeCount).toBe(1);
    expect(await db.client.favorite.count({ where: { userId: users[1] } })).toBe(0);
    expect(await db.client.workLike.count({ where: { workId: w.id } })).toBe(1);
  });
});
