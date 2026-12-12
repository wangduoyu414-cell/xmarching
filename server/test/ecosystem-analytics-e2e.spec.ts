import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Providers } from '../src/infra/providers';
import * as accountState from '../src/domain/auth/account-state';
import { RedisStore } from '../src/infra/redis';
import { Sessions } from '../src/domain/auth/sessions';
import { FeatureFlag } from '../src/generated/prisma/client';
import { recordActivity, recordTeamChange } from '../src/domain/ecosystem/activity-facts';
import { ResponseContract } from './support/openapi-contract';
import { PLAY_KEY } from '../src/domain/courses/playback-state';

describe('analytics: real HTTP, MySQL and Redis', () => {
  let app: INestApplication, db: Db, contract: ResponseContract, oldFlag: FeatureFlag | null;
  const users = Array.from({ length: 4 }, () => ulid()),
    teams = Array.from({ length: 7 }, () => ulid()),
    admin = ulid(),
    reader = ulid(),
    denied = ulid(),
    roles = [ulid(), ulid()],
    course = ulid(),
    lessons = [ulid(), ulid()],
    notices = [ulid(), ulid()],
    cookies: Record<string, string[]> = {};
  const day = '2004-05-20',
    year = 2004,
    at = new Date(day + 'T07:00:00Z'),
    createdAt = new Date('2004-01-01T00:00:00Z');
  async function issue(typ: 'user' | 'admin', id: string) {
    cookies[id] = [];
    await app.get(Sessions).issue(
      typ,
      id,
      {
        cookie(n: string, v: string) {
          cookies[id].push(n + '=' + v);
          return this;
        },
      } as Response,
      '127.0.0.1',
      'analytics-test',
    );
  }
  function http(
    method: 'get' | 'post',
    path: string,
    body?: object,
    who = admin,
    key = randomUUID(),
  ) {
    const publicUser = users.includes(who);
    let r = request(app.getHttpServer())
      [method](path)
      .set('Cookie', cookies[who] ?? [])
      .set({
        Origin: publicUser ? 'http://localhost:3001' : 'http://localhost:3002',
        'X-Requested-With': publicUser ? 'xmarching-web' : 'xmarching-admin',
        'Idempotency-Key': key,
      });
    if (body) r = r.send(body);
    return r.expect((res) => {
      if (res.status < 300) contract.assert(method, path, res);
    });
  }
  const memberId = ulid(),
    levelId = ulid(),
    phaseId = ulid();
  const metrics = '/api/admin/v1/metrics',
    events = '/api/v1/activity-events';
  const reportPath = (kind = 'north-star') =>
    `${metrics}/${kind}?year=${year}&from=${day}&to=${day}`;
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    oldFlag = await db.client.featureFlag.findUnique({ where: { key: 'analytics' } });
    await db.client.featureFlag.upsert({
      where: { key: 'analytics' },
      create: { key: 'analytics', enabled: false },
      update: { enabled: false },
    });
    for (const [i, id] of users.entries()) {
      await db.client.user.create({
        data: {
          id,
          nickname: 'Analytics fixture',
          status: 'ACTIVE',
          isMinor: false,
          locale: 'zh-CN',
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
          createdAt: i === 1 ? new Date('2003-01-01T00:00:00Z') : createdAt,
        },
      });
      await db.client.userPersona.create({
        data: {
          id: ulid(),
          userId: id,
          persona: 'STUDENT',
          status: 'SELF_DECLARED',
          primary: true,
          createdAt,
        },
      });
      const protocols = await db.client.page.findMany({
        where: { key: { in: ['USER_AGREEMENT', 'PRIVACY_POLICY'] }, currentVersion: { gt: 0 } },
      });
      for (const page of protocols)
        await db.client.consent.create({
          data: {
            id: ulid(),
            userId: id,
            docKey: page.key as 'USER_AGREEMENT' | 'PRIVACY_POLICY',
            version: page.currentVersion!,
            locale: 'zh-CN',
            acceptedAt: new Date(),
            ip: '127.0.0.1',
            ua: 'analytics-test',
          },
        });
      await issue('user', id);
    }
    await db.client.userPersona.create({
      data: {
        id: ulid(),
        userId: users[0],
        persona: 'TEACHER',
        status: 'VERIFIED',
        primary: false,
        createdAt,
      },
    });
    for (const id of [admin, reader, denied]) {
      await db.client.admin.create({
        data: {
          id,
          username: 'metrics_' + id,
          displayName: 'Metrics fixture',
          passwordHash: 'not-usable',
          status: 'ACTIVE',
          mustChangePassword: false,
          totpEnabled: false,
        },
      });
      await issue('admin', id);
    }
    for (const [i, id] of roles.entries())
      await db.client.role.create({
        data: {
          id,
          code: 'metrics_' + id,
          name: 'Metrics fixture',
          permissions: i
            ? ['ecosystem_operations:read']
            : ['ecosystem_operations:read', 'ecosystem_operations:write'],
          builtIn: false,
        },
      });
    await db.client.adminRole.createMany({
      data: [
        { adminId: admin, roleId: roles[0] },
        { adminId: reader, roleId: roles[1] },
      ],
    });
    for (const [i, id] of teams.entries())
      await db.client.team.create({
        data: {
          id,
          slug: 'metrics-' + id.toLowerCase(),
          name: { 'zh-CN': 'Metrics fixture' },
          country: 'CN',
          city: {},
          type: 'SCHOOL',
          socials: [],
          status: i === 5 ? 'DRAFT' : 'PUBLISHED',
          createdAt,
        },
      });
    for (const [user, team] of [
      [0, 0],
      [0, 2],
      [0, 5],
      [2, 3],
      [1, 4],
      [3, 6],
    ])
      await db.client.teamMember.create({
        data: {
          id: ulid(),
          teamId: teams[team],
          userId: users[user],
          role: 'MEMBER',
          status: 'CONFIRMED',
          joinMethod: 'TEST',
          createdAt,
          ...(team === 6 ? { toYear: 2003 } : {}),
        },
      });
    await db.client.course.create({
      data: {
        id: course,
        slug: 'metrics-' + course.toLowerCase(),
        track: 'MARCHING',
        level: 'BEGINNER',
        title: { 'zh-CN': 'Metrics fixture' },
        status: 'PUBLISHED',
        publishedAt: createdAt,
        access: 'LOGIN',
      },
    });
    for (const id of lessons)
      await db.client.lesson.create({
        data: {
          id,
          courseId: course,
          title: { 'zh-CN': 'Metrics fixture' },
          video: { provider: 'MOCK', videoId: id, status: 'READY', durationSec: 100 },
        },
      });
    for (const [i, id] of notices.entries())
      await db.client.notification.create({
        data: {
          id,
          userId: users[i],
          key: i ? 'team_notice' : 'follow_digest',
          title: 'Private title not in analytics',
          body: 'Private body not in analytics',
        },
      });
    await app.init();
    contract = new ResponseContract(document(app));
  });
  afterAll(async () => {
    if (db) {
      await db.client.seasonPhase.deleteMany({ where: { id: phaseId } });
      await db.client.membership.deleteMany({ where: { id: memberId } });
      await db.client.membershipLevel.deleteMany({ where: { id: levelId } });
      await db.client.metricSnapshot.deleteMany({
        where: { seasonYear: { in: [year, year + 1] }, date: new Date(day + 'T00:00:00Z') },
      });
      await db.client.activityEvent.deleteMany({ where: { userId: { in: users } } });
      await db.client.teamActivityChange.deleteMany({ where: { teamId: { in: teams } } });
      await db.client.teamMember.deleteMany({ where: { teamId: { in: teams } } });
      await db.client.team.deleteMany({ where: { id: { in: teams } } });
      await db.client.lessonProgress.deleteMany({ where: { userId: { in: users } } });
      await db.client.lesson.deleteMany({ where: { id: { in: lessons } } });
      await db.client.course.deleteMany({ where: { id: course } });
      await db.client.userPersona.deleteMany({ where: { userId: { in: users } } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.consent.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.auditLog.deleteMany({ where: { adminId: { in: [admin, reader, denied] } } });
      await db.client.adminSession.deleteMany({
        where: { adminId: { in: [admin, reader, denied] } },
      });
      await db.client.adminRole.deleteMany({ where: { roleId: { in: roles } } });
      await db.client.role.deleteMany({ where: { id: { in: roles } } });
      await db.client.admin.deleteMany({ where: { id: { in: [admin, reader, denied] } } });
      if (oldFlag)
        await db.client.featureFlag.update({ where: { key: 'analytics' }, data: oldFlag });
      else await db.client.featureFlag.deleteMany({ where: { key: 'analytics' } });
      await app.get(RedisStore).client.del(...users.map(PLAY_KEY));
    }
    await app?.close();
  });
  test('permissions, disabled collection and no-snapshot reports are explicit', async () => {
    await http('get', reportPath(), undefined, 'none').expect(401);
    await http('get', reportPath(), undefined, denied).expect(403);
    const r = (await http('get', reportPath(), undefined, reader).expect(200)).body.data;
    expect(r).toMatchObject({ available: false, featureEnabled: false, metrics: [], series: [] });
    expect(r.computedAt).toBeUndefined();
    await http('post', metrics + '/recompute', { date: day }, reader).expect(403);
    await http('post', metrics + '/recompute', { date: day }).expect(403);
    await http(
      'post',
      events,
      { type: 'notification_clicked', targetType: 'NOTIFICATION', targetId: notices[0] },
      users[0],
    ).expect(403);
    await db.client.featureFlag.update({ where: { key: 'analytics' }, data: { enabled: true } });
  });
  test('only owned navigation events are accepted; arbitrary context and business facts are rejected', async () => {
    const body = {
        type: 'digest_opened',
        targetType: 'NOTIFICATION',
        targetId: notices[0],
        context: [{ key: 'surface', value: 'LEARN' }],
      },
      key = randomUUID();
    const r = await http('post', events, body, users[0], key).expect(200);
    expect((await http('post', events, body, users[0], key).expect(200)).body.data).toEqual(
      r.body.data,
    );
    await http('post', events, body, users[1]).expect(404);
    for (const invalid of [
      { ...body, type: 'claim_approved' },
      { ...body, anonymousId: 'fake' },
      { ...body, userId: users[1] },
      { ...body, context: [{ key: 'email', value: 'person@example.test' }] },
      { ...body, context: [{ key: 'entry', value: 'WEB' }] },
      { ...body, targetType: 'LESSON' },
    ])
      await http('post', events, invalid, users[0]).expect(400);
    await http('post', events, { ...body, teamId: teams[1] }, users[0]).expect(403);
    await http('post', events, { ...body, targetId: notices[1] }, users[1]).expect(400);
    const stored = await db.client.activityEvent.findUniqueOrThrow({
      where: { id: r.body.data.id },
    });
    expect(stored.origin).toBe('CLIENT');
    expect(stored.context).toEqual({ surface: 'LEARN' });
    expect(JSON.stringify(stored)).not.toContain('Private');
  });
  test('authorized play is counted once and progress is lesson-bound and monotonic', async () => {
    const payload = { type: 'lesson_started', targetType: 'LESSON', targetId: lessons[0] };
    await http('post', events, payload, users[0]).expect(409);
    const play = (
      await http('post', `/api/v1/lessons/${lessons[0]}/play`, {}, users[0]).expect(200)
    ).body.data;
    const start = await http('post', events, payload, users[0]).expect(200);
    expect((await http('post', events, payload, users[0]).expect(200)).body.data.id).toBe(
      start.body.data.id,
    );
    expect(
      await db.client.activityEvent.count({
        where: { type: 'lesson_started', userId: users[0], targetId: lessons[0] },
      }),
    ).toBe(1);
    const input = { playToken: play.playToken, positionSec: 90, durationSec: 100 };
    await http('post', `/api/v1/lessons/${lessons[1]}/progress`, input, users[0]).expect(409);
    const r = await http('post', `/api/v1/lessons/${lessons[0]}/progress`, input, users[0]).expect(
      200,
    );
    expect(r.body.data.completed).toBe(true);
    await http(
      'post',
      `/api/v1/lessons/${lessons[0]}/progress`,
      { ...input, positionSec: 1 },
      users[0],
    ).expect(200);
    expect(
      await db.client.activityEvent.count({
        where: { type: 'lesson_completed', userId: users[0], targetId: lessons[0] },
      }),
    ).toBe(1);
    await db.client.course.update({ where: { id: course }, data: { access: 'MEMBER' } });
    await http('post', `/api/v1/lessons/${lessons[0]}/progress`, input, users[0]).expect(403);
    await db.client.course.update({ where: { id: course }, data: { access: 'LOGIN' } });
  });
  test('revocation committed before the account lock blocks progress and newly signed playback', async () => {
    await db.client.membershipLevel.create({
      data: {
        id: levelId,
        code: 'metrics_' + levelId.slice(-16),
        name: {},
        description: {},
        requiresReview: false,
        enabled: true,
      },
    });
    await db.client.membership.create({
      data: {
        id: memberId,
        userId: users[0],
        levelId,
        type: 'INDIVIDUAL',
        role: 'ENTHUSIAST',
        idType: 'PASSPORT',
        idNumberKeyVersion: 1,
        country: 'CN',
        region: '',
        occupation: '',
        status: 'APPROVED',
        consentVersions: {},
        submittedAt: new Date(),
        validFrom: new Date(Date.now() - 86400000),
      },
    });
    await db.client.course.update({ where: { id: course }, data: { access: 'MEMBER' } });
    const play = (
      await http('post', `/api/v1/lessons/${lessons[1]}/play`, {}, users[0]).expect(200)
    ).body.data;
    const revoke = () =>
      db.client.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id=${users[0]} FOR UPDATE`;
        await tx.membership.update({ where: { id: memberId }, data: { status: 'REVOKED' } });
      });
    const original = accountState.lockAccount;
    const locking = jest
      .spyOn(accountState, 'lockAccount')
      .mockImplementationOnce(async (tx, id, options) => {
        await revoke();
        return original(tx, id, options);
      });
    try {
      await http(
        'post',
        `/api/v1/lessons/${lessons[1]}/progress`,
        { playToken: play.playToken, positionSec: 90 },
        users[0],
      ).expect(403);
      expect(
        await db.client.lessonProgress.count({ where: { userId: users[0], lessonId: lessons[1] } }),
      ).toBe(0);
    } finally {
      locking.mockRestore();
    }
    await db.client.membership.update({ where: { id: memberId }, data: { status: 'APPROVED' } });
    const provider = app.get(Providers).vod,
      sign = provider.signPlayUrl.bind(provider);
    const signing = jest.spyOn(provider, 'signPlayUrl').mockImplementationOnce(async (id, ttl) => {
      await revoke();
      return sign(id, ttl);
    });
    try {
      await http('post', `/api/v1/lessons/${lessons[1]}/play`, {}, users[0]).expect(403);
      expect(
        await db.client.activityEvent.count({
          where: { userId: users[0], type: 'lesson_started', targetId: lessons[1] },
        }),
      ).toBe(1);
    } finally {
      signing.mockRestore();
    }
    await db.client.course.update({ where: { id: course }, data: { access: 'LOGIN' } });
  });
  test('historical source facts preserve membership once, exclude expired and client events', async () => {
    await db.client.$transaction(async (tx) => {
      for (const i of [0, 1, 3, 4, 5, 6])
        await recordTeamChange(tx, { teamId: teams[i], kind: 'member', dedupeKey: 'fixture', at });
      await recordActivity(tx, {
        type: 'lesson_started',
        userId: users[0],
        targetType: 'LESSON',
        targetId: lessons[0],
        dedupeKey: 'historical',
        at,
      });
      await recordActivity(tx, {
        type: 'lesson_completed',
        userId: users[0],
        targetType: 'LESSON',
        targetId: lessons[0],
        dedupeKey: 'historical',
        at,
      });
      await recordActivity(tx, {
        type: 'checkin',
        userId: users[1],
        targetType: 'LESSON',
        targetId: lessons[0],
        dedupeKey: 'historical',
        at: new Date('2004-04-20T07:00:00Z'),
      });
      await recordActivity(tx, {
        type: 'lesson_started',
        userId: users[2],
        targetType: 'LESSON',
        targetId: lessons[0],
        origin: 'CLIENT',
        dedupeKey: 'historical',
        at,
      });
      await recordActivity(tx, {
        type: 'lesson_started',
        userId: users[3],
        targetType: 'LESSON',
        targetId: lessons[0],
        dedupeKey: 'historical',
        at,
      });
    });
    await db.client.teamMember.create({
      data: {
        id: ulid(),
        teamId: teams[1],
        userId: users[0],
        role: 'MEMBER',
        status: 'CONFIRMED',
        joinMethod: 'TEST',
        createdAt,
      },
    });
    const repeated = await db.client.$transaction((tx) =>
      recordActivity(tx, {
        type: 'lesson_started',
        userId: users[0],
        targetType: 'LESSON',
        targetId: lessons[0],
        dedupeKey: 'historical',
        at,
      }),
    );
    expect(
      (await db.client.activityEventTeam.findMany({ where: { eventId: repeated.id } }))
        .map((r) => r.teamId)
        .sort(),
    ).toEqual([teams[0], teams[2], teams[5]].sort());
  });
  test('daily snapshots enforce the AND definition, season cohorts and weekly role activity', async () => {
    const key = randomUUID(),
      body = { date: day };
    const made = await http('post', metrics + '/recompute', body, admin, key).expect(200);
    expect(made.body.data).toEqual({ date: day, seasonYear: year, snapshots: 64 });
    expect(
      (await http('post', metrics + '/recompute', body, admin, key).expect(200)).body.data,
    ).toEqual(made.body.data);
    const north = (await http('get', reportPath()).expect(200)).body.data;
    expect(north.available).toBe(true);
    expect(north.snapshotDate).toBe(day);
    expect(north.series).toHaveLength(1);
    const values = (r: { metrics: { key: string; value: number }[] }) =>
      Object.fromEntries(r.metrics.map((m) => [m.key, m.value]));
    expect(values(north)).toMatchObject({
      north_star_teams: 1,
      season_updated_teams: 5,
      member_active_teams_30d: 2,
      claims_approved: 0,
      lesson_starts: 2,
      lesson_completions: 1,
      learning_users: 3,
    });
    expect(values((await http('get', reportPath('roles')).expect(200)).body.data)).toMatchObject({
      role_STUDENT_total: 4,
      role_STUDENT_active_7d: 2,
      role_STUDENT_rate: 50,
      role_TEACHER_total: 1,
      role_TEACHER_active_7d: 1,
    });
    expect(values((await http('get', reportPath('cohorts')).expect(200)).body.data)).toMatchObject({
      cohort_current_users: 3,
      cohort_current_active: 2,
      cohort_current_active_rate: 66.67,
      cohort_previous_users: 1,
      cohort_previous_returned: 1,
      cohort_previous_return_rate: 100,
    });
    expect(
      await db.client.auditLog.count({
        where: { adminId: admin, action: 'metrics.recompute', resourceId: day },
      }),
    ).toBe(1);
    await http('post', metrics + '/recompute', body).expect(200);
    expect(
      await db.client.metricSnapshot.count({
        where: { seasonYear: year, date: new Date(day + 'T00:00:00Z') },
      }),
    ).toBe(made.body.data.snapshots);
  });
  test('invalid dates and oversized date ranges fail; disabled reports retain real snapshots', async () => {
    for (const date of ['2026-02-29', '2099-01-01', '1999-12-01'])
      await http('post', metrics + '/recompute', { date }).expect(400);
    for (const query of [
      'from=2004-01-01&to=2005-01-02',
      'from=2004-05-21&to=2004-05-20',
      'from=2004-02-30',
      'year=1900',
    ])
      await http('get', metrics + '/north-star?' + query).expect(400);
    await db.client.featureFlag.update({ where: { key: 'analytics' }, data: { enabled: false } });
    const r = await http('get', reportPath()).expect(200);
    expect(r.body.data).toMatchObject({ available: true, featureEnabled: false });
  });
  test('configured season gaps do not silently collect offseason facts and calendar corrections reassign snapshots', async () => {
    await db.client.featureFlag.update({ where: { key: 'analytics' }, data: { enabled: true } });
    await db.client.seasonPhase.create({
      data: {
        id: phaseId,
        year,
        phase: 'TEST',
        startsAt: new Date('2004-01-01T00:00:00+08:00'),
        endsAt: new Date('2004-05-10T00:00:00+08:00'),
        modules: [],
      },
    });
    const invalid = await http('post', metrics + '/recompute', { date: day }).expect(422);
    expect(invalid.body.error.details.reason).toBe('SEASON_CALENDAR_GAP');
    expect((await http('get', reportPath()).expect(200)).body.data.available).toBe(true);
    await db.client.seasonPhase.update({
      where: { id: phaseId },
      data: {
        year: year + 1,
        startsAt: new Date('2004-05-01T00:00:00+08:00'),
        endsAt: new Date('2004-06-01T00:00:00+08:00'),
      },
    });
    expect(
      (await http('post', metrics + '/recompute', { date: day }).expect(200)).body.data.seasonYear,
    ).toBe(year + 1);
    expect(
      await db.client.metricSnapshot.count({
        where: { seasonYear: year, date: new Date(day + 'T00:00:00Z') },
      }),
    ).toBe(0);
    expect(
      (await http('get', reportPath().replace('year=2004', 'year=2005')).expect(200)).body.data
        .available,
    ).toBe(true);
  });
});
