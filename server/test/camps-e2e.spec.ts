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

describe('camp enrollment, challenges and private teacher workflow', () => {
  let app: INestApplication, db: Db, contract: ResponseContract, flags: FeatureFlag[];
  const admin = ulid(),
    role = ulid(),
    run = ulid(),
    users = [ulid(), ulid(), ulid(), ulid(), ulid()];
  const section = 'CAMP' + run,
    cookies: Record<string, string[]> = {};
  let camp: string,
    enrolled: string,
    enrollment: string,
    challenge: string,
    homework: string,
    submission: string;
  const startAt = new Date(Date.now() - 86400000).toISOString(),
    endAt = new Date(Date.now() + 7 * 86400000).toISOString();
  function http(
    actor: string | null,
    method: 'get' | 'post' | 'patch',
    path: string,
    body?: object,
  ) {
    const back = actor === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path;
    const req = request(app.getHttpServer())
      [method](url)
      .set('Cookie', actor ? cookies[actor] : [])
      .set({
        Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
        'Idempotency-Key': randomUUID(),
        'User-Agent': 'camps-e2e',
      });
    if (body) req.send(body);
    return req.expect((res) => {
      if (res.status < 300) contract.assert(method, url.split('?')[0], res);
    });
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    flags = await db.client.featureFlag.findMany({ where: { key: 'learning' } });
    await db.client.featureFlag.upsert({
      where: { key: 'learning' },
      create: { key: 'learning', enabled: true },
      update: { enabled: true },
    });
    await db.client.admin.create({
      data: {
        id: admin,
        username: 'camp_' + run,
        displayName: 'Camp test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: role,
        code: 'camp_' + run,
        name: 'Camp test',
        permissions: ['ecosystem_learning:read', 'ecosystem_learning:write'],
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    for (const [i, id] of users.entries())
      await db.client.user.create({
        data: {
          id,
          nickname: 'Camp learner ' + i,
          locale: 'zh-CN',
          status: 'ACTIVE',
          birthDate: new Date(i === 0 ? '2014-01-01' : '1990-01-01'),
          isMinor: i === 0,
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
    await db.client.expertSpecialty.create({
      data: { code: section, name: { 'zh-CN': '营测试声部' }, track: true, enabled: true },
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
        'camps-e2e',
      );
    }
  });
  afterAll(async () => {
    try {
      const camps = await db.client.camp.findMany({ where: { sectionCode: section } });
      const ids = camps.map((c) => c.id);
      const homeworks = await db.client.homework.findMany({
        where: { scopeType: 'CAMP', scopeId: { in: ids } },
      });
      const hs = homeworks.map((h) => h.id);
      const submissions = await db.client.homeworkSubmission.findMany({
        where: { homeworkId: { in: hs } },
      });
      await db.client.comment.deleteMany({
        where: {
          targetType: 'HOMEWORK_SUBMISSION',
          targetId: { in: submissions.map((s) => s.id) },
        },
      });
      await db.client.homeworkSubmission.deleteMany({ where: { homeworkId: { in: hs } } });
      await db.client.homework.deleteMany({ where: { id: { in: hs } } });
      await db.client.checkIn.deleteMany({ where: { userId: { in: users } } });
      await db.client.stampAward.deleteMany({ where: { userId: { in: users } } });
      await db.client.challenge.deleteMany({
        where: { OR: [{ scopeId: { in: ids } }, { title: 'Public ' + run }] },
      });
      await db.client.campEnrollment.deleteMany({ where: { campId: { in: ids } } });
      await db.client.scopeRole.deleteMany({ where: { scopeType: 'CAMP', scopeId: { in: ids } } });
      await db.client.camp.deleteMany({ where: { id: { in: ids } } });
      await db.client.expertSpecialty.deleteMany({ where: { code: section } });
      await db.client.activityEvent.deleteMany({ where: { userId: { in: users } } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.auditLog.deleteMany({ where: { ua: 'camps-e2e' } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.adminRole.deleteMany({ where: { roleId: role } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      if (flags[0])
        await db.client.featureFlag.update({
          where: { key: 'learning' },
          data: { enabled: flags[0].enabled },
        });
      else await db.client.featureFlag.deleteMany({ where: { key: 'learning' } });
    } finally {
      await app.close();
    }
  });
  test('draft publishing, flag gating and adult camp head validation', async () => {
    const input = {
      title: 'Test ' + run,
      sectionCode: section,
      level: 'L1',
      term: '试学期',
      headTeacherId: users[2],
      capacity: 1,
      startAt,
      endAt,
    };
    await http(admin, 'post', 'camps', { ...input, headTeacherId: users[0] }).expect(422);
    const heads = (await http(admin, 'get', 'camp-heads?q=' + users[2]).expect(200)).body.data
      .items;
    expect(heads).toEqual([{ id: users[2], displayName: 'Camp learner 2' }]);
    expect((await http(admin, 'get', 'camp-heads?q=' + users[0]).expect(200)).body.data.total).toBe(
      0,
    );
    const res = await http(admin, 'post', 'camps', input).expect(200);
    camp = res.body.data.id;
    await http(null, 'get', 'camps/' + camp).expect(404);
    await http(users[0], 'post', `camps/${camp}/enroll`).expect(422);
    await http(admin, 'patch', 'camps/' + camp, { version: 1, status: 'OPEN' }).expect(200);
    await http(null, 'get', 'camps/' + camp).expect(200);
    await db.client.featureFlag.update({ where: { key: 'learning' }, data: { enabled: false } });
    await http(null, 'get', 'camps').expect(403);
    await http(users[0], 'post', `camps/${camp}/enroll`).expect(403);
    await db.client.featureFlag.update({ where: { key: 'learning' }, data: { enabled: true } });
  });
  test('concurrent capacity, idempotency, cancellation and private roster', async () => {
    const attempts = await Promise.all(
      users.slice(0, 2).map((u) => http(u, 'post', `camps/${camp}/enroll`)),
    );
    expect(attempts.map((r) => r.status).sort()).toEqual([200, 422]);
    const winner = attempts.findIndex((r) => r.status === 200);
    enrolled = users[winner];
    enrollment = attempts[winner].body.data.id;
    expect((await http(enrolled, 'post', `camps/${camp}/enroll`).expect(200)).body.data.id).toBe(
      enrollment,
    );
    expect((await http(null, 'get', 'camps/' + camp).expect(200)).body.data.status).toBe('FULL');
    await http(admin, 'patch', 'camps/' + camp, { version: 2, status: 'FULL', capacity: 1 }).expect(
      200,
    );
    await http(users[3], 'get', `camps/${camp}/enrollments`).expect(403);
    expect(
      (await http(users[2], 'get', `camps/${camp}/enrollments`).expect(200)).body.data.total,
    ).toBe(1);
    await http(enrolled, 'patch', 'camp-enrollments/' + enrollment, {
      version: 1,
      status: 'CANCELLED',
    }).expect(200);
    await http(enrolled, 'post', 'check-ins', {
      campId: camp,
      method: 'MANUAL',
      completion: 100,
    }).expect(403);
    await http(enrolled, 'post', `camps/${camp}/enroll`).expect(200);
    await http(enrolled, 'patch', 'camp-enrollments/' + enrollment, {
      version: 1,
      status: 'CANCELLED',
    }).expect(409);
    expect((await http(enrolled, 'get', 'me/camps').expect(200)).body.data.items[0].campTitle).toBe(
      'Test ' + run,
    );
  });
  test('camp challenges feed check-ins and homework without duplicate day counts or cross-scope access', async () => {
    const ch = await http(admin, 'post', 'challenges', {
      title: 'Challenge ' + run,
      kind: 'SECTION',
      rules: '练习并打卡',
      scopeType: 'CAMP',
      scopeId: camp,
      startAt,
      endAt,
    }).expect(200);
    challenge = ch.body.data.id;
    await http(admin, 'patch', 'challenges/' + challenge, { version: 1, status: 'OPEN' }).expect(
      200,
    );
    await http(null, 'get', 'challenges/' + challenge).expect(404);
    await http(users[3], 'get', 'challenges/' + challenge).expect(404);
    await http(enrolled, 'get', 'challenges/' + challenge).expect(200);
    const assignment = {
      scopeType: 'CAMP',
      scopeId: camp,
      title: '营内作业',
      instructions: '完成打卡',
      kind: 'CHECKIN',
      dueAt: endAt,
    };
    const schedule = await db.client.camp.findUniqueOrThrow({ where: { id: camp } });
    try {
      const future = new Date(Date.now() + 86400000);
      await db.client.camp.update({ where: { id: camp }, data: { startAt: future } });
      const early = await http(users[2], 'post', 'homework', {
        ...assignment,
        dueAt: future.toISOString(),
      }).expect(400);
      expect(early.body.error.details.reason).toBe('CAMP_WINDOW');
      await db.client.camp.update({ where: { id: camp }, data: { status: 'CLOSED' } });
      const closed = await http(users[2], 'post', 'homework', assignment).expect(400);
      expect(closed.body.error.details.reason).toBe('CAMP_CLOSED');
      await http(users[2], 'get', 'manage/homework-audience?scopeType=CAMP&scopeId=' + camp).expect(
        400,
      );
    } finally {
      await db.client.camp.update({
        where: { id: camp },
        data: { status: schedule.status, startAt: schedule.startAt },
      });
    }
    const h = await http(users[2], 'post', 'homework', assignment).expect(200);
    homework = h.body.data.id;
    const check = await http(enrolled, 'post', 'check-ins', {
      challengeId: challenge,
      method: 'MANUAL',
      completion: 100,
    }).expect(200);
    expect(check.body.data.campId).toBe(camp);
    expect(check.body.data.challengeId).toBe(challenge);
    await http(enrolled, 'post', 'check-ins', {
      campId: camp,
      method: 'MANUAL',
      completion: 100,
    }).expect(200);
    const wall = await http(
      enrolled,
      'get',
      `check-in-walls?scopeType=CAMP&scopeId=${camp}`,
    ).expect(200);
    expect(wall.body.data.checkedIn).toBe(1);
    expect(wall.body.data.points[0].userId).toBeUndefined();
    expect(
      (await http(enrolled, 'get', 'me/homework?campId=' + camp).expect(200)).body.data.items.some(
        (r: { id: string }) => r.id === homework,
      ),
    ).toBe(true);
    const sent = await http(enrolled, 'post', `homework/${homework}/submissions`, {
      checkInId: check.body.data.id,
    }).expect(200);
    submission = sent.body.data.id;
    await http(users[3], 'get', 'homework-submissions/' + submission).expect(404);
    await http(users[2], 'post', `homework-submissions/${submission}/grade`, {
      version: 1,
      grade: 85,
      feedback: '保持节拍',
    }).expect(200);
    const pub = await http(admin, 'post', 'challenges', {
      title: 'Public ' + run,
      kind: 'FESTIVAL',
      rules: '节令练习',
      scopeType: 'PLATFORM',
      scopeId: 'PLATFORM',
      startAt,
      endAt,
    }).expect(200);
    await http(admin, 'patch', 'challenges/' + pub.body.data.id, {
      version: 1,
      status: 'OPEN',
    }).expect(200);
    expect(
      (await http(null, 'get', 'challenges?kind=FESTIVAL').expect(200)).body.data.items.some(
        (r: { id: string }) => r.id === pub.body.data.id,
      ),
    ).toBe(true);
    await http(enrolled, 'post', 'check-ins', {
      challengeId: challenge,
      teamId: ulid(),
      method: 'MANUAL',
      completion: 100,
    }).expect(400);
  });
  test('head replacement revokes the old teacher and cancellation closes submission access', async () => {
    const c = (await http(admin, 'get', 'camps/' + camp).expect(200)).body.data;
    await http(admin, 'patch', 'camps/' + camp, {
      version: c.version,
      headTeacherId: users[4],
    }).expect(200);
    await http(users[2], 'get', `camps/${camp}/enrollments`).expect(403);
    await http(users[2], 'get', 'homework-submissions/' + submission).expect(404);
    await http(users[4], 'get', 'homework-submissions/' + submission).expect(200);
    await http(users[4], 'patch', 'camp-enrollments/' + enrollment, {
      version: 3,
      status: 'COMPLETED',
    }).expect(422);
    await http(enrolled, 'patch', 'camp-enrollments/' + enrollment, {
      version: 3,
      status: 'CANCELLED',
    }).expect(200);
    await http(enrolled, 'post', `homework/${homework}/submissions`, {}).expect(403);
  });
});
