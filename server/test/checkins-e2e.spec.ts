import { EcosystemPolicies } from '../src/domain/ecosystem/policies';
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';
import { FeatureFlag } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';
import { AccountDeletion } from '../src/domain/auth/account-deletion';
import { beijingDay, dayNumber, dayString } from '../src/domain/courses/checkin-rules';

describe('check-ins, stamps and team attendance', () => {
  let app: INestApplication, db: Db, contract: ResponseContract, flags: FeatureFlag[];
  const admin = ulid(),
    role = ulid(),
    users = [ulid(), ulid(), ulid(), ulid()],
    team = ulid(),
    otherTeam = ulid(),
    run = ulid(),
    stamps: string[] = [],
    cookies: Record<string, string[]> = {};
  const today = beijingDay(),
    todayN = dayNumber(today),
    monday = todayN - ((new Date(todayN * 86400000).getUTCDay() + 6) % 7),
    lastTraining = dayString(Math.min(monday + 4, todayN));
  const permissions = ['ecosystem_learning:read', 'ecosystem_learning:write'];
  function http(
    actor: string | null,
    method: 'get' | 'post' | 'patch',
    path: string,
    body?: object,
    key = randomUUID(),
  ) {
    const back = actor === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path;
    const req = request(app.getHttpServer())
      [method](url)
      .set('Cookie', actor ? cookies[actor] : [])
      .set({
        Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
        'Idempotency-Key': key,
        'User-Agent': 'checkins-e2e',
      });
    if (body) req.send(body);
    return req.expect((res) => {
      if (res.status < 300) contract.assert(method, url.split('?')[0], res);
    });
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    flags = await db.client.featureFlag.findMany({
      where: { key: { in: ['learning', 'analytics', 'graph'] } },
    });
    for (const key of ['learning', 'analytics', 'graph'])
      await db.client.featureFlag.upsert({
        where: { key },
        create: { key, enabled: true },
        update: { enabled: true },
      });
    await db.client.admin.create({
      data: {
        id: admin,
        username: 'checkins_' + run,
        displayName: 'Check-ins test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: role,
        code: 'checkins_' + run,
        name: 'Check-ins test',
        permissions,
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    for (const [index, id] of users.entries())
      await db.client.user.create({
        data: {
          id,
          nickname: 'Check-in learner ' + index,
          locale: 'zh-CN',
          status: 'ACTIVE',
          birthDate: new Date(index === 0 ? '2014-01-01' : '1990-01-01'),
          isMinor: index === 0,
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
    for (const id of [team, otherTeam])
      await db.client.team.create({
        data: {
          id,
          slug: 'checkins-' + id.toLowerCase(),
          name: { 'zh-CN': '出勤测试乐团', en: 'Attendance test team' },
          country: 'CN',
          city: {},
          type: 'COMMUNITY',
          socials: [],
          status: 'PUBLISHED',
        },
      });
    for (const [index, userId] of users.slice(0, 2).entries())
      await db.client.teamMember.create({
        data: {
          id: ulid(),
          teamId: team,
          userId,
          role: 'MEMBER',
          sectionCode: index === 0 ? 'PERCUSSION' : 'COLOR_GUARD',
          status: 'CONFIRMED',
          joinMethod: 'ADMIN',
          // Keep the eight-day makeup inside the membership period even on Mondays.
          createdAt: new Date((monday - 14) * 86400000),
        },
      });
    for (const [userId, scopeId] of [
      [users[2], team],
      [users[3], otherTeam],
    ])
      await db.client.scopeRole.create({
        data: {
          id: ulid(),
          userId,
          role: 'TEAM_COACH',
          scopeType: 'TEAM',
          scopeId,
          status: 'ACTIVE',
          assignedBy: admin,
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
        } as Response,
        '127.0.0.1',
        'checkins-e2e',
      );
    }
  });
  afterAll(async () => {
    try {
      const leaves = await db.client.leaveRequest.findMany({
        where: { teamId: { in: [team, otherTeam] } },
        select: { id: true },
      });
      await db.client.opsTask.deleteMany({
        where: { refType: 'LEAVE_REQUEST', refId: { in: leaves.map((l) => l.id) } },
      });
      await db.client.leaveRequest.deleteMany({ where: { teamId: { in: [team, otherTeam] } } });
      await db.client.checkIn.deleteMany({ where: { userId: { in: users } } });
      await db.client.stampAward.deleteMany({ where: { userId: { in: users } } });
      await db.client.stampDef.deleteMany({ where: { id: { in: stamps } } });
      await db.client.policySetting.deleteMany({
        where: { scopeType: 'TEAM', scopeId: { in: [team, otherTeam] } },
      });
      await db.client.activityEvent.deleteMany({ where: { userId: { in: users } } });
      await db.client.scopeRole.deleteMany({ where: { userId: { in: users } } });
      await db.client.teamMember.deleteMany({ where: { teamId: { in: [team, otherTeam] } } });
      await db.client.team.deleteMany({ where: { id: { in: [team, otherTeam] } } });
      await db.client.accountDeletion.deleteMany({ where: { userId: { in: users } } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.auditLog.deleteMany({ where: { ua: 'checkins-e2e' } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.adminRole.deleteMany({ where: { roleId: role } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      for (const key of ['learning', 'analytics', 'graph']) {
        const f = flags?.find((f) => f.key === key);
        if (f) await db.client.featureFlag.update({ where: { key }, data: f });
        else await db.client.featureFlag.deleteMany({ where: { key } });
      }
    } finally {
      await app?.close();
    }
  });
  test('gates check-ins, prevents duplicate awards and respects makeup limits and section membership', async () => {
    for (const days of [1, 2]) {
      const stamp = (
        await http(admin, 'post', 'stamp-definitions', {
          code: 'TEST_' + run + '_' + days,
          name: '练习印章',
          checkInDays: days,
          enabled: true,
        }).expect(200)
      ).body.data;
      stamps.push(stamp.id);
    }
    await http(admin, 'patch', 'stamp-definitions/' + stamps[0], {
      version: 2,
      name: 'stale',
    }).expect(409);
    await db.client.featureFlag.update({ where: { key: 'learning' }, data: { enabled: false } });
    await http(users[0], 'post', 'check-ins', { method: 'MANUAL', completion: 100 }).expect(403);
    await http(admin, 'get', 'stamp-definitions').expect(200);
    await db.client.featureFlag.update({ where: { key: 'learning' }, data: { enabled: true } });
    await http(users[0], 'post', 'check-ins', { method: 'MANUAL', completion: 79 }).expect(422);
    await http(users[0], 'post', 'check-ins', {
      method: 'MANUAL',
      completion: 100,
      date: dayString(todayN - 8),
    }).expect(400);
    await http(users[0], 'post', 'check-ins', {
      method: 'MANUAL',
      completion: 100,
      date: dayString(todayN + 1),
    }).expect(400);
    await http(users[0], 'post', 'check-ins', {
      method: 'MANUAL',
      completion: 100,
      teamId: otherTeam,
    }).expect(403);
    await http(users[0], 'post', 'check-ins', {
      method: 'MANUAL',
      completion: 100,
      teamId: team,
      sectionCode: 'COLOR_GUARD',
    }).expect(403);
    const input = { method: 'MANUAL', completion: 100, teamId: team, date: lastTraining },
      key = randomUUID();
    const checked = (await http(users[0], 'post', 'check-ins', input, key).expect(200)).body.data;
    expect(checked.proof).toBe('SELF_REPORTED');
    expect((await http(users[0], 'post', 'check-ins', input, key).expect(200)).body.data.id).toBe(
      checked.id,
    );
    expect((await http(users[0], 'post', 'check-ins', input).expect(200)).body.data.id).toBe(
      checked.id,
    );
    await http(users[0], 'post', 'check-ins', {
      method: 'MANUAL',
      completion: 100,
      date: lastTraining,
    }).expect(200);
    expect(
      await db.client.stampAward.count({
        where: { userId: users[0], stampCode: { startsWith: 'TEST_' + run } },
      }),
    ).toBe(1);
    const second = dayString(dayNumber(lastTraining) - 1);
    await http(users[0], 'post', 'check-ins', {
      method: 'MANUAL',
      completion: 100,
      date: second,
    }).expect(200);
    const awards = (await http(users[0], 'get', 'me/stamps').expect(200)).body.data;
    expect(awards[0]).toHaveProperty('art', null);
    expect(awards.filter((a: { code: string }) => a.code.startsWith('TEST_' + run))).toHaveLength(
      2,
    );
    expect((await http(users[1], 'get', 'me/stamps').expect(200)).body.data).toEqual([]);
    expect(
      await db.client.activityEvent.count({ where: { type: 'checkin', userId: users[0] } }),
    ).toBe(3);
  });
  test('approved leave is excluded, private records stay scoped, and the public ranking is collective', async () => {
    const input = {
      teamId: team,
      from: dayString(monday),
      to: lastTraining,
      reason: '个人请假原因，仅老师可见',
    };
    const leave = (await http(users[1], 'post', 'leave-requests', input).expect(200)).body.data;
    await http(users[1], 'post', 'leave-requests', input).expect(422);
    await http(users[3], 'post', `leave-requests/${leave.id}/review`, {
      version: 1,
      decision: 'APPROVE',
    }).expect(403);
    await http(users[0], 'post', `leave-requests/${leave.id}/review`, {
      version: 1,
      decision: 'APPROVE',
    }).expect(403);
    await http(users[2], 'post', `leave-requests/${leave.id}/review`, {
      version: 0,
      decision: 'APPROVE',
    }).expect(409);
    await http(users[2], 'post', `leave-requests/${leave.id}/review`, {
      version: 1,
      decision: 'APPROVE',
    }).expect(200);
    expect(
      (
        await db.client.opsTask.findUniqueOrThrow({
          where: {
            source_refType_refId: { source: 'SYSTEM', refType: 'LEAVE_REQUEST', refId: leave.id },
          },
        })
      ).status,
    ).toBe('DONE');
    expect(
      await db.client.notification.count({ where: { userId: users[1], key: 'leave_result' } }),
    ).toBe(1);
    const policies = app.get(EcosystemPolicies);
    await db.client.$transaction(
      async (tx) => {
        const ids = users.slice(0, 2);
        const visible = await policies.rosterVisibility(tx, team, [...ids, ids[0]]);
        expect(visible.size).toBe(ids.length);
        for (const id of ids) {
          const scope = { scopeType: 'TEAM' as const, scopeId: team };
          const rank = await policies.forDomain(tx, 'ranking.individual', id, scope);
          const display = await policies.forDomain(tx, 'roster.display', id, scope);
          const showName = display.value.choice === 'NICKNAME';
          expect(visible.get(id)).toEqual({
            showName,
            ranked: showName && rank.value.choice !== 'OFF',
          });
        }
      },
      { timeout: 30000 },
    );
    const stats = (
      await http(users[2], 'get', `teams/${team}/attendance?date=${lastTraining}`).expect(200)
    ).body.data;
    const days = dayNumber(lastTraining) - monday + 1;
    expect(stats).toMatchObject({
      expected: days * 2,
      checkedIn: 1,
      leaveCount: days,
      required: days,
      attendanceRate: Math.round(10000 / days) / 100,
    });
    expect(stats.members).toHaveLength(2);
    const member = (
      await http(users[0], 'get', `teams/${team}/attendance?date=${lastTraining}`).expect(200)
    ).body.data;
    expect(member.members).toEqual([]);
    expect(JSON.stringify(member.ranking)).not.toContain(users[0]);
    expect(JSON.stringify(member.ranking)).not.toContain('Check-in learner 0');
    await http(users[3], 'get', `teams/${team}/attendance`).expect(403);
    const wall = (
      await http(
        users[1],
        'get',
        `check-in-walls?scopeType=TEAM&scopeId=${team}&date=${lastTraining}`,
      ).expect(200)
    ).body.data;
    expect(wall.entries).toEqual([]);
    expect(wall.points).toHaveLength(1);
    expect(wall.points[0]).not.toHaveProperty('displayName');
    await http(users[0], 'get', `me/leave-requests?scopeId=${team}`).expect(403);
    const requests = (await http(users[2], 'get', `me/leave-requests?scopeId=${team}`).expect(200))
      .body.data.items;
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      userName: 'Check-in learner 1',
      teamName: expect.any(String),
    });
    const ranking = (await http(null, 'get', 'learning/team-rankings').expect(200)).body.data;
    expect(ranking.items.some((r: { teamId: string }) => r.teamId === team)).toBe(true);
    expect(JSON.stringify(ranking)).not.toContain('userId');
    expect(JSON.stringify(ranking)).not.toContain(input.reason);
    await http(users[1], 'post', 'check-ins', {
      teamId: team,
      date: lastTraining,
      method: 'MANUAL',
      completion: 100,
    }).expect(200);
    const adjusted = (
      await http(admin, 'get', `teams/${team}/attendance?date=${lastTraining}`).expect(200)
    ).body.data;
    expect(adjusted).toMatchObject({ checkedIn: 2, leaveCount: days - 1, required: days + 1 });
  });
  test('revoked permissions fail and account deletion clears private check-ins, awards and leave reasons', async () => {
    await db.client.role.update({ where: { id: role }, data: { permissions: [] } });
    await http(admin, 'get', 'leave-requests').expect(403);
    await db.client.role.update({ where: { id: role }, data: { permissions } });
    await db.client.accountDeletion.create({
      data: {
        id: ulid(),
        userId: users[1],
        status: 'PENDING',
        requestedAt: new Date(),
        scheduledAt: new Date(Date.now() - 1000),
      },
    });
    await db.client.user.update({ where: { id: users[1] }, data: { status: 'DELETION_PENDING' } });
    await app.get(AccountDeletion).completeDue();
    expect(await db.client.checkIn.count({ where: { userId: users[1] } })).toBe(0);
    expect(await db.client.stampAward.count({ where: { userId: users[1] } })).toBe(0);
    expect(await db.client.leaveRequest.count({ where: { userId: users[1] } })).toBe(0);
  });
  test('configured attendance rules belong to the chosen team, including a longer makeup window', async () => {
    await db.client.teamMember.create({
      data: {
        id: ulid(),
        teamId: otherTeam,
        userId: users[0],
        role: 'MEMBER',
        status: 'CONFIRMED',
        joinMethod: 'ADMIN',
        createdAt: new Date((monday - 14) * 86400000),
      },
    });
    for (const [scopeId, makeupDays, completionPercent] of [
      [team, 14, 80],
      [otherTeam, 0, 100],
    ] as const)
      await db.client.policySetting.create({
        data: {
          id: ulid(),
          key: 'learning.attendance',
          scopeType: 'TEAM',
          scopeId,
          updatedBy: admin,
          value: {
            kind: 'OBJECT',
            fields: [
              { key: 'makeupDays', value: String(makeupDays) },
              { key: 'completionPercent', value: String(completionPercent) },
              { key: 'trainingDays', value: 'WEEKDAYS' },
            ],
          },
        },
      });
    await http(users[0], 'post', 'check-ins', {
      teamId: team,
      date: dayString(todayN - 8),
      method: 'MANUAL',
      completion: 90,
    }).expect(200);
    await http(users[0], 'post', 'check-ins', {
      teamId: otherTeam,
      date: dayString(todayN - 1),
      method: 'MANUAL',
      completion: 100,
    }).expect(400);
  });
});
