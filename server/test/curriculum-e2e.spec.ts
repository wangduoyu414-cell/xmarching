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
import { TaggedCache } from '../src/common/redis-tools';

describe('curriculum, reviewed timelines and learning progress', () => {
  let app: INestApplication, db: Db, contract: ResponseContract, flags: FeatureFlag[];
  const admin = ulid(),
    role = ulid(),
    users = [ulid(), ulid(), ulid()],
    team = ulid(),
    disabledSchool = ulid(),
    run = ulid(),
    track = 'C_' + run.slice(-20),
    cookies: Record<string, string[]> = {};
  let courseId: string, slug: string, legacyId: string;
  const lessonIds: string[] = [],
    stageIds: string[] = [],
    timelineIds: string[] = [],
    skillIds: string[] = [];
  const permissions = [
    'course:read',
    'course:write',
    'ecosystem_learning:read',
    'ecosystem_learning:write',
  ];
  const data = {
    bpm: 80,
    segments: [
      { from: 0, to: 4, type: 'prep', cue: { 'zh-CN': '准备' } },
      {
        from: 4,
        to: 68,
        type: 'exercise',
        id: 'neck_stretch',
        pattern: [
          { dir: 'front', counts: 8 },
          { dir: 'back', counts: 8 },
          { dir: 'left', counts: 8 },
          { dir: 'right', counts: 8 },
        ],
        repeat: 2,
      },
    ],
  };
  function http(
    actor: string | null,
    method: 'get' | 'post' | 'put' | 'patch',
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
        'User-Agent': 'curriculum-e2e',
      });
    if (body) req.send(body);
    return req.expect((res) => {
      if (res.status < 300) contract.assert(method, url, res);
    });
  }
  async function access(mode: string) {
    const c = (await http(admin, 'get', `courses/${courseId}/learn-config`).expect(200)).body.data;
    await http(admin, 'put', `courses/${courseId}/learn-config`, {
      access: mode,
      system: '演示体系',
      skillNodeIds: skillIds,
      version: c.version,
      ...(['PAID', 'GROUP'].includes(mode) ? { priceRef: 'demo-package' } : {}),
    }).expect(200);
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    flags = await db.client.featureFlag.findMany({
      where: { key: { in: ['learning', 'analytics'] } },
    });
    for (const key of ['learning', 'analytics'])
      await db.client.featureFlag.upsert({
        where: { key },
        create: { key, enabled: true },
        update: { enabled: true },
      });
    await db.client.admin.create({
      data: {
        id: admin,
        username: 'curriculum_' + run,
        displayName: 'Curriculum test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: role,
        code: 'curriculum_' + run,
        name: 'Curriculum test',
        permissions,
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    await db.client.expertSpecialty.create({
      data: { code: track, name: { 'zh-CN': '课程测试方向' }, enabled: true, track: true },
    });
    for (const id of users) {
      await db.client.user.create({
        data: {
          id,
          nickname: 'Synthetic learner',
          locale: 'zh-CN',
          status: 'ACTIVE',
          birthDate: new Date('1990-01-01'),
          isMinor: false,
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      for (const key of ['USER_AGREEMENT', 'PRIVACY_POLICY'] as const) {
        const doc = await db.client.page.findUnique({ where: { key } });
        await db.client.consent.create({
          data: {
            id: ulid(),
            userId: id,
            docKey: key,
            version: doc?.currentVersion ?? 1,
            locale: 'zh-CN',
            acceptedAt: new Date(),
            ip: '127.0.0.1',
            ua: 'curriculum-e2e',
          },
        });
      }
    }
    await db.client.team.create({
      data: {
        id: team,
        slug: 'curriculum-' + run.toLowerCase(),
        name: { 'zh-CN': '课程测试乐团' },
        country: 'CN',
        city: {},
        type: 'COMMUNITY',
        socials: [],
        status: 'DRAFT',
      },
    });
    await db.client.teamMember.create({
      data: {
        id: ulid(),
        teamId: team,
        userId: users[0],
        role: 'MEMBER',
        status: 'CONFIRMED',
        joinMethod: 'ADMIN',
      },
    });
    await db.client.scopeRole.create({
      data: {
        id: ulid(),
        userId: users[1],
        role: 'TEAM_COACH',
        scopeType: 'TEAM',
        scopeId: team,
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
        'curriculum-e2e',
      );
    }
  });
  afterAll(async () => {
    try {
      const ids = [courseId, legacyId].filter(Boolean);
      await db.client.checkIn.deleteMany({ where: { userId: { in: users } } });
      await db.client.stampAward.deleteMany({ where: { userId: { in: users } } });
      await db.client.stageUnlock.deleteMany({ where: { userId: { in: users } } });
      await db.client.skillProgress.deleteMany({ where: { userId: { in: users } } });
      await db.client.lessonProgress.deleteMany({ where: { userId: { in: users } } });
      await db.client.activityEvent.deleteMany({ where: { userId: { in: users } } });
      await db.client.lessonTimeline.deleteMany({ where: { lessonId: { in: lessonIds } } });
      await db.client.lesson.deleteMany({ where: { courseId: { in: ids } } });
      await db.client.courseStage.deleteMany({ where: { courseId: { in: ids } } });
      await db.client.course.deleteMany({ where: { id: { in: ids } } });
      await db.client.skillNode.deleteMany({ where: { id: { in: skillIds } } });
      await db.client.expertSpecialty.deleteMany({ where: { code: track } });
      await db.client.scopeRole.deleteMany({ where: { userId: { in: users } } });
      await db.client.policySetting.deleteMany({ where: { scopeType: 'TEAM', scopeId: team } });
      await db.client.teamMember.deleteMany({ where: { teamId: team } });
      await db.client.team.deleteMany({ where: { id: team } });
      await db.client.school.deleteMany({ where: { id: disabledSchool } });
      await db.client.accountDeletion.deleteMany({ where: { userId: { in: users } } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.consent.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.auditLog.deleteMany({ where: { ua: 'curriculum-e2e' } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.adminRole.deleteMany({ where: { roleId: role } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      for (const key of ['learning', 'analytics']) {
        const f = flags?.find((f) => f.key === key);
        if (f) await db.client.featureFlag.update({ where: { key }, data: f });
        else await db.client.featureFlag.deleteMany({ where: { key } });
      }
      await app.get(TaggedCache).invalidate(['courses']);
    } finally {
      await app?.close();
    }
  });
  test('workshop creates stages, rejects skill cycles and publishes versioned timelines', async () => {
    slug = 'curriculum-' + run.toLowerCase();
    const c = (
      await http(admin, 'post', 'courses', {
        slug,
        track,
        level: 'BEGINNER',
        title: { 'zh-CN': '课程测试' },
        access: 'LOGIN',
      }).expect(201)
    ).body.data;
    courseId = c.id;
    for (const [i, prerequisites] of [
      [0, []],
      [1, ['skill_' + run + '_0']],
    ] as const) {
      const r = (
        await http(admin, 'post', 'skill-nodes', {
          code: 'skill_' + run + '_' + i,
          name: '测试技能' + i,
          level: 'L1',
          sectionCode: track,
          prerequisites,
        }).expect(200)
      ).body.data;
      skillIds.push(r.id);
    }
    await http(admin, 'patch', `skill-nodes/${skillIds[0]}`, {
      version: 1,
      prerequisites: ['skill_' + run + '_1'],
    }).expect(400);
    await access('LOGIN');
    await http(admin, 'put', `courses/${courseId}/learn-config`, {
      access: 'FREE',
      system: 'stale',
      skillNodeIds: [],
      version: 0,
    }).expect(409);
    for (let i = 0; i < 2; i++) {
      const st = (
        await http(admin, 'post', 'course-stages', {
          courseId,
          title: '阶段' + i,
          sort: i,
          unlockRule: i ? 'PREVIOUS_COMPLETED' : 'OPEN',
        }).expect(200)
      ).body.data;
      stageIds.push(st.id);
      const l = (
        await http(admin, 'post', 'lessons', { courseId, title: { 'zh-CN': '课时' + i } }).expect(
          201,
        )
      ).body.data;
      lessonIds.push(l.id);
      await http(admin, 'put', `lessons/${l.id}/learn-config`, {
        kind: 'AVATAR_3D',
        stageId: st.id,
        summary: { 'zh-CN': '片段简介', en: 'Lesson summary' },
        tips: ['跟随拍点'],
        mistakes: ['抢拍'],
        version: l.version,
      }).expect(200);
      const t = (
        await http(admin, 'post', 'timelines', {
          lessonId: l.id,
          format: 'XM_TIMELINE_V1',
          cues: [],
          data,
        }).expect(200)
      ).body.data;
      timelineIds.push(t.id);
      expect(t.durationSec).toBe(51);
      await http(admin, 'post', `timelines/${t.id}/publish`, { version: t.version + 1 }).expect(
        409,
      );
      await http(admin, 'post', `timelines/${t.id}/publish`, { version: t.version }).expect(200);
    }
    await http(admin, 'post', `courses/${courseId}/publish`, {}).expect(200);
    const detail = (await http(users[0], 'get', `courses/${slug}`).expect(200)).body.data;
    expect(detail.learning.stageIds).toEqual(stageIds);
    expect(detail.lessonCount).toBe(2);
    await http(null, 'get', `lessons/${lessonIds[0]}/timeline`).expect(401);
    const old = (await http(admin, 'get', `timelines/${timelineIds[0]}`).expect(200)).body.data;
    const readTimeline = async () =>
      (await http(users[0], 'get', `lessons/${lessonIds[0]}/timeline`).expect(200)).body.data;
    const published = await readTimeline();
    expect(published.data).toEqual(data);
    const draft = (
      await http(admin, 'patch', `timelines/${old.id}`, {
        version: old.version,
        cues: [{ atMs: 0, durationMs: 1000, kind: 'TEXT', label: '准备' }],
      }).expect(200)
    ).body.data;
    expect(draft).toMatchObject({
      status: 'DRAFT',
      publishedVersion: old.version,
      version: old.version + 1,
    });
    expect(draft.checksum).not.toBe(published.checksum);
    expect(await readTimeline()).toEqual(published);
    const drafts = (
      await http(admin, 'get', `timelines?targetId=${lessonIds[0]}&status=DRAFT`).expect(200)
    ).body.data;
    expect(drafts.items).toEqual([draft]);
    await http(admin, 'patch', `timelines/${old.id}`, { version: old.version, cues: [] }).expect(
      409,
    );
    await http(admin, 'post', `timelines/${old.id}/publish`, { version: old.version }).expect(409);
    const uniforms = {
      ...data,
      sets: [{ id: 'A', count: 0 }],
      uniformColor: '#19aBe0',
      tracks: {
        performers: [
          { id: 'P1', positions: { A: [0, 0] } },
          { id: 'P2', positions: { A: [1, 0] }, uniformColor: '#C05E28' },
        ],
      },
    };
    await http(admin, 'patch', `timelines/${old.id}`, {
      version: draft.version,
      data: { ...uniforms, uniformColor: '#123' },
    }).expect(400);
    const revised = (
      await http(admin, 'patch', `timelines/${old.id}`, {
        version: draft.version,
        data: uniforms,
      }).expect(200)
    ).body.data;
    expect(revised.cues).toEqual(draft.cues);
    expect(revised.data).toEqual(uniforms);
    expect((await http(admin, 'get', `timelines/${old.id}`).expect(200)).body.data.data).toEqual(
      uniforms,
    );
    expect(await readTimeline()).toEqual(published);
    const approved = (
      await http(admin, 'post', `timelines/${old.id}/publish`, { version: revised.version }).expect(
        200,
      )
    ).body.data;
    expect(await readTimeline()).toMatchObject({
      status: 'PUBLISHED',
      version: revised.version + 1,
      checksum: revised.checksum,
      cues: draft.cues,
      data: uniforms,
    });
    expect(approved.data).toEqual(uniforms);
    expect(approved.publishedVersion).toBe(approved.version);
    expect(
      (await db.client.lessonTimeline.findUniqueOrThrow({ where: { id: old.id } })).draft,
    ).toBeNull();
  });
  test('free, paid, flag and stage gates govern both timeline reads and playback progress', async () => {
    await http(users[0], 'get', `lessons/${lessonIds[1]}/timeline`).expect(403);
    await http(users[0], 'post', `lessons/${lessonIds[1]}/play`, {}).expect(403);
    for (const mode of ['MEMBER', 'PAID', 'GROUP']) {
      await access(mode);
      const locked = (await http(users[0], 'get', `lessons/${lessonIds[0]}`).expect(200)).body.data;
      expect(locked.tips).toEqual([]);
      expect(locked.mistakes).toEqual([]);
      await http(users[0], 'get', `lessons/${lessonIds[0]}/timeline`).expect(403);
      await http(users[0], 'post', `lessons/${lessonIds[0]}/play`, {}).expect(403);
    }
    await access('FREE');
    const lesson = (await http(null, 'get', `lessons/${lessonIds[0]}?lang=en`).expect(200)).body
      .data;
    expect(lesson).toMatchObject({
      course: { slug },
      summary: 'Lesson summary',
      tips: ['跟随拍点'],
      mistakes: ['抢拍'],
    });
    await http(null, 'get', `lessons/${lessonIds[0]}/timeline`).expect(200);
    const anon = (await http(null, 'post', `lessons/${lessonIds[0]}/play`, {}).expect(200)).body
      .data;
    expect(anon.mode).toBe('TIMELINE');
    expect(anon.progressTracked).toBe(false);
    await http(null, 'post', `lessons/${lessonIds[0]}/progress`, {
      playToken: anon.playToken,
      positionSec: 51,
    }).expect(401);
    await db.client.featureFlag.update({ where: { key: 'learning' }, data: { enabled: false } });
    await app.get(TaggedCache).invalidate(['courses']);
    await http(null, 'get', `courses/${slug}`).expect(404);
    await http(users[0], 'post', `lessons/${lessonIds[0]}/play`, {}).expect(403);
    legacyId = ulid();
    const legacyLesson = ulid();
    lessonIds.push(legacyLesson);
    await db.client.course.create({
      data: {
        id: legacyId,
        slug: 'legacy-' + run.toLowerCase(),
        track,
        level: 'BEGINNER',
        title: { 'zh-CN': '旧课程' },
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    });
    await db.client.lesson.create({
      data: {
        id: legacyLesson,
        courseId: legacyId,
        title: { 'zh-CN': '旧视频' },
        video: { provider: 'MOCK', status: 'READY', videoId: ulid(), durationSec: 4 },
      },
    });
    expect(
      (await http(users[0], 'post', `lessons/${legacyLesson}/play`, {}).expect(200)).body.data.mode,
    ).toBe('HLS');
    await db.client.featureFlag.update({ where: { key: 'learning' }, data: { enabled: true } });
    await db.client.policySetting.create({
      data: {
        id: ulid(),
        key: 'learning.attendance',
        scopeType: 'TEAM',
        scopeId: team,
        updatedBy: admin,
        value: {
          kind: 'OBJECT',
          fields: [
            { key: 'completionPercent', value: '100' },
            { key: 'makeupDays', value: '7' },
            { key: 'trainingDays', value: 'WEEKDAYS' },
          ],
        },
      },
    });
    const partialPlay = (
      await http(users[0], 'post', `lessons/${lessonIds[0]}/play`, {}).expect(200)
    ).body.data;
    // Completing a course at its existing threshold must succeed even when the team's check-in needs 100%.
    await http(users[0], 'post', `lessons/${lessonIds[0]}/progress`, {
      playToken: partialPlay.playToken,
      positionSec: 49,
    }).expect(200);
    expect(await db.client.checkIn.count({ where: { userId: users[0] } })).toBe(0);
    for (const lesson of lessonIds.slice(0, 2)) {
      const play = (await http(users[0], 'post', `lessons/${lesson}/play`, {}).expect(200)).body
        .data;
      const saved = (
        await http(users[0], 'post', `lessons/${lesson}/progress`, {
          playToken: play.playToken,
          positionSec: 51,
          durationSec: 1,
        }).expect(200)
      ).body.data;
      expect(saved.completed).toBe(true);
    }
    expect(
      (await http(users[0], 'get', 'me/skills').expect(200)).body.data.map(
        (r: { status: string }) => r.status,
      ),
    ).toEqual(['COMPLETED', 'COMPLETED']);
    expect((await http(users[2], 'get', 'me/skills').expect(200)).body.data).toEqual([]);
    expect(
      await db.client.checkIn.count({
        where: { userId: users[0], teamId: team, proof: 'LESSON_PROGRESS' },
      }),
    ).toBe(1);
    await db.client.lessonProgress.update({
      where: { userId_lessonId: { userId: users[0], lessonId: lessonIds[0] } },
      data: { positionSec: 1 },
    });
    await http(users[0], 'post', 'check-ins', {
      lessonId: lessonIds[0],
      method: 'VIDEO',
      completion: 100,
    }).expect(422);
    await db.client.lessonProgress.update({
      where: { userId_lessonId: { userId: users[0], lessonId: lessonIds[0] } },
      data: { positionSec: 51 },
    });

    expect(
      (await http(users[0], 'get', `courses/${courseId}/stages`).expect(200)).body.data[1].unlocked,
    ).toBe(true);
    expect(
      await db.client.activityEvent.count({
        where: {
          userId: users[0],
          type: 'lesson_completed',
          targetId: { in: lessonIds.slice(0, 2) },
        },
      }),
    ).toBe(2);
    await db.client.school.create({
      data: {
        id: disabledSchool,
        name: 'Disabled school fixture',
        aliases: [],
        regionCode: 'UNAVAILABLE',
        type: 'OTHER',
        source: 'TEST',
        status: 'DISABLED',
      },
    });
    await db.client.team.update({ where: { id: team }, data: { schoolId: disabledSchool } });
    const legacyPlay = (
      await http(users[0], 'post', `lessons/${legacyLesson}/play`, {}).expect(200)
    ).body.data;
    await http(users[0], 'post', `lessons/${legacyLesson}/progress`, {
      playToken: legacyPlay.playToken,
      positionSec: 4,
    }).expect(200);
    expect(
      await db.client.checkIn.count({
        where: { userId: users[0], scopeKey: 'SELF:' + users[0], proof: 'LESSON_PROGRESS' },
      }),
    ).toBe(1);
    await db.client.team.update({ where: { id: team }, data: { schoolId: null } });
    await db.client.lesson.update({
      where: { id: legacyLesson },
      data: { video: { provider: 'MOCK', status: 'READY', videoId: ulid() } },
    });
    const unknownDuration = (
      await http(users[0], 'post', `lessons/${legacyLesson}/play`, {}).expect(200)
    ).body.data;
    await http(users[0], 'post', `lessons/${legacyLesson}/progress`, {
      playToken: unknownDuration.playToken,
      positionSec: 1,
      durationSec: 1,
    }).expect(200);
    await http(users[0], 'post', 'check-ins', {
      lessonId: legacyLesson,
      method: 'VIDEO',
      completion: 100,
    }).expect(422);
  });
  test('workshop saves atomically, previews without attendance and verifies the currently published quiz', async () => {
    await access('FREE');
    const lesson = (
      await http(admin, 'post', 'lessons/workshop', {
        courseId,
        kind: 'VIDEO',
        title: { 'zh-CN': '片段试播' },
        tips: [' 放松 '],
        mistakes: ['抢拍'],
        stageId: stageIds[0],
      }).expect(201)
    ).body.data;
    lessonIds.push(lesson.id);
    expect(lesson).toMatchObject({ ready: false, tips: ['放松'] });
    const id = lesson.id;
    const url = 'lessons/' + id;
    await http(admin, 'patch', url + '/workshop', {
      version: lesson.version,
      kind: 'VIDEO',
      title: { 'zh-CN': '不应保存' },
      stageId: ulid(),
    }).expect(400);
    expect((await http(admin, 'get', url).expect(200)).body.data.title['zh-CN']).toBe('片段试播');
    const saved = (
      await http(admin, 'patch', url + '/workshop', {
        version: lesson.version,
        kind: 'VIDEO',
        title: { 'zh-CN': '节奏要领' },
        tips: ['第一拍迈左脚'],
      }).expect(200)
    ).body.data;
    await http(admin, 'patch', url + '/workshop', { version: lesson.version, kind: 'QUIZ' }).expect(
      409,
    );
    expect(saved).toMatchObject({ kind: 'VIDEO', stageId: stageIds[0], tips: ['第一拍迈左脚'] });
    const detached = (
      await http(admin, 'patch', url + '/workshop', {
        version: saved.version,
        kind: 'VIDEO',
        stageId: null,
      }).expect(200)
    ).body.data;
    expect(detached.stageId).toBeNull();
    await db.client.lesson.update({
      where: { id },
      data: {
        video: {
          provider: 'MOCK',
          status: 'READY',
          videoId: ulid(),
          durationSec: 95,
          uploadStartedAt: new Date().toISOString(),
        },
      },
    });
    const preview = await http(admin, 'get', url + '/video/preview').expect(200);
    expect(preview.body.data).not.toHaveProperty('playToken');
    expect(preview.body.data.mode).toBe('SIGNED');
    expect(await db.client.lessonProgress.count({ where: { lessonId: id } })).toBe(0);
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
        lessonId: id,
        format: 'XM_TIMELINE_V1',
        cues: [cue],
      }).expect(200)
    ).body.data;
    const path = 'timelines/' + draft.id;
    await http(users[2], 'get', url + '/timeline').expect(404);
    const first = (
      await http(admin, 'post', path + '/publish', { version: draft.version }).expect(200)
    ).body.data;
    expect(first.durationSec).toBe(95);
    expect((await http(users[2], 'get', url).expect(200)).body.data.durationSec).toBe(95);
    const { playToken } = (await http(users[2], 'post', url + '/play', {}).expect(200)).body.data;
    const finish = async (timelineVersion: number, answer: number) =>
      (
        await http(users[2], 'post', url + '/progress', {
          positionSec: 95,
          playToken,
          timelineVersion,
          quizAnswers: [answer],
        }).expect(200)
      ).body.data.completed;
    expect(await finish(first.version, 1)).toBe(false);
    await http(users[2], 'post', 'check-ins', {
      lessonId: id,
      method: 'VIDEO',
      completion: 100,
    }).expect(422);
    expect(await finish(first.version, 0)).toBe(true);
    const edit = (
      await http(admin, 'patch', path, {
        version: first.version,
        cues: [{ ...cue, atMs: 4500 }],
      }).expect(200)
    ).body.data;
    expect((await http(users[2], 'get', url + '/timeline').expect(200)).body.data.version).toBe(
      first.version,
    );
    const latest = (
      await http(admin, 'post', path + '/publish', { version: edit.version }).expect(200)
    ).body.data;
    expect(await finish(first.version, 0)).toBe(false);
    await http(users[2], 'post', 'check-ins', {
      lessonId: id,
      method: 'VIDEO',
      completion: 100,
    }).expect(422);
    expect(await finish(latest.version, 0)).toBe(true);
    const progress = await db.client.lessonProgress.findUniqueOrThrow({
      where: { userId_lessonId: { userId: users[2], lessonId: id } },
    });
    expect(progress.passedTimelineVersion).toBe(latest.version);
    expect(progress.passedAt).toBeInstanceOf(Date);
  });
  test('legacy lesson editing cannot move a paid video into a legacy free-to-login course', async () => {
    await access('PAID');
    const l = (
      await http(admin, 'post', 'lessons', { courseId, title: { 'zh-CN': '受限视频' } }).expect(201)
    ).body.data;
    lessonIds.push(l.id);
    await db.client.lesson.update({
      where: { id: l.id },
      data: { video: { provider: 'MOCK', status: 'READY', videoId: ulid(), durationSec: 4 } },
    });
    await db.client.role.update({
      where: { id: role },
      data: { permissions: ['course:read', 'course:write'] },
    });
    try {
      await http(admin, 'patch', `lessons/${l.id}/workshop`, {
        version: l.version,
        kind: 'QUIZ',
      }).expect(403);
      await http(admin, 'get', `lessons/${l.id}/video/preview`).expect(403);
      await http(admin, 'patch', `lessons/${l.id}`, {
        courseId: legacyId,
        version: l.version,
      }).expect(422);
      expect((await db.client.lesson.findUniqueOrThrow({ where: { id: l.id } })).courseId).toBe(
        courseId,
      );
      await http(users[0], 'post', `lessons/${l.id}/play`, {}).expect(403);
      await db.client.featureFlag.update({ where: { key: 'learning' }, data: { enabled: false } });
      await http(users[0], 'post', `lessons/${l.id}/play`, {}).expect(403);
    } finally {
      await db.client.featureFlag.update({ where: { key: 'learning' }, data: { enabled: true } });
      await db.client.role.update({ where: { id: role }, data: { permissions } });
      await access('FREE');
    }
  });
  test('teacher unlock stays within the current roster and deletion removes private learning facts', async () => {
    await http(users[0], 'post', `course-stages/${stageIds[1]}/unlock`, {
      userId: users[2],
      teamId: team,
      reason: 'not a coach',
    }).expect(403);
    await http(users[1], 'post', `course-stages/${stageIds[1]}/unlock`, {
      userId: users[2],
      teamId: team,
      reason: 'not in roster',
    }).expect(403);
    await http(users[1], 'post', `course-stages/${stageIds[1]}/unlock`, {
      userId: users[0],
      teamId: team,
      reason: '教师确认',
    }).expect(200);
    await http(admin, 'post', `course-stages/${stageIds[1]}/unlock`, {
      userId: users[2],
      reason: '人工核验',
    }).expect(200);
    await http(users[2], 'get', `lessons/${lessonIds[1]}/timeline`).expect(200);
    await db.client.user.update({ where: { id: users[0] }, data: { status: 'DELETION_PENDING' } });
    await db.client.accountDeletion.create({
      data: {
        id: ulid(),
        userId: users[0],
        status: 'PENDING',
        requestedAt: new Date(0),
        scheduledAt: new Date(0),
      },
    });
    await app.get(AccountDeletion).completeDue();
    expect(await db.client.skillProgress.count({ where: { userId: users[0] } })).toBe(0);
    expect(await db.client.stageUnlock.count({ where: { userId: users[0] } })).toBe(0);
    await db.client.role.update({ where: { id: role }, data: { permissions: [] } });
    await http(admin, 'get', 'skill-nodes').expect(403);
  });
});
