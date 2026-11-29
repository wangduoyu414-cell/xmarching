import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';

// HTTP/API load only: RTC media remains MOCK. Each address represents a distinct viewer.
describe('event peak API load', () => {
  let app: INestApplication, db: Db, enabled: boolean;
  const ids = Array.from({ length: 201 }, () => ulid()),
    sessionId = ulid(),
    cookies: string[][] = [],
    ua = 'peak-' + sessionId,
    proxy = process.env.TRUST_PROXY;
  beforeAll(async () => {
    process.env.TRUST_PROXY = '127.0.0.1,::1';
    app = await createApp();
    db = app.get(Db);
    enabled = (await db.client.featureFlag.findUniqueOrThrow({ where: { key: 'live' } })).enabled;
    await db.client.featureFlag.update({ where: { key: 'live' }, data: { enabled: true } });
    await db.client.user.createMany({
      data: ids.map((id) => ({
        id,
        nickname: 'Peak fixture',
        status: 'ACTIVE' as const,
        isMinor: false,
        birthDate: new Date('1990-01-01'),
        locale: 'zh-CN',
        registerChannel: 'EMAIL' as const,
        registeredIp: '127.0.0.1',
      })),
    });
    const pages = await db.client.page.findMany({
      where: { key: { in: ['USER_AGREEMENT', 'PRIVACY_POLICY'] } },
    });
    await db.client.consent.createMany({
      data: ids.flatMap((userId) =>
        pages.map((p) => ({
          id: ulid(),
          userId,
          docKey: p.key as 'USER_AGREEMENT' | 'PRIVACY_POLICY',
          version: p.currentVersion,
          locale: 'zh-CN',
          acceptedAt: new Date(),
          ip: '127.0.0.1',
          ua,
        })),
      ),
    });
    await db.client.liveSession.create({
      data: {
        id: sessionId,
        title: 'Peak fixture',
        hostUserId: ids[200],
        assistantIds: [],
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
        status: 'LIVE',
        startAt: new Date(Date.now() - 60000),
        endAt: new Date(Date.now() + 3600000),
        quizzes: [],
        presentation: {},
        createdBy: ids[200],
      },
    });
    await app.init();
    for (const id of ids.slice(0, 200)) {
      const values: string[] = [];
      await app.get(Sessions).issue(
        'user',
        id,
        {
          cookie(name: string, value: string) {
            values.push(name + '=' + value);
            return this;
          },
        } as Response,
        '127.0.0.1',
        ua,
      );
      cookies.push(values);
    }
  }, 60000);
  afterAll(async () => {
    try {
      await db.client.liveSession.deleteMany({ where: { id: sessionId } });
      await db.client.user.deleteMany({ where: { id: { in: ids } } });
      if (enabled !== undefined)
        await db.client.featureFlag.update({ where: { key: 'live' }, data: { enabled } });
    } finally {
      if (proxy === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = proxy;
      await app?.close();
    }
  });
  test('200 viewers join and heartbeat, and 200 public home requests complete', async () => {
    for (const phase of ['join', 'heartbeat', 'home']) {
      const results = await Promise.all(
        cookies.map(async (cookie, i) => {
          const start = performance.now();
          const r = request(app.getHttpServer())
            [phase === 'home' ? 'get' : 'post'](
              phase === 'home' ? '/api/v1/home' : `/api/v1/live/${sessionId}/${phase}`,
            )
            .set('X-Forwarded-For', '198.18.0.' + (i + 1))
            .set({
              Origin: 'http://localhost:3001',
              'X-Requested-With': 'xmarching-web',
              'User-Agent': ua,
              'Idempotency-Key': randomUUID(),
            });
          if (phase !== 'home') r.set('Cookie', cookie).send({});
          const res = await r;
          return {
            ms: Math.round(performance.now() - start),
            status: res.status,
            code: res.body.error?.code,
          };
        }),
      );
      const times = results.map((r) => r.ms).sort((a, b) => a - b);
      console.info(
        JSON.stringify({
          phase,
          requests: results.length,
          p50Ms: times[99],
          p95Ms: times[189],
          maxMs: times[199],
          statuses: results.reduce<Record<number, number>>((a, r) => {
            a[r.status] = (a[r.status] ?? 0) + 1;
            return a;
          }, {}),
        }),
      );
      expect(results.filter((r) => r.status !== 200)).toEqual([]);
    }
    expect(await db.client.liveAttendance.count({ where: { sessionId } })).toBe(200);
  }, 120000);
});
