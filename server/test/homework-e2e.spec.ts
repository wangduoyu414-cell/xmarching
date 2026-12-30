import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { GraphAccess } from '../src/domain/ecosystem/graph-access';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { PLAY_KEY } from '../src/domain/courses/playback-state';
import { Sessions } from '../src/domain/auth/sessions';
import { FeatureFlag, Prisma } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';
import { HomeworkService } from '../src/domain/courses/homework';
import { Providers } from '../src/infra/providers';
import { Files, pendingObjectKey } from '../src/domain/files/files';
import { beijingDay, dayNumber } from '../src/domain/courses/checkin-rules';

describe('homework, private recordings and anchored reviews', () => {
  let app: INestApplication, db: Db, contract: ResponseContract, flags: FeatureFlag[];
  const admin = ulid(),
    role = ulid(),
    users = [ulid(), ulid(), ulid(), ulid()],
    team = ulid(),
    otherTeam = ulid(),
    run = ulid(),
    proxy = process.env.TRUST_PROXY,
    testNetwork = randomUUID().replaceAll('-', '').slice(0, 16).match(/.{4}/g)!.join(':'),
    files: string[] = [],
    cookies: Record<string, string[]> = {};
  let scenario = 0;
  beforeEach(() => {
    scenario++;
  });
  const today = beijingDay(),
    todayN = dayNumber(today),
    monday = todayN - ((new Date(todayN * 86400000).getUTCDay() + 6) % 7);
  const permissions = [
    'ecosystem_learning:read',
    'ecosystem_learning:write',
    'file:write',
    'file:read',
  ];
  let homework: string, submission: string, playbackPath: string;
  let runMaintenance: () => Promise<void>;
  let scheduledMaintenance: jest.SpyInstance;
  const section = 'HW' + run;
  function http(
    actor: string | null,
    method: 'get' | 'post' | 'patch' | 'delete',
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
        'User-Agent': 'homework-e2e',
        // As in peak-load-e2e, trust only the local test proxy. Each scenario's synthetic
        // participant has one stable documentation-range address, including retries.
        // All real rate checks and account/scope authorization remain enabled.
        'X-Forwarded-For': `2001:db8:${testNetwork}:${scenario.toString(16)}:${(users.indexOf(actor ?? '') + 2).toString(16)}`,
      });
    if (body) req.send(body);
    return req.expect((res) => {
      if (res.status < 300) contract.assert(method, url.split('?')[0], res);
    });
  }
  beforeAll(async () => {
    process.env.TRUST_PROXY = '127.0.0.1,::1';
    app = await createApp();
    db = app.get(Db);
    flags = await db.client.featureFlag.findMany({
      where: { key: { in: ['learning', 'analytics', 'graph', 'schools', 'community'] } },
    });
    for (const key of ['learning', 'analytics', 'graph', 'schools', 'community'])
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
          sectionCode: index === 0 ? section : 'COLOR_GUARD',
          status: 'CONFIRMED',
          joinMethod: 'ADMIN',
          createdAt: new Date((monday - 7) * 86400000),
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
    await db.client.expertSpecialty.create({
      data: { code: section, name: { 'zh-CN': '测试声部' }, enabled: true, track: true },
    });
    const service = app.get(HomeworkService);
    runMaintenance = service.maintenance.bind(service);
    scheduledMaintenance = jest.spyOn(service, 'maintenance').mockResolvedValue();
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
        'homework-e2e',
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
      const assignments = await db.client.homework.findMany({
        where: { scopeId: { in: [team, otherTeam] } },
        select: { id: true },
      });
      const entries = await db.client.homeworkSubmission.findMany({
        where: { homeworkId: { in: assignments.map((h) => h.id) } },
        select: { id: true },
      });
      await db.client.comment.deleteMany({
        where: { targetType: 'HOMEWORK_SUBMISSION', targetId: { in: entries.map((r) => r.id) } },
      });
      await db.client.homeworkSubmission.deleteMany({
        where: { homeworkId: { in: assignments.map((h) => h.id) } },
      });
      await db.client.homework.deleteMany({ where: { id: { in: assignments.map((h) => h.id) } } });
      for (const file of await db.client.file.findMany({ where: { id: { in: files } } })) {
        await app.get(Providers).storage.deleteObject(file.bucket, file.objectKey);
        await app
          .get(Providers)
          .storage.deleteObject(file.bucket, pendingObjectKey(file.objectKey));
      }
      await db.client.file.deleteMany({ where: { id: { in: files } } });
      await db.client.policySetting.deleteMany({
        where: { scopeType: 'TEAM', scopeId: { in: [team, otherTeam] } },
      });
      await db.client.guardianRequest.deleteMany({ where: { childUserId: users[0] } });
      await db.client.guardianBinding.deleteMany({ where: { childUserId: users[0] } });
      await db.client.activityEvent.deleteMany({ where: { userId: { in: users } } });
      await db.client.scopeRole.deleteMany({ where: { userId: { in: users } } });
      await db.client.teamMember.deleteMany({ where: { teamId: { in: [team, otherTeam] } } });
      await db.client.expertSpecialty.deleteMany({ where: { code: section } });
      await db.client.team.deleteMany({ where: { id: { in: [team, otherTeam] } } });
      await db.client.accountDeletion.deleteMany({ where: { userId: { in: users } } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.auditLog.deleteMany({ where: { ua: 'homework-e2e' } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.adminRole.deleteMany({ where: { roleId: role } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      for (const key of ['learning', 'analytics', 'graph', 'schools', 'community']) {
        const f = flags?.find((f) => f.key === key);
        if (f) await db.client.featureFlag.update({ where: { key }, data: f });
        else await db.client.featureFlag.deleteMany({ where: { key } });
      }
    } finally {
      if (proxy === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = proxy;
      await app?.close();
      scheduledMaintenance?.mockRestore();
      jest.restoreAllMocks();
    }
  });

  async function recording(
    actor: string,
    homeworkId: string,
    mime = 'video/mp4',
    complete = true,
    purpose: 'HOMEWORK_MEDIA' | 'HOMEWORK_FEEDBACK' = 'HOMEWORK_MEDIA',
  ) {
    const data =
      mime === 'video/quicktime'
        ? Buffer.from('0000001466747970717420200000000071742020', 'hex')
        : mime === 'audio/aac'
          ? Buffer.from('fff1508000fffc', 'hex')
          : ['video/mp4', 'audio/x-m4a'].includes(mime)
            ? Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex')
            : Buffer.from('ID3fixture');
    const p = (
      await http(actor, 'post', 'uploads/policy', {
        purpose,
        homeworkId,
        fileName:
          mime === 'video/quicktime'
            ? 'fixture.mov'
            : mime === 'audio/x-m4a'
              ? 'fixture.m4a'
              : mime === 'audio/aac'
                ? 'fixture.aac'
                : mime === 'video/mp4'
                  ? 'fixture.mp4'
                  : 'fixture.mp3',
        contentType: mime,
        size: data.length,
      }).expect(200)
    ).body.data;
    files.push(p.fileId);
    const form = new FormData();
    for (const [key, value] of Object.entries(p.fields)) form.append(key, String(value));
    form.append('file', new Blob([new Uint8Array(data)], { type: mime }), 'fixture');
    expect((await fetch(p.uploadUrl, { method: 'POST', body: form })).ok).toBe(true);
    if (complete) await http(actor, 'post', 'uploads/' + p.fileId + '/complete').expect(200);
    return p.fileId as string;
  }
  test('enforces flags/teacher scope and exposes due dates, team names and section-specific assignments', async () => {
    const input = {
      scopeType: 'TEAM',
      scopeId: team,
      title: '基础练习',
      instructions: '录制练习片段',
      kind: 'VIDEO',
      dueAt: new Date(Date.now() + 3600000).toISOString(),
    };
    await http(users[0], 'post', 'homework', input).expect(403);
    await http(users[3], 'post', 'homework', input).expect(403);
    await db.client.featureFlag.update({ where: { key: 'learning' }, data: { enabled: false } });
    await http(users[2], 'post', 'homework', input).expect(403);
    await http(admin, 'get', 'homework').expect(200);
    await db.client.featureFlag.update({ where: { key: 'learning' }, data: { enabled: true } });
    homework = (await http(users[2], 'post', 'homework', input).expect(200)).body.data.id;
    await http(users[2], 'post', 'homework', {
      ...input,
      scopeType: 'SECTION',
      sectionCode: section,
    }).expect(200);
    const mine = (await http(users[0], 'get', 'me/homework?status=OPEN').expect(200)).body.data;
    expect(mine.items).toHaveLength(2);
    expect(mine.items[0]).toMatchObject({
      dueAt: input.dueAt,
      teamId: team,
      teamName: '出勤测试乐团',
      lesson: null,
    });
    expect((await http(users[1], 'get', 'me/homework').expect(200)).body.data.total).toBe(1);
    expect((await http(users[3], 'get', 'manage/homework').expect(200)).body.data.total).toBe(0);
    await http(users[3], 'get', 'homework/' + homework).expect(404);
    await http(users[2], 'patch', 'homework/' + homework, { version: 9, title: 'stale' }).expect(
      409,
    );
  });
  test('teacher team scope reads in bounded batches at 1, 10 and 50 appointments', async () => {
    const access = app.get(GraphAccess),
      teacher = users[2];
    const extra = Array.from({ length: 49 }, () => ulid());
    try {
      let operations = 0;
      const counter = db.client.$extends({
        query: {
          $allModels: {
            $allOperations({ args, query }) {
              operations++;
              return query(args);
            },
          },
        },
      });
      const times = [];
      let start = 0;
      for (const size of [1, 10, 50]) {
        const ids = extra.slice(start, size - 1);
        if (ids.length) {
          await db.client.team.createMany({
            data: ids.map((id) => ({
              id,
              slug: 'scope-' + id.toLowerCase(),
              name: { 'zh-CN': '批量任职' },
              country: 'CN',
              city: {},
              type: 'COMMUNITY' as const,
              socials: [],
              status: 'PUBLISHED' as const,
            })),
          });
          await db.client.scopeRole.createMany({
            data: ids.map((scopeId) => ({
              id: ulid(),
              userId: teacher,
              scopeId,
              scopeType: 'TEAM',
              role: 'TEAM_COACH',
              assignedBy: admin,
              status: 'ACTIVE',
            })),
          });
        }
        start = size - 1;
        operations = 0;
        const scope = await counter.$transaction((tx) =>
          access.teachingScope(tx as unknown as Prisma.TransactionClient, teacher),
        );
        expect(new Set(scope.teams)).toEqual(new Set([team, ...extra.slice(0, start)]));
        expect(operations).toBe(2);
        const response = await http(teacher, 'get', 'manage/homework').expect(200);
        expect(response.body.data.total).toBe(2);
        times.push({ size, operations });
      }
      expect(times.map((t) => t.operations)).toEqual([2, 2, 2]);
      await db.client.scopeRole.updateMany({
        where: { userId: teacher, scopeId: extra[0] },
        data: { endsAt: new Date(0) },
      });
      const revised = await db.client.$transaction((tx) => access.teachingScope(tx, teacher));
      expect(revised.teams).toHaveLength(49);
      expect(revised.teams).not.toContain(extra[0]);
    } finally {
      await db.client.scopeRole.deleteMany({ where: { userId: teacher, scopeId: { in: extra } } });
      await db.client.team.deleteMany({ where: { id: { in: extra } } });
    }
  });
  test('accepts owned private media once, transcodes with MOCK and denies peer/cross-team reads', async () => {
    const fileId = await recording(users[0], homework);
    await http(users[1], 'post', 'homework/' + homework + '/submissions', { fileId }).expect(422);
    const input = { fileId, note: '请点评第三拍' };
    const first = (
      await http(users[0], 'post', 'homework/' + homework + '/submissions', input).expect(200)
    ).body.data;
    submission = first.id;
    expect(first).toMatchObject({ mediaStatus: 'PENDING', version: 1 });
    expect(
      (await http(users[0], 'post', 'homework/' + homework + '/submissions', input).expect(200))
        .body.data.id,
    ).toBe(submission);
    expect(
      await db.client.homeworkSubmission.count({
        where: { homeworkId: homework, userId: users[0] },
      }),
    ).toBe(1);
    await http(users[0], 'post', 'homework/' + homework + '/submissions', {
      ...input,
      note: 'changed',
    }).expect(409);
    await http(users[1], 'get', 'homework-submissions/' + submission).expect(404);
    await http(users[3], 'get', 'homework-submissions/' + submission + '/media').expect(404);
    await http(users[0], 'get', 'files/' + fileId + '/url').expect(404);
    const vod = app.get(Providers).vod;
    const imports = jest.spyOn(vod, 'importMedia');
    const failedPoll = jest
      .spyOn(vod, 'importedMedia')
      .mockRejectedValueOnce(new Error('temporary poll failure'));
    await expect(app.get(HomeworkService).processMedia(submission)).rejects.toThrow(
      'temporary poll failure',
    );
    const stored = await db.client.homeworkSubmission.findUniqueOrThrow({
      where: { id: submission },
    });
    expect(stored.vodJobId).toBe(submission);
    expect(stored.vodSourceCipher).toBeTruthy();
    expect(stored.vodSourceCipher).not.toContain('http');
    failedPoll.mockRestore();
    await app.get(HomeworkService).processMedia(submission);
    expect(imports).toHaveBeenCalledTimes(1);
    imports.mockRestore();
    const media = (
      await http(users[2], 'get', 'homework-submissions/' + submission + '/media').expect(200)
    ).body.data;
    expect(media).toMatchObject({ status: 'READY', mock: true, mime: 'video/mp4' });
    expect(media.hlsUrl).toContain('/api/internal/mock-video/');
    const playback = new URL(media.hlsUrl);
    playbackPath = playback.pathname + playback.search;
    await request(app.getHttpServer())
      .get(playbackPath)
      .expect(200)
      .expect('Content-Type', /mpegurl/);
    expect((await fetch(media.url)).status).toBe(200);
    const mine = (await http(users[0], 'get', 'me/homework').expect(200)).body.data.items;
    expect(mine.find((h: { id: string }) => h.id === homework)).toMatchObject({
      submissionId: submission,
      submissionStatus: 'SUBMITTED',
    });
    const teacherList = (
      await http(users[2], 'get', 'manage/homework-submissions?homeworkId=' + homework).expect(200)
    ).body.data;
    expect(teacherList.items[0]).toMatchObject({
      userName: 'Check-in learner 0',
      homeworkTitle: '基础练习',
    });
    expect(
      (await http(users[3], 'get', 'manage/homework-submissions').expect(200)).body.data.total,
    ).toBe(0);
    await http(users[2], 'patch', 'homework/' + homework, { version: 1, kind: 'CHECKIN' }).expect(
      422,
    );
  });
  test('preserves teacher anchors/audio, grades with version checks, and applies changed visibility immediately', async () => {
    const path = 'homework-submissions/' + submission;
    await http(users[0], 'post', path + '/comments', { body: 'self' }).expect(404);
    await http(users[2], 'post', path + '/comments', {
      body: 'bad anchor',
      anchor: { startMs: 1000, endMs: 0 },
    }).expect(400);
    expect((await http(users[2], 'get', path).expect(200)).body.data.canReview).toBe(true);
    expect((await http(users[0], 'get', path).expect(200)).body.data.canReview).toBe(false);
    const input = {
      purpose: 'HOMEWORK_FEEDBACK',
      fileName: 'review.mp3',
      contentType: 'audio/mpeg',
      size: 10,
    };
    await http(users[2], 'post', 'uploads/policy', input).expect(400);
    await http(users[0], 'post', 'uploads/policy', { ...input, homeworkId: homework }).expect(403);
    const sectionAssignment = await db.client.homework.findFirstOrThrow({
      where: { scopeType: 'SECTION', scopeId: team, sectionCode: section },
    });
    const otherAudio = await recording(
      users[2],
      sectionAssignment.id,
      'audio/mpeg',
      true,
      'HOMEWORK_FEEDBACK',
    );
    await http(users[2], 'post', path + '/comments', {
      body: '不能跨作业引用语音',
      audioFileId: otherAudio,
    }).expect(422);
    const audioFileId = await recording(
      users[2],
      homework,
      'audio/mpeg',
      true,
      'HOMEWORK_FEEDBACK',
    );
    expect(
      (await db.client.file.findUniqueOrThrow({ where: { id: audioFileId } })).homeworkId,
    ).toBe(homework);
    const anchor = {
      startMs: 500,
      endMs: 1000,
      count: 3,
      set: 'A',
      shapes: [JSON.stringify({ kind: 'circle', x: 20, y: 30 })],
    };
    await http(users[2], 'post', path + '/comments', {
      body: '第三拍保持站姿',
      anchor,
      audioFileId,
    }).expect(200);
    const comments = (await http(users[0], 'get', path + '/comments').expect(200)).body.data.items;
    expect(comments[0]).toMatchObject({ body: '第三拍保持站姿', anchor, audioFileId });
    expect((await fetch(comments[0].audioUrl)).status).toBe(200);
    expect(JSON.stringify(comments)).not.toContain('scopeRoles');
    await http(users[2], 'post', path + '/grade', {
      grade: 85,
      feedback: '节奏稳定',
      version: 1,
    }).expect(200);
    await http(users[2], 'post', path + '/grade', {
      grade: 90,
      feedback: 'stale',
      version: 1,
    }).expect(409);
    expect((await http(users[0], 'get', path).expect(200)).body.data).toMatchObject({
      grade: 85,
      status: 'GRADED',
      version: 2,
    });
    expect(
      await db.client.notification.count({ where: { userId: users[0], key: 'homework_feedback' } }),
    ).toBe(2);
    await db.client.policySetting.create({
      data: {
        id: ulid(),
        key: 'homework.video',
        scopeType: 'TEAM',
        scopeId: team,
        updatedBy: admin,
        value: {
          kind: 'OBJECT',
          fields: [
            { key: 'enabled', value: 'true' },
            { key: 'retentionDays', value: '180' },
            { key: 'viewers', value: 'PRIVATE' },
          ],
        },
      },
    });
    await http(users[2], 'get', path + '/media').expect(404);
    expect(
      (await http(users[2], 'get', 'manage/homework-submissions').expect(200)).body.data.total,
    ).toBe(0);
    await http(users[0], 'get', path + '/media').expect(200);
    await http(admin, 'get', path + '/media').expect(200);
    await db.client.policySetting.deleteMany({ where: { key: 'homework.video', scopeId: team } });
  });
  test('accepts mobile recordings and allows one teacher-returned resubmission with history', async () => {
    const audio = (
      await http(users[2], 'post', 'homework', {
        ...exercise(),
        scopeType: 'TEAM',
        sectionCode: undefined,
      }).expect(200)
    ).body.data;
    for (const mime of ['audio/x-m4a', 'audio/aac']) await recording(users[1], audio.id, mime);
    const h = (
      await http(users[2], 'post', 'homework', {
        scopeType: 'TEAM',
        scopeId: team,
        title: '重录一次',
        instructions: '按反馈重录',
        kind: 'VIDEO',
        dueAt: new Date(Date.now() + 3600000).toISOString(),
      }).expect(200)
    ).body.data.id;
    const firstFile = await recording(users[1], h, 'video/quicktime');
    const first = (
      await http(users[1], 'post', 'homework/' + h + '/submissions', { fileId: firstFile }).expect(
        200,
      )
    ).body.data;
    await http(users[2], 'post', 'homework-submissions/' + first.id + '/comments', {
      body: '原片的第三拍',
      anchor: { startMs: 200 },
    }).expect(200);
    const path = 'homework-submissions/' + first.id;
    await http(users[3], 'post', path + '/return', { version: 1, reason: '越权' }).expect(404);
    await http(users[1], 'post', path + '/return', { version: 1, reason: '自己退回' }).expect(404);
    const returned = (
      await http(admin, 'post', path + '/return', { version: 1, reason: '请重录第三拍' }).expect(
        200,
      )
    ).body.data;
    expect(returned).toMatchObject({
      status: 'RETURNED',
      attempt: 1,
      returnReason: '请重录第三拍',
      version: 2,
    });
    await http(users[2], 'post', path + '/return', { version: 1, reason: '旧版本' }).expect(409);
    for (const note of [undefined, '只改留言，仍是同一段录像']) {
      const res = await http(users[1], 'post', 'homework/' + h + '/submissions', {
        fileId: firstFile,
        note,
      }).expect(409);
      expect(res.body.error.details).toMatchObject({ reason: 'SAME_AS_RETURNED' });
    }
    const newFile = await recording(users[1], h, 'video/quicktime');
    const second = (
      await http(users[1], 'post', 'homework/' + h + '/submissions', { fileId: newFile }).expect(
        200,
      )
    ).body.data;
    expect(second).toMatchObject({
      attempt: 2,
      previousSubmissionId: first.id,
      status: 'SUBMITTED',
    });
    expect(second.id).not.toBe(first.id);
    expect(
      (
        await http(users[1], 'post', 'homework/' + h + '/submissions', { fileId: newFile }).expect(
          200,
        )
      ).body.data.id,
    ).toBe(second.id);
    expect(
      (await http(users[1], 'get', 'homework/' + h + '?lang=en').expect(200)).body.data,
    ).toMatchObject({ submissionId: second.id, teamName: 'Attendance test team' });
    expect(
      (await http(users[1], 'get', path + '/comments').expect(200)).body.data.items[0].body,
    ).toBe('原片的第三拍');
    expect((await http(users[1], 'get', path).expect(200)).body.data.fileId).toBe(firstFile);
    await http(users[2], 'post', path + '/grade', {
      version: 2,
      grade: 90,
      feedback: '旧稿',
    }).expect(422);
    await http(users[2], 'post', 'homework-submissions/' + second.id + '/return', {
      version: 1,
      reason: '第三次',
    }).expect(422);
    await http(users[2], 'post', 'homework-submissions/' + second.id + '/grade', {
      version: 1,
      grade: 90,
      feedback: '已改进',
    }).expect(200);
    await http(users[1], 'post', 'homework/' + h + '/submissions', { fileId: firstFile }).expect(
      409,
    );
    await db.client.homework.update({
      where: { id: h },
      data: { dueAt: new Date(Date.now() - 1000) },
    });
    await http(users[1], 'post', 'homework/' + h + '/submissions', { fileId: newFile }).expect(422);
  });
  test('rejects expired assignments, sends a single reminder and deletes expired media/reviews', async () => {
    const expiredSubmission = await db.client.homeworkSubmission.findUniqueOrThrow({
      where: { id: submission },
    });
    const expiredComments = await db.client.comment.findMany({
      where: { targetType: 'HOMEWORK_SUBMISSION', targetId: submission },
    });
    const expiredFiles = [
      expiredSubmission.fileId,
      ...expiredComments.map((c) => c.audioFileId),
    ].filter((id): id is string => !!id);
    await runMaintenance();
    await runMaintenance();
    expect(
      await db.client.notification.count({ where: { userId: users[1], key: 'homework_deadline' } }),
    ).toBe(1);
    await db.client.homework.update({
      where: { id: homework },
      data: { dueAt: new Date(Date.now() - 1000) },
    });
    await http(users[1], 'post', 'homework/' + homework + '/submissions', {}).expect(422);
    await db.client.homeworkSubmission.update({
      where: { id: submission },
      data: { retainUntil: new Date(Date.now() - 1000) },
    });
    await http(users[0], 'get', 'homework-submissions/' + submission + '/media').expect(404);
    await request(app.getHttpServer()).get(playbackPath).expect(404);
    await http(users[2], 'post', 'homework-submissions/' + submission + '/comments', {
      body: 'late',
    }).expect(404);
    await app.get(HomeworkService).cleanup();
    expect(await db.client.homeworkSubmission.count({ where: { id: submission } })).toBe(0);
    expect(
      await db.client.comment.count({
        where: { targetType: 'HOMEWORK_SUBMISSION', targetId: submission },
      }),
    ).toBe(0);
    await app.get(Files).cleanup();
    expect(await db.client.file.count({ where: { id: { in: expiredFiles } } })).toBe(0);
    expect(
      await db.client.file.count({ where: { id: { in: files, notIn: expiredFiles } } }),
    ).toBeGreaterThan(0);
  });
  const practiceTarget = { set: 'A', fromCount: 3, toCount: 8, targetCount: 5, bpm: 96 };
  const originalTiming = { firstBeatMs: 2000, bpm: 96 };
  const beat = { mode: 'BEAT', firstBeatMs: 750, bpm: 120, currentMs: 2750 };
  const exercise = () => ({
    scopeType: 'SECTION',
    scopeId: team,
    sectionCode: section,
    title: '铜管第五拍',
    instructions: '从第三拍起，核对第五拍落点',
    practiceTarget,
    kind: 'AUDIO',
    dueAt: new Date(Date.now() + 3 * 86400000).toISOString(),
  });
  const submissionPath = (id: string) => 'homework-submissions/' + id;
  const expire = (id: string) =>
    db.client.homeworkSubmission.update({
      where: { id },
      data: { retainUntil: new Date(Date.now() - 1000) },
    });
  async function resubmit() {
    const h = (await http(users[2], 'post', 'homework', exercise()).expect(200)).body.data;
    expect(h.practiceTarget).toEqual(practiceTarget);
    const assignment = 'homework/' + h.id;
    const teacher = (await http(users[2], 'get', assignment).expect(200)).body.data;
    expect(teacher.missingStudents).toEqual([{ userId: users[0], userName: 'Check-in learner 0' }]);
    const student = (await http(users[0], 'get', assignment).expect(200)).body.data;
    expect(student).toMatchObject({
      mediaEnabled: true,
      retentionDays: expect.any(Number),
      viewers: expect.any(String),
    });
    expect(student).not.toHaveProperty('missingStudents');
    const first = (
      await http(users[0], 'post', assignment + '/submissions', {
        fileId: await recording(users[0], h.id, 'audio/aac'),
      }).expect(200)
    ).body.data;
    const path = submissionPath(first.id);
    const primary = (
      await http(users[2], 'post', path + '/comments', {
        body: '先把落点踩准',
        anchor: { set: 'A', count: 5, startMs: 4478, shapes: ['old-annotation'] },
      }).expect(200)
    ).body.data;
    const command = {
      version: 1,
      reason: '先练第五拍',
      primaryCommentId: primary.id,
      originalTiming,
    };
    await http(users[2], 'post', path + '/return', { ...command, primaryCommentId: ulid() }).expect(
      404,
    );
    await http(users[2], 'post', path + '/return', {
      ...command,
      originalTiming: { ...originalTiming, bpm: 120 },
    }).expect(400);
    const returned = (await http(users[2], 'post', path + '/return', command).expect(200)).body
      .data;
    expect(returned).toMatchObject({
      status: 'RETURNED',
      primaryCommentId: primary.id,
      originalTiming,
    });
    const notice = await db.client.notification.findFirstOrThrow({
      where: {
        userId: users[0],
        key: 'homework_feedback',
        title: '作业需要重交',
        link: '/learn/' + assignment + '?submissionId=' + first.id + '&commentId=' + primary.id,
      },
    });
    expect(notice.body).not.toContain(primary.body);
    const current = (
      await http(users[0], 'post', assignment + '/submissions', {
        fileId: await recording(users[0], h.id, 'audio/aac'),
      }).expect(200)
    ).body.data;
    expect(current).toMatchObject({ attempt: 2, previousSubmissionId: first.id });
    expect(current).not.toHaveProperty('primaryCommentId');
    return { h, assignment, first, primary, current, path: submissionPath(current.id) };
  }
  test('compares one linked retry, validates beat alignment and limits the actionable queue to current teachers', async () => {
    await http(users[2], 'post', 'homework', {
      ...exercise(),
      practiceTarget: { ...practiceTarget, targetCount: 9 },
    }).expect(400);
    const { h, assignment, first, primary, current, path } = await resubmit();
    await http(users[2], 'patch', assignment, {
      version: h.version,
      practiceTarget: { ...practiceTarget, bpm: 120 },
    }).expect(422);
    await http(users[2], 'get', submissionPath(first.id) + '/comparison').expect(422);
    for (const id of [users[0], users[1], users[3]]) {
      await http(id, 'get', path + '/comparison').expect(404);
      await http(id, 'post', path + '/recheck', {
        version: 1,
        feedback: 'x',
        outcome: 'IMPROVED',
      }).expect(404);
    }
    const pair = (await http(users[2], 'get', path + '/comparison').expect(200)).body.data;
    expect(pair).toMatchObject({
      current: { id: current.id, attempt: 2 },
      previous: { id: first.id, status: 'RETURNED' },
      previousExpired: false,
      originalTiming,
      returnReason: '先练第五拍',
      primaryComment: { id: primary.id, anchor: { set: 'A', count: 5, startMs: 4478 } },
    });
    expect(JSON.stringify(pair.current)).not.toContain('old-annotation');
    const input = {
      version: 1,
      feedback: '下一次分排看铜管',
      outcome: 'NEEDS_PRACTICE',
      alignment: beat,
      grade: 87,
    };
    await http(users[2], 'post', path + '/recheck', {
      ...input,
      alignment: { ...beat, currentMs: 4500 },
    }).expect(400);
    await http(users[2], 'post', path + '/recheck', { ...input, grade: 101 }).expect(400);
    const key = randomUUID();
    const final = (await http(users[2], 'post', path + '/recheck', input, key).expect(200)).body
      .data;
    expect(final).toMatchObject({
      status: 'GRADED',
      outcome: 'NEEDS_PRACTICE',
      followUp: 'SECTION',
      grade: 87,
      version: 2,
    });
    expect(
      (await http(users[2], 'post', path + '/recheck', input, key).expect(200)).body.data,
    ).toEqual(final);
    await http(users[2], 'post', path + '/recheck', input).expect(409);
    await http(users[2], 'post', path + '/grade', {
      version: 2,
      grade: 0,
      feedback: 'overwrite',
    }).expect(422);
    await http(users[2], 'post', path + '/return', { version: 2, reason: 'more' }).expect(422);
    expect(
      (await http(users[2], 'get', path + '/comparison').expect(200)).body.data.alignment,
    ).toEqual(beat);
    expect((await http(users[0], 'get', path).expect(200)).body.data.outcome).toBe(
      'NEEDS_PRACTICE',
    );
    const queue =
      'manage/homework-submissions?teamId=' +
      team +
      '&sectionCode=' +
      section +
      '&followUp=SECTION&homeworkId=' +
      h.id;
    expect((await http(users[2], 'get', queue).expect(200)).body.data).toMatchObject({
      total: 1,
      items: [{ id: current.id, scopeId: team, sectionCode: section }],
    });
    expect((await http(users[3], 'get', queue).expect(200)).body.data.total).toBe(0);
    const member = await db.client.teamMember.findFirstOrThrow({
      where: { teamId: team, userId: users[0] },
    });
    await db.client.teamMember.update({ where: { id: member.id }, data: { sectionCode: 'OTHER' } });
    try {
      await http(users[2], 'get', path + '/comparison').expect(404);
      await http(users[2], 'get', submissionPath(first.id) + '/media').expect(404);
      await http(users[2], 'post', path + '/resolve-follow-up', { version: 2 }).expect(404);
      expect((await http(users[2], 'get', queue).expect(200)).body.data.total).toBe(0);
    } finally {
      await db.client.teamMember.update({
        where: { id: member.id },
        data: { sectionCode: section },
      });
    }
    await http(users[2], 'post', path + '/resolve-follow-up', { version: 2, grade: 100 }).expect(
      400,
    );
    expect(
      (await http(users[2], 'post', path + '/resolve-follow-up', { version: 2 }).expect(200)).body
        .data,
    ).toMatchObject({ followUp: 'DONE', version: 3, outcome: 'NEEDS_PRACTICE', grade: 87 });
    expect((await http(users[2], 'get', queue).expect(200)).body.data.total).toBe(0);
    await http(users[0], 'post', assignment + '/submissions', { fileId: ulid() }).expect(409);
  });
  test('stores manual alignment and an improved result without creating a task or assigning a score', async () => {
    const { path } = await resubmit();
    const alignment = { mode: 'MANUAL', originalMs: 4400, currentMs: 3020 };
    const input = { version: 1, outcome: 'IMPROVED', feedback: '第五拍已改善', alignment };
    const result = (await http(users[2], 'post', path + '/recheck', input).expect(200)).body.data;
    expect(result).toMatchObject({ outcome: 'IMPROVED', feedback: input.feedback });
    expect(result).not.toHaveProperty('followUp');
    expect(result).not.toHaveProperty('grade');
    expect(
      (await http(users[2], 'get', path + '/comparison').expect(200)).body.data.alignment,
    ).toEqual(alignment);
    await http(users[2], 'post', path + '/resolve-follow-up', { version: 2 }).expect(422);
  });
  test('keeps only the retry requirement when the first recording expires and never resets the attempt limit', async () => {
    const { first, path, current, assignment } = await resubmit();
    await expire(first.id);
    await http(users[2], 'get', submissionPath(first.id) + '/media').expect(404);
    const read = async () =>
      (await http(users[2], 'get', path + '/comparison').expect(200)).body.data;
    expect(await read()).toMatchObject({ previousExpired: true, returnReason: '先练第五拍' });
    await app.get(HomeworkService).cleanup();
    const pair = await read();
    expect(pair).toMatchObject({ previousExpired: true, returnReason: '先练第五拍' });
    for (const key of ['primaryComment', 'previous', 'originalTiming'])
      expect(pair).not.toHaveProperty(key);
    expect(JSON.stringify(pair)).not.toContain('old-annotation');
    const input = { version: 1, outcome: 'UNDETERMINED', feedback: '下次当面核对' };
    await http(users[2], 'post', path + '/recheck', { ...input, alignment: beat }).expect(400);
    await http(users[2], 'post', path + '/recheck', { ...input, grade: 0 }).expect(400);
    const result = (await http(users[2], 'post', path + '/recheck', input).expect(200)).body.data;
    expect(result).toMatchObject({ outcome: 'UNDETERMINED', followUp: 'IN_PERSON' });
    expect(result).not.toHaveProperty('grade');
    const resolved = (
      await http(users[2], 'post', path + '/resolve-follow-up', { version: 2, grade: 92 }).expect(
        200,
      )
    ).body.data;
    expect(resolved).toMatchObject({ grade: 92, followUp: 'DONE', resolvedAt: expect.any(String) });
    await expire(current.id);
    await http(users[2], 'get', path + '/comparison').expect(404);
    await app.get(HomeworkService).cleanup();
    const student = (await http(users[0], 'get', assignment).expect(200)).body.data;
    expect(student).toMatchObject({ submissionExpired: true, submissionStatus: 'GRADED' });
    expect(student).not.toHaveProperty('submissionId');
    expect((await http(users[2], 'get', assignment).expect(200)).body.data.missingStudents).toEqual(
      [],
    );
    await http(users[0], 'post', assignment + '/submissions', { fileId: ulid() }).expect(409);
    await http(users[0], 'post', assignment.toLowerCase() + '/submissions', {
      fileId: ulid(),
    }).expect(409);
  });
  const protectedExercise = async () =>
    (
      await http(users[2], 'post', 'homework', {
        ...exercise(),
        requiresRecordingConsent: true,
      }).expect(200)
    ).body.data as { id: string; version: number };
  const consentFor = (h: { id: string; version: number }, guardianUserId = users[3]) => ({
    kind: 'HOMEWORK_RECORDING',
    targetId: h.id,
    targetVersion: h.version,
    guardianUserId,
  });
  const policyFor = (homeworkId: string) => ({
    purpose: 'HOMEWORK_MEDIA',
    contentType: 'audio/aac',
    size: 7,
    fileName: 'fixture.aac',
    homeworkId,
  });
  const activeParent = (guardianUserId = users[3]) => {
    const ids = { childUserId: users[0], guardianUserId };
    return db.client.guardianBinding.upsert({
      where: { childUserId_guardianUserId: ids },
      create: { id: ulid(), ...ids, status: 'APPROVED', relationship: '母亲', boundAt: new Date() },
      update: { status: 'APPROVED', boundAt: new Date() },
    });
  };
  const recordingRequest = async (h: { id: string; version: number }) =>
    (await http(users[0], 'post', 'me/guardian-requests', consentFor(h)).expect(200)).body.data;
  const decision = (id: string, approve: boolean, actor = users[3]) =>
    http(actor, 'post', 'guardian-requests/' + id + (approve ? '/approve' : '/reject'), {
      reason: approve ? '我已确认' : '家长私密理由',
    });
  const studentDetail = async (id: string) =>
    (await http(users[0], 'get', 'homework/' + id).expect(200)).body.data;
  const teacherDetail = async (id: string) =>
    (await http(users[2], 'get', 'homework/' + id).expect(200)).body.data;

  async function withRecordingDisabled(run: () => Promise<void>) {
    await db.client.policySetting.create({
      data: {
        id: ulid(),
        key: 'homework.video',
        scopeType: 'TEAM',
        scopeId: team,
        updatedBy: admin,
        value: {
          kind: 'OBJECT',
          fields: [
            { key: 'enabled', value: 'false' },
            { key: 'retentionDays', value: '30' },
            { key: 'viewers', value: 'PRIVATE' },
          ],
        },
      },
    });
    try {
      await run();
    } finally {
      await db.client.policySetting.deleteMany({ where: { key: 'homework.video', scopeId: team } });
    }
  }

  test('disabled recordings still allow in-scope check-ins, teacher queues, feedback and grades', async () => {
    const audio = (await http(users[2], 'post', 'homework', exercise()).expect(200)).body.data;
    const fileId = await recording(users[0], audio.id, 'audio/aac');
    const media = (
      await http(users[0], 'post', 'homework/' + audio.id + '/submissions', {
        fileId,
      }).expect(200)
    ).body.data;
    await withRecordingDisabled(async () => {
      const h = (
        await http(users[2], 'post', 'homework', {
          ...exercise(),
          kind: 'CHECKIN',
        }).expect(200)
      ).body.data;
      expect((await teacherDetail(h.id)).missingStudents).toEqual([
        { userId: users[0], userName: 'Check-in learner 0' },
      ]);
      const check = (
        await http(users[0], 'post', 'check-ins', {
          teamId: team,
          sectionCode: section,
          method: 'MANUAL',
          completion: 100,
        }).expect(200)
      ).body.data;
      const path = 'homework/' + h.id + '/submissions';
      const input = { checkInId: check.id };
      await http(users[1], 'post', path, input).expect(403);
      await http(users[0], 'post', 'uploads/policy', policyFor(h.id)).expect(400);
      await http(users[0], 'post', path, { ...input, fileId }).expect(400);
      const first = (await http(users[0], 'post', path, input).expect(200)).body.data;
      expect(first).toMatchObject({ attempt: 1, mediaStatus: 'NONE', ...input });
      expect((await http(users[0], 'post', path, input).expect(200)).body.data.id).toBe(first.id);
      await http(users[0], 'post', path, { ...input, note: '重复' }).expect(409);
      expect((await teacherDetail(h.id)).missingStudents).toEqual([]);
      const queue =
        'manage/homework-submissions?teamId=' + team + '&sectionCode=' + section + '&pageSize=1';
      expect((await http(users[2], 'get', queue).expect(200)).body.data).toMatchObject({
        total: 1,
        items: [{ id: first.id }],
      });
      await http(users[2], 'get', submissionPath(media.id)).expect(404);
      await http(users[3], 'get', submissionPath(first.id)).expect(404);
      await http(users[2], 'get', submissionPath(first.id)).expect(200);
      await http(users[2], 'post', submissionPath(first.id) + '/comments', {
        body: '已核对',
      }).expect(200);
      await http(users[2], 'post', submissionPath(first.id) + '/grade', {
        version: first.version,
        grade: 90,
        feedback: '完成',
      }).expect(200);
      expect(
        (await http(users[0], 'get', submissionPath(first.id)).expect(200)).body.data,
      ).toMatchObject({ status: 'GRADED', grade: 90 });
    });
  });

  test('a student without a guardian can choose a non-recorded demonstration even if the media policy is off', async () => {
    await http(users[2], 'post', 'homework', {
      ...exercise(),
      kind: 'CHECKIN',
      requiresRecordingConsent: true,
    }).expect(400);
    const h = await protectedExercise();
    const path = 'homework/' + h.id;
    const action = path + '/request-offline';
    const input = { version: h.version };
    await withRecordingDisabled(async () => {
      await http(users[1], 'post', action, input).expect(404);
      await http(users[0], 'post', action, { version: 99 }).expect(409);
      await http(users[0], 'post', 'uploads/policy', policyFor(h.id)).expect(403);
      await http(users[0], 'post', path + '/submissions', { fileId: ulid() }).expect(403);
      await http(users[0], 'post', action, input).expect(200);
      expect(await studentDetail(h.id)).toMatchObject({
        mediaEnabled: false,
        recordingConsent: 'OFFLINE',
      });
      const teacher = await teacherDetail(h.id);
      expect(teacher).not.toHaveProperty('missingStudents');
      expect(teacher.offlineStudents).toEqual([
        { userId: users[0], userName: 'Check-in learner 0' },
      ]);
      await http(users[2], 'post', 'manage/' + path + '/confirm-offline', {
        ...input,
        userId: users[0],
      }).expect(200);
      expect((await studentDetail(h.id)).recordingConsent).toBe('OFFLINE_DONE');
      expect(await db.client.homeworkSubmission.count({ where: { homeworkId: h.id } })).toBe(0);
      expect(await db.client.homeworkExpiredAttempt.count({ where: { homeworkId: h.id } })).toBe(0);
    });
    await http(users[0], 'post', path + '/submissions', { fileId: ulid() }).expect(403);
  });

  test('one family rejection routes to offline demonstration, without disclosing the family reason or recording a submission', async () => {
    await activeParent();
    await activeParent(users[1]);
    const h = await protectedExercise();
    const path = 'homework/' + h.id;
    expect(await studentDetail(h.id)).toMatchObject({
      requiresRecordingConsent: true,
      recordingConsent: 'REQUIRED',
    });
    await http(users[3], 'get', path).expect(404);
    await http(users[0], 'post', 'uploads/policy', policyFor(h.id)).expect(403);
    await http(users[0], 'post', path + '/submissions', { fileId: ulid() }).expect(403);
    const pending = await recordingRequest(h);
    expect(pending).toMatchObject({
      ...consentFor(h),
      status: 'PENDING',
      responderUserId: users[3],
    });
    expect(pending.summary).toMatch(/录音.*老师.*保留\d+天.*线下示范/);
    expect((await recordingRequest(h)).id).toBe(pending.id);
    await http(users[0], 'post', 'me/guardian-requests', consentFor(h, users[1])).expect(422);
    expect((await studentDetail(h.id)).recordingConsent).toBe('PENDING');
    await http(users[0], 'post', path + '/request-offline', { version: h.version }).expect(422);
    await http(users[0], 'post', 'uploads/policy', policyFor(h.id)).expect(403);
    await decision(pending.id, true, users[0]).expect(404);
    await decision(pending.id, true, users[1]).expect(404);
    await decision(pending.id, false).expect(200);
    await http(users[0], 'post', path + '/submissions', { fileId: ulid() }).expect(403);
    await http(users[0], 'post', 'me/guardian-requests', consentFor(h, users[1])).expect(422);
    await http(users[2], 'patch', path, {
      version: h.version,
      requiresRecordingConsent: false,
    }).expect(422);
    const student = await studentDetail(h.id);
    expect(student.recordingConsent).toBe('OFFLINE');
    expect(student).not.toHaveProperty('offlineStudents');
    const teacher = await teacherDetail(h.id);
    expect(teacher.missingStudents).toEqual([]);
    expect(teacher.offlineStudents).toEqual([{ userId: users[0], userName: 'Check-in learner 0' }]);
    expect(JSON.stringify(teacher)).not.toContain('家长私密理由');
    const confirm = 'manage/' + path + '/confirm-offline';
    const input = { version: h.version, userId: users[0] };
    await http(users[0], 'post', confirm, input).expect(403);
    await http(users[3], 'post', confirm, input).expect(403);
    await http(users[2], 'post', confirm, { ...input, userId: users[1] }).expect(404);
    const membership = await db.client.teamMember.findFirstOrThrow({
      where: { teamId: team, userId: users[0] },
    });
    await db.client.teamMember.update({
      where: { id: membership.id },
      data: { sectionCode: 'OTHER' },
    });
    try {
      await http(users[2], 'post', confirm, input).expect(404);
      expect((await teacherDetail(h.id)).offlineStudents).toEqual([]);
    } finally {
      await db.client.teamMember.update({
        where: { id: membership.id },
        data: { sectionCode: section },
      });
    }
    const key = randomUUID();
    await http(users[2], 'post', confirm, input, key).expect(200);
    await http(users[2], 'post', confirm, input, key).expect(200);
    await http(users[2], 'post', confirm, input).expect(422);
    expect((await studentDetail(h.id)).recordingConsent).toBe('OFFLINE_DONE');
    expect((await teacherDetail(h.id)).offlineStudents[0].confirmedAt).toEqual(expect.any(String));
    expect(await db.client.homeworkSubmission.count({ where: { homeworkId: h.id } })).toBe(0);
    expect(
      await db.client.notification.count({
        where: { userId: users[0], key: 'homework_offline', link: '/learn/' + path },
      }),
    ).toBe(1);
  });

  test('media cannot cross assignments, change purpose, or reuse an unbound legacy upload', async () => {
    const create = async () =>
      (await http(users[2], 'post', 'homework', exercise()).expect(200)).body.data.id;
    const h = await create();
    const other = await create();
    const submit = (id: string, fileId: string) =>
      http(users[0], 'post', 'homework/' + id + '/submissions', { fileId });
    await http(users[0], 'post', 'uploads/policy', {
      ...policyFor(h),
      contentType: 'video/mp4',
    }).expect(400);
    const fileId = await recording(users[0], h, 'audio/aac');
    await submit(other, fileId).expect(422);
    const feedback = await recording(users[2], h, 'audio/mpeg', true, 'HOMEWORK_FEEDBACK');
    await submit(h, feedback).expect(422);
    const pendingId = await recording(users[0], h, 'audio/aac', false);
    await db.client.file.updateMany({
      where: { id: { in: [fileId, pendingId] } },
      data: { homeworkId: null },
    });
    await http(users[0], 'post', 'uploads/' + pendingId + '/complete').expect(422);
    await submit(h, fileId).expect(422);
    for (const id of [fileId, pendingId]) {
      await http(users[0], 'get', 'files/' + id + '/url').expect(404);
      expect(await db.client.file.findUniqueOrThrow({ where: { id } })).toMatchObject({
        bucket: 'PRIVATE',
        status: id === fileId ? 'READY' : 'PENDING',
      });
    }
    expect(
      await db.client.homeworkSubmission.count({ where: { homeworkId: { in: [h, other] } } }),
    ).toBe(0);
  });

  test('recording permission is specific to the live task version, household, membership and request lifetime', async () => {
    const family = await activeParent();
    const h = await protectedExercise();
    const path = 'homework/' + h.id;
    const other = await protectedExercise();
    const pending = await recordingRequest(h);
    const member = await db.client.teamMember.findFirstOrThrow({
      where: { teamId: team, userId: users[0] },
    });
    await db.client.teamMember.update({ where: { id: member.id }, data: { sectionCode: 'OTHER' } });
    try {
      await decision(pending.id, true).expect(404);
    } finally {
      await db.client.teamMember.update({
        where: { id: member.id },
        data: { sectionCode: section },
      });
    }
    await decision(pending.id, true).expect(200);
    expect((await studentDetail(h.id)).recordingConsent).toBe('APPROVED');
    expect((await studentDetail(other.id)).recordingConsent).toBe('REQUIRED');
    await http(users[0], 'post', 'uploads/policy', policyFor(other.id)).expect(403);
    const v2 = (
      await http(users[2], 'patch', path, { version: h.version, title: '改为第六拍' }).expect(200)
    ).body.data;
    await http(users[0], 'post', 'me/guardian-requests', consentFor(h)).expect(409);
    await http(users[0], 'post', path + '/submissions', { fileId: ulid() }).expect(403);
    const expiring = await recordingRequest(v2);
    await decision(expiring.id, true).expect(200);
    await db.client.guardianRequest.update({
      where: { id: expiring.id },
      data: { expiresAt: new Date(0) },
    });
    expect((await studentDetail(h.id)).recordingConsent).toBe('REQUIRED');
    await http(users[0], 'post', 'uploads/policy', policyFor(h.id)).expect(403);
    const approved = await recordingRequest(v2);
    await decision(approved.id, true).expect(200);
    await db.client.featureFlag.update({ where: { key: 'schools' }, data: { enabled: false } });
    try {
      await http(users[0], 'post', path + '/submissions', { fileId: ulid() }).expect(403);
    } finally {
      await db.client.featureFlag.update({ where: { key: 'schools' }, data: { enabled: true } });
    }
    const fileId = await recording(users[0], h.id, 'audio/aac');
    const pendingId = await recording(users[0], h.id, 'audio/aac', false);
    await http(users[3], 'delete', 'me/guardian-bindings/' + family.id, {
      reason: '解除关系',
    }).expect(200);
    await http(users[0], 'post', 'uploads/' + pendingId + '/complete').expect(403);
    const staged = await db.client.file.findUniqueOrThrow({ where: { id: pendingId } });
    expect(staged).toMatchObject({ bucket: 'PRIVATE', status: 'PENDING', homeworkId: h.id });
    expect(await app.get(Providers).storage.headObject('PRIVATE', staged.objectKey)).toBeNull();
    await http(users[0], 'post', path + '/submissions', { fileId }).expect(403);
    expect(await db.client.homeworkSubmission.count({ where: { homeworkId: h.id } })).toBe(0);
    await activeParent();
    await http(users[0], 'post', path + '/submissions', { fileId }).expect(403);
    await decision((await recordingRequest(v2)).id, true).expect(200);
    const first = (await http(users[0], 'post', path + '/submissions', { fileId }).expect(200)).body
      .data;
    await http(users[0], 'post', 'uploads/policy', policyFor(h.id)).expect(422);
    await http(users[2], 'post', submissionPath(first.id) + '/return', {
      version: first.version,
      reason: '再练一次',
    }).expect(200);
    const retry = await recording(users[0], h.id, 'audio/aac');
    expect(
      (await http(users[0], 'post', path + '/submissions', { fileId: retry }).expect(200)).body.data
        .attempt,
    ).toBe(2);
    await http(users[0], 'post', 'uploads/policy', policyFor(h.id)).expect(422);
    await http(users[0], 'post', path + '/request-offline', { version: v2.version }).expect(422);
  });

  test('explicit family withdrawal stops linked historical reads without deletion or restoring them on rebinding', async () => {
    const family = await activeParent();
    const h = await protectedExercise();
    const consent = await recordingRequest(h);
    await decision(consent.id, true).expect(200);
    const fileId = await recording(users[0], h.id, 'audio/aac');
    const first = (
      await http(users[0], 'post', 'homework/' + h.id + '/submissions', { fileId }).expect(200)
    ).body.data;
    const path = submissionPath(first.id);
    const comment = (
      await http(users[2], 'post', path + '/comments', {
        body: 'withdrawal-private-feedback',
      }).expect(200)
    ).body.data;
    expect(
      await db.client.homeworkSubmission.findUniqueOrThrow({ where: { id: first.id } }),
    ).toMatchObject({ recordingConsentId: consent.id, recordingRevokedAt: null });
    // Ordinary consent expiration and assignment version changes must not withdraw an existing collection.
    await db.client.guardianRequest.update({
      where: { id: consent.id },
      data: { expiresAt: new Date(0) },
    });
    for (const actor of [users[0], users[2]]) await http(actor, 'get', path + '/media').expect(200);
    await http(users[2], 'patch', 'homework/' + h.id, {
      version: h.version,
      title: '标题修订不撤回历史',
    }).expect(200);
    for (const actor of [users[0], users[2]]) await http(actor, 'get', path).expect(200);
    for (const actor of [users[0], users[2]]) {
      const accessible = await http(
        actor,
        'get',
        'comments?targetType=HOMEWORK_SUBMISSION&targetId=' + first.id,
      ).expect(200);
      expect(accessible.body.data.items).toEqual(
        expect.arrayContaining([expect.objectContaining({ id: comment.id })]),
      );
    }

    await http(users[3], 'delete', 'me/guardian-bindings/' + family.id, {
      reason: '明确解除该监护绑定',
    }).expect(200);
    for (const actor of [users[0], users[2]]) {
      for (const suffix of ['', '/media', '/comments'])
        await http(actor, 'get', path + suffix).expect(404);
      await http(actor, 'get', 'files/' + fileId + '/url').expect(404);
      const denied = await http(
        actor,
        'get',
        'comments?targetType=HOMEWORK_SUBMISSION&targetId=' + first.id,
      ).expect(404);
      expect(denied.body.error.code).toBe('NOT_FOUND');
    }
    const queue = (
      await http(users[2], 'get', 'manage/homework-submissions?homeworkId=' + h.id).expect(200)
    ).body.data;
    expect(queue.total).toBe(0);
    expect(await db.client.file.findUniqueOrThrow({ where: { id: fileId } })).toMatchObject({
      status: 'READY',
    });
    expect(await db.client.comment.findUniqueOrThrow({ where: { id: comment.id } })).toMatchObject({
      body: 'withdrawal-private-feedback',
    });
    expect(
      await db.client.homeworkSubmission.findUniqueOrThrow({ where: { id: first.id } }),
    ).toMatchObject({ attempt: 1, recordingRevokedAt: expect.any(Date) });
    expect(await studentDetail(h.id)).toMatchObject({
      submissionId: first.id,
      submissionStatus: 'SUBMITTED',
    });
    await activeParent();
    for (const actor of [users[0], users[2]]) await http(actor, 'get', path + '/media').expect(404);
  });

  test('a separately authorized retry can be reviewed without revealing a withdrawn original', async () => {
    const family = await activeParent();
    const h = await protectedExercise();
    await decision((await recordingRequest(h)).id, true).expect(200);
    const fileId = await recording(users[0], h.id, 'audio/aac');
    const first = (
      await http(users[0], 'post', 'homework/' + h.id + '/submissions', { fileId }).expect(200)
    ).body.data;
    await http(users[2], 'post', submissionPath(first.id) + '/return', {
      version: first.version,
      reason: 'withdrawn-original-requirement',
    }).expect(200);
    await http(users[3], 'delete', 'me/guardian-bindings/' + family.id, {
      reason: '停止旧授权',
    }).expect(200);
    await activeParent();
    const fresh = await recordingRequest(h);
    await decision(fresh.id, true).expect(200);
    const retryFile = await recording(users[0], h.id, 'audio/aac');
    const retry = (
      await http(users[0], 'post', 'homework/' + h.id + '/submissions', {
        fileId: retryFile,
      }).expect(200)
    ).body.data;
    const pair = (await http(users[2], 'get', submissionPath(retry.id) + '/comparison').expect(200))
      .body.data;
    expect(pair).toMatchObject({ previousExpired: true, current: { id: retry.id } });
    for (const key of ['previous', 'primaryComment', 'originalTiming', 'returnReason'])
      expect(pair).not.toHaveProperty(key);
    expect(JSON.stringify(pair)).not.toContain('withdrawn-original-requirement');
    await http(users[2], 'post', submissionPath(retry.id) + '/recheck', {
      version: retry.version,
      outcome: 'UNDETERMINED',
      feedback: '只核对本次，之后当面确认',
    }).expect(200);
    for (const actor of [users[0], users[2]])
      await http(actor, 'get', submissionPath(first.id) + '/media').expect(404);
  });

  test.each([true, false])(
    'withdrawal tracing survives ordinary cleanup (withdraw before cleanup: %s)',
    async (withdrawFirst) => {
      const family = await activeParent();
      await activeParent(users[1]);
      const h = await protectedExercise();
      const originalConsent = await recordingRequest(h);
      await decision(originalConsent.id, true).expect(200);
      const fileId = await recording(users[0], h.id, 'audio/aac');
      const first = (
        await http(users[0], 'post', 'homework/' + h.id + '/submissions', { fileId }).expect(200)
      ).body.data;
      await http(users[2], 'post', submissionPath(first.id) + '/return', {
        version: first.version,
        reason: 'traced-private-original',
      }).expect(200);
      const changed = (
        await http(users[2], 'patch', 'homework/' + h.id, {
          version: h.version,
          title: '重交要求版本',
        }).expect(200)
      ).body.data;
      const otherConsent = (
        await http(users[0], 'post', 'me/guardian-requests', consentFor(changed, users[1])).expect(
          200,
        )
      ).body.data;
      await decision(otherConsent.id, true, users[1]).expect(200);
      const retryFile = await recording(users[0], h.id, 'audio/aac');
      const retry = (
        await http(users[0], 'post', 'homework/' + h.id + '/submissions', {
          fileId: retryFile,
        }).expect(200)
      ).body.data;
      const compare = async () =>
        (await http(users[2], 'get', submissionPath(retry.id) + '/comparison').expect(200)).body
          .data;
      expect(await compare()).toHaveProperty('returnReason', 'traced-private-original');
      const withdraw = () =>
        http(users[3], 'delete', 'me/guardian-bindings/' + family.id, {
          reason: '撤回首交对应绑定',
        }).expect(200);
      if (withdrawFirst) await withdraw();
      await expire(first.id);
      await app.get(HomeworkService).cleanup();
      const expired = await db.client.homeworkExpiredAttempt.findFirstOrThrow({
        where: { submissionId: first.id },
      });
      expect(expired.recordingConsentId).toBe(originalConsent.id);
      expect(Boolean(expired.recordingRevokedAt)).toBe(withdrawFirst);
      if (!withdrawFirst) {
        expect(await compare()).toHaveProperty('returnReason', 'traced-private-original');
        await withdraw();
      }
      const safe = await compare();
      expect(safe).toMatchObject({ previousExpired: true, current: { id: retry.id } });
      for (const key of ['previous', 'primaryComment', 'originalTiming', 'returnReason'])
        expect(safe).not.toHaveProperty(key);
      expect(JSON.stringify(safe)).not.toContain('traced-private-original');
      await http(users[2], 'post', submissionPath(retry.id) + '/recheck', {
        version: retry.version,
        outcome: 'UNDETERMINED',
        feedback: '仅核对新授权内容',
      }).expect(200);
      await activeParent();
      expect(await compare()).not.toHaveProperty('returnReason');
    },
  );

  test('never starts a new video import for an orphaned private recording', async () => {
    const id = ulid();
    const h = (
      await http(users[2], 'post', 'homework', {
        ...exercise(),
        kind: 'VIDEO',
      }).expect(200)
    ).body.data;
    const fileId = await recording(users[0], h.id);
    await db.client.homework.delete({ where: { id: h.id } });
    const imports = jest.spyOn(app.get(Providers).vod, 'importMedia');
    try {
      await db.client.homeworkSubmission.create({
        data: {
          id,
          homeworkId: h.id,
          userId: users[0],
          fileId,
          retainUntil: new Date(Date.now() + 60000),
          mediaStatus: 'PENDING',
          vodProvider: 'MOCK',
        },
      });
      await app.get(HomeworkService).processMedia(id);
      expect(imports).not.toHaveBeenCalled();
      expect(await db.client.homeworkSubmission.findUniqueOrThrow({ where: { id } })).toMatchObject(
        {
          mediaStatus: 'FAILED',
          vodSourceCipher: null,
        },
      );
    } finally {
      imports.mockRestore();
      await db.client.homeworkSubmission.deleteMany({ where: { id } });
    }
  });
  test('scheduled cleanup purges expired orphan rows and continues without inventing an attempt', async () => {
    const homeworkId = ulid();
    const expired = new Date(Date.now() - 60000);
    await db.client.homeworkSubmission.createMany({
      data: [1, 2].map(() => ({ id: ulid(), homeworkId, userId: ulid(), retainUntil: expired })),
    });
    try {
      await runMaintenance();
      expect(await db.client.homeworkSubmission.count({ where: { homeworkId } })).toBe(0);
      expect(await db.client.homeworkExpiredAttempt.count({ where: { homeworkId } })).toBe(0);
    } finally {
      await db.client.homeworkSubmission.deleteMany({ where: { homeworkId } });
    }
  });
  test('keeps uncertain imports reconcilable after expiry and never blindly submits them again', async () => {
    const h = (
      await http(users[2], 'post', 'homework', {
        scopeType: 'TEAM',
        scopeId: team,
        title: '导入回执边界',
        instructions: '测试录像',
        kind: 'VIDEO',
        dueAt: new Date(Date.now() + 3600000).toISOString(),
      }).expect(200)
    ).body.data.id;
    const fileId = await recording(users[1], h);
    const id = (
      await http(users[1], 'post', 'homework/' + h + '/submissions', { fileId }).expect(200)
    ).body.data.id;
    const vod = app.get(Providers).vod,
      imports = jest
        .spyOn(vod, 'importMedia')
        .mockRejectedValueOnce(new Error('write response lost'));
    try {
      await app.get(HomeworkService).processMedia(id);
      expect(
        (await db.client.homeworkSubmission.findUniqueOrThrow({ where: { id } })).mediaStatus,
      ).toBe('UNKNOWN');
      await app.get(HomeworkService).processMedia(id);
      expect(imports).toHaveBeenCalledTimes(1);
      await db.client.homeworkSubmission.update({
        where: { id },
        data: { retainUntil: new Date(Date.now() - 1000) },
      });
      const uncertain = await db.client.homeworkSubmission.findUniqueOrThrow({ where: { id } });
      await db.client.homeworkSubmission.createMany({
        data: Array.from({ length: 99 }, () => ({
          id: ulid(),
          homeworkId: h,
          userId: ulid(),
          retainUntil: uncertain.retainUntil,
          mediaStatus: 'UNKNOWN',
          vodProvider: 'MOCK',
          vodSourceCipher: uncertain.vodSourceCipher,
        })),
      });
      const later = ulid();
      await db.client.homeworkSubmission.create({
        data: { id: later, homeworkId: h, userId: ulid(), retainUntil: uncertain.retainUntil },
      });
      await app.get(HomeworkService).cleanup();
      expect(await db.client.homeworkSubmission.count({ where: { id: later } })).toBe(0);
      expect(
        (await db.client.homeworkSubmission.findUniqueOrThrow({ where: { id } })).vodSourceCipher,
      ).toBeTruthy();
      const reconcile = jest
        .spyOn(vod, 'importedMedia')
        .mockResolvedValueOnce({ status: 'READY', jobId: id, videoId: id });
      const deleted = jest.spyOn(vod, 'deleteVideo');
      try {
        await app.get(HomeworkService).cleanup();
        expect(deleted).toHaveBeenCalledWith(id);
      } finally {
        reconcile.mockRestore();
        deleted.mockRestore();
      }
      expect(await db.client.homeworkSubmission.count({ where: { id } })).toBe(0);
    } finally {
      imports.mockRestore();
    }
  });

  test('reuses attendance from lesson A but requires a fresh pass of the published quiz in B after a change or return', async () => {
    const [student, teacher] = [users[1], users[2]];
    const courseId = ulid(),
      a = ulid(),
      b = ulid();
    const consentIds: string[] = [];
    try {
      for (const docKey of ['USER_AGREEMENT', 'PRIVACY_POLICY'] as const) {
        const page = await db.client.page.findUnique({ where: { key: docKey } });
        const id = ulid();
        consentIds.push(id);
        await db.client.consent.create({
          data: {
            id,
            userId: student,
            docKey,
            version: page?.currentVersion ?? 1,
            locale: 'zh-CN',
            acceptedAt: new Date(),
            ip: '127.0.0.1',
            ua: 'homework-e2e',
          },
        });
      }
      await db.client.course.create({
        data: {
          id: courseId,
          slug: 'hw-' + courseId.toLowerCase(),
          track: section,
          level: 'BEGINNER',
          title: { 'zh-CN': '打卡测试' },
          status: 'PUBLISHED',
          publishedAt: new Date(),
          learnAccess: 'FREE',
        },
      });
      await db.client.lesson.createMany({
        data: [a, b].map((id) => ({
          id,
          courseId,
          title: { 'zh-CN': id === a ? 'A' : 'B' },
          video: { provider: 'MOCK', status: 'READY', videoId: ulid(), durationSec: 95 },
        })),
      });
      const cue = {
        atMs: 2000,
        kind: 'QUIZ',
        payload: [
          { key: 'question', value: '第一拍迈哪只脚？' },
          { key: 'options', value: '["左","右"]' },
          { key: 'correctIndex', value: '0' },
        ],
      };
      const draft = (
        await http(admin, 'post', 'timelines', {
          lessonId: b,
          format: 'XM_TIMELINE_V1',
          cues: [cue],
        }).expect(200)
      ).body.data;
      const timeline = 'timelines/' + draft.id;
      const publish = async (version: number) =>
        (await http(admin, 'post', timeline + '/publish', { version }).expect(200)).body.data;
      const original = await publish(draft.version);
      const options =
        'manage/homework/lesson-options?scopeType=TEAM&scopeId=' +
        team +
        '&lessonId=' +
        b +
        '&kind=CHECKIN';
      const source = (await http(teacher, 'get', options).expect(200)).body.data;
      expect(source).toMatchObject({
        state: 'OK',
        segments: [],
        lessonRevision: expect.stringMatching(/^[0-9a-f]{64}$/),
      });
      const pending = {
        scopeType: 'TEAM',
        scopeId: team,
        lessonId: b,
        kind: 'CHECKIN',
        title: '待核对的课时',
        instructions: '复习后打卡',
        dueAt: new Date(Date.now() + 86400000).toISOString(),
      };
      await db.client.lesson.update({ where: { id: b }, data: { version: { increment: 1 } } });
      const stale = await http(teacher, 'post', 'homework', {
        ...pending,
        lessonRevision: source.lessonRevision,
      }).expect(409);
      expect(stale.body.error.details).toMatchObject({ reason: 'LESSON_CHANGED' });
      expect(
        await db.client.homework.count({ where: { scopeId: team, title: pending.title } }),
      ).toBe(0);
      const refreshed = (await http(teacher, 'get', options).expect(200)).body.data;
      expect(refreshed.lessonRevision).not.toBe(source.lessonRevision);
      const sectionOptions = (code: string) =>
        options.replace('scopeType=TEAM', 'scopeType=SECTION&sectionCode=' + code);
      await http(users[3], 'get', sectionOptions(section)).expect(403);
      expect(
        (await http(teacher, 'get', sectionOptions(section)).expect(200)).body.data.state,
      ).toBe('OK');
      expect(
        (await http(teacher, 'get', sectionOptions('EMPTY_' + run)).expect(200)).body.data,
      ).toEqual({ state: 'EMPTY_SCOPE', segments: [] });
      const task = (
        await http(teacher, 'post', 'homework', {
          scopeType: 'TEAM',
          scopeId: team,
          lessonId: b.toLowerCase(),
          kind: 'CHECKIN',
          title: '课时 B',
          instructions: '完成练习并回答随堂题',
          dueAt: new Date(Date.now() + 86400000).toISOString(),
        }).expect(200)
      ).body.data;
      expect(task.lessonId).toBe(b);
      await db.client.homework.update({
        where: { id: task.id },
        data: { lessonId: b.toLowerCase() },
      });
      const play = async (id: string) =>
        (await http(student, 'post', 'lessons/' + id + '/play', {}).expect(200)).body.data
          .playToken;
      await http(student, 'post', 'lessons/' + a + '/progress', {
        playToken: await play(a),
        positionSec: 95,
      }).expect(200);
      const attendance = await db.client.checkIn.findFirstOrThrow({
        where: { userId: student, teamId: team, lessonId: a, proof: 'LESSON_PROGRESS' },
      });
      const path = 'homework/' + task.id;
      const detail = async () => (await http(student, 'get', path).expect(200)).body.data;
      const submit = () =>
        http(student, 'post', path + '/submissions', { checkInId: attendance.id });
      const expectBlocked = async () => {
        expect(await detail()).not.toHaveProperty('eligibleCheckIn');
        expect((await submit().expect(422)).body.error.details).toMatchObject({
          reason: 'LESSON_COMPLETION_REQUIRED',
        });
      };
      await expectBlocked();
      const playToken = await play(b);
      const finish = async (timelineVersion: number, answer: number) =>
        (
          await http(student, 'post', 'lessons/' + b + '/progress', {
            playToken,
            positionSec: 95,
            timelineVersion,
            quizAnswers: [answer],
          }).expect(200)
        ).body.data.completed;
      expect(await finish(original.version, 0)).toBe(true);
      expect((await detail()).eligibleCheckIn.id).toBe(attendance.id);
      const edit = (
        await http(admin, 'patch', timeline, {
          version: original.version,
          cues: [{ ...cue, atMs: 4500 }],
        }).expect(200)
      ).body.data;
      const latest = await publish(edit.version);
      await expectBlocked();
      expect(await finish(original.version, 0)).toBe(false);
      expect(await finish(latest.version, 1)).toBe(false);
      await expectBlocked();
      expect(await finish(latest.version, 0)).toBe(true);
      const first = (await submit().expect(200)).body.data;
      expect(first).toMatchObject({
        attempt: 1,
        checkInId: attendance.id,
        lessonTimelineVersion: latest.version,
        lessonPassedAt: expect.any(String),
      });
      await http(teacher, 'post', submissionPath(first.id) + '/return', {
        version: first.version,
        reason: '请重练第一拍',
      }).expect(200);
      await expectBlocked();
      expect(await finish(latest.version, 0)).toBe(true);
      expect((await detail()).eligibleCheckIn.id).toBe(attendance.id);
      const second = (await submit().expect(200)).body.data;
      expect(second).toMatchObject({
        attempt: 2,
        previousSubmissionId: first.id,
        checkInId: attendance.id,
        lessonTimelineVersion: latest.version,
      });
      expect(Date.parse(second.lessonPassedAt)).toBeGreaterThan(Date.parse(first.lessonPassedAt));
      expect((await submit().expect(200)).body.data.id).toBe(second.id);
      const retryPath = submissionPath(second.id);
      const pair = (await http(teacher, 'get', retryPath + '/comparison').expect(200)).body.data;
      expect(pair).toMatchObject({
        previous: { id: first.id, lessonPassedAt: first.lessonPassedAt },
        current: { id: second.id, lessonPassedAt: second.lessonPassedAt },
      });
      const scored = (
        await http(admin, 'post', retryPath + '/grade', {
          version: second.version,
          grade: 80,
          feedback: '已完成练习',
        }).expect(200)
      ).body.data;
      await http(teacher, 'post', retryPath + '/recheck', {
        version: scored.version,
        outcome: 'UNDETERMINED',
        feedback: '下次当面核对第一拍',
      }).expect(200);
      const result = (await http(student, 'get', retryPath).expect(200)).body.data;
      expect(result).toMatchObject({ outcome: 'UNDETERMINED', followUp: 'IN_PERSON' });
      expect(result).not.toHaveProperty('grade');
      expect(
        await db.client.checkIn.count({
          where: { userId: student, teamId: team, date: attendance.date },
        }),
      ).toBe(1);
    } finally {
      await db.client.lessonProgress.deleteMany({ where: { courseId } });
      await db.client.lessonTimeline.deleteMany({ where: { lessonId: b } });
      await db.client.lesson.deleteMany({ where: { courseId } });
      await db.client.course.deleteMany({ where: { id: courseId } });
      await db.client.consent.deleteMany({ where: { id: { in: consentIds } } });
      await app.get(RedisStore).client.del(PLAY_KEY(student));
    }
  });

  async function attachment(actor: string, purpose: 'PRACTICE_VIDEO' | 'HOMEWORK_IMAGE') {
    const video = purpose === 'PRACTICE_VIDEO';
    const data = video
      ? Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex')
      : await sharp({ create: { width: 2, height: 2, channels: 3, background: '#1a3a5c' } })
          .png()
          .toBuffer();
    const contentType = video ? 'video/mp4' : 'image/png';
    const input = {
      purpose,
      fileName: video ? 'practice.mp4' : 'sheet.png',
      contentType,
      size: data.length,
    };
    const policy = (await http(actor, 'post', 'uploads/policy', input).expect(200)).body.data;
    files.push(policy.fileId);
    const form = new FormData();
    for (const [key, value] of Object.entries(policy.fields)) form.append(key, String(value));
    form.append('file', new Blob([new Uint8Array(data)], { type: contentType }), input.fileName);
    expect((await fetch(policy.uploadUrl, { method: 'POST', body: form })).ok).toBe(true);
    const result = (await http(actor, 'post', 'uploads/' + policy.fileId + '/complete').expect(200))
      .body.data;
    expect(result.url).toBeNull();
    return policy.fileId as string;
  }

  test('private practice clips attach once per upload, preserve attendance and never appear on the wall', async () => {
    const [student, other, teacher] = users;
    const input = {
      purpose: 'PRACTICE_VIDEO',
      size: 1024 ** 3,
      contentType: 'video/mp4',
      fileName: 'solo.mp4',
    };
    await http(student, 'post', 'uploads/policy', { ...input, size: input.size + 1 })
      .expect(400)
      .expect((r) => expect(r.body.error.code).toBe('FILE_TOO_LARGE'));
    await http(student, 'post', 'uploads/policy', { ...input, contentType: 'audio/mp4' }).expect(
      400,
    );
    const policy = (await http(student, 'post', 'uploads/policy', input).expect(200)).body.data;
    files.push(policy.fileId);
    const clip = await attachment(student, 'PRACTICE_VIDEO');
    const url = 'files/' + clip + '/url';
    await http(student, 'get', url).expect(404);
    const manual = { method: 'MANUAL', completion: 100, teamId: team };
    const attendance = (await http(student, 'post', 'check-ins', manual).expect(200)).body.data;
    const body = { ...manual, practiceVideoId: clip };
    await http(other, 'post', 'check-ins', body).expect(422);
    await http(student, 'post', 'check-ins', { ...body, practiceVideoId: policy.fileId }).expect(
      422,
    );
    for (let i = 0; i < 2; i++)
      expect((await http(student, 'post', 'check-ins', body).expect(200)).body.data.id).toBe(
        attendance.id,
      );
    await http(student, 'post', 'check-ins', { ...body, teamId: undefined }).expect(422);
    const clip2 = await attachment(student, 'PRACTICE_VIDEO');
    await http(student, 'post', 'check-ins', { ...body, practiceVideoId: clip2 }).expect(200);
    const mine = (await http(student, 'get', 'me/check-ins?practiceOnly=true').expect(200)).body
      .data;
    expect(mine).toMatchObject({
      total: 1,
      items: [{ id: attendance.id, practiceVideoIds: [clip2, clip] }],
    });
    const wall = await http(teacher, 'get', 'check-in-walls?scopeType=TEAM&scopeId=' + team).expect(
      200,
    );
    expect(JSON.stringify(wall.body)).not.toContain(clip);
    for (const who of [other, teacher, admin]) await http(who, 'get', url).expect(404);
    const signed = (await http(student, 'get', url).expect(200)).body.data.url;
    expect((await fetch(signed)).ok).toBe(true);
  });

  test('teacher pictures require assignment scope and only authorized detail views issue links', async () => {
    const [student, other, teacher, outsider] = users;
    await http(student, 'post', 'uploads/policy', {
      purpose: 'HOMEWORK_IMAGE',
      contentType: 'image/png',
      fileName: 'a.png',
      size: 100,
    }).expect(403);
    const image = await attachment(teacher, 'HOMEWORK_IMAGE');
    const input = { ...exercise(), kind: 'CHECKIN', imageFileIds: [image] };
    await http(outsider, 'post', 'homework', {
      ...input,
      scopeType: 'TEAM',
      sectionCode: undefined,
      scopeId: otherTeam,
    }).expect(422);
    await http(teacher, 'post', 'homework', { ...input, imageFileIds: [image, image] }).expect(400);
    await http(teacher, 'post', 'homework', { ...input, imageFileIds: [image, ulid()] }).expect(
      422,
    );
    const h = (await http(teacher, 'post', 'homework', input).expect(200)).body.data;
    await http(teacher, 'post', 'homework', input).expect(422);
    for (const who of [student, teacher]) {
      const detail = (await http(who, 'get', 'homework/' + h.id).expect(200)).body.data;
      expect(detail.imageUrls).toHaveLength(1);
      expect((await fetch(detail.imageUrls[0])).headers.get('content-type')).toBe('image/png');
      await http(who, 'get', 'files/' + image + '/url').expect(404);
    }
    for (const who of [other, outsider]) await http(who, 'get', 'homework/' + h.id).expect(404);
  });

  test('assigns to a roster section without a specialty and rechecks the audience after a transfer', async () => {
    const [student, peer, teacher, outsider] = users;
    const member = await db.client.teamMember.findFirstOrThrow({
      where: { teamId: team, userId: student, status: 'CONFIRMED' },
    });
    const where = { id: member.id };
    const input = { ...exercise(), kind: 'CHECKIN', sectionCode: 'BRASS' };
    const empty = { field: 'sectionCode', reason: 'EMPTY_SCOPE' };
    const roster = 'manage/teams/' + team + '/members?status=CONFIRMED';
    try {
      await db.client.teamMember.update({ where, data: { sectionCode: input.sectionCode } });
      expect((await http(teacher, 'get', roster).expect(200)).body.data.items).toContainEqual(
        expect.objectContaining({ userId: student, sectionCode: input.sectionCode }),
      );
      await http(outsider, 'post', 'homework', input).expect(403);
      await http(student, 'post', 'homework', input).expect(403);
      for (const patch of [{ sectionCode: '' }, { sectionCode: '  ' }, { scopeType: 'TEAM' }])
        await http(teacher, 'post', 'homework', { ...input, ...patch }).expect(400);
      const image = await attachment(teacher, 'HOMEWORK_IMAGE');
      const withImage = { ...input, imageFileIds: [image] };
      const invalid = await http(teacher, 'post', 'homework', {
        ...withImage,
        sectionCode: section,
      }).expect(400);
      expect(invalid.body.error.details).toEqual(empty);
      const task = (await http(teacher, 'post', 'homework', withImage).expect(200)).body.data;
      expect(task).toMatchObject({ scopeType: 'SECTION', scopeId: team, sectionCode: 'BRASS' });
      const path = 'homework/' + task.id;
      expect((await teacherDetail(task.id)).missingStudents).toEqual([
        expect.objectContaining({ userId: student }),
      ]);
      expect((await http(student, 'get', path).expect(200)).body.data.imageUrls).toHaveLength(1);
      await http(peer, 'get', path).expect(404);
      await http(outsider, 'get', path).expect(404);
      for (const field of [
        'sectionCode',
        'title',
        'instructions',
        'practiceTarget',
        'lessonId',
        'dueAt',
        'kind',
        'status',
      ])
        await http(teacher, 'patch', path, { version: task.version, [field]: null }).expect(400);
      await http(teacher, 'patch', path, { version: task.version, scopeType: 'TEAM' }).expect(400);

      await db.client.teamMember.update({ where, data: { sectionCode: member.sectionCode } });
      await http(student, 'get', path).expect(404);
      await http(student, 'post', path + '/submissions', { checkInId: ulid() }).expect(403);
      expect((await teacherDetail(task.id)).missingStudents).toEqual([]);
      expect(
        (await http(teacher, 'post', 'homework', input).expect(400)).body.error.details,
      ).toEqual(empty);
      const closed = await http(teacher, 'patch', path, {
        version: task.version,
        status: 'CLOSED',
      }).expect(200);
      const reopen = { version: closed.body.data.version, status: 'OPEN' };
      expect((await http(teacher, 'patch', path, reopen).expect(400)).body.error.details).toEqual(
        empty,
      );
      await db.client.homework.update({ where: { id: task.id }, data: { remindedAt: new Date() } });
      await http(teacher, 'patch', path, { ...reopen, sectionCode: section }).expect(200);
      expect(
        (await db.client.homework.findUniqueOrThrow({ where: { id: task.id } })).remindedAt,
      ).toBeNull();
      await http(student, 'get', path).expect(200);
      await http(peer, 'get', path).expect(404);
    } finally {
      await db.client.teamMember.update({ where, data: { sectionCode: member.sectionCode } });
    }
  });

  test('previews an audience without personal details and rejects a same-size substitution before binding images', async () => {
    const [student, peer, teacher, outsider] = users;
    const preview =
      'manage/homework-audience?scopeType=SECTION&scopeId=' +
      team +
      '&sectionCode=' +
      encodeURIComponent(section);
    await http(student, 'get', preview).expect(403);
    await http(outsider, 'get', preview).expect(403);
    const first = (await http(teacher, 'get', preview).expect(200)).body.data;
    expect(first).toEqual({ count: 1, revision: expect.stringMatching(/^[a-f0-9]{64}$/) });
    const image = await attachment(teacher, 'HOMEWORK_IMAGE');
    const input = {
      ...exercise(),
      kind: 'CHECKIN',
      imageFileIds: [image],
      audienceRevision: first.revision,
    };
    const move = (userId: string, sectionCode: string) =>
      db.client.teamMember.updateMany({
        where: { teamId: team, userId },
        data: { sectionCode },
      });
    try {
      await move(student, 'COLOR_GUARD');
      expect((await http(teacher, 'get', preview).expect(200)).body.data.count).toBe(0);
      await move(peer, section);
      const next = (await http(teacher, 'get', preview).expect(200)).body.data;
      expect(next.count).toBe(1);
      expect(next.revision).not.toBe(first.revision);
      const conflict = await http(teacher, 'post', 'homework', input).expect(409);
      expect(conflict.body.error.details.reason).toBe('AUDIENCE_CHANGED');
      expect(
        (await db.client.file.findUniqueOrThrow({ where: { id: image } })).homeworkId,
      ).toBeNull();
      const sent = await http(teacher, 'post', 'homework', {
        ...input,
        audienceRevision: next.revision,
      }).expect(200);
      const path = 'homework/' + sent.body.data.id;
      const closed = await http(teacher, 'patch', path, {
        version: sent.body.data.version,
        status: 'CLOSED',
      }).expect(200);
      const reopen = { version: closed.body.data.version, status: 'OPEN' };
      const stale = await http(teacher, 'patch', path, {
        ...reopen,
        audienceRevision: first.revision,
      }).expect(409);
      expect(stale.body.error.details.reason).toBe('AUDIENCE_CHANGED');
      await http(teacher, 'patch', path, { ...reopen, audienceRevision: next.revision }).expect(
        200,
      );
      expect((await teacherDetail(sent.body.data.id)).missingStudents).toEqual([
        expect.objectContaining({ userId: peer }),
      ]);
    } finally {
      await move(peer, 'COLOR_GUARD');
      await move(student, section);
    }
  });

  test('a fresh same-day practice supports a new task and one return without extra attendance or stamps', async () => {
    const [student, , teacher] = users;
    const practice = () =>
      http(student, 'post', 'check-ins', {
        teamId: team,
        method: 'MANUAL',
        completion: 100,
      }).expect(200);
    const attendance = (await practice()).body.data;
    const original = await db.client.checkIn.findUniqueOrThrow({ where: { id: attendance.id } });
    const task = (
      await http(teacher, 'post', 'homework', { ...exercise(), kind: 'CHECKIN' }).expect(200)
    ).body.data;
    const submit = () =>
      http(student, 'post', 'homework/' + task.id + '/submissions', { checkInId: attendance.id });
    expect((await studentDetail(task.id)).eligibleCheckIn).toBeUndefined();
    await submit().expect(404);
    expect((await practice()).body.data.id).toBe(attendance.id);
    const first = (await submit().expect(200)).body.data;
    await http(teacher, 'post', submissionPath(first.id) + '/return', {
      version: first.version,
      reason: '再练一次',
    }).expect(200);
    expect((await studentDetail(task.id)).eligibleCheckIn).toBeUndefined();
    await submit().expect(409);
    expect((await practice()).body.data.id).toBe(attendance.id);
    expect((await submit().expect(200)).body.data).toMatchObject({
      attempt: 2,
      previousSubmissionId: first.id,
    });
    const { date, scopeKey, userId, stampCodes, createdAt } = original;
    const rows = await db.client.checkIn.findMany({ where: { date, scopeKey, userId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ stampCodes, createdAt, sectionCode: section });
  });

  test('a change of section keeps original attendance separate from the latest practice', async () => {
    const [student, peer, teacher] = users;
    const member = await db.client.teamMember.findFirstOrThrow({
      where: { teamId: team, userId: peer },
    });
    const where = { id: member.id };
    const practice = () =>
      http(peer, 'post', 'check-ins', { teamId: team, method: 'MANUAL', completion: 100 }).expect(
        200,
      );
    const first = (await practice()).body.data;
    const image = await attachment(teacher, 'HOMEWORK_IMAGE');
    const h = (
      await http(teacher, 'post', 'homework', {
        ...exercise(),
        kind: 'CHECKIN',
        imageFileIds: [image],
      }).expect(200)
    ).body.data;
    try {
      await db.client.teamMember.update({ where, data: { role: 'STAFF', sectionCode: section } });
      await http(peer, 'get', 'homework/' + h.id).expect(404);
      await http(student, 'get', 'homework/' + h.id).expect(200);
      await db.client.teamMember.update({ where, data: { role: member.role } });
      expect((await practice()).body.data.id).toBe(first.id);
      const sent = (
        await http(peer, 'post', 'homework/' + h.id + '/submissions', {
          checkInId: first.id,
        }).expect(200)
      ).body.data;
      await db.client.teamMember.update({ where, data: { role: 'STAFF' } });
      await http(teacher, 'get', submissionPath(sent.id)).expect(200);
      await http(teacher, 'post', submissionPath(sent.id) + '/return', {
        version: sent.version,
        reason: '请重交',
      }).expect(422);
      expect(
        await db.client.homeworkSubmission.findUniqueOrThrow({ where: { id: sent.id } }),
      ).toMatchObject({ status: 'SUBMITTED', version: sent.version });
      expect(await db.client.checkIn.findUniqueOrThrow({ where: { id: first.id } })).toMatchObject({
        sectionCode: member.sectionCode,
        practiceSectionCode: section,
      });
    } finally {
      await db.client.teamMember.update({
        where,
        data: { role: member.role, sectionCode: member.sectionCode },
      });
    }
  });

  test('publishing under a disabled media policy requires an eligible offline path', async () => {
    await withRecordingDisabled(async () => {
      for (const kind of ['AUDIO', 'VIDEO']) {
        const rejected = await http(users[2], 'post', 'homework', { ...exercise(), kind }).expect(
          400,
        );
        expect(rejected.body.error.details.reason).toBe('RECORDING_DISABLED');
      }
    });
  });

  test('rejects a section when only non-learners or former members remain', async () => {
    const member = await db.client.teamMember.findFirstOrThrow({
      where: { teamId: team, userId: users[0] },
    });
    const where = { id: member.id };
    const original = { role: member.role, status: member.status, graduatedAt: member.graduatedAt };
    try {
      for (const change of [
        { role: 'STAFF' },
        { status: 'PENDING' },
        { graduatedAt: new Date() },
      ]) {
        await db.client.teamMember.update({ where, data: { ...original, ...change } });
        const result = await http(users[2], 'post', 'homework', exercise()).expect(400);
        expect(result.body.error.details).toEqual({ field: 'sectionCode', reason: 'EMPTY_SCOPE' });
      }
    } finally {
      await db.client.teamMember.update({ where, data: original });
    }
  });

  test('reminders follow active learners across a scope change, without repeat delivery', async () => {
    const [student, peer, teacher] = users;
    const { sectionCode: _section, ...input } = exercise();
    const dueAt = new Date(Date.now() + 4 * 3600000).toISOString();
    const group = { ...input, scopeType: 'TEAM', kind: 'CHECKIN', dueAt };
    const empty = await http(users[3], 'post', 'homework', { ...group, scopeId: otherTeam }).expect(
      400,
    );
    expect(empty.body.error.details.reason).toBe('EMPTY_SCOPE');
    const audience = 'homework-audience?scopeType=TEAM&scopeId=' + team;
    const preview = (await http(admin, 'get', audience).expect(200)).body.data;
    expect(preview.count).toBe(2);
    const member = await db.client.teamMember.findFirstOrThrow({
      where: { userId: peer, teamId: team },
    });
    const where = { id: member.id };
    try {
      await db.client.teamMember.update({ where, data: { role: 'STAFF' } });
      await http(admin, 'post', 'homework', {
        ...group,
        audienceRevision: preview.revision,
      }).expect(409);
      const task = (await http(teacher, 'post', 'homework', group).expect(200)).body.data;
      const path = 'homework/' + task.id;
      const sent = (userId: string) =>
        db.client.notification.count({
          where: { userId, link: '/learn/' + path, key: 'homework_deadline' },
        });
      await runMaintenance();
      expect(await sent(student)).toBe(1);
      expect(await sent(peer)).toBe(0);
      const narrowed = (
        await http(teacher, 'patch', path, {
          version: task.version,
          scopeType: 'SECTION',
          sectionCode: section,
        }).expect(200)
      ).body.data;
      await runMaintenance();
      expect(await sent(student)).toBe(1);
      await db.client.teamMember.update({ where, data: { role: 'MEMBER', sectionCode: section } });
      await db.client.homework.update({
        where: { id: task.id },
        data: { remindedAt: new Date(Date.now() - 16 * 60000) },
      });
      await runMaintenance();
      await runMaintenance();
      expect(await sent(student)).toBe(1);
      expect(await sent(peer)).toBe(1);
      await db.client.notification.updateMany({
        where: { userId: student, link: '/learn/' + path, key: 'homework_deadline' },
        data: { data: Prisma.DbNull },
      });
      await http(teacher, 'patch', path, {
        version: narrowed.version,
        dueAt: new Date(Date.now() + 5 * 3600000).toISOString(),
      }).expect(200);
      await runMaintenance();
      expect(await sent(student)).toBe(2);
      expect(await sent(peer)).toBe(2);
    } finally {
      await db.client.teamMember.update({
        where,
        data: { role: member.role, sectionCode: member.sectionCode },
      });
    }
  });

  test('an unavailable former team does not block another team’s reminders', async () => {
    const near = new Date(Date.now() + 3600000);
    const old = await db.client.homework.create({
      data: {
        id: ulid(),
        scopeType: 'TEAM',
        scopeId: otherTeam,
        kind: 'VIDEO',
        title: '合并前练习',
        instructions: '录制片段',
        creatorType: 'user',
        createdBy: users[3],
        dueAt: near,
        status: 'OPEN',
      },
    });
    const active = (
      await http(users[2], 'post', 'homework', {
        ...exercise(),
        kind: 'CHECKIN',
        dueAt: new Date(+near + 60000).toISOString(),
      }).expect(200)
    ).body.data;
    const sent = (id: string) =>
      db.client.notification.count({
        where: { key: 'homework_deadline', link: '/learn/homework/' + id },
      });
    const where = { id: otherTeam };
    try {
      await db.client.team.update({ where, data: { deletedAt: new Date() } });
      await runMaintenance();
      expect(await sent(old.id)).toBe(0);
      expect(
        (await db.client.homework.findUniqueOrThrow({ where: { id: old.id } })).remindedAt,
      ).not.toBeNull();
      expect(await sent(active.id)).toBe(1);
    } finally {
      await db.client.team.update({ where, data: { deletedAt: null } });
    }
  });

  test('check-in reminders skip a disabled school region and resume once the region returns', async () => {
    const schoolId = ulid(),
      code = ulid();
    const task = (
      await http(users[2], 'post', 'homework', {
        ...exercise(),
        kind: 'CHECKIN',
        dueAt: new Date(Date.now() + 3600000).toISOString(),
      }).expect(200)
    ).body.data;
    const sent = () =>
      db.client.notification.count({
        where: { key: 'homework_deadline', link: '/learn/homework/' + task.id },
      });
    await db.client.region.create({ data: { code, name: code } });
    try {
      await db.client.school.create({
        data: {
          id: schoolId,
          name: schoolId,
          aliases: [],
          regionCode: code,
          type: 'PRIMARY',
          status: 'ACTIVE',
          source: 'ADMIN',
        },
      });
      await db.client.team.update({ where: { id: team }, data: { schoolId } });
      const image = await attachment(users[2], 'HOMEWORK_IMAGE');
      const draft = { ...exercise(), kind: 'CHECKIN', imageFileIds: [image] };
      await db.client.region.update({ where: { code }, data: { enabled: false } });
      await http(users[2], 'post', 'homework', draft).expect(404);
      expect(
        (await db.client.file.findUniqueOrThrow({ where: { id: image } })).homeworkId,
      ).toBeNull();
      await runMaintenance();
      expect(await sent()).toBe(0);
      await db.client.region.update({ where: { code }, data: { enabled: true } });
      const created = await http(users[2], 'post', 'homework', draft).expect(200);
      expect((await db.client.file.findUniqueOrThrow({ where: { id: image } })).homeworkId).toBe(
        created.body.data.id,
      );
      await db.client.homework.update({
        where: { id: task.id },
        data: { remindedAt: new Date(Date.now() - 16 * 60000) },
      });
      await runMaintenance();
      expect(await sent()).toBe(1);
    } finally {
      await db.client.team.update({ where: { id: team }, data: { schoolId: null } });
      await db.client.school.deleteMany({ where: { id: schoolId } });
      await db.client.region.deleteMany({ where: { code } });
    }
  });

  test('scope changes invalidate pending and uploaded recordings but extensions keep them', async () => {
    const [student, , teacher] = users;
    const { sectionCode, ...base } = exercise();
    const created = (
      await http(teacher, 'post', 'homework', { ...base, scopeType: 'TEAM', kind: 'VIDEO' }).expect(
        200,
      )
    ).body.data;
    const path = 'homework/' + created.id;
    const pending = await recording(student, created.id, 'video/mp4', false);
    const ready = await recording(student, created.id);
    const changed = (
      await http(teacher, 'patch', path, {
        version: created.version,
        scopeType: 'SECTION',
        sectionCode,
      }).expect(200)
    ).body.data;
    await http(student, 'post', 'uploads/' + pending + '/complete').expect(422);
    await http(student, 'post', path + '/submissions', { fileId: ready }).expect(422);
    const replacement = await recording(student, created.id, 'video/mp4', false);
    await http(teacher, 'patch', path, {
      version: changed.version,
      dueAt: new Date(Date.now() + 4 * 86400000).toISOString(),
    }).expect(200);
    await http(student, 'post', 'uploads/' + replacement + '/complete').expect(200);
    await http(student, 'post', path + '/submissions', { fileId: replacement }).expect(200);
  });

  test('disabled recording reminders only reach learners eligible for offline demonstration', async () => {
    const [student, adult, teacher] = users;
    const member = await db.client.teamMember.findFirstOrThrow({
      where: { userId: adult, teamId: team },
    });
    const where = { id: member.id };
    await withRecordingDisabled(async () => {
      const task = (
        await http(teacher, 'post', 'homework', {
          ...exercise(),
          requiresRecordingConsent: true,
          dueAt: new Date(Date.now() + 4 * 3600000).toISOString(),
        }).expect(200)
      ).body.data;
      try {
        await db.client.teamMember.update({ where, data: { sectionCode: section } });
        await runMaintenance();
        const recipients = await db.client.notification.findMany({
          where: { key: 'homework_deadline', link: '/learn/homework/' + task.id },
          select: { userId: true },
        });
        expect(recipients).toEqual([{ userId: student }]);
      } finally {
        await db.client.teamMember.update({ where, data: { sectionCode: member.sectionCode } });
      }
    });
  });

  test('changing the target requires a fresh practice while changing a deadline preserves it', async () => {
    const [student, , teacher] = users;
    const task = (
      await http(teacher, 'post', 'homework', { ...exercise(), kind: 'CHECKIN' }).expect(200)
    ).body.data;
    const path = 'homework/' + task.id;
    const practice = async () =>
      (
        await http(student, 'post', 'check-ins', {
          teamId: team,
          method: 'MANUAL',
          completion: 100,
        }).expect(200)
      ).body.data;
    const previous = await practice();
    const changed = (
      await http(teacher, 'patch', path, {
        version: task.version,
        practiceTarget: { ...practiceTarget, bpm: 104 },
      }).expect(200)
    ).body.data;
    const submit = () => http(student, 'post', path + '/submissions', { checkInId: previous.id });
    await submit().expect(404);
    expect((await practice()).id).toBe(previous.id);
    await http(teacher, 'patch', path, {
      version: changed.version,
      title: '第五拍复核',
      dueAt: new Date(Date.now() + 4 * 86400000).toISOString(),
    }).expect(200);
    await submit().expect(200);
  });
});
