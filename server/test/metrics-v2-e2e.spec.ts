import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Sessions } from '../src/domain/auth/sessions';
import { Db } from '../src/infra/prisma';
import { FeatureFlag } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';

describe('season dashboards and scoped aggregates', () => {
  let app: INestApplication,
    db: Db,
    contract: ResponseContract,
    flags: FeatureFlag[] = [];
  const admin = ulid(),
    role = ulid(),
    teacher = ulid(),
    student = ulid(),
    outsider = ulid(),
    school = ulid(),
    org = ulid(),
    foreign = ulid(),
    teams = [ulid(), ulid(), ulid()],
    task = ulid(),
    closed = ulid(),
    review = ulid(),
    report = ulid(),
    sanction = ulid(),
    appeal = ulid(),
    split = ulid();
  const users = [teacher, student, outsider],
    keys = ['analytics', 'schools', 'organizations', 'operations'],
    cookies: Record<string, string[]> = {},
    ua = 'metrics-v2-' + admin;
  const year = 2004,
    day = '2004-11-01',
    at = new Date('2004-10-31T04:00:00Z'),
    past = new Date('2003-10-31T04:00:00Z');
  const values = (r: { metrics: { key: string; value: number }[] }) =>
    Object.fromEntries(r.metrics.map((m) => [m.key, m.value]));
  function http(who: string, method: 'get' | 'post', path: string, body?: object) {
    const back = who === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path;
    const r = request(app.getHttpServer())
      [method](url)
      .set('Cookie', cookies[who] ?? [])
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
    contract = new ResponseContract(document(app));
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
        displayName: 'Metrics fixture',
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
        builtIn: false,
        name: 'Metrics fixture',
        permissions: ['ecosystem_operations:read', 'ecosystem_operations:write'],
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    for (const id of users)
      await db.client.user.create({
        data: {
          id,
          nickname: 'Metrics fixture',
          status: 'ACTIVE',
          birthDate: new Date('1980-01-01'),
          isMinor: id === student,
          locale: 'zh-CN',
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
          createdAt: past,
        },
      });
    await db.client.school.create({
      data: {
        id: school,
        name: 'Metrics fixture',
        aliases: [],
        regionCode: 'CN-BJ',
        type: 'OTHER',
        status: 'ACTIVE',
        source: 'TEST',
      },
    });
    for (const id of teams)
      await db.client.team.create({
        data: {
          id,
          slug: 'metrics-v2-' + id.toLowerCase(),
          name: { 'zh-CN': 'Metrics fixture' },
          country: 'CN',
          city: { 'zh-CN': '北京' },
          type: 'SCHOOL',
          socials: [],
          status: 'PUBLISHED',
          schoolId: id === teams[2] ? null : school,
          createdAt: past,
        },
      });
    for (const id of [org, foreign])
      await db.client.organization.create({
        data: {
          id,
          slug: 'metrics-v2-' + id.toLowerCase(),
          name: { 'zh-CN': 'Metrics fixture' },
          type: 'SERVICE',
          categories: [],
          regionCode: 'CN-BJ',
          status: 'PUBLISHED',
          claimStatus: 'CLAIMED',
        },
      });
    await db.client.orgMember.create({
      data: { id: ulid(), orgId: org, userId: teacher, role: 'OWNER', status: 'ACTIVE' },
    });
    await db.client.scopeRole.createMany({
      data: [
        {
          id: ulid(),
          userId: teacher,
          scopeType: 'TEAM',
          scopeId: teams[0],
          role: 'TEAM_COACH',
          status: 'ACTIVE',
          assignedBy: admin,
        },
        {
          id: ulid(),
          userId: teacher,
          scopeType: 'SCHOOL',
          scopeId: school,
          role: 'SCHOOL_ADMIN',
          status: 'ACTIVE',
          assignedBy: admin,
        },
      ],
    });
    for (const [i, time] of [
      [0, past],
      [1, past],
      [0, at],
      [2, at],
    ] as const) {
      const id = ulid();
      await db.client.teamActivityChange.create({
        data: { id: ulid(), teamId: teams[i], kind: 'member', dedupeKey: ua + id, at: time },
      });
      await db.client.activityEvent.create({
        data: {
          id,
          userId: student,
          type: 'checkin',
          origin: 'SERVER',
          context: {},
          dedupeKey: ua + id,
          at: time,
          teamLinks: { create: [{ teamId: teams[i] }] },
        },
      });
    }
    // One event attributed to two teams must not double count a school's learners or practice days.
    const extra = ulid();
    await db.client.activityEvent.create({
      data: {
        id: extra,
        userId: student,
        type: 'lesson_completed',
        origin: 'SERVER',
        context: {},
        dedupeKey: ua + extra,
        at,
        teamLinks: { create: [{ teamId: teams[0] }, { teamId: teams[1] }] },
      },
    });
    await db.client.opsTask.createMany({
      data: [
        {
          id: task,
          source: 'SYSTEM',
          refType: 'MANUAL',
          refId: task,
          title: 'Metrics open fixture',
          priority: 1,
          slaDueAt: at,
          createdAt: at,
        },
        {
          id: closed,
          source: 'SYSTEM',
          refType: 'MANUAL',
          refId: closed,
          title: 'Metrics closed fixture',
          priority: 1,
          slaDueAt: at,
          createdAt: at,
          status: 'DONE',
          closedAt: new Date(+at + 7200000),
        },
      ],
    });
    await db.client.moderationCase.create({
      data: {
        id: review,
        targetType: 'POST',
        targetId: ulid(),
        targetVersion: 1,
        authorUserId: student,
        trigger: 'REPORT',
        original: 'Synthetic text',
        status: 'RESOLVED',
        decision: 'HIDE',
        decidedAt: new Date(+at + 3600000),
        slaDueAt: new Date(+at + 86400000),
        createdAt: at,
      },
    });
    await db.client.communityReport.create({
      data: {
        id: report,
        targetType: 'POST',
        targetId: review,
        reporterUserId: teacher,
        reason: 'Fixture',
        caseId: review,
        qualified: true,
        valid: true,
        createdAt: at,
      },
    });
    await db.client.sanction.create({
      data: {
        id: sanction,
        userId: student,
        level: 'WARNING',
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
        reason: 'Fixture',
        caseId: review,
        createdAt: at,
      },
    });
    await db.client.communityAppeal.create({
      data: {
        id: appeal,
        caseId: review,
        userId: student,
        text: 'Fixture',
        evidenceFileIds: [],
        createdAt: at,
      },
    });
    await db.client.matchingSettlement.create({
      data: {
        id: split,
        dealId: ulid(),
        providerId: org,
        grossAmount: 1000,
        commission: 50,
        netAmount: 950,
        currency: 'CNY',
        splitRequestNo: split,
        status: 'SUCCEEDED',
        settledAt: at,
      },
    });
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
        } as Response,
        '127.0.0.1',
        ua,
      );
    }
    await app.init();
  });
  afterAll(async () => {
    try {
      await db.client.metricSnapshot.deleteMany({
        where: { seasonYear: year, date: new Date(day + 'T00:00:00Z') },
      });
      await db.client.matchingSettlement.deleteMany({ where: { id: split } });
      await db.client.opsTask.deleteMany({ where: { id: { in: [task, closed] } } });
      await db.client.communityAppeal.deleteMany({ where: { id: appeal } });
      await db.client.sanction.deleteMany({ where: { id: sanction } });
      await db.client.communityReport.deleteMany({ where: { id: report } });
      await db.client.moderationCase.deleteMany({ where: { id: review } });
      await db.client.activityEvent.deleteMany({ where: { dedupeKey: { startsWith: ua } } });
      await db.client.teamActivityChange.deleteMany({ where: { dedupeKey: { startsWith: ua } } });
      await db.client.scopeRole.deleteMany({ where: { userId: { in: users } } });
      await db.client.orgMember.deleteMany({ where: { orgId: org } });
      await db.client.organization.deleteMany({ where: { id: { in: [org, foreign] } } });
      await db.client.team.deleteMany({ where: { id: { in: teams } } });
      await db.client.school.deleteMany({ where: { id: school } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.auditLog.deleteMany({ where: { OR: [{ adminId: admin }, { ua }] } });
      await db.client.adminRole.deleteMany({ where: { adminId: admin } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      for (const key of keys) {
        const old = flags.find((f) => f.key === key);
        if (old)
          await db.client.featureFlag.update({ where: { key }, data: { enabled: old.enabled } });
        else await db.client.featureFlag.deleteMany({ where: { key } });
      }
    } finally {
      await app?.close();
    }
  });
  test('cohorts, governance, close times and current scope authorization', async () => {
    await http(outsider, 'get', `teams/${teams[0]}/metrics?year=${year}`).expect(403);
    await http(student, 'get', `schools/${school}/metrics?year=${year}`).expect(403);
    const team = (await http(teacher, 'get', `teams/${teams[0]}/metrics?year=${year}`).expect(200))
      .body.data;
    expect(values(team)).toMatchObject({
      retention_previous_teams: 1,
      retention_current_teams: 1,
      retention_returned_teams: 1,
      retention_team_rate: 100,
      scope_practice_days: 1,
      scope_lesson_completions: 1,
    });
    const own = (await http(teacher, 'get', `schools/${school}/metrics?year=${year}`).expect(200))
      .body.data;
    expect(values(own)).toMatchObject({
      retention_previous_teams: 2,
      retention_current_teams: 1,
      retention_team_rate: 50,
      scope_active_users: 1,
      scope_lesson_completions: 1,
    });
    await http(teacher, 'get', `teams/${teams[2]}/metrics?year=${year}`).expect(403);
    expect(
      values(
        (await http(teacher, 'get', `orgs/${org}/metrics?year=${year}`).expect(200)).body.data,
      ),
    ).toMatchObject({ org_net_cny: 950, org_commission_cny: 50 });
    await http(teacher, 'get', `orgs/${foreign}/metrics?year=${year}`).expect(403);
    await http(admin, 'get', `metrics/scopes/TEAM/${teams[0]}?year=${year}`).expect(200);
    const made = (await http(admin, 'post', 'metrics/recompute', { date: day }).expect(200)).body
      .data;
    expect(made.snapshots).toBe(64);
    const get = async (kind: string) =>
      values(
        (await http(admin, 'get', `metrics/${kind}?year=${year}&from=${day}&to=${day}`).expect(200))
          .body.data,
      );
    expect(await get('retention')).toMatchObject({
      retention_previous_teams: 2,
      retention_current_teams: 2,
      retention_returned_teams: 1,
      retention_team_rate: 50,
    });
    expect(await get('governance')).toMatchObject({
      governance_cases: 1,
      governance_reports: 1,
      governance_mean_hours: 1,
      governance_sanctions: 1,
      governance_appeals: 1,
      governance_minor_cases: 1,
    });
    expect(await get('operations')).toMatchObject({
      ops_created: 2,
      ops_closed: 1,
      ops_backlog: 1,
      ops_overdue: 1,
      ops_mean_hours: 2,
    });
    expect(await get('north-star')).toMatchObject({ north_star_teams: 2 });
    const done = (
      await http(admin, 'post', `ops/tasks/${task}/transition`, {
        action: 'DONE',
        version: 1,
        reason: 'Fixture completed',
      }).expect(200)
    ).body.data;
    expect(
      (await db.client.opsTask.findUniqueOrThrow({ where: { id: task } })).closedAt,
    ).not.toBeNull();
    await http(admin, 'post', `ops/tasks/${task}/transition`, {
      action: 'REOPEN',
      version: done.version,
      reason: 'Fixture reopened',
    }).expect(200);
    expect(
      (await db.client.opsTask.findUniqueOrThrow({ where: { id: task } })).closedAt,
    ).toBeNull();
    await db.client.scopeRole.updateMany({
      where: { userId: teacher },
      data: { status: 'REVOKED' },
    });
    await http(teacher, 'get', `schools/${school}/metrics?year=${year}`).expect(403);
    await db.client.featureFlag.update({ where: { key: 'analytics' }, data: { enabled: false } });
    await http(teacher, 'get', `orgs/${org}/metrics?year=${year}`).expect(403);
    expect(
      (await http(admin, 'get', `metrics/retention?year=${year}&from=${day}&to=${day}`).expect(200))
        .body.data.featureEnabled,
    ).toBe(false);
  });
});
