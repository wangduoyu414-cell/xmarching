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
    files: string[] = [],
    cookies: Record<string, string[]> = {};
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
        'User-Agent': 'homework-e2e',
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
      for (const key of ['learning', 'analytics', 'graph']) {
        const f = flags?.find((f) => f.key === key);
        if (f) await db.client.featureFlag.update({ where: { key }, data: f });
        else await db.client.featureFlag.deleteMany({ where: { key } });
      }
    } finally {
      await app?.close();
      scheduledMaintenance?.mockRestore();
      jest.restoreAllMocks();
    }
  });

  async function recording(actor: string, mime = 'video/mp4', purpose = 'HOMEWORK_MEDIA') {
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
    await http(actor, 'post', 'uploads/' + p.fileId + '/complete').expect(200);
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
  test('accepts owned private media once, transcodes with MOCK and denies peer/cross-team reads', async () => {
    const fileId = await recording(users[0]);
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
    const audioFileId = await recording(users[2], 'audio/mpeg', 'HOMEWORK_FEEDBACK');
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
    for (const mime of ['audio/x-m4a', 'audio/aac']) await recording(users[1], mime);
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
    const firstFile = await recording(users[1], 'video/quicktime');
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
    const newFile = await recording(users[1], 'video/quicktime');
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
    const fileId = await recording(users[1]);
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
});
