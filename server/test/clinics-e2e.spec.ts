import { INestApplication } from '@nestjs/common';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import 'reflect-metadata';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Sessions } from '../src/domain/auth/sessions';
import { deleteCommunityAccount } from '../src/domain/ecosystem/community-deletion';
import { CommunityProgress } from '../src/domain/ecosystem/community-progress';
import { CommunityModeration } from '../src/domain/ecosystem/moderation';
import { FeatureFlag, Prisma } from '../src/generated/prisma/client';
import { Db } from '../src/infra/prisma';
import { Env } from '../src/config/env';
import { Providers } from '../src/infra/providers';
import { CommunityProviders } from '../src/infra/community-providers';
import { DashscopeClinic } from '../src/infra/dashscope-clinic';
import { ResponseContract } from './support/openapi-contract';

describe('asynchronous clinic', () => {
  let app: INestApplication, db: Db, contract: ResponseContract, flags: FeatureFlag[];
  let session: string, submission: string, season: string, liveClinic: string, liveRoom: string;
  const run = ulid(),
    admin = ulid(),
    role = ulid(),
    team = ulid(),
    show = ulid(),
    work = ulid(),
    person = ulid();
  const [teacher, expert, member, stranger] = Array.from({ length: 4 }, () => ulid());
  const users = [teacher, expert, member, stranger],
    cookies: Record<string, string[]> = {};
  const skill = 'clinic-' + run,
    draftKey = randomUUID(),
    keys = ['community', 'graph', 'identity', 'live'];
  function http(
    who: string | null,
    method: 'get' | 'post' | 'patch',
    path: string,
    body?: object,
    key = randomUUID(),
  ) {
    const back = who === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path;
    const req = request(app.getHttpServer())
      [method](url)
      .set('Cookie', who ? cookies[who] : [])
      .set({
        Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
        'Idempotency-Key': key,
        'User-Agent': 'clinics-e2e',
      });
    if (body) req.send(body);
    return req.expect((r) => {
      if (r.status < 300) contract.assert(method, url.split('?')[0], r);
    });
  }
  async function approve(caseId: string) {
    const c = (await http(admin, 'get', 'moderation/cases/' + caseId).expect(200)).body.data;
    await http(admin, 'post', 'moderation/cases/' + caseId + '/decide', {
      version: c.version,
      decision: 'APPROVE',
      reason: '核对点评内容',
    }).expect(200);
  }
  const commentsPath = () => `comments?targetType=WORK&targetId=${work}&clinicSessionId=${session}`;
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
        username: 'clinic_' + run,
        displayName: 'Clinic test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: role,
        code: 'clinic_' + run,
        name: 'Clinic test',
        builtIn: false,
        permissions: [
          'ecosystem_live:read',
          'ecosystem_live:write',
          'ecosystem_community:read',
          'ecosystem_community:write',
          'ecosystem_moderation:read',
          'ecosystem_moderation:write',
        ],
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    for (const id of users) {
      await db.client.user.create({
        data: {
          id,
          nickname: '看片会测试',
          realName: '测试用户',
          locale: 'zh-CN',
          status: 'ACTIVE',
          birthDate: new Date('1990-01-01'),
          isMinor: false,
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      const persona = id === teacher ? 'TEACHER' : id === expert ? 'EXPERT' : 'ENTHUSIAST',
        proof = ulid();
      const verified = id === teacher || id === expert;
      if (verified)
        await db.client.verification.create({
          data: {
            id: proof,
            subjectType: 'USER',
            subjectId: id,
            type: persona,
            applicantId: id,
            evidenceFileIds: [],
            status: 'APPROVED',
            validTo: new Date(Date.now() + 86400000),
          },
        });
      await db.client.userPersona.create({
        data: {
          id: ulid(),
          userId: id,
          persona,
          primary: true,
          status: verified ? 'VERIFIED' : 'SELF_DECLARED',
          verificationId: verified ? proof : null,
        },
      });
    }
    await db.client.person.create({
      data: {
        id: person,
        slug: 'clinic-' + run.toLowerCase(),
        displayName: '看片会专家',
        userId: expert,
        isMinor: false,
        status: 'PUBLISHED',
        visibility: 'PUBLIC',
      },
    });
    await db.client.team.create({
      data: {
        id: team,
        slug: 'clinic-' + run.toLowerCase(),
        name: { 'zh-CN': '看片会测试团' },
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
        role: 'TEAM_COACH',
        scopeType: 'TEAM',
        scopeId: team,
        status: 'ACTIVE',
        assignedBy: admin,
      },
    });
    await db.client.teamMember.create({
      data: {
        id: ulid(),
        userId: member,
        teamId: team,
        role: 'MEMBER',
        status: 'CONFIRMED',
        joinMethod: 'ADMIN',
        fromYear: new Date().getFullYear(),
      },
    });
    season = ulid();
    await db.client.season.create({
      data: {
        id: season,
        year: 2196,
        name: { 'zh-CN': '看片会测试赛季' },
        isCurrent: false,
        notice: {},
        scheduleNote: {},
        status: 'PUBLISHED',
      },
    });
    await db.client.show.create({
      data: {
        id: show,
        teamId: team,
        seasonId: season,
        title: { 'zh-CN': '测试节目' },
        source: 'ADMIN',
        status: 'PUBLISHED',
      },
    });
    await db.client.work.create({
      data: {
        id: work,
        showId: show,
        teamId: team,
        seasonId: season,
        title: { 'zh-CN': '测试录像' },
        video: {
          provider: 'MOCK',
          videoId: ulid(),
          status: 'READY',
          durationSec: 120,
          uploadStartedAt: new Date().toISOString(),
        },
        status: 'DRAFT',
        featured: false,
      },
    });
    await db.client.skillNode.create({
      data: {
        id: ulid(),
        code: skill,
        name: '节拍测试',
        level: 'L1',
        sectionCode: 'brass',
        prerequisites: [],
      },
    });
    jest.spyOn(app.get(CommunityModeration), 'scanPending').mockResolvedValue();
    jest.spyOn(app.get(CommunityProgress), 'computeAll').mockResolvedValue();
    jest.spyOn(app.get(CommunityProgress), 'digestTick').mockResolvedValue();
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
        'clinics-e2e',
      );
    }
  });
  afterAll(async () => {
    try {
      const comments = await db.client.comment.findMany({
        where: { targetId: work },
        select: { id: true },
      });
      const cases = await db.client.moderationCase.findMany({
        where: {
          OR: [
            { authorUserId: { in: users } },
            { targetType: 'COMMENT', targetId: { in: comments.map((c) => c.id) } },
          ],
        },
        select: { id: true },
      });
      await db.client.opsTask.deleteMany({
        where: { refType: 'MODERATION_CASE', refId: { in: cases.map((c) => c.id) } },
      });
      await db.client.moderationCase.deleteMany({ where: { id: { in: cases.map((c) => c.id) } } });
      await db.client.comment.deleteMany({ where: { targetId: work } });
      await db.client.clinicSubmission.deleteMany({ where: { workId: work } });
      await db.client.clinicSession.deleteMany({
        where: { id: { in: [session, liveClinic].filter(Boolean) } },
      });
      if (liveRoom) {
        await db.client.liveAttendance.deleteMany({ where: { sessionId: liveRoom } });
        await db.client.liveSession.deleteMany({ where: { id: liveRoom } });
      }
      await db.client.work.deleteMany({ where: { id: work } });
      await db.client.show.deleteMany({ where: { id: show } });
      if (season) await db.client.season.deleteMany({ where: { id: season } });
      await db.client.skillNode.deleteMany({ where: { code: skill } });
      await db.client.teamMember.deleteMany({ where: { teamId: team } });
      await db.client.scopeRole.deleteMany({ where: { userId: { in: users } } });
      await db.client.team.deleteMany({ where: { id: team } });
      await db.client.person.deleteMany({ where: { id: person } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.activityEvent.deleteMany({ where: { userId: { in: users } } });
      await db.client.userPersona.deleteMany({ where: { userId: { in: users } } });
      await db.client.verification.deleteMany({ where: { applicantId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.auditLog.deleteMany({
        where: { OR: [{ ua: 'clinics-e2e' }, { adminId: admin }] },
      });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.adminRole.deleteMany({ where: { roleId: role } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      for (const key of keys) {
        const old = flags.find((f) => f.key === key);
        if (old)
          await db.client.featureFlag.update({ where: { key }, data: { enabled: old.enabled } });
        else await db.client.featureFlag.deleteMany({ where: { key } });
      }
    } finally {
      jest.restoreAllMocks();
      await app?.close();
    }
  });
  test('LIVE clinic binds a qualified host, admits certified viewers and closes every new grant', async () => {
    let room = (
      await http(admin, 'post', 'live-sessions', {
        title: 'LIVE clinic test',
        hostUserId: expert,
        assistantIds: [],
        audienceScope: { scopeType: 'PLATFORM', scopeId: 'PLATFORM' },
        startAt: new Date(Date.now() - 60000).toISOString(),
        endAt: new Date(Date.now() + 3600000).toISOString(),
        allowBulletComments: true,
        inviteOnlyMic: true,
        replayDownload: false,
        quizzes: [],
      }).expect(200)
    ).body.data;
    liveRoom = room.id;
    let clinic = (
      await http(admin, 'post', 'clinic-sessions', {
        title: 'LIVE clinic test',
        date: new Date().toISOString(),
        mode: 'LIVE',
        audience: 'EXPERTS_TEACHERS',
        expertPersonIds: [person],
        liveSessionId: liveRoom,
      }).expect(200)
    ).body.data;
    liveClinic = clinic.id;
    expect(clinic.liveSessionId).toBe(liveRoom);
    await http(expert, 'get', 'live/' + liveRoom).expect(403);
    await http(admin, 'post', `live-sessions/${liveRoom}/start`, { version: room.version }).expect(
      403,
    );
    clinic = (
      await http(admin, 'patch', 'clinic-sessions/' + liveClinic, {
        version: clinic.version,
        status: 'OPEN',
      }).expect(200)
    ).body.data;
    await http(teacher, 'get', 'live/' + liveRoom).expect(200);
    await http(stranger, 'get', 'live/' + liveRoom).expect(403);
    expect(
      (await http(stranger, 'get', 'live?q=LIVE%20clinic%20test').expect(200)).body.data.items.map(
        (r: { id: string }) => r.id,
      ),
    ).not.toContain(liveRoom);
    await http(admin, 'patch', 'live-sessions/' + liveRoom, {
      version: room.version,
      assistantIds: [stranger],
    }).expect(403);
    await http(teacher, 'post', `live/${liveRoom}/start`, { version: room.version }).expect(403);
    room = (
      await http(expert, 'post', `live/${liveRoom}/start`, { version: room.version }).expect(200)
    ).body.data;
    expect((await http(expert, 'post', `live/${liveRoom}/join`).expect(200)).body.data.role).toBe(
      'HOST',
    );
    expect((await http(teacher, 'post', `live/${liveRoom}/join`).expect(200)).body.data.role).toBe(
      'VIEWER',
    );
    await http(stranger, 'post', `live/${liveRoom}/join`).expect(403);
    await http(teacher, 'post', `clinics/${liveClinic}/submissions`, {
      showId: show,
      workId: work,
      questions: '现场回看这一拍',
      anchors: [{ startMs: 1000, endMs: 4000 }],
      visibility: 'TEAM',
    }).expect(200);
    await http(admin, 'patch', 'clinic-sessions/' + liveClinic, {
      version: clinic.version,
      audience: 'PUBLIC',
    }).expect(409);
    await db.client.verification.updateMany({
      where: { applicantId: teacher },
      data: { validTo: new Date(0) },
    });
    await http(teacher, 'post', `live/${liveRoom}/heartbeat`, {}).expect(403);
    await db.client.verification.updateMany({
      where: { applicantId: teacher },
      data: { validTo: new Date(Date.now() + 86400000) },
    });
    clinic = (
      await http(admin, 'patch', 'clinic-sessions/' + liveClinic, {
        version: clinic.version,
        status: 'CLOSED',
      }).expect(200)
    ).body.data;
    await http(expert, 'post', `live/${liveRoom}/join`).expect(403);
    await http(admin, 'post', `live-sessions/${liveRoom}/end`, { version: room.version }).expect(
      200,
    );
  }, 30000);
  test('teacher submits, expert reviews five anchors, teacher follows up and explicitly publishes', async () => {
    await db.client.featureFlag.update({ where: { key: 'community' }, data: { enabled: false } });
    await http(null, 'get', 'clinics').expect(403);
    await db.client.featureFlag.update({ where: { key: 'community' }, data: { enabled: true } });
    let s = (
      await http(admin, 'post', 'clinic-sessions', {
        title: '测试看片会',
        date: new Date().toISOString(),
        mode: 'ASYNC',
        audience: 'PUBLIC',
        expertPersonIds: [person],
      }).expect(200)
    ).body.data;
    session = s.id;
    await http(null, 'get', 'clinics/' + session).expect(404);
    s = (
      await http(admin, 'patch', 'clinic-sessions/' + session, {
        version: s.version,
        status: 'OPEN',
      }).expect(200)
    ).body.data;
    const input = {
      showId: show,
      workId: work,
      questions: '第一个预备拍怎样更稳？',
      anchors: [{ startMs: 1000, endMs: 4000, count: 8 }],
      visibility: 'TEAM',
    };
    await http(stranger, 'post', `clinics/${session}/submissions`, input).expect(403);
    const key = randomUUID();
    let r = (await http(teacher, 'post', `clinics/${session}/submissions`, input, key).expect(200))
      .body.data;
    submission = r.id;
    expect(
      (await http(teacher, 'post', `clinics/${session}/submissions`, input, key).expect(200)).body
        .data.id,
    ).toBe(submission);
    await http(stranger, 'get', 'clinic-submissions/' + submission).expect(404);
    await http(null, 'get', 'clinic-submissions/' + submission + '/play').expect(404);
    await http(member, 'get', 'clinic-submissions/' + submission + '/play').expect(200);
    r = (
      await http(admin, 'post', `clinic-submissions/${submission}/review`, {
        version: r.version,
        status: 'ACCEPTED',
      }).expect(200)
    ).body.data;
    await http(teacher, 'get', `clinic-submissions/${submission}/ai-draft`).expect(403);
    let draft = (
      await http(
        expert,
        'post',
        `clinic-submissions/${submission}/ai-draft`,
        undefined,
        draftKey,
      ).expect(200)
    ).body.data;
    expect(draft.provider).toBe('MOCK');
    expect(draft.points[0].anchor.startMs).toBe(1000);
    // Use the actual protocol adapter with invalid credentials and HTTP substitutes; no paid call.
    const env = app.get(Env),
      get = env.get.bind(env),
      vod = app.get(Providers).vod,
      originalVideo = (await db.client.work.findUniqueOrThrow({ where: { id: work } })).video,
      originalSign = vod.signAnalysisUrl;
    const currentVideo = originalVideo as Prisma.InputJsonObject;
    const envOverride = jest
      .spyOn(env, 'get')
      .mockImplementation((key) =>
        key === 'CLINIC_AI_MODE' ? 'DASHSCOPE' : key === 'VOD_PROVIDER' ? 'ALIYUN' : get(key),
      );
    vod.signAnalysisUrl = async () => ({
      url: 'https://vod.example.test/clip.mp4?auth_key=test',
      durationSec: 120,
      expiresAt: new Date(Date.now() + 300000),
    });
    const modelFetch = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>();
    const adapter = new DashscopeClinic(
      {
        baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        model: 'qwen-vl-max',
        apiKey: 'invalid-test-only',
      },
      modelFetch,
    );
    const generate = jest
      .spyOn(app.get(CommunityProviders).clinic, 'draft')
      .mockImplementation((value) => adapter.draft(value));
    try {
      await db.client.work.update({
        where: { id: work },
        data: { video: { ...currentVideo, provider: 'ALIYUN' } },
      });
      await db.client.clinicSubmission.update({
        where: { id: submission },
        data: { aiDraft: Prisma.DbNull },
      });
      modelFetch.mockImplementationOnce(async () => {
        // This separate write would wait on a held submission transaction during inference.
        await db.client.clinicSubmission.update({
          where: { id: submission },
          data: { updatedAt: new Date() },
        });
        return new globalThis.Response(
          JSON.stringify({
            choices: [
              {
                finish_reason: 'stop',
                message: {
                  content: JSON.stringify({
                    points: [
                      {
                        anchor: { startMs: 1000, endMs: 4000 },
                        body: '请专家核对左侧队列的间距。',
                      },
                    ],
                  }),
                },
              },
            ],
          }),
        );
      });
      draft = (await http(expert, 'post', `clinic-submissions/${submission}/ai-draft`).expect(200))
        .body.data;
      expect(draft.provider).toBe('DASHSCOPE');
      expect(draft.points[0].body).toContain('须专家核验');
      expect(
        (await db.client.clinicSubmission.findUniqueOrThrow({ where: { id: submission } })).status,
      ).toBe('ACCEPTED');
      const saved = (
        await db.client.clinicSubmission.findUniqueOrThrow({ where: { id: submission } })
      ).aiDraft;
      await db.client.clinicSubmission.update({
        where: { id: submission },
        data: { aiDraft: Prisma.DbNull },
      });
      modelFetch.mockRejectedValueOnce(Error('lost provider response'));
      await http(expert, 'post', `clinic-submissions/${submission}/ai-draft`).expect(503);
      const uncertain = await http(
        expert,
        'post',
        `clinic-submissions/${submission}/ai-draft`,
      ).expect(503);
      expect(uncertain.body.error.details.reason).toBe('CLINIC_AI_UNCERTAIN');
      expect(modelFetch).toHaveBeenCalledTimes(2);
      await db.client.clinicSubmission.update({
        where: { id: submission },
        data: { aiDraft: saved! },
      });
    } finally {
      envOverride.mockRestore();
      generate.mockRestore();
      vod.signAnalysisUrl = originalSign;
      await db.client.work.update({ where: { id: work }, data: { video: originalVideo! } });
    }
    expect(
      (await http(expert, 'get', `clinic-submissions/${submission}/ai-draft`).expect(200)).body
        .data,
    ).toEqual(draft);
    expect(
      (await http(admin, 'get', 'clinic-submissions/' + submission).expect(200)).body.data.aiDraft,
    ).toBeUndefined();
    const comment = {
      targetType: 'WORK',
      targetId: work,
      clinicSessionId: session,
      visibility: 'TEAM',
      skillTags: [skill],
    };
    await http(expert, 'post', 'comments', {
      ...comment,
      body: '越界时间',
      anchor: { startMs: 121000 },
    }).expect(422);
    let first = '';
    for (let i = 0; i < 5; i++) {
      const c = (
        await http(expert, 'post', 'comments', {
          ...comment,
          body: `预备拍点评 ${i + 1}`,
          anchor: { startMs: (i + 1) * 1000, count: i + 1, shapes: ['circle:10,10,20'] },
        }).expect(200)
      ).body.data;
      first ||= c.id;
      await approve(c.moderationCaseId);
    }
    const followup = (
      await http(teacher, 'post', 'comments', {
        ...comment,
        parentId: first,
        body: '这样调整后的呼吸顺序对吗？',
      }).expect(200)
    ).body.data;
    await approve(followup.moderationCaseId);
    expect((await http(member, 'get', commentsPath()).expect(200)).body.data.total).toBe(6);
    await http(stranger, 'get', commentsPath()).expect(404);
    r = (
      await http(expert, 'post', `clinic-submissions/${submission}/complete`, {
        version: r.version,
      }).expect(200)
    ).body.data;
    expect(r.reviewCount).toBe(5);
    expect(r.skillSummary).toEqual([{ code: skill, count: 6 }]);
    await http(teacher, 'post', `clinic-submissions/${submission}/publish`, {
      version: r.version,
      visibility: 'PUBLIC',
    }).expect(422);
    await db.client.work.update({
      where: { id: work },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
    await http(admin, 'patch', 'clinic-sessions/' + session, {
      version: s.version,
      status: 'PUBLISHED',
    }).expect(200);
    r = (
      await http(teacher, 'post', `clinic-submissions/${submission}/publish`, {
        version: r.version,
        visibility: 'PUBLIC',
      }).expect(200)
    ).body.data;
    expect(
      (await http(null, 'get', 'clinic-submissions?showId=' + show).expect(200)).body.data.items[0]
        .id,
    ).toBe(submission);
    expect(
      (
        await http(null, 'get', `clinic-submissions?showId=${show}&skillTag=${skill}`).expect(200)
      ).body.data.items.map((r: { id: string }) => r.id),
    ).toContain(submission);
    expect(
      (await http(null, 'get', `clinic-submissions?showId=${show}&skillTag=missing`).expect(200))
        .body.data.items,
    ).toEqual([]);
    expect(
      (
        await http(null, 'get', 'community/feed?type=CLINIC&sectionCode=brass').expect(200)
      ).body.data.items.map((x: { id: string }) => x.id),
    ).toContain(session);
    const publicComments = (
      await http(null, 'get', commentsPath() + '&skillTag=' + skill).expect(200)
    ).body.data;
    expect(publicComments.total).toBe(6);
    expect(publicComments.items[0].personaSnapshot.persona).toBe('EXPERT');
    expect(JSON.stringify(publicComments)).not.toContain('模拟初评');
    await http(null, 'get', `clinic-submissions/${submission}/play`).expect(200);
    await db.client.work.update({
      where: { id: work },
      data: { publishedAt: new Date(Date.now() + 86400000) },
    });
    await http(null, 'get', `clinic-submissions/${submission}/play`).expect(404);
    await db.client.work.update({ where: { id: work }, data: { publishedAt: new Date() } });
    await db.client.season.update({ where: { id: season }, data: { status: 'DRAFT' } });
    await http(null, 'get', commentsPath()).expect(404);
    expect(
      (
        await http(null, 'get', 'community/feed?type=CLINIC&sectionCode=brass').expect(200)
      ).body.data.items.map((x: { id: string }) => x.id),
    ).not.toContain(session);
    expect(
      (await http(null, 'get', 'clinic-submissions?showId=' + show).expect(200)).body.data.total,
    ).toBe(0);
    await db.client.season.update({ where: { id: season }, data: { status: 'PUBLISHED' } });
    await http(stranger, 'get', `clinic-submissions/${submission}/ai-draft`).expect(403);
    r = (
      await http(teacher, 'post', `clinic-submissions/${submission}/publish`, {
        version: r.version,
        visibility: 'TEAM',
      }).expect(200)
    ).body.data;
    await http(null, 'get', commentsPath()).expect(404);
    await http(null, 'get', `clinic-submissions/${submission}/play`).expect(404);
    expect(r.status).toBe('REVIEWED');
  }, 30000);
  test('revoked experts and former members lose private access; deleting the submitter removes private content', async () => {
    await db.client.verification.updateMany({
      where: { applicantId: expert },
      data: { validTo: new Date(0) },
    });
    await http(expert, 'get', `clinic-submissions/${submission}/ai-draft`).expect(404);
    await http(
      expert,
      'post',
      `clinic-submissions/${submission}/ai-draft`,
      undefined,
      draftKey,
    ).expect(404);
    await db.client.teamMember.updateMany({
      where: { userId: member, teamId: team },
      data: { status: 'REMOVED' },
    });
    await http(member, 'get', commentsPath()).expect(404);
    await db.client.$transaction((tx) => deleteCommunityAccount(tx, teacher));
    const row = await db.client.clinicSubmission.findUniqueOrThrow({ where: { id: submission } });
    expect(row.questions).toBe('已注销用户');
    expect(row.aiDraft).toBeNull();
    expect(row.anchors).toEqual([]);
    expect(row.status).toBe('DECLINED');
    expect(
      (await http(null, 'get', 'clinic-submissions?showId=' + show).expect(200)).body.data.total,
    ).toBe(0);
  });
});
