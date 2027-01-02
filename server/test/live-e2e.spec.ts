import 'reflect-metadata';
import { LiveQueryDto } from '../src/domain/ecosystem/live.dto';
import { INestApplication } from '@nestjs/common';
import type { Response as ExpressResponse } from 'express';
import request from 'supertest';
import { createHmac, randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';
import { GraphAccess } from '../src/domain/ecosystem/graph-access';
import { EcosystemPolicies } from '../src/domain/ecosystem/policies';
import { CommunityProviders } from '../src/infra/community-providers';
import { CheckIns } from '../src/domain/courses/checkins';
import { Live } from '../src/domain/ecosystem/live';
import { LiveProviders } from '../src/infra/live-provider';
import { TrtcLive } from '../src/infra/trtc-live';
import { Env } from '../src/config/env';
import { Jobs } from '../src/jobs/jobs';
import { Providers } from '../src/infra/providers';
import { TrtcRecording } from '../src/infra/trtc-recording';
import { TrtcApiError } from '../src/infra/trtc-api';
import { LiveRecordings } from '../src/domain/ecosystem/live-recordings';
import { FeatureFlag } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';

describe('live session attendance, moderation and private replay', () => {
  let app: INestApplication, db: Db, contract: ResponseContract, flags: FeatureFlag[];
  const run = ulid(),
    admin = ulid(),
    role = ulid(),
    teacher = ulid(),
    assistant = ulid(),
    member = ulid(),
    stranger = ulid(),
    team = ulid(),
    course = ulid(),
    lesson = ulid();
  const users = [teacher, assistant, member, stranger],
    cookies: Record<string, string[]> = {},
    keys = ['live', 'learning'],
    ua = 'live-' + run;
  function http(who: string | null, method: 'get' | 'post' | 'patch', path: string, body?: object) {
    const back = who === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path;
    const r = request(app.getHttpServer())
      [method](url)
      .set('Cookie', who ? cookies[who] : [])
      .set({
        Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
        'Idempotency-Key': randomUUID(),
        'User-Agent': ua,
      });
    if (body) r.send(body);
    return r.expect((res) => {
      if (res.status < 300) contract.assert(method, url.split('?')[0], res);
    });
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    flags = await db.client.featureFlag.findMany({ where: { key: { in: keys } } });
    for (const key of keys)
      await db.client.featureFlag.upsert({
        where: { key },
        create: { key, enabled: true },
        update: { enabled: true },
      });
    await db.client.admin.create({
      data: {
        id: admin,
        username: ua,
        displayName: 'Live test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: role,
        code: ua,
        name: 'Live test',
        permissions: ['ecosystem_live:read', 'ecosystem_live:write'],
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    const pages = await db.client.page.findMany({
      where: { key: { in: ['USER_AGREEMENT', 'PRIVACY_POLICY'] } },
    });
    for (const id of users) {
      await db.client.user.create({
        data: {
          id,
          nickname:
            id === teacher
              ? 'Live teacher'
              : id === assistant
                ? 'Live assistant'
                : id === member
                  ? 'Live member'
                  : 'Live stranger',
          status: 'ACTIVE',
          isMinor: id === member,
          birthDate: new Date(id === member ? '2012-01-01' : '1990-01-01'),
          locale: 'zh-CN',
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      await db.client.userPersona.create({
        data: {
          id: ulid(),
          userId: id,
          persona: 'ENTHUSIAST',
          primary: true,
          status: 'SELF_DECLARED',
        },
      });
      await db.client.consent.createMany({
        data: pages.map((p) => ({
          id: ulid(),
          userId: id,
          docKey: p.key as 'USER_AGREEMENT' | 'PRIVACY_POLICY',
          version: p.currentVersion,
          locale: 'zh-CN',
          acceptedAt: new Date(),
          ip: '127.0.0.1',
          ua,
        })),
      });
    }
    await db.client.team.create({
      data: {
        id: team,
        slug: ua.toLowerCase(),
        name: { 'zh-CN': 'Live team' },
        country: 'CN',
        city: { 'zh-CN': '北京' },
        type: 'SCHOOL',
        socials: [],
        status: 'PUBLISHED',
      },
    });
    await db.client.scopeRole.create({
      data: {
        id: ulid(),
        userId: teacher,
        role: 'TEAM_ADMIN',
        scopeType: 'TEAM',
        scopeId: team,
        status: 'ACTIVE',
        assignedBy: admin,
      },
    });
    await db.client.teamMember.create({
      data: {
        id: ulid(),
        teamId: team,
        userId: member,
        role: 'MEMBER',
        status: 'CONFIRMED',
        joinMethod: 'INVITE',
      },
    });
    await db.client.teamMember.create({
      data: {
        id: ulid(),
        teamId: team,
        userId: assistant,
        role: 'MEMBER',
        status: 'CONFIRMED',
        joinMethod: 'INVITE',
      },
    });
    await db.client.course.create({
      data: {
        id: course,
        slug: ua,
        track: 'test',
        title: { 'zh-CN': 'Live course' },
        status: 'PUBLISHED',
        publishedAt: new Date(),
        level: 'BEGINNER',
        learnAccess: 'FREE',
      },
    });
    await db.client.lesson.create({
      data: {
        id: lesson,
        courseId: course,
        title: { 'zh-CN': 'Live material' },
        video: {
          provider: 'MOCK',
          videoId: lesson,
          status: 'READY',
          uploadStartedAt: new Date().toISOString(),
        },
      },
    });
    await app.init();
    contract = new ResponseContract(document(app));
    for (const id of [admin, ...users]) {
      cookies[id] = [];
      await app.get(Sessions).issue(
        id === admin ? 'admin' : 'user',
        id,
        {
          cookie(n: string, v: string) {
            cookies[id].push(n + '=' + v);
            return this;
          },
        } as ExpressResponse,
        '127.0.0.1',
        ua,
      );
    }
  });
  afterAll(async () => {
    try {
      await db.client.lesson.deleteMany({ where: { courseId: course } });
      await db.client.course.deleteMany({ where: { id: course } });
      await db.client.liveSession.deleteMany({ where: { createdBy: admin } });
      await db.client.checkIn.deleteMany({ where: { userId: { in: users } } });
      await db.client.stampAward.deleteMany({ where: { userId: { in: users } } });
      await db.client.scopeRole.deleteMany({ where: { scopeId: team } });
      await db.client.teamMember.deleteMany({ where: { teamId: team } });
      await db.client.team.deleteMany({ where: { id: team } });
      await db.client.activityEvent.deleteMany({ where: { userId: { in: users } } });
      await db.client.auditLog.deleteMany({ where: { OR: [{ adminId: admin }, { ua }] } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.adminRole.deleteMany({ where: { adminId: admin } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      for (const flag of flags)
        await db.client.featureFlag.update({
          where: { key: flag.key },
          data: { enabled: flag.enabled },
        });
    } finally {
      await app?.close();
    }
  });
  describe('live audience scope filters (FR-62)', () => {
    const camp = ulid();
    const title = 'audience-' + run;
    const rooms = [
      { id: ulid(), scopeType: 'PLATFORM', scopeId: 'PLATFORM' },
      { id: ulid(), scopeType: 'TEAM', scopeId: team },
      { id: ulid(), scopeType: 'CAMP', scopeId: camp },
    ];
    const list = (who: string, query = '') => http(who, 'get', 'live?q=' + title + query);
    beforeAll(async () => {
      const now = Date.now();
      await db.client.camp.create({
        data: {
          id: camp,
          title,
          sectionCode: run,
          level: 'L1',
          term: run,
          headTeacherId: teacher,
          capacity: 10,
          startAt: new Date(now),
          endAt: new Date(now + 86400000),
          status: 'OPEN',
        },
      });
      await db.client.campEnrollment.create({
        data: { id: ulid(), campId: camp, userId: member },
      });
      await db.client.liveSession.createMany({
        data: rooms.map((room, i) => ({
          ...room,
          title: title + '-' + room.scopeType,
          hostUserId: teacher,
          assistantIds: [],
          quizzes: [],
          presentation: {},
          startAt: new Date(now + (3 - i) * 60000),
          endAt: new Date(now + 3600000),
          createdBy: admin,
        })),
      });
    });
    afterAll(async () => {
      await db.client.liveSession.deleteMany({ where: { id: { in: rooms.map((r) => r.id) } } });
      await db.client.campEnrollment.deleteMany({ where: { campId: camp } });
      await db.client.camp.deleteMany({ where: { id: camp } });
    });

    test.each(rooms)('filters the visible $scopeType list and total together', async (room) => {
      const page = await list(
        member,
        '&scopeType=' + room.scopeType + '&scopeId=' + room.scopeId,
      ).expect(200);
      expect(page.body.data).toMatchObject({ total: 1, items: [{ id: room.id }] });
    });

    test('an existing team and camp stay outside the audience of a stranger', async () => {
      for (const room of rooms.slice(1)) {
        const page = await list(
          stranger,
          '&scopeType=' + room.scopeType + '&scopeId=' + room.scopeId,
        ).expect(200);
        expect(page.body.data).toMatchObject({ total: 0, items: [] });
        await http(stranger, 'get', 'live/' + room.id).expect(403);
      }
    });

    test('no scope preserves visible order and total across pages', async () => {
      const first = await list(member, '&pageSize=2').expect(200);
      const second = await list(member, '&pageSize=2&page=2').expect(200);
      const ids = rooms.map(({ id }) => ({ id }));
      expect(first.body.data).toMatchObject({ total: 3, items: ids.slice(0, 2) });
      expect(second.body.data).toMatchObject({ total: 3, items: ids.slice(2) });
      const outside = await list(stranger).expect(200);
      expect(outside.body.data).toMatchObject({ total: 1, items: ids.slice(0, 1) });
    });

    test.each(['&scopeType=TEAM', '&scopeId=' + team])(
      'rejects incomplete filters %s',
      async (query) => {
        const res = await list(member, query).expect(400);
        expect(res.body.error.code).toBe('VALIDATION_FAILED');
      },
    );

    test('revoking camp enrollment removes both list and detail access immediately', async () => {
      const path = 'live/' + rooms[2].id;
      await http(member, 'get', path).expect(200);
      await db.client.campEnrollment.update({
        where: { campId_userId: { campId: camp, userId: member } },
        data: { status: 'CANCELLED' },
      });
      const page = await list(member, '&scopeType=CAMP&scopeId=' + camp).expect(200);
      expect(page.body.data).toMatchObject({ total: 0, items: [] });
      await http(member, 'get', path).expect(403);
    });
  });

  test('expired schedules stay editable, leave upcoming results and cannot start', async () => {
    const times = () => ({
      startAt: new Date(Date.now() - 60000).toISOString(),
      endAt: new Date(Date.now() + 3600000).toISOString(),
    });
    const { id, version } = (
      await http(admin, 'post', 'live-sessions', {
        title: 'Missed rehearsal',
        hostUserId: teacher,
        assistantIds: [],
        audienceScope: { scopeType: 'TEAM', scopeId: team },
        ...times(),
        allowBulletComments: true,
        inviteOnlyMic: true,
        replayDownload: false,
        quizzes: [],
      }).expect(200)
    ).body.data;
    const expire = () =>
      db.client.liveSession.update({
        where: { id },
        data: { startAt: new Date(Date.now() - 3600000), endAt: new Date(Date.now() - 1000) },
      });
    await expire();
    const path = `live/${id}`;
    expect((await http(member, 'get', path).expect(200)).body.data).toMatchObject({
      status: 'MISSED',
      version,
    });
    await http(stranger, 'get', path).expect(403);
    for (const [status, count] of [
      ['MISSED', 1],
      ['SCHEDULED', 0],
    ] as const) {
      const result = (await http(member, 'get', `live?status=${status}&q=Missed`).expect(200)).body
        .data;
      expect(result.total).toBe(count);
      expect(result.items).toHaveLength(count);
    }
    await http(teacher, 'post', path + '/start', { version }).expect(422);
    const saved = (await http(teacher, 'patch', path, { version, ...times() }).expect(200)).body
      .data;
    expect(saved.status).toBe('SCHEDULED');
    await expire();
    await http(teacher, 'post', path + '/cancel', { version }).expect(409);
    expect(
      (await http(teacher, 'post', path + '/cancel', { version: saved.version }).expect(200)).body
        .data.status,
    ).toBe('CANCELLED');
  });
  describe('classroom admission with live database transactions', () => {
    async function classroom(provider: 'OFF' | 'TRTC', sdkAppId = '1400000001') {
      const env = new Env();
      Object.assign(env.values, {
        RTC_PROVIDER: provider,
        TRTC_SDK_APP_ID: sdkAppId,
        TRTC_USER_SIG_KEY: 'a'.repeat(64),
      });
      const live = new Live(
        app.get(GraphAccess),
        app.get(EcosystemPolicies),
        new LiveProviders(env),
        app.get(CommunityProviders),
        app.get(Providers),
        env,
        app.get(CheckIns),
        app.get(Jobs),
        app.get(LiveRecordings),
      );
      const id = ulid();
      await db.client.liveSession.create({
        data: {
          id,
          title: 'Courseware',
          hostUserId: teacher,
          assistantIds: [],
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
          status: 'LIVE',
          startAt: new Date(Date.now() - 60000),
          endAt: new Date(Date.now() + 3600000),
          quizzes: [{ id: 'beat', question: '4/4?', options: ['3', '4'], correctIndex: 1 }],
          presentation: {},
          createdBy: admin,
        },
      });
      async function principal(userId: string) {
        const session = await db.client.userSession.findFirstOrThrow({ where: { userId } });
        return { typ: 'user' as const, id: userId, sessionId: session.id, permissions: [] };
      }
      return { live, id, viewer: await principal(member), host: await principal(teacher) };
    }
    test.each([
      ['OFF', undefined],
      ['OFF', 'COURSEWARE'],
      ['TRTC', 'COURSEWARE'],
    ] as const)(
      '%s classroom with mode %s records attendance without a media ticket',
      async (provider, mode) => {
        const { live, id, viewer } = await classroom(provider);
        expect(await live.join(viewer, id, mode)).toEqual({
          attendance: { presentSeconds: 0, checkedIn: false, micStatus: 'OFF' },
          provider: 'OFF',
          userId: member,
          sessionId: id,
          role: 'VIEWER',
          attendanceSeconds: 60,
        });
        const where = { sessionId_userId: { sessionId: id, userId: member } };
        const elapsed = async (seconds: number) =>
          db.client.liveAttendance.update({
            where,
            data: { lastSeenAt: new Date(Date.now() - seconds * 1000) },
          });
        await expect(live.attendance(viewer, id, 'check-in')).rejects.toMatchObject({
          details: { reason: 'LIVE_ATTENDANCE_REQUIRED' },
        });
        await elapsed(30);
        expect(
          (await live.attendance(viewer, id, 'heartbeat')).presentSeconds,
        ).toBeGreaterThanOrEqual(30);
        await elapsed(35);
        expect(
          await live.attendance(viewer, id, 'check-in', {
            quizAnswers: [{ id: 'beat', answerIndex: 1 }],
          }),
        ).toMatchObject({
          checkedIn: true,
          quizResults: [{ id: 'beat', correct: true }],
        });
        expect(
          await db.client.liveAttendance.count({
            where: { sessionId: id, userId: member, checkedIn: true },
          }),
        ).toBe(1);
      },
    );
    test('OFF classroom shares courseware between host and viewer and rejects media before admission', async () => {
      const { live, id, viewer, host } = await classroom('OFF');
      await expect(live.join(viewer, id, 'RTC')).rejects.toMatchObject({
        code: 'UPSTREAM_UNAVAILABLE',
        details: { reason: 'RTC_OFF' },
      });
      expect(await db.client.liveAttendance.count({ where: { sessionId: id } })).toBe(0);
      expect(await live.join(host, id, 'COURSEWARE')).toEqual({
        attendance: { presentSeconds: 0, checkedIn: false, micStatus: 'OFF' },
        provider: 'OFF',
        userId: teacher,
        sessionId: id,
        role: 'HOST',
      });
      await live.join(viewer, id, 'COURSEWARE');
      const cue = { kind: 'DEMO' as const, positionSeconds: 6, playing: true };
      await live.presentation(host, id, { ...cue, version: 1 });
      expect(await live.list(viewer, { page: 1, pageSize: 10 }, id)).toMatchObject({
        presentation: cue,
      });
    });
    test('incomplete credentials roll back attendance and do not block courseware', async () => {
      const { live, id, viewer } = await classroom('TRTC', '');
      await expect(live.join(viewer, id, 'RTC')).rejects.toMatchObject({
        code: 'UPSTREAM_UNAVAILABLE',
      });
      expect(await db.client.liveAttendance.count({ where: { sessionId: id } })).toBe(0);
      expect(await live.join(viewer, id, 'COURSEWARE')).toMatchObject({ provider: 'OFF' });
    });
    test.each(['join', 'check-in'] as const)(
      'ending the class blocks concurrent %s without new attendance',
      async (action) => {
        const { live, id, viewer } = await classroom('OFF');
        if (action === 'check-in') {
          await live.join(viewer, id, 'COURSEWARE');
          await db.client.liveAttendance.update({
            where: { sessionId_userId: { sessionId: id, userId: member } },
            data: { presentSeconds: 65 },
          });
        }
        type HttpResult = Awaited<ReturnType<typeof http>>;
        let close!: Promise<HttpResult>,
          join!: Promise<HttpResult>,
          finished = false,
          entered = false;
        const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
        await db.client.$transaction(
          async (tx) => {
            await tx.$queryRaw`SELECT id FROM live_sessions WHERE id=${id} FOR UPDATE`;
            close = http(teacher, 'post', 'live/' + id + '/end', { version: 1 }).then((r) => {
              finished = true;
              return r;
            });
            let held = false;
            for (let n = 0; n < 80 && !held; n++) {
              await wait(65);
              try {
                await db.client
                  .$queryRaw`SELECT name FROM sequences WHERE name='site-configuration' FOR SHARE NOWAIT`;
              } catch (error) {
                if (!/NOWAIT|3572/i.test(String(error) + ' ' + JSON.stringify(error))) throw error;
                held = true;
              }
            }
            expect(held).toBe(true);
            expect(finished).toBe(false);
            join = http(
              member,
              'post',
              'live/' + id + (action === 'join' ? '/join?mode=COURSEWARE' : '/check-in'),
              {},
            ).then((r) => {
              entered = true;
              return r;
            });
            await wait(200);
            expect(finished).toBe(false);
            expect(entered).toBe(false);
          },
          { timeout: 13000, isolationLevel: 'ReadCommitted' },
        );
        const [a, b] = await Promise.all([close, join]);
        const active = await db.client.liveAttendance.count({ where: { sessionId: id } });
        expect(a.status).toBe(200);
        expect(b.status).toBe(409);
        expect(b.body.error.code).toBe('INVALID_STATE_TRANSITION');
        expect(active).toBe(action === 'join' ? 0 : 1);
        expect(
          await db.client.liveAttendance.count({ where: { sessionId: id, checkedIn: true } }),
        ).toBe(0);
        expect((await db.client.liveSession.findUniqueOrThrow({ where: { id } })).status).toBe(
          'ENDED',
        );
      },
    );

    test('one room keeps teacher answers and private messages separate across concurrent reads', async () => {
      const { id, viewer, host, live } = await classroom('OFF');
      const who = await db.client.userSession.findFirstOrThrow({ where: { userId: assistant } });
      const other = { ...viewer, id: assistant, sessionId: who.id };
      await db.client.liveMessage.createMany({
        data: [
          {
            id: ulid(),
            sessionId: id,
            userId: member,
            text: 'Question',
            status: 'PENDING_REVIEW',
            safety: {},
          },
          {
            id: ulid(),
            sessionId: id,
            userId: teacher,
            text: 'Shared',
            status: 'APPROVED',
            safety: {},
          },
        ],
      });
      const q = new LiveQueryDto();
      const result = await Promise.all(
        [viewer, host, other].map(async (p) => ({
          details: await live.list(p, q, id),
          messages: await live.messages(p, id, q),
        })),
      );
      expect(result[1].details).toMatchObject({ canManage: true, quizzes: [{ correctIndex: 1 }] });
      for (const i of [0, 2]) {
        expect(result[i].details).toMatchObject({ canManage: false, quizzes: [{ id: 'beat' }] });
        expect(JSON.stringify(result[i].details)).not.toContain('correctIndex');
      }
      expect(result[0].messages.total).toBe(2);
      expect(result[1].messages.items.map((m) => m.userId).sort()).toEqual(
        [member, teacher].sort(),
      );
      expect(result[2].messages).toMatchObject({ total: 1, items: [{ text: 'Shared' }] });
      expect(result[2].messages.items[0]).not.toHaveProperty('userId');
      const invalid = { ...viewer, sessionId: ulid() };
      await expect(live.messages(invalid, id, q)).rejects.toMatchObject({
        code: 'UNAUTHENTICATED',
      });
    });
    test('TRTC joins issue a local signed ticket scoped to the current room', async () => {
      const { live, id, viewer } = await classroom('TRTC');
      expect(await live.join(viewer, id, 'RTC')).toMatchObject({
        provider: 'TRTC',
        role: 'VIEWER',
        roomId: id,
        userId: member,
        privateMapKey: expect.any(String),
      });
      expect(await db.client.liveAttendance.count({ where: { sessionId: id } })).toBe(1);
    });
    afterEach(async () => {
      await db.client.liveSession.deleteMany({ where: { createdBy: admin, title: 'Courseware' } });
    });
  });
  test('current audience, server attendance, invitation, review and course replay form one workflow', async () => {
    const created = await http(admin, 'post', 'live-sessions', {
      title: 'Live workflow',
      hostUserId: teacher,
      assistantIds: [assistant],
      audienceScope: { scopeType: 'TEAM', scopeId: team },
      courseId: course,
      startAt: new Date(Date.now() - 60000).toISOString(),
      endAt: new Date(Date.now() + 3600000).toISOString(),
      allowBulletComments: true,
      inviteOnlyMic: true,
      replayDownload: false,
      quizzes: [{ id: 'beat', question: '4/4?', options: ['3', '4'], correctIndex: 1 }],
    }).expect(200);
    const id = created.body.data.id;
    expect(created.body.data).toMatchObject({
      host: { userId: teacher, name: 'Live teacher' },
      assistants: [{ userId: assistant, name: 'Live assistant' }],
    });
    await http(null, 'get', `live/${id}`).expect(401);
    await http(stranger, 'get', `live/${id}`).expect(403);
    expect(
      (await http(stranger, 'get', 'live').expect(200)).body.data.items.some(
        (r: { id: string }) => r.id === id,
      ),
    ).toBe(false);
    // FR-62: scope filter narrows to one audience scope and cannot widen it.
    const scoped = (await http(member, 'get', `live?scopeType=TEAM&scopeId=${team}`).expect(200))
      .body.data;
    expect(scoped.items.some((r: { id: string }) => r.id === id)).toBe(true);
    expect(
      scoped.items.every(
        (r: { audienceScope: { scopeType: string; scopeId: string } }) =>
          r.audienceScope.scopeType === 'TEAM' && r.audienceScope.scopeId === team,
      ),
    ).toBe(true);
    expect(scoped.total).toBeGreaterThanOrEqual(1);
    expect(
      (
        await http(stranger, 'get', `live?scopeType=TEAM&scopeId=${team}`).expect(200)
      ).body.data.items.some((r: { id: string }) => r.id === id),
    ).toBe(false);
    await http(member, 'get', 'live?scopeType=TEAM')
      .expect(400)
      .expect((res) => expect(res.body.error.code).toBe('VALIDATION_FAILED'));
    await http(member, 'get', `live?scopeId=${team}`)
      .expect(400)
      .expect((res) => expect(res.body.error.code).toBe('VALIDATION_FAILED'));
    const detail = (await http(member, 'get', `live/${id}`).expect(200)).body.data;
    expect(detail).toMatchObject({
      host: { userId: teacher, name: 'Live teacher' },
      assistants: [{ userId: assistant, name: 'Live assistant' }],
    });
    expect(detail.quizzes[0]).not.toHaveProperty('correctIndex');
    await http(member, 'post', `live/${id}/start`, { version: detail.version }).expect(403);
    await http(teacher, 'post', `live/${id}/start`, { version: detail.version }).expect(200);
    await http(teacher, 'post', `live/${id}/join`).expect(200);
    const real = new TrtcLive({
      get: (key: string) =>
        ({ TRTC_SDK_APP_ID: '1400000001', TRTC_USER_SIG_KEY: 'a'.repeat(64) })[key] ?? '',
    } as unknown as Env);
    const credentials = jest
      .spyOn(app.get(LiveProviders).rtc, 'credentials')
      .mockImplementation(real.credentials.bind(real));
    try {
      const noMedia = {
        attendance: { presentSeconds: 0, checkedIn: false, micStatus: 'OFF' },
        provider: 'OFF',
        role: 'VIEWER',
        userId: member,
        sessionId: id,
        attendanceSeconds: 60,
      };
      expect(
        (await http(member, 'post', `live/${id}/join?mode=COURSEWARE`).expect(200)).body.data,
      ).toEqual(noMedia);
      const off = jest.replaceProperty(app.get(LiveProviders).rtc, 'provider', 'OFF');
      try {
        await http(member, 'post', `live/${id}/join?mode=RTC`).expect(503);
        expect(
          (await http(member, 'post', `live/${id}/join?mode=COURSEWARE`).expect(200)).body.data,
        ).toEqual(noMedia);
        expect((await http(member, 'post', `live/${id}/join`).expect(200)).body.data).toEqual(
          noMedia,
        );
        await http(stranger, 'post', `live/${id}/join?mode=COURSEWARE`).expect(403);
        await http(member, 'post', `live/${id}/heartbeat`, {}).expect(200);
        await http(member, 'post', `live/${id}/mic`, { action: 'REQUEST' }).expect(409);
        expect(credentials).not.toHaveBeenCalled();
      } finally {
        off.restore();
      }
      const joined = (await http(member, 'post', `live/${id}/join`).expect(200)).body.data;
      expect(joined).toMatchObject({
        provider: 'TRTC',
        role: 'VIEWER',
        roomId: id,
        sdkAppId: '1400000001',
      });
      expect(joined.privateMapKey).toEqual(expect.any(String));
      await http(stranger, 'post', `live/${id}/join`).expect(403);
      expect(credentials).toHaveBeenCalledTimes(1);
    } finally {
      credentials.mockRestore();
    }
    expect((await http(member, 'post', `live/${id}/join`).expect(200)).body.data).toMatchObject({
      provider: 'MOCK',
      role: 'VIEWER',
    });
    await http(member, 'post', `live/${id}/check-in`, { followAlongCompletion: 100 }).expect(409);
    await http(member, 'post', `live/${id}/mic`, { action: 'ACCEPT' }).expect(403);
    await http(member, 'post', `live/${id}/mic`, { action: 'REQUEST' }).expect(200);
    await http(teacher, 'post', `live/${id}/mic`, { action: 'INVITE', userId: member }).expect(200);
    await http(member, 'post', `live/${id}/mic`, { action: 'ACCEPT' }).expect(200);
    expect((await http(member, 'post', `live/${id}/join`).expect(200)).body.data.role).toBe(
      'GUEST',
    );
    const rtc = app.get(LiveProviders).rtc;
    const provider = jest.replaceProperty(rtc, 'provider', 'TRTC');
    // Rejoin after RESTORE needs a matching signed room ticket, too.
    const rejoinCredentials = jest
      .spyOn(rtc, 'credentials')
      .mockImplementation(real.credentials.bind(real));
    const control = jest.spyOn(rtc, 'control').mockResolvedValue();
    const settings = app.get(Env),
      get = settings.get.bind(settings);
    const env = jest
      .spyOn(settings, 'get')
      .mockImplementation(
        (key: string) =>
          ({ TRTC_CALLBACK_KEY: 'c'.repeat(32), TRTC_SDK_APP_ID: '1400000001' })[key] ?? get(key),
      );
    try {
      await http(teacher, 'post', `live/${id}/mic`, { action: 'STOP', userId: member }).expect(200);
      expect(control).toHaveBeenLastCalledWith({ sessionId: id, userId: member, mode: 'LISTEN' });
      await http(member, 'post', `live/${id}/mic`, { action: 'REMOVE', userId: teacher }).expect(
        403,
      );
      await http(teacher, 'post', `live/${id}/mic`, { action: 'REMOVE', userId: teacher }).expect(
        403,
      );
      await http(teacher, 'post', `live/${id}/mic`, { action: 'REMOVE', userId: member }).expect(
        200,
      );
      expect(control).toHaveBeenLastCalledWith({ sessionId: id, userId: member, mode: 'REMOVE' });
      await http(member, 'post', `live/${id}/join`).expect(403);
      await http(member, 'post', `live/${id}/join?mode=COURSEWARE`).expect(403);
      await http(member, 'post', `live/${id}/mic`, { action: 'REQUEST' }).expect(422);
      const kick = jest.spyOn(app.get(Jobs), 'kick').mockResolvedValue({ jobId: 'test' });
      try {
        const callback = JSON.stringify({
          EventGroupId: 1,
          EventType: 103,
          CallbackTs: Date.now(),
          EventInfo: { RoomId: id, UserId: member },
        });
        const signature = createHmac('sha256', 'c'.repeat(32)).update(callback).digest('base64');
        const receive = (raw: string, sign: string) =>
          request(app.getHttpServer())
            .post('/api/internal/trtc/callback')
            .set({ 'Content-Type': 'application/json', Sign: sign, SdkAppId: '1400000001' })
            .send(raw);
        await receive(callback, signature).expect(200);
        expect(kick).toHaveBeenCalledWith('live.rtcSync', {
          sessionId: id,
          userId: member,
          screen: false,
        });
        await receive(callback + ' ', signature).expect(403);
        await app.get(Live).syncParticipant(id, member);
        expect(control).toHaveBeenLastCalledWith({ sessionId: id, userId: member, mode: 'REMOVE' });
      } finally {
        kick.mockRestore();
      }
      await http(teacher, 'post', `live/${id}/mic`, { action: 'RESTORE', userId: member }).expect(
        200,
      );
      const rejoined = (await http(member, 'post', `live/${id}/join`).expect(200)).body.data;
      expect(rejoined).toMatchObject({
        provider: 'TRTC',
        role: 'VIEWER',
        roomId: id,
        userId: member,
        privateMapKey: expect.any(String),
      });
      expect(Date.parse(rejoined.expiresAt)).toBeGreaterThan(Date.now());
      expect(Date.parse(rejoined.expiresAt)).toBeLessThanOrEqual(Date.now() + 300000);
      await db.client.teamMember.updateMany({
        where: { teamId: team, userId: member },
        data: { status: 'REMOVED' },
      });
      await app.get(Live).syncParticipant(id, member);
      expect(control).toHaveBeenLastCalledWith({ sessionId: id, userId: member, mode: 'REMOVE' });
      await db.client.teamMember.updateMany({
        where: { teamId: team, userId: member },
        data: { status: 'CONFIRMED' },
      });
    } finally {
      rejoinCredentials.mockRestore();
      provider.restore();
      control.mockRestore();
      env.mockRestore();
    }
    await db.client.liveAttendance.update({
      where: { sessionId_userId: { sessionId: id, userId: member } },
      data: { lastSeenAt: new Date(Date.now() - 65000) },
    });
    const submitCheckIn = () =>
      http(member, 'post', `live/${id}/check-in`, {
        followAlongCompletion: 80,
        quizAnswers: [{ id: 'beat', answerIndex: 1 }],
      }).expect(200);
    const [first, retry] = await Promise.all([submitCheckIn(), submitCheckIn()]);
    const checked = first.body.data;
    expect(retry.body.data).toMatchObject({
      id: checked.id,
      checkedIn: true,
      quizResults: checked.quizResults,
    });
    expect(checked).toMatchObject({
      checkedIn: true,
      userName: 'L**',
      quizResults: [{ id: 'beat', answerIndex: 1, correct: true }],
    });
    expect(checked.presentSeconds).toBeGreaterThanOrEqual(65);
    await http(member, 'get', `live/${id}/summary`).expect(403);
    expect((await http(teacher, 'get', `live/${id}/summary`).expect(200)).body.data).toMatchObject({
      participants: 1,
      checkedIn: 1,
      attendanceRate: 100,
      completionRate: 0,
    });
    await http(member, 'post', `live/${id}/check-in`, {
      quizAnswers: [{ id: 'beat', answerIndex: 0 }],
    }).expect(200);
    expect(
      await db.client.checkIn.count({
        where: { userId: member, teamId: team, proof: 'LIVE_ATTENDANCE' },
      }),
    ).toBe(1);
    const own = (await http(member, 'get', `live/${id}/attendance`).expect(200)).body.data.items;
    expect(own).toHaveLength(1);
    expect(own[0].quizResults[0].correct).toBe(true);
    expect(own[0].userName).toBe('L**');
    const allAttendance = (await http(admin, 'get', `live-sessions/${id}/attendance`).expect(200))
      .body.data.items;
    expect(allAttendance).toHaveLength(2);
    expect(allAttendance.find((r: { userId: string }) => r.userId === member)?.userName).toBe(
      'L**',
    );
    expect(allAttendance.find((r: { userId: string }) => r.userId === teacher)?.userName).toBe(
      'Live teacher',
    );
    await db.client.liveSession.update({ where: { id }, data: { allowBulletComments: false } });
    await http(member, 'post', `live/${id}/messages`, { text: '本场已经关闭提问' }).expect(403);
    expect(await db.client.liveMessage.count({ where: { sessionId: id } })).toBe(0);
    await db.client.liveSession.update({ where: { id }, data: { allowBulletComments: true } });
    const message = (
      await http(member, 'post', `live/${id}/messages`, { text: '老师好' }).expect(200)
    ).body.data;
    expect(message.status).toBe('PENDING_REVIEW');
    await http(member, 'patch', `live/${id}/messages/${message.id}`, {
      version: message.version,
      status: 'APPROVED',
    }).expect(403);
    await http(admin, 'patch', `live-sessions/${id}/messages/${message.id}`, {
      version: message.version,
      status: 'APPROVED',
    }).expect(200);
    const blocked = (
      await http(member, 'post', `live/${id}/messages`, { text: '[mock:block]' }).expect(200)
    ).body.data;
    await http(teacher, 'patch', `live/${id}/messages/${blocked.id}`, {
      version: blocked.version,
      status: 'APPROVED',
    }).expect(403);
    await db.client.liveSession.update({ where: { id }, data: { presentation: {} } });
    const live = (await http(teacher, 'get', `live/${id}`).expect(200)).body.data;
    expect(live.presentation).toEqual({ kind: 'NONE', positionSeconds: 0, playing: false });
    await http(teacher, 'patch', `live/${id}/presentation`, {
      kind: 'LESSON',
      resourceId: lesson,
      positionSeconds: 12,
      playing: true,
      version: live.version,
    }).expect(200);
    await http(teacher, 'post', `live/${id}/end`, { version: live.version }).expect(409);
    const updated = (await http(teacher, 'get', `live/${id}`).expect(200)).body.data;
    const demo = { kind: 'DEMO', positionSeconds: 1, playing: true, version: updated.version };
    await http(teacher, 'patch', `live/${id}/presentation`, { ...demo, resourceId: lesson }).expect(
      400,
    );
    await http(teacher, 'patch', `live/${id}/presentation`, demo).expect(200);
    const shown = (await http(member, 'get', `live/${id}`).expect(200)).body.data;
    expect(shown.presentation).toMatchObject({ kind: 'DEMO', positionSeconds: 1, playing: true });
    expect(shown.presentation.resourceId).toBeUndefined();
    await http(teacher, 'patch', `live/${id}/presentation`, {
      ...demo,
      kind: 'NONE',
      positionSeconds: 0,
      playing: false,
      version: shown.version,
    }).expect(200);
    const stopped = (await http(teacher, 'get', `live/${id}`).expect(200)).body.data;
    expect(stopped.presentation.kind).toBe('NONE');
    await http(teacher, 'post', `live/${id}/end`, { version: stopped.version }).expect(200);
    await app.get(Live).reconcile();
    const replay = (await http(member, 'get', `live/${id}`).expect(200)).body.data;
    expect(replay.status).toBe('REPLAY_READY');
    await http(member, 'post', `lessons/${replay.replayLessonId}/play`).expect(200);
    await http(stranger, 'post', `lessons/${replay.replayLessonId}/play`).expect(403);
    await db.client.course.update({ where: { id: course }, data: { learnAccess: 'PAID' } });
    await http(member, 'post', `live/${id}/join`).expect(403);
    expect(
      (await http(member, 'get', 'live').expect(200)).body.data.items.find(
        (r: { id: string }) => r.id === id,
      ).quizzes,
    ).toEqual([]);
    await db.client.course.update({ where: { id: course }, data: { learnAccess: 'FREE' } });
    await db.client.teamMember.updateMany({
      where: { teamId: team, userId: member },
      data: { status: 'REMOVED' },
    });
    await http(member, 'get', `live/${id}`).expect(403);
    await http(member, 'post', `lessons/${replay.replayLessonId}/play`).expect(403);
    await db.client.featureFlag.update({ where: { key: 'live' }, data: { enabled: false } });
    await http(teacher, 'get', `live/${id}`).expect(403);
    await http(admin, 'get', `live-sessions/${id}`).expect(200);
  });
  test('native recording callbacks preserve all private replay parts and recover unknown imports without resending', async () => {
    for (const key of keys)
      await db.client.featureFlag.update({ where: { key }, data: { enabled: true } });
    await db.client.teamMember.updateMany({
      where: { teamId: team, userId: member },
      data: { status: 'CONFIRMED' },
    });
    const created = (
      await http(admin, 'post', 'live-sessions', {
        title: 'Recorded workflow',
        hostUserId: teacher,
        assistantIds: [],
        audienceScope: { scopeType: 'TEAM', scopeId: team },
        courseId: course,
        startAt: new Date(Date.now() - 60000).toISOString(),
        endAt: new Date(Date.now() + 3600000).toISOString(),
        allowBulletComments: true,
        inviteOnlyMic: true,
        replayDownload: false,
        quizzes: [],
      }).expect(200)
    ).body.data;
    const id = created.id;
    await http(teacher, 'post', `live/${id}/start`, { version: created.version }).expect(200);
    await http(teacher, 'post', `live/${id}/join`).expect(200);
    const recorder = app.get(LiveRecordings),
      env = app.get(Env),
      get = env.get.bind(env);
    const config = {
      TRTC_RECORDING_MODE: 'COS',
      TRTC_SDK_APP_ID: '1400000001',
      TRTC_USER_SIG_KEY: 'a'.repeat(64),
      TRTC_CALLBACK_KEY: 'c'.repeat(32),
      TRTC_REGION: 'ap-beijing',
      TRTC_SECRET_ID: 'A'.repeat(32),
      TRTC_SECRET_KEY: 'b'.repeat(32),
      TRTC_COS_BUCKET: 'private-1234567890',
      TRTC_COS_REGION: 'ap-beijing',
      TRTC_COS_SECRET_ID: 'A'.repeat(32),
      TRTC_COS_SECRET_KEY: 'b'.repeat(32),
      VOD_COURSE_TEMPLATE_GROUP_ID: 'd'.repeat(32),
      VOD_PROVIDER: 'ALIYUN',
    };
    const envSpy = jest
      .spyOn(env, 'get')
      .mockImplementation((key) => (config as Record<string, string>)[key] ?? get(key));
    const provider = jest.replaceProperty(app.get(LiveProviders).rtc, 'provider', 'TRTC');
    const controls = jest.spyOn(app.get(LiveProviders).rtc, 'control').mockResolvedValue();
    const send = jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const action = (init?.headers as Record<string, string>)['X-TC-Action'];
      if (!['CreateCloudRecording', 'DeleteCloudRecording'].includes(action))
        throw new Error('Unexpected external request');
      return new Response(
        JSON.stringify({ Response: { TaskId: 'record+task', RequestId: 'fixture' } }),
      );
    });
    const vod = app.get(Providers).vod;
    const transport = jest.replaceProperty(recorder, 'transport', new TrtcRecording(env));
    const info = jest
      .spyOn(vod, 'getVideoInfo')
      .mockResolvedValue({ status: 'READY', durationSec: 60 });
    const submit = jest
      .spyOn(vod, 'importMedia')
      .mockRejectedValueOnce(new Error('Lost upload response'))
      .mockResolvedValue('job-2');
    const poll = jest.spyOn(vod, 'importedMedia').mockImplementation(async (ref) => ({
      status: 'READY',
      jobId: ref.jobId ?? 'recovered-1',
      videoId: ref.jobId === 'job-2' ? 'b'.repeat(32) : 'a'.repeat(32),
    }));
    try {
      await app.get(Live).syncParticipant(id, teacher);
      await app.get(Live).syncParticipant(id, teacher);
      expect(
        send.mock.calls.filter(
          ([, init]) =>
            (init?.headers as Record<string, string>)['X-TC-Action'] === 'CreateCloudRecording',
        ),
      ).toHaveLength(1);
      const detail = (await http(teacher, 'get', `live/${id}`).expect(200)).body.data;
      expect(detail.recording.status).toBe('RECORDING');
      expect(
        (await http(member, 'get', `live/${id}`).expect(200)).body.data.recording,
      ).toBeUndefined();
      await http(teacher, 'post', `live/${id}/end`, { version: detail.version }).expect(200);
      const event = {
        EventGroupId: 3,
        EventType: 310,
        CallbackTs: Date.now(),
        EventInfo: {
          RoomId: id,
          UserId: 'rec_' + id,
          TaskId: 'record+task',
          Payload: {
            Status: 0,
            FileMessage: [
              {
                FileName: 'second.mp4',
                UserId: '',
                MediaId: 'mix',
                TrackType: 'audio_video',
                StartTimeStamp: 2000,
                EndTimeStamp: 3000,
              },
              {
                FileName: 'first.mp4',
                UserId: '',
                MediaId: 'mix',
                TrackType: 'audio_video',
                StartTimeStamp: 1000,
                EndTimeStamp: 2000,
              },
            ],
          },
        },
      };
      const receive = async (payload: typeof event) => {
        const raw = JSON.stringify(payload),
          sign = createHmac('sha256', config.TRTC_CALLBACK_KEY).update(raw).digest('base64');
        return request(app.getHttpServer())
          .post('/api/internal/trtc/callback')
          .set({ 'Content-Type': 'application/json', Sign: sign, SdkAppId: config.TRTC_SDK_APP_ID })
          .send(raw);
      };
      expect(
        (await receive({ ...event, EventInfo: { ...event.EventInfo, TaskId: 'foreign-task' } }))
          .status,
      ).toBe(403);
      expect((await receive(event)).status).toBe(200);
      expect((await receive(event)).status).toBe(200);
      expect(await db.client.liveRecordingPart.count({ where: { sessionId: id } })).toBe(2);
      await app.get(Live).reconcile();
      expect(
        await db.client.liveRecordingPart.count({ where: { sessionId: id, status: 'UNCERTAIN' } }),
      ).toBe(1);
      await app.get(Live).reconcile();
      expect(submit).toHaveBeenCalledTimes(2);
      expect(poll).toHaveBeenCalledWith({ sourceUrl: expect.stringContaining('first.mp4') });
      const replay = (await http(teacher, 'get', `live/${id}`).expect(200)).body.data;
      expect(replay.status).toBe('REPLAY_READY');
      expect(replay.recording).toMatchObject({ status: 'READY', partsTotal: 2, partsReady: 2 });
      const lessons = await db.client.lesson.findMany({
        where: { liveSessionId: id },
        orderBy: { sort: 'asc' },
      });
      expect(lessons.map((l) => (l.video as { videoId: string }).videoId)).toEqual([
        'a'.repeat(32),
        'b'.repeat(32),
      ]);
      expect(replay.replayLessonId).toBe(lessons[0].id);
      for (const lesson of lessons)
        await http(stranger, 'post', `lessons/${lesson.id}/play`).expect(403);
      const unknownId = ulid(),
        original = await db.client.liveSession.findUniqueOrThrow({ where: { id } });
      await db.client.liveSession.create({
        data: {
          ...original,
          id: unknownId,
          status: 'LIVE',
          replayLessonId: null,
          replayVideoId: null,
          assistantIds: [],
          presentation: {},
          quizzes: [],
        },
      });
      const start = jest
        .spyOn(recorder.transport!, 'start')
        .mockRejectedValue(new TrtcApiError('UPSTREAM_UNAVAILABLE'));
      try {
        await recorder.sync(unknownId, [teacher]);
        await recorder.sync(unknownId, [teacher]);
        expect(start).toHaveBeenCalledTimes(1);
        expect(
          (await db.client.liveRecording.findUniqueOrThrow({ where: { sessionId: unknownId } }))
            .status,
        ).toBe('UNCERTAIN');
        await recorder.accept({
          EventType: 301,
          EventInfo: {
            RoomId: unknownId,
            UserId: 'rec_' + unknownId,
            TaskId: 'recovered-task',
            Payload: { Status: 0 },
          },
        });
        expect(
          (await db.client.liveRecording.findUniqueOrThrow({ where: { sessionId: unknownId } }))
            .taskId,
        ).toBe('recovered-task');
      } finally {
        start.mockRestore();
      }
    } finally {
      transport.restore();
      provider.restore();
      controls.mockRestore();
      send.mockRestore();
      submit.mockRestore();
      poll.mockRestore();
      info.mockRestore();
      envSpy.mockRestore();
    }
  });
});
