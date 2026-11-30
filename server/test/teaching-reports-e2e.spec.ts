import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { Workbook } from 'exceljs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Sessions } from '../src/domain/auth/sessions';
import { beijingDay } from '../src/domain/courses/checkin-rules';
import { Db } from '../src/infra/prisma';
import { ResponseContract } from './support/openapi-contract';
describe('private teaching report snapshot, editing and export', () => {
  let app: INestApplication, db: Db, contract: ResponseContract, oldFlag: boolean | undefined;
  const teacher = ulid(),
    outsider = ulid(),
    admin = ulid(),
    role = ulid(),
    team = ulid(),
    homework = ulid(),
    first = ulid(),
    second = ulid(),
    run = ulid(),
    day = beijingDay(),
    cookies: Record<string, string[]> = {};
  function http(
    actor: string,
    method: 'get' | 'post' | 'patch',
    suffix = '',
    body?: object,
    key = randomUUID(),
  ) {
    const back = actor === admin,
      path = (back ? '/api/admin/v1/teaching-reports' : '/api/v1/manage/teaching-reports') + suffix;
    const r = request(app.getHttpServer())
      [method](path)
      .set('Cookie', cookies[actor] ?? [])
      .set({
        Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
        'Idempotency-Key': key,
        'User-Agent': run,
      });
    if (body) r.send(body);
    return r.expect((res) => {
      if (res.status < 300 && !suffix.endsWith('/export'))
        contract.assert(method, path.split('?')[0], res);
    });
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    oldFlag = (await db.client.featureFlag.findUnique({ where: { key: 'learning' } }))?.enabled;
    await db.client.featureFlag.upsert({
      where: { key: 'learning' },
      create: { key: 'learning', enabled: true },
      update: { enabled: true },
    });
    await db.client.admin.create({
      data: {
        id: admin,
        username: run,
        displayName: 'Report test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: role,
        code: run,
        name: 'Report test',
        builtIn: false,
        permissions: ['ecosystem_learning:read', 'ecosystem_learning:write'],
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    for (const id of [teacher, outsider])
      await db.client.user.create({
        data: {
          id,
          nickname: 'private learner',
          locale: 'zh-CN',
          status: 'ACTIVE',
          birthDate: new Date('1990-01-01'),
          isMinor: false,
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
    await db.client.team.create({
      data: {
        id: team,
        slug: run.toLowerCase(),
        name: { 'zh-CN': '汇报演示团' },
        country: 'CN',
        city: {},
        type: 'COMMUNITY',
        socials: [],
        status: 'DRAFT',
      },
    });
    await db.client.scopeRole.create({
      data: {
        id: ulid(),
        userId: teacher,
        scopeId: team,
        scopeType: 'TEAM',
        role: 'TEAM_COACH',
        status: 'ACTIVE',
        assignedBy: admin,
      },
    });
    for (const scopeKey of ['TEAM:' + team, 'SECTION:' + team])
      await db.client.checkIn.create({
        data: {
          id: ulid(),
          userId: outsider,
          date: day,
          scopeKey,
          teamId: team,
          method: 'MANUAL',
          completion: 100,
          proof: 'SELF_REPORTED',
          stampCodes: [],
        },
      });
    await db.client.homework.create({
      data: {
        id: homework,
        scopeType: 'TEAM',
        scopeId: team,
        title: '本团作业',
        instructions: 'Test',
        kind: 'TEXT',
        dueAt: new Date(day + 'T00:00:00+08:00'),
        createdBy: teacher,
        creatorType: 'USER',
      },
    });
    await db.client.homeworkSubmission.createMany({
      data: [
        {
          id: first,
          homeworkId: homework,
          userId: outsider,
          attempt: 1,
          status: 'RETURNED',
          grade: 10,
          retainUntil: new Date('2099-01-01'),
        },
        {
          id: second,
          homeworkId: homework,
          userId: outsider,
          attempt: 2,
          previousSubmissionId: first,
          status: 'GRADED',
          grade: 90,
          retainUntil: new Date('2099-01-01'),
        },
      ],
    });
    await db.client.skillNode.create({
      data: {
        id: ulid(),
        code: run,
        name: '节拍稳定',
        level: 'L1',
        sectionCode: 'PERCUSSION',
        prerequisites: [],
      },
    });
    await db.client.comment.create({
      data: {
        id: ulid(),
        targetType: 'HOMEWORK_SUBMISSION',
        targetId: first,
        authorUserId: teacher,
        personaSnapshot: {},
        body: '私密点评不进入汇报',
        skillTags: [run],
        visibility: 'PRIVATE',
      },
    });
    await app.init();
    contract = new ResponseContract(document(app));
    for (const id of [teacher, outsider, admin]) {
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
        run,
      );
    }
  });
  afterAll(async () => {
    try {
      await db.client.comment.deleteMany({ where: { targetId: first } });
      await db.client.skillNode.deleteMany({ where: { code: run } });
      await db.client.teachingReport.deleteMany({ where: { teamId: team } });
      await db.client.homeworkSubmission.deleteMany({ where: { homeworkId: homework } });
      await db.client.homework.deleteMany({ where: { id: homework } });
      await db.client.checkIn.deleteMany({ where: { teamId: team } });
      await db.client.scopeRole.deleteMany({ where: { scopeId: team } });
      await db.client.team.deleteMany({ where: { id: team } });
      await db.client.userSession.deleteMany({ where: { userId: { in: [teacher, outsider] } } });
      await db.client.user.deleteMany({ where: { id: { in: [teacher, outsider] } } });
      await db.client.auditLog.deleteMany({ where: { ua: run } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.adminRole.deleteMany({ where: { roleId: role } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      if (oldFlag === undefined)
        await db.client.featureFlag.deleteMany({ where: { key: 'learning' } });
      else
        await db.client.featureFlag.update({
          where: { key: 'learning' },
          data: { enabled: oldFlag },
        });
    } finally {
      await app?.close();
    }
  });
  it('creates scoped aggregates once, edits only narrative, exports literal text, and revokes access immediately', async () => {
    await http(outsider, 'post', '', { teamId: team, fromDate: day, toDate: day }).expect(403);
    await http('', 'get', '?teamId=' + team).expect(401);
    const key = randomUUID(),
      input = { teamId: team, fromDate: day, toDate: day };
    const r = (await http(teacher, 'post', '', input, key).expect(200)).body.data;
    expect((await http(teacher, 'post', '', input, key).expect(200)).body.data.id).toBe(r.id);
    expect(r.metrics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'practice_days', value: 1 }),
        expect.objectContaining({ key: 'skill:' + run, value: 1 }),
        expect.objectContaining({ key: 'submissions', value: 1 }),
        expect.objectContaining({ key: 'average_grade', value: 90 }),
      ]),
    );
    expect(JSON.stringify(r)).not.toContain('private learner');
    expect((await http(teacher, 'get', '?teamId=' + team).expect(200)).body.data.total).toBe(1);
    await http(teacher, 'patch', '/' + r.id, { version: 1, metrics: [] }).expect(400);
    const updated = (
      await http(teacher, 'patch', '/' + r.id, {
        version: 1,
        summary: '=HYPERLINK("https://example.invalid")',
        nextSteps: '加强节拍练习',
      }).expect(200)
    ).body.data;
    expect(updated.metrics).toEqual(r.metrics);
    await http(teacher, 'patch', '/' + r.id, { version: 1, summary: '旧版本' }).expect(409);
    const exported = await http(teacher, 'get', '/' + r.id + '/export')
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.from(c)));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const book = new Workbook();
    await book.xlsx.load(exported.body);
    expect(book.worksheets[0].getCell('B6').value).toBe('=HYPERLINK("https://example.invalid")');
    await http(outsider, 'get', '/' + r.id + '/export').expect(403);
    await db.client.scopeRole.updateMany({
      where: { userId: teacher, scopeId: team },
      data: { status: 'REVOKED' },
    });
    await http(teacher, 'get', '/' + r.id).expect(403);
    await http(teacher, 'post', '', input, key).expect(403);
    await http(teacher, 'get', '/' + r.id + '/export').expect(403);
    await http(admin, 'get', '/' + r.id).expect(200);
    await db.client.featureFlag.update({ where: { key: 'learning' }, data: { enabled: false } });
    await http(teacher, 'get', '?teamId=' + team).expect(403);
  });
});
