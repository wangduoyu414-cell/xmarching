import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';
import { LiveParticipants } from '../src/domain/ecosystem/live-participants';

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
  test('expired and excess work never reaches the database, and failed work releases the next slot', async () => {
    const participants = new LiveParticipants(1, 1, 100);
    const read = () => db.client.liveSession.count({ where: { id: sessionId } });
    const before = await read();
    const reads: string[] = [];
    const record = async (label: string) => {
      reads.push(label);
      return read();
    };
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const first = participants.run(() => blocked);
    const busy = { status: 429, details: { reason: 'LIVE_BUSY' }, retryAfter: 3 };
    try {
      const expired = participants.run(() => record('expired'));
      await expect(participants.run(() => record('excess'))).rejects.toMatchObject(busy);
      await expect(expired).rejects.toMatchObject(busy);
    } finally {
      release();
    }
    await first;
    await expect(participants.run(() => record('retry'))).resolves.toBe(before);
    const failures = new LiveParticipants(1, 1, 5000);
    const failed = failures.run(() =>
      db.client.liveSession.findUniqueOrThrow({ where: { id: ulid() } }),
    );
    const next = failures.run(() => record('next'));
    await expect(failed).rejects.toMatchObject({ code: 'P2025' });
    await expect(next).resolves.toBe(before);
    expect(reads).toEqual(['retry', 'next']);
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
  test('only one viewer can take the last seat and a delayed heartbeat cannot reclaim it', async () => {
    const id = ulid();
    const row = await db.client.liveSession.findUniqueOrThrow({ where: { id: sessionId } });
    const requestSeat = (index: number, action: 'join' | 'heartbeat' | 'leave') =>
      request(app.getHttpServer())
        .post(`/api/v1/live/${id}/${action}`)
        .set('X-Forwarded-For', '198.18.1.' + (index + 1))
        .set({
          Origin: 'http://localhost:3001',
          'X-Requested-With': 'xmarching-web',
          'User-Agent': ua,
          'Idempotency-Key': randomUUID(),
        })
        .set('Cookie', cookies[index])
        .send({});
    await db.client.liveSession.create({
      data: { ...row, id, assistantIds: [], quizzes: [], presentation: {} },
    });
    try {
      await db.client.policySetting.create({
        data: {
          id: ulid(),
          key: 'live.limits',
          scopeType: 'LIVE',
          scopeId: id,
          updatedBy: ids[200],
          value: {
            kind: 'OBJECT',
            fields: [
              { key: 'capacity', value: '1' },
              { key: 'attendanceSeconds', value: '60' },
            ],
          },
        },
      });
      const results = await Promise.all([requestSeat(0, 'join'), requestSeat(1, 'join')]);
      expect(results.map((row) => row.status).sort()).toEqual([200, 409]);
      const winner = results.findIndex((r) => r.status === 200);
      const second = 1 - winner;
      await requestSeat(winner, 'join').expect(200);
      await db.client.liveAttendance.update({
        where: { sessionId_userId: { sessionId: id, userId: ids[winner] } },
        data: { lastSeenAt: new Date(Date.now() - 120000) },
      });
      await requestSeat(second, 'join').expect(200);
      await requestSeat(winner, 'heartbeat').expect(409);
      await requestSeat(second, 'leave').expect(200);
      await requestSeat(winner, 'heartbeat').expect(200);
      const record = await db.client.liveAttendance.findFirstOrThrow({
        where: { sessionId: id, leftAt: null },
      });
      expect(record.userId).toBe(ids[winner]);
      expect(record.presentSeconds).toBe(0);
    } finally {
      await db.client.policySetting.deleteMany({ where: { scopeType: 'LIVE', scopeId: id } });
      await db.client.liveSession.deleteMany({ where: { id } });
    }
  }, 60000);
});
