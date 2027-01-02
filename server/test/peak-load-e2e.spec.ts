import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';
import { Admission, LiveBatches } from '../src/domain/ecosystem/live-admissions';
import { LiveJoinDto } from '../src/domain/ecosystem/live.dto';
import { beijingDay } from '../src/domain/courses/checkin-rules';
import { Live } from '../src/domain/ecosystem/live';
import { RateLimit } from '../src/common/redis-tools';
import { LiveParticipants } from '../src/domain/ecosystem/live-participants';

// Exercise HTTP admission and attendance without sending commercial media.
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
    await app.listen(0, '127.0.0.1');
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
      await db.client.userSession.deleteMany({ where: { userId: { in: ids } } });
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
  test('expired admission batches never enter a transaction, even after a capacity slot opens', async () => {
    const turns = new LiveParticipants(1, 4, 5000);
    let release!: () => void;
    const holding = turns.run(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    let transactions = 0;
    const admissions = new LiveBatches<Admission, LiveJoinDto>(
      turns,
      async (room, group) => {
        transactions++;
        const live = app.get(Live);
        return Promise.all(group.map((x) => live.join(x.principal, room, x.mode)));
      },
      2,
      1,
      100,
    );
    const session = await db.client.userSession.findFirstOrThrow({ where: { userId: ids[4] } });
    const entry = {
      principal: { id: ids[4], sessionId: session.id, typ: 'user' as const, permissions: [] },
      mode: 'COURSEWARE' as const,
    };
    const busy = { status: 429, details: { reason: 'LIVE_BUSY' } };
    try {
      const expired = admissions.submit(sessionId, entry);
      await expect(admissions.submit(sessionId, entry)).rejects.toMatchObject(busy);
      await expect(expired).rejects.toMatchObject(busy);
    } finally {
      release();
    }
    await holding;
    await new Promise<void>((r) => setImmediate(r));
    expect(transactions).toBe(0);
    expect(await db.client.liveAttendance.count({ where: { sessionId, userId: ids[4] } })).toBe(0);
  });

  test('a full processing slot times out only the waiting group, not newer classroom requests', async () => {
    const turns = new LiveParticipants(1, 4, 250);
    let release!: () => void;
    const held = turns.run(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const batches = new LiveBatches<string, number>(
      turns,
      async (room, group) =>
        Promise.all(
          group.map((userId) =>
            db.client.liveAttendance.count({ where: { sessionId: room, userId } }),
          ),
        ),
      24,
      8,
      5000,
    );
    const expired = batches.submit(sessionId, ids[0]);
    const first = expect(expired).rejects.toMatchObject({
      status: 429,
      details: { reason: 'LIVE_BUSY' },
    });
    await new Promise<void>((next) => setImmediate(next));
    const second = batches.submit(sessionId, ids[1]);
    try {
      await first;
    } finally {
      release();
      await held;
    }
    await expect(second).resolves.toBe(0);
  });

  test('a missing classroom preserves per-session authentication failures', async () => {
    const room = ulid();
    const live = app.get(Live);
    const session = await db.client.userSession.findFirstOrThrow({ where: { userId: ids[5] } });
    const p = { id: ids[5], typ: 'user' as const, permissions: [], sessionId: session.id };
    const results = await Promise.allSettled([
      live.join({ ...p, sessionId: ulid() }, room, 'COURSEWARE'),
      live.join(p, room, 'COURSEWARE'),
    ]);
    expect(results).toMatchObject([
      { status: 'rejected', reason: { code: 'UNAUTHENTICATED' } },
      { status: 'rejected', reason: { code: 'NOT_FOUND' } },
    ]);
  });

  test('one rejected session does not consume a seat or cancel another account in its batch', async () => {
    const room = ulid();
    const fixture = await db.client.liveSession.findUniqueOrThrow({ where: { id: sessionId } });
    await db.client.liveSession.create({
      data: { ...fixture, id: room, assistantIds: [], quizzes: [], presentation: {} },
    });
    try {
      const live = app.get(Live);
      const session = await db.client.userSession.findFirstOrThrow({ where: { userId: ids[7] } });
      const principal = {
        typ: 'user' as const,
        sessionId: session.id,
        id: ids[7],
        permissions: [],
      };
      const results = await Promise.allSettled([
        live.join({ ...principal, id: ids[8], sessionId: ulid() }, room, 'COURSEWARE'),
        live.join(principal, room, 'COURSEWARE'),
        live.join(principal, room, 'COURSEWARE'),
      ]);
      expect(results).toMatchObject([
        { status: 'rejected', reason: { code: 'UNAUTHENTICATED' } },
        { status: 'fulfilled', value: { userId: ids[7], provider: 'OFF' } },
        { status: 'fulfilled', value: { userId: ids[7], provider: 'OFF' } },
      ]);
      const seen = new Date(Date.now() - 35000);
      await db.client.liveAttendance.updateMany({
        where: { sessionId: room },
        data: {
          lastSeenAt: seen,
          quizResults: [{ id: 'beat', answerIndex: 1, correct: true }],
          followAlongCompletion: 80,
        },
      });
      const pulse = await Promise.allSettled([
        live.attendance({ ...principal, sessionId: ulid() }, room, 'heartbeat'),
        live.attendance(principal, room, 'heartbeat'),
        live.attendance(principal, room, 'heartbeat'),
      ]);
      expect(pulse[0]).toMatchObject({ status: 'rejected', reason: { code: 'UNAUTHENTICATED' } });
      const stored = await db.client.liveAttendance.findFirstOrThrow({
        where: { sessionId: room },
      });
      expect(stored.presentSeconds).toBe(Math.floor((+stored.lastSeenAt - +seen) / 1000));
      expect(stored.presentSeconds).toBeGreaterThanOrEqual(35);
      for (const result of pulse.slice(1))
        expect(result).toMatchObject({
          status: 'fulfilled',
          value: {
            userId: ids[7],
            presentSeconds: stored.presentSeconds,
            quizResults: [{ id: 'beat', correct: true }],
            followAlongCompletion: 80,
          },
        });
      expect(
        await db.client.liveAttendance.findMany({
          where: { sessionId: room },
          select: { userId: true },
        }),
      ).toEqual([{ userId: ids[7] }]);
    } finally {
      await db.client.liveSession.delete({ where: { id: room } });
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
  test('one school network can join a team class, maintain attendance and switch rooms without crossing users', async () => {
    const team = ulid(),
      school = ulid(),
      region = ulid(),
      course = ulid(),
      level = ulid(),
      room = ulid(),
      other = ulid();
    const fixture = await db.client.liveSession.findUniqueOrThrow({ where: { id: sessionId } });
    const campus = (
      i: number,
      id: string,
      phase: string,
      key: string = randomUUID(),
      text = phase + ' ' + i,
    ) => {
      const nav = phase === 'me' || phase === 'me/notifications/unread-count';
      const posting = phase === 'question' || phase === 'follow-up';
      const read = nav || phase === 'detail' || phase === 'messages';
      const url = nav
        ? '/api/v1/' + phase
        : '/api/v1/live/' +
          id +
          (phase === 'detail' ? '' : '/' + (posting ? 'messages' : phase)) +
          (phase === 'join' ? '?mode=COURSEWARE' : '');
      const r = request(app.getHttpServer())
        [read ? 'get' : 'post'](url)
        .set('X-Forwarded-For', '198.18.20.1')
        .set('Cookie', cookies[i])
        .set({
          Origin: 'http://localhost:3001',
          'X-Requested-With': 'xmarching-web',
          'User-Agent': ua,
          'Idempotency-Key': key,
        });
      return read ? r : r.send(posting ? { text } : {});
    };
    try {
      await db.client.region.create({ data: { code: region, name: 'Peak region', enabled: true } });
      await db.client.school.create({
        data: {
          id: school,
          name: 'Peak school',
          type: 'HIGH_SCHOOL',
          aliases: [],
          source: 'ADMIN',
          regionCode: region,
          status: 'ACTIVE',
        },
      });
      await db.client.course.create({
        data: {
          id: course,
          slug: 'peak-' + course.toLowerCase(),
          track: 'test',
          title: { 'zh-CN': 'Peak course' },
          level: 'BEGINNER',
          access: 'MEMBER',
          status: 'PUBLISHED',
          publishedAt: new Date(),
        },
      });
      await db.client.membershipLevel.create({
        data: {
          id: level,
          code: level,
          name: { 'zh-CN': 'Peak member' },
          description: {},
          requiresReview: true,
          enabled: true,
        },
      });
      const now = new Date();
      await db.client.membership.createMany({
        data: ids.slice(0, 200).map((userId) => ({
          id: ulid(),
          userId,
          levelId: level,
          type: 'INDIVIDUAL' as const,
          role: 'ENTHUSIAST' as const,
          idType: 'OTHER' as const,
          idNumberKeyVersion: 1,
          country: 'CN',
          region: '北京',
          occupation: 'Student',
          consentVersions: {},
          status: 'APPROVED' as const,
          validFrom: now,
          submittedAt: now,
        })),
      });
      await db.client.team.create({
        data: {
          id: team,
          schoolId: school,
          slug: 'peak-' + team.toLowerCase(),
          name: { 'zh-CN': 'Peak team' },
          country: 'CN',
          city: { 'zh-CN': '北京' },
          type: 'SCHOOL',
          socials: [],
          status: 'PUBLISHED',
        },
      });
      await db.client.teamMember.createMany({
        data: ids.slice(0, 200).map((userId) => ({
          id: ulid(),
          teamId: team,
          userId,
          role: 'MEMBER',
          status: 'CONFIRMED',
          joinMethod: 'INVITE',
        })),
      });
      for (const id of [room, other]) {
        await db.client.liveSession.create({
          data: {
            ...fixture,
            id,
            scopeType: 'TEAM',
            scopeId: team,
            courseId: course,
            assistantIds: [],
            quizzes: [],
            presentation: {},
          },
        });
      }
      for (const phase of [
        'me',
        'me/notifications/unread-count',
        'detail',
        'join',
        'heartbeat',
        'messages',
        'two-rooms',
        'question',
        'follow-up',
        'authors',
      ]) {
        const results = await Promise.all(
          cookies.map(async (_, i) => {
            const id = phase === 'two-rooms' && i % 2 === 1 ? other : room;
            const started = performance.now();
            const res = await (phase === 'authors'
              ? campus(i, id, 'messages').query({ pageSize: 100 })
              : campus(i, id, phase === 'two-rooms' ? 'join' : phase));
            const ms = Math.round(performance.now() - started);
            if (res.status === 200 && phase === 'authors') {
              expect(res.body.data.total).toBe(2);
              expect(res.body.data.items).toMatchObject([
                { userId: ids[i], text: 'follow-up ' + i },
                { userId: ids[i], text: 'question ' + i },
              ]);
            }
            if (res.status === 200 && phase === 'me') expect(res.body.data.id).toBe(ids[i]);
            if (res.status === 200 && (phase === 'question' || phase === 'follow-up'))
              expect(res.body.data).toMatchObject({
                userId: ids[i],
                sessionId: room,
                status: 'PENDING_REVIEW',
                text: phase + ' ' + i,
              });
            if (res.status === 200 && ['join', 'two-rooms', 'heartbeat'].includes(phase)) {
              expect(res.body.data.userId).toBe(ids[i]);
              expect(res.body.data.sessionId).toBe(id);
              if (phase !== 'heartbeat')
                expect(res.body.data).toMatchObject({
                  provider: 'OFF',
                  role: 'VIEWER',
                  attendance: { checkedIn: false, micStatus: 'OFF' },
                });
            }
            return { ms, status: res.status };
          }),
        );
        const times = results.map((x) => x.ms).sort((a, b) => a - b);
        console.info(
          JSON.stringify({
            phase: 'school-' + phase,
            requests: results.length,
            p50Ms: times[99],
            p95Ms: times[189],
            maxMs: times[199],
            ok: results.filter((x) => x.status === 200).length,
          }),
        );
        expect(results.filter((x) => x.status !== 200)).toEqual([]);
      }
      expect(await db.client.liveAttendance.count({ where: { sessionId: room } })).toBe(200);
      expect(await db.client.liveAttendance.count({ where: { sessionId: other } })).toBe(100);
      expect(await db.client.liveMessage.count({ where: { sessionId: room } })).toBe(400);
      const personal = (await campus(4, room, 'messages').expect(200)).body.data;
      expect(personal.total).toBe(2);
      expect(personal.items).toMatchObject([{ userId: ids[4] }, { userId: ids[4] }]);
      await request(app.getHttpServer())
        .get('/api/v1/home')
        .set('X-Forwarded-For', '198.18.20.1')
        .expect(200);
      const rate = app.get(RateLimit);
      for (let n = 2; n < 12; n++) await rate.check('live-message:user:' + ids[6], 12, 60000);
      await campus(6, room, 'question').expect(429);
      await campus(6, room, 'heartbeat').expect(200);
      await campus(6, room, 'messages').expect(200);
      await db.client.membership.updateMany({
        where: { levelId: level, userId: ids[4] },
        data: { validTo: new Date(Date.now() - 1000) },
      });
      const retried = await Promise.all([4, 5].map((i) => campus(i, room, 'join')));
      expect(retried.map((r) => r.status)).toEqual([403, 200]);
      await campus(4, room, 'question').expect(403);
      expect(await db.client.liveMessage.count({ where: { sessionId: room } })).toBe(400);
      await db.client.teamMember.updateMany({
        where: { teamId: team, userId: ids[0] },
        data: { graduatedAt: new Date() },
      });
      await db.client.liveAttendance.updateMany({
        where: { sessionId: room, userId: ids[1] },
        data: { micStatus: 'REMOVED', leftAt: new Date() },
      });
      const retry = await Promise.all([0, 1, 2, 2, 3].map((i) => campus(i, room, 'join')));
      expect(retry.map((x) => x.status)).toEqual([403, 403, 200, 200, 200]);
      expect(
        await db.client.liveAttendance.count({ where: { sessionId: room, userId: ids[2] } }),
      ).toBe(1);
      await campus(0, room, 'heartbeat').expect(403);
      await campus(0, room, 'messages').expect(403);
      await db.client.liveAttendance.updateMany({
        where: { sessionId: room, userId: ids[8] },
        data: { lastSeenAt: new Date(Date.now() - 91000) },
      });
      const key = randomUUID();
      const mixed = await Promise.all([
        campus(0, room, 'question'),
        campus(1, room, 'question'),
        campus(2, room, 'question', key, '  同一人的第一条  '),
        campus(2, room, 'follow-up', randomUUID(), '同一人的第二条 [mock:block]'),
        campus(4, room, 'question'),
        campus(5, room, 'question'),
        campus(8, room, 'question'),
        campus(2, other, 'question'),
        campus(3, other, 'question'),
      ]);
      expect(mixed.map((r) => r.status)).toEqual([403, 403, 200, 200, 403, 200, 403, 403, 200]);
      expect(mixed[2].body.data).toMatchObject({
        userId: ids[2],
        text: '同一人的第一条',
        status: 'PENDING_REVIEW',
        version: 1,
      });
      expect(mixed[3].body.data).toMatchObject({
        userId: ids[2],
        text: '同一人的第二条 [mock:block]',
        status: 'BLOCKED',
      });
      expect(mixed[5].body.data).toMatchObject({
        userId: ids[5],
        sessionId: room,
        status: 'PENDING_REVIEW',
      });
      expect(mixed[8].body.data).toMatchObject({ userId: ids[3], sessionId: other });
      const replay = await campus(2, room, 'question', key, '  同一人的第一条  ').expect(200);
      expect(replay.body.data).toEqual(mixed[2].body.data);
      expect(await db.client.liveMessage.count({ where: { sessionId: room } })).toBe(403);
      expect(await db.client.liveMessage.count({ where: { sessionId: other } })).toBe(1);
      const published = mixed[2].body.data.id;
      const blocked = mixed[3].body.data.id;
      const timestamp = new Date();
      await db.client.liveMessage.update({
        where: { id: published },
        data: { status: 'APPROVED', reviewedBy: ids[3], createdAt: timestamp },
      });
      await db.client.liveMessage.update({
        where: { id: blocked },
        data: { createdAt: timestamp },
      });
      const [small, next, own, peer] = await Promise.all([
        campus(2, room, 'messages').query({ pageSize: 1 }),
        campus(2, room, 'messages').query({ pageSize: 1, page: 2 }),
        campus(2, room, 'messages').query({ pageSize: 4 }),
        campus(7, room, 'messages').query({ pageSize: 100 }),
      ]);
      const firstPair = [published, blocked].sort().reverse();
      for (const response of [small, next, own, peer]) {
        expect(response.status).toBe(200);
        for (const item of response.body.data.items) {
          expect(item).not.toHaveProperty('safety');
          expect(item).not.toHaveProperty('reviewedBy');
        }
      }
      expect(small.body.data).toMatchObject({ total: 4, items: [{ id: firstPair[0] }] });
      expect(next.body.data).toMatchObject({ total: 4, items: [{ id: firstPair[1] }] });
      expect(own.body.data.items.slice(0, 2)).toEqual([
        ...small.body.data.items,
        ...next.body.data.items,
      ]);
      expect(own.body.data.items).toMatchObject(
        Array.from({ length: 4 }, () => ({ userId: ids[2] })),
      );
      expect(own.body.data.items).toHaveLength(4);
      expect(peer.body.data).toMatchObject({
        total: 3,
        items: [{ id: published, status: 'APPROVED' }, { userId: ids[7] }, { userId: ids[7] }],
      });
      expect(peer.body.data.items[0]).not.toHaveProperty('userId');
      const session = await db.client.userSession.findFirstOrThrow({
        where: { userId: ids[10], revokedAt: null },
      });
      await campus(10, room, 'messages').expect(200);
      try {
        await db.client.userSession.update({
          where: { id: session.id },
          data: { revokedAt: new Date() },
        });
        await db.client.user.update({ where: { id: ids[11] }, data: { status: 'DISABLED' } });
        await db.client.user.update({
          where: { id: ids[12] },
          data: { status: 'DELETION_PENDING' },
        });
        await db.client.user.update({ where: { id: ids[13] }, data: { status: 'DELETED' } });
        const statuses = await Promise.all(
          [10, 11, 12, 13, 14].map((i) => campus(i, room, 'question')),
        );
        expect(statuses.map((r) => r.status)).toEqual([401, 403, 403, 401, 200]);
        expect(statuses[4].body.data.userId).toBe(ids[14]);
        expect(await db.client.liveMessage.count({ where: { sessionId: room } })).toBe(404);
      } finally {
        await db.client.userSession.update({
          where: { id: session.id },
          data: { revokedAt: null },
        });
        await db.client.user.updateMany({
          where: { id: { in: ids.slice(11, 14) } },
          data: { status: 'ACTIVE' },
        });
      }
      await campus(11, room, 'messages').expect(200);
      const setting = await db.client.policySetting.create({
        data: {
          id: ulid(),
          scopeType: 'LIVE',
          scopeId: room,
          key: 'live.interaction',
          updatedBy: ids[200],
          value: {
            kind: 'OBJECT',
            fields: [
              { key: 'bulletComments', value: 'false' },
              { key: 'preReview', value: 'true' },
              { key: 'micInviteOnly', value: 'true' },
            ],
          },
        },
      });
      try {
        await campus(14, room, 'question').expect(403);
        expect(await db.client.liveMessage.count({ where: { sessionId: room } })).toBe(404);
      } finally {
        await db.client.policySetting.delete({ where: { id: setting.id } });
      }
      await campus(14, room, 'question').expect(200);
      await db.client.liveSession.update({ where: { id: other }, data: { status: 'ENDED' } });
      for (const action of ['join', 'heartbeat', 'question']) {
        const ended = await Promise.all([0, 2, 4].map((i) => campus(i, other, action)));
        expect(ended.map((r) => r.status)).toEqual([403, 409, 403]);
      }
      expect(await db.client.liveAttendance.count({ where: { sessionId: other } })).toBe(100);
      await db.client.school.update({ where: { id: school }, data: { status: 'DISABLED' } });
      await campus(5, room, 'join').expect(403);
      await campus(5, room, 'messages').expect(403);
    } finally {
      await db.client.liveSession.deleteMany({ where: { id: { in: [room, other] } } });
      await db.client.teamMember.deleteMany({ where: { teamId: team } });
      await db.client.team.deleteMany({ where: { id: team } });
      await db.client.school.deleteMany({ where: { id: school } });
      await db.client.region.deleteMany({ where: { code: region } });
      await db.client.course.deleteMany({ where: { id: course } });
      await db.client.membership.deleteMany({ where: { levelId: level } });
      await db.client.membershipLevel.deleteMany({ where: { id: level } });
    }
  }, 120000);

  test('200 school learners keep their own answers, stamps and daily credits across a sign-in burst', async () => {
    const school = ulid(),
      region = ulid(),
      room = ulid(),
      team = ulid();
    const learners = ids.slice(0, 200);
    const flags = await db.client.featureFlag.findMany({
      where: { key: { in: ['analytics', 'learning'] } },
    });
    const fixture = await db.client.liveSession.findUniqueOrThrow({ where: { id: sessionId } });
    const codes = ['DAY1_' + ulid(), 'DAY2_' + ulid()];
    const requestFor = (i: number, answerIndex: number) =>
      request(app.getHttpServer())
        .post('/api/v1/live/' + room + '/check-in')
        .set('X-Forwarded-For', '198.18.22.1')
        .set('Cookie', cookies[i])
        .set({
          Origin: 'http://localhost:3001',
          'X-Requested-With': 'xmarching-web',
          'User-Agent': ua,
          'Idempotency-Key': randomUUID(),
        })
        .send({ followAlongCompletion: i % 101, quizAnswers: [{ id: 'beat', answerIndex }] });
    const scope = { sessionId: room };
    const participant = { userId: { in: learners } };
    try {
      expect(flags).toHaveLength(2);
      await db.client.featureFlag.updateMany({
        where: { key: { in: flags.map((f) => f.key) } },
        data: { enabled: true },
      });
      await db.client.region.create({
        data: { code: region, name: 'Sign-in region', enabled: true },
      });
      await db.client.school.create({
        data: {
          id: school,
          name: 'Sign-in school',
          type: 'HIGH_SCHOOL',
          aliases: [],
          source: 'ADMIN',
          regionCode: region,
          status: 'ACTIVE',
        },
      });
      await db.client.schoolAffiliation.createMany({
        data: learners.map((userId) => ({
          id: ulid(),
          userId,
          schoolId: school,
          enrollYear: 2026,
          status: 'APPROVED',
          via: 'APPLICATION',
        })),
      });
      await db.client.liveSession.create({
        data: {
          ...fixture,
          id: room,
          scopeType: 'SCHOOL',
          scopeId: school,
          presentation: {},
          assistantIds: [],
          quizzes: [{ id: 'beat', question: '4/4?', options: ['3', '4'], correctIndex: 1 }],
        },
      });
      await db.client.policySetting.create({
        data: {
          id: ulid(),
          scopeType: 'LIVE',
          scopeId: room,
          key: 'live.limits',
          updatedBy: ids[200],
          value: {
            kind: 'OBJECT',
            fields: [
              { key: 'capacity', value: '200' },
              { key: 'attendanceSeconds', value: '60' },
            ],
          },
        },
      });
      await db.client.stampDef.createMany({
        data: codes.map((code, i) => ({
          id: ulid(),
          name: code,
          code,
          enabled: true,
          checkInDays: i + 1,
        })),
      });
      await db.client.teamMember.createMany({
        data: ['CONFIRMED', 'PENDING'].map((status, i) => ({
          id: ulid(),
          teamId: team,
          userId: ids[i],
          status,
          role: 'MEMBER',
          joinMethod: 'APPLICATION',
        })),
      });
      const now = new Date();
      const date = beijingDay(now);
      await db.client.checkIn.createMany({
        data: [0, 1, 2].map((i) => ({
          id: ulid(),
          userId: ids[i],
          date: i === 0 ? beijingDay(new Date(+now - 86400000)) : date,
          ...(i === 1
            ? { teamId: team, scopeKey: 'TEAM:' + team }
            : { scopeKey: 'SELF:' + ids[i], campId: 'SELF_STUDY' }),
          method: 'MANUAL',
          proof: 'SELF_REPORTED',
          completion: 100,
          stampCodes: [],
        })),
      });
      await db.client.stampAward.create({ data: { userId: ids[0], stampCode: codes[0] } });
      await db.client.liveAttendance.createMany({
        data: learners.map((userId, i) => ({
          id: ulid(),
          ...scope,
          userId,
          joinedAt: new Date(+now - 180000),
          presentSeconds: 65,
          lastSeenAt: i === 3 ? new Date(+now - 120000) : now,
          quizResults: [],
        })),
      });
      const denied = await Promise.all([requestFor(0, 2), requestFor(1, 1)]);
      expect(denied.map((r) => r.status)).toEqual([400, 200]);
      expect(
        await db.client.liveAttendance.findFirst({ where: { ...scope, userId: ids[0] } }),
      ).toMatchObject({ checkedIn: false, quizResults: [] });
      for (const attempt of [0, 1]) {
        const times = await Promise.all(
          learners.map(async (userId, i) => {
            const start = performance.now();
            const r = await requestFor(i, (i + attempt) % 2);
            const ms = Math.round(performance.now() - start);
            expect(r.status).toBe(200);
            expect(r.body.data).toMatchObject({
              userId,
              sessionId: room,
              checkedIn: true,
              followAlongCompletion: i % 101,
              quizResults: [{ id: 'beat', answerIndex: i % 2, correct: Boolean(i % 2) }],
            });
            return ms;
          }),
        );
        times.sort((a, b) => a - b);
        console.info(
          JSON.stringify({
            phase: attempt ? 'repeat' : 'initial',
            requests: times.length,
            p50Ms: times[99],
            p95Ms: times[189],
            maxMs: times[199],
          }),
        );
      }
      expect(await db.client.liveAttendance.count({ where: { ...scope, checkedIn: true } })).toBe(
        200,
      );
      expect(await db.client.checkIn.count({ where: { ...participant, method: 'LIVE' } })).toBe(
        199,
      );
      expect(await db.client.checkIn.count({ where: { ...participant, method: 'MANUAL' } })).toBe(
        3,
      );
      const days = await db.client.checkIn.findMany({ where: { ...participant, method: 'LIVE' } });
      expect(days.find((d) => d.userId === ids[0])?.stampCodes).toEqual(
        expect.arrayContaining([codes[1]]),
      );
      expect(days.find((d) => d.userId === ids[0])?.stampCodes).not.toContain(codes[0]);
      expect(days.find((d) => d.userId === ids[1])?.stampCodes).not.toContain(codes[1]);
      expect(
        await db.client.stampAward.count({ where: { ...participant, stampCode: codes[1] } }),
      ).toBe(1);
      expect(
        await db.client.activityEvent.count({ where: { ...participant, type: 'checkin' } }),
      ).toBe(199);
      expect(
        await db.client.activityEvent.count({
          where: { ...participant, type: 'live_attended', targetId: room },
        }),
      ).toBe(200);
      const links = await db.client.activityEventTeam.findMany({
        where: { teamId: team },
        select: { event: { select: { userId: true, type: true } } },
      });
      expect(links.map(({ event }) => event.userId)).toEqual([ids[0], ids[0]]);
      expect(links.map(({ event }) => event.type).sort()).toEqual(['checkin', 'live_attended']);
      await db.client.school.update({ where: { id: school }, data: { mergedIntoId: ulid() } });
      await requestFor(2, 0).expect(403);
    } finally {
      await db.client.activityEvent.deleteMany({
        where: { ...participant, type: { in: ['checkin', 'live_attended'] } },
      });
      await db.client.teamMember.deleteMany({ where: { teamId: team } });
      await db.client.stampAward.deleteMany({ where: participant });
      await db.client.stampDef.deleteMany({ where: { code: { in: codes } } });
      await db.client.checkIn.deleteMany({ where: participant });
      await db.client.policySetting.deleteMany({ where: { scopeType: 'LIVE', scopeId: room } });
      await db.client.liveSession.deleteMany({ where: { id: room } });
      await db.client.schoolAffiliation.deleteMany({ where: { schoolId: school } });
      await db.client.school.deleteMany({ where: { id: school } });
      await db.client.region.deleteMany({ where: { code: region } });
      for (const f of flags)
        await db.client.featureFlag.update({ where: { key: f.key }, data: { enabled: f.enabled } });
    }
  }, 120000);

  test('personal classroom rate limits do not deny another signed-in viewer at the same address', async () => {
    // The other scenarios can outlast the 90-second presence window.
    await Promise.all(
      cookies.map((cookie) =>
        request(app.getHttpServer())
          .post('/api/v1/live/' + sessionId + '/join')
          .set('X-Forwarded-For', '198.18.20.2')
          .set('Cookie', cookie)
          .set({
            Origin: 'http://localhost:3001',
            'X-Requested-With': 'xmarching-web',
            'User-Agent': ua,
            'Idempotency-Key': randomUUID(),
          })
          .send({})
          .expect(200),
      ),
    );
    const index = 200;
    const values: string[] = [];
    await app.get(Sessions).issue(
      'user',
      ids[index],
      {
        cookie(name: string, value: string) {
          values.push(name + '=' + value);
          return this;
        },
      } as Response,
      '127.0.0.1',
      ua,
    );
    const rate = app.get(RateLimit);
    const key = 'live:user:' + ids[index];
    const probe = (i: number) =>
      request(app.getHttpServer())
        .get('/api/v1/live/' + sessionId)
        .set('X-Forwarded-For', '198.18.20.2')
        .set('Cookie', i === index ? values : cookies[i])
        .set('User-Agent', ua);
    const detail = await probe(index).expect(200);
    expect(detail.body.data.canManage).toBe(true);
    const members: string[] = [];
    for (let page = 1; page <= 8; page++) {
      const roster = await request(app.getHttpServer())
        .get('/api/v1/live/' + sessionId + '/attendance?pageSize=25&page=' + page)
        .set('X-Forwarded-For', '198.18.20.3')
        .set('Cookie', values)
        .set('User-Agent', ua)
        .expect(200);
      const { items, total } = roster.body.data;
      expect(total).toBe(200);
      expect(items).toHaveLength(25);
      for (const row of items) {
        expect(row.isPresent).toBe(true);
        members.push(row.userId);
      }
    }
    expect(members.sort()).toEqual(ids.slice(0, 200).sort());
    const own = await request(app.getHttpServer())
      .get('/api/v1/live/' + sessionId + '/attendance')
      .set('X-Forwarded-For', '198.18.20.3')
      .set('Cookie', cookies[2])
      .set('User-Agent', ua)
      .expect(200);
    expect(own.body.data).toMatchObject({ total: 1, items: [{ userId: ids[2] }] });
    const school = '198.18.20.4';
    for (let i = 0; i < 300; i++) await rate.check('public:' + school, 300, 60000);
    await request(app.getHttpServer())
      .get('/api/v1/home')
      .set('X-Forwarded-For', school)
      .expect(429);
    await request(app.getHttpServer())
      .post('/api/v1/live/' + sessionId + '/end')
      .set('X-Forwarded-For', school)
      .set('Cookie', values)
      .set({
        Origin: 'http://localhost:3001',
        'X-Requested-With': 'xmarching-web',
        'User-Agent': ua,
        'Idempotency-Key': randomUUID(),
      })
      .send({ version: detail.body.data.version + 1 })
      .expect(409);
    for (let i = 10; i < 120; i++) await rate.check(key, 120, 60000);
    await probe(index).expect(429);
    expect((await probe(index - 1).expect(200)).body.data.canManage).toBe(false);
  });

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
