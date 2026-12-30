import { Env } from '../src/config/env';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import 'reflect-metadata';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Sessions } from '../src/domain/auth/sessions';
import { deleteCommunityAccount } from '../src/domain/ecosystem/community-deletion';
import { pendingObjectKey } from '../src/domain/files/files';
import { CommunityProgress } from '../src/domain/ecosystem/community-progress';
import { CommunityModeration } from '../src/domain/ecosystem/moderation';
import { AutomationRule, FeatureFlag } from '../src/generated/prisma/client';
import { Db } from '../src/infra/prisma';
import { Providers } from '../src/infra/providers';
import { CommunityProviders } from '../src/infra/community-providers';
import { ResponseContract } from './support/openapi-contract';

describe('community publishing and governance', () => {
  let app: INestApplication, db: Db, contract: ResponseContract, flags: FeatureFlag[];
  let automation: AutomationRule | null;
  let square: string, privateSpace: string, sectionSpace: string, question: string;
  let scan: () => Promise<void>, digest: (now?: Date) => Promise<void>;
  const run = ulid(),
    admin = ulid(),
    role = ulid(),
    keywordId = ulid(),
    team = ulid(),
    section = 'CM' + run;
  const users = Array.from({ length: 8 }, () => ulid()),
    answers: string[] = [],
    evidenceFiles: string[] = [],
    cookies: Record<string, string[]> = {};
  const keys = ['community', 'graph', 'identity', 'learning', 'operations', 'matching'];
  const perms = [
    'ecosystem_community:read',
    'ecosystem_community:write',
    'ecosystem_moderation:read',
    'ecosystem_moderation:write',
    'ecosystem_operations:read',
    'ecosystem_operations:write',
  ];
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
        'User-Agent': 'community-e2e',
      });
    if (body) req.send(body);
    return req.expect((res) => {
      if (res.status < 300) contract.assert(method, url.split('?')[0], res);
    });
  }
  async function moderationTask(
    refId: string,
    refType: 'MODERATION_CASE' | 'COMMUNITY_APPEAL' = 'MODERATION_CASE',
  ) {
    const { id } = await db.client.opsTask.findUniqueOrThrow({
      where: {
        source_refType_refId: { source: 'MODERATION', refType, refId },
      },
    });
    const view = (await http(admin, 'get', 'ops/tasks/' + id).expect(200)).body.data;
    expect(view).toMatchObject({ status: 'OPEN', refId, refType, canProcess: true });
    return { id, version: view.version as number };
  }
  function moderationBatch(
    tasks: { id: string; version: number }[],
    decision: 'APPROVE' | 'HIDE' | 'REJECT' = 'APPROVE',
  ) {
    return http(admin, 'post', 'ops/tasks/batch', {
      tasks,
      command: { action: 'DONE', version: tasks[0].version, decision, reason: '依据审核记录处理' },
    });
  }
  async function moderationCase(id: string) {
    return (await http(admin, 'get', 'moderation/cases/' + id).expect(200)).body.data;
  }
  const longReason = '依据'.repeat(100) + '。';
  async function expectClosed(task: { id: string; version: number }, reason?: string) {
    const { data } = (await http(admin, 'get', 'ops/tasks/' + task.id).expect(200)).body;
    expect(data).toMatchObject({
      status: 'DONE',
      version: task.version + 1,
      availableActions: [],
    });
    if (reason) {
      const logs = await db.client.auditLog.findMany({
        where: { action: 'ops.domain_complete', resourceType: 'ops_tasks', resourceId: task.id },
        select: { reason: true },
      });
      expect(logs).toEqual([{ reason: [...reason].slice(0, 200).join('') }]);
    }
  }
  async function personalCase(user: string, id: string) {
    return (await http(user, 'get', 'me/moderation-cases/' + id).expect(200)).body.data;
  }
  const decideCase = (id: string, version: number, decision: string) =>
    http(admin, 'post', 'moderation/cases/' + id + '/decide', {
      version,
      decision,
      reason: '测试审核依据',
    });
  async function decide(id: string, decision = 'APPROVE') {
    const c = await moderationCase(id);
    return (await decideCase(id, c.version, decision).expect(200)).body.data;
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
        username: 'community_' + run,
        displayName: 'Community test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: role,
        code: 'community_' + run,
        name: 'Community test',
        permissions: perms,
        builtIn: false,
      },
    });
    automation = await db.client.automationRule.findUnique({
      where: { key: 'moderation.autoHideReports' },
    });
    await db.client.automationRule.upsert({
      where: { key: 'moderation.autoHideReports' },
      create: {
        id: ulid(),
        key: 'moderation.autoHideReports',
        enabled: true,
        params: [{ key: 'policyKey', value: 'moderation.autoHideReports' }],
        updatedBy: admin,
      },
      update: { enabled: true },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    for (const [index, id] of users.entries()) {
      await db.client.user.create({
        data: {
          id,
          nickname: '社区用户' + index,
          realName: '测试用户',
          locale: 'zh-CN',
          status: 'ACTIVE',
          birthDate: new Date(index === 4 ? '2014-01-01' : '1990-01-01'),
          isMinor: index === 4,
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      if (index !== 0)
        await db.client.trustLevel.create({
          data: { userId: id, level: 2, points: 20, reasons: [], computedAt: new Date() },
        });
      const persona =
          index === 1 ? 'TEACHER' : index === 2 ? 'EXPERT' : index === 4 ? 'STUDENT' : 'ENTHUSIAST',
        proof = ulid();
      if (index === 1 || index === 2)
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
          status: index === 1 || index === 2 ? 'VERIFIED' : 'SELF_DECLARED',
          verificationId: index === 1 || index === 2 ? proof : null,
        },
      });
    }
    await db.client.expertSpecialty.create({
      data: { code: section, name: { 'zh-CN': '社区测试声部' }, enabled: true, track: true },
    });
    await db.client.team.create({
      data: {
        id: team,
        slug: 'community-' + run.toLowerCase(),
        name: { 'zh-CN': '社区测试团' },
        country: 'CN',
        city: { 'zh-CN': '北京' },
        type: 'SCHOOL',
        socials: [],
        status: 'DRAFT',
      },
    });
    await db.client.teamMember.create({
      data: {
        id: ulid(),
        teamId: team,
        userId: users[4],
        sectionCode: section,
        role: 'MEMBER',
        fromYear: 2026,
        status: 'CONFIRMED',
        joinMethod: 'ADMIN',
      },
    });
    const moderation = app.get(CommunityModeration),
      progress = app.get(CommunityProgress);
    scan = moderation.scanPending.bind(moderation);
    digest = progress.digestTick.bind(progress);
    jest.spyOn(moderation, 'scanPending').mockResolvedValue();
    jest.spyOn(progress, 'computeAll').mockResolvedValue();
    jest.spyOn(progress, 'digestTick').mockResolvedValue();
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
        'community-e2e',
      );
    }
    square = (await db.client.space.findUniqueOrThrow({ where: { code: 'general' } })).id;
    privateSpace = (
      await http(admin, 'post', 'spaces', {
        code: 'community-' + run.toLowerCase(),
        name: '测试私密分区',
        kind: 'PROJECT',
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
        tier: 'INTERNAL',
        sort: 0,
      }).expect(200)
    ).body.data.id;
    sectionSpace = (
      await http(admin, 'post', 'spaces', {
        code: 'section-' + run.toLowerCase(),
        name: '测试声部',
        kind: 'SECTION',
        scopeType: 'TEAM',
        scopeId: team,
        sectionCode: section,
        tier: 'INTERNAL',
        sort: 0,
      }).expect(200)
    ).body.data.id;
  });
  afterAll(async () => {
    try {
      const posts = await db.client.communityPost.findMany({
        where: { authorUserId: { in: users } },
        select: { id: true },
      });
      const cases = await db.client.moderationCase.findMany({
        where: {
          OR: [
            { authorUserId: { in: users } },
            { targetType: 'POST', targetId: { in: posts.map((p) => p.id) } },
          ],
        },
        select: { id: true },
      });
      const appeals = await db.client.communityAppeal.findMany({
        where: { userId: { in: users } },
        select: { id: true },
      });
      await db.client.opsTask.deleteMany({
        where: {
          OR: [
            { refType: 'MODERATION_CASE', refId: { in: cases.map((c) => c.id) } },
            { refType: 'COMMUNITY_APPEAL', refId: { in: appeals.map((a) => a.id) } },
          ],
        },
      });
      await db.client.communityAppeal.deleteMany({ where: { userId: { in: users } } });
      for (const file of await db.client.file.findMany({ where: { id: { in: evidenceFiles } } })) {
        await app.get(Providers).storage.deleteObject(file.bucket, file.objectKey);
        await app
          .get(Providers)
          .storage.deleteObject(file.bucket, pendingObjectKey(file.objectKey));
      }
      await db.client.file.deleteMany({ where: { id: { in: evidenceFiles } } });
      await db.client.communityReport.deleteMany({ where: { reporterUserId: { in: users } } });
      await db.client.sanction.deleteMany({ where: { userId: { in: users } } });
      await db.client.moderationCase.deleteMany({ where: { id: { in: cases.map((c) => c.id) } } });
      await db.client.moderationKeyword.deleteMany({ where: { id: keywordId } });
      await db.client.reaction.deleteMany({ where: { userId: { in: users } } });
      await db.client.comment.deleteMany({ where: { authorUserId: { in: users } } });
      await db.client.entityTag.deleteMany({
        where: { contentType: 'POST', contentId: { in: posts.map((p) => p.id) } },
      });
      await db.client.communityPost.deleteMany({ where: { authorUserId: { in: users } } });
      await db.client.spaceMember.deleteMany({ where: { userId: { in: users } } });
      await db.client.space.deleteMany({
        where: { id: { in: [privateSpace, sectionSpace].filter(Boolean) } },
      });
      await db.client.contributionLedger.deleteMany({ where: { userId: { in: users } } });
      await db.client.learningCredit.deleteMany({ where: { userId: { in: users } } });
      await db.client.trustLevel.deleteMany({ where: { userId: { in: users } } });
      await db.client.communityDigest.deleteMany({ where: { userId: { in: users } } });
      await db.client.follow.deleteMany({ where: { userId: { in: users } } });
      await db.client.scopeRole.deleteMany({ where: { userId: { in: users } } });
      await db.client.userPersona.deleteMany({ where: { userId: { in: users } } });
      await db.client.verification.deleteMany({ where: { applicantId: { in: users } } });
      await db.client.teamMember.deleteMany({ where: { teamId: team } });
      const homework = await db.client.homework.findMany({
        where: { scopeId: team },
        select: { id: true },
      });
      const submissions = await db.client.homeworkSubmission.findMany({
        where: { homeworkId: { in: homework.map((h) => h.id) } },
        select: { id: true },
      });
      await db.client.comment.deleteMany({
        where: {
          targetType: 'HOMEWORK_SUBMISSION',
          targetId: { in: submissions.map((v) => v.id) },
        },
      });
      await db.client.homeworkSubmission.deleteMany({
        where: { homeworkId: { in: homework.map((h) => h.id) } },
      });
      await db.client.homework.deleteMany({ where: { scopeId: team } });
      await db.client.team.deleteMany({ where: { id: team } });
      await db.client.expertSpecialty.deleteMany({ where: { code: section } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.activityEvent.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.auditLog.deleteMany({
        where: { OR: [{ ua: 'community-e2e' }, { adminId: admin }] },
      });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.adminRole.deleteMany({ where: { roleId: role } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      if (automation)
        await db.client.automationRule.update({
          where: { id: automation.id },
          data: { enabled: automation.enabled },
        });
      else
        await db.client.automationRule.deleteMany({
          where: { key: 'moderation.autoHideReports', updatedBy: admin },
        });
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
  test('read-only and invited scopes also apply to direct requests and clear after rollback', async () => {
    const values = app.get(Env).values;
    const original = { ...values };
    try {
      values.COMMUNITY_READ_ONLY = 'true';
      const spaces = (await http(users[0], 'get', 'spaces').expect(200)).body.data.items;
      expect(spaces.every((space: { canWrite: boolean }) => !space.canWrite)).toBe(true);
      await http(users[0], 'post', 'posts', {}).expect(403);
      await http(users[0], 'post', 'comments', {}).expect(403);
      await http(users[0], 'post', 'reactions', {}).expect(403);
      await http(users[0], 'post', 'uploads/policy', {
        purpose: 'COMMUNITY_IMAGE',
        fileName: 'image.png',
        contentType: 'image/png',
        size: 64,
      }).expect(403);
      await http(null, 'get', 'community/feed').expect(200);
      values.COMMUNITY_READ_ONLY = 'false';
      values.USER_WRITE_MODE = 'INVITED';
      values.USER_WRITE_IDS = users[1];
      await http(users[0], 'post', 'posts', {}).expect(403);
      await http(users[1], 'post', 'posts', {}).expect(400);
      await http(null, 'post', 'auth/register-student', {}).expect(403);
      await http(null, 'post', 'auth/oauth/wechat/login', {}).expect(403);
      await http(users[0], 'post', 'orders', {}).expect(403);
      const flags = (await http(users[0], 'get', 'features').expect(200)).body.data;
      expect(flags.find((row: { key: string }) => row.key === 'community').writeEnabled).toBe(
        false,
      );
    } finally {
      for (const key of ['USER_WRITE_MODE', 'USER_WRITE_IDS', 'COMMUNITY_READ_ONLY']) {
        if (original[key] === undefined) delete values[key];
        else values[key] = original[key];
      }
    }
  });

  test('FR-48 and FR-49 unified feed paginates visible questions and isolates following, private and moderated content', async () => {
    const q1 = ulid(),
      q2 = ulid(),
      hidden = ulid(),
      privateId = ulid(),
      a1 = ulid(),
      a2 = ulid();
    const stamp = new Date('2090-01-01T00:00:00Z');
    const post = (id: string, type: string, user: string, parentId: string | null = null) => ({
      id,
      type,
      authorUserId: user,
      parentId,
      spaceId: square,
      title: '内容流测试',
      body: '回答要点，保留中文标点。',
      personaSnapshot: {
        userId: user,
        persona: 'STUDENT',
        verificationStatus: 'SELF_DECLARED',
        displayName: '测试昵称',
        scopeRoles: [],
        capturedAt: stamp.toISOString(),
      },
      structured: {},
      fileIds: [],
      visibility: 'PUBLIC',
      status: 'PUBLISHED',
      createdAt: stamp,
    });
    await db.client.communityPost.createMany({
      data: [
        post(q1, 'QUESTION', users[0]),
        post(q2, 'QUESTION', users[4]),
        { ...post(hidden, 'QUESTION', users[0]), status: 'HIDDEN' },
        { ...post(privateId, 'QUESTION', users[0]), spaceId: privateSpace, visibility: 'PRIVATE' },
        { ...post(a1, 'ANSWER', users[2], q1), usefulCount: 2 },
        { ...post(a2, 'ANSWER', users[1], q1), usefulCount: 20 },
      ],
    });
    await db.client.communityPost.update({ where: { id: q1 }, data: { acceptedAnswerId: a1 } });
    const first = await http(
      null,
      'get',
      'community/feed?tab=latest&type=QUESTION&pageSize=1',
    ).expect(200);
    expect(first.headers['cache-control']).toBe('public, max-age=15');
    const next = await http(
      null,
      'get',
      'community/feed?tab=latest&type=QUESTION&pageSize=1&cursor=' + first.body.data.nextCursor,
    ).expect(200);
    const items = [first.body.data.items[0], next.body.data.items[0]];
    expect(items.map((x) => x.id).sort()).toEqual([q1, q2].sort());
    const answer = items.find((x) => x.id === q1).topAnswer;
    expect(answer).toMatchObject({ accepted: true, usefulCount: 2, verified: true });
    expect(items.find((x) => x.id === q1).stats.answers).toBe(2);
    expect(items.find((x) => x.id === q2).author.displayName).toBe('社**');
    await db.client.communityPost.update({
      where: { id: q1 },
      data: { structured: { sectionCode: section }, usefulCount: 50 },
    });
    const filtered = (
      await http(null, 'get', 'community/feed?type=QUESTION&sectionCode=' + section).expect(200)
    ).body.data;
    expect(filtered.items.map((x: { id: string }) => x.id)).toEqual([q1]);
    expect(
      (await http(null, 'get', 'community/feed?spaceCode=does-not-exist').expect(200)).body.data
        .items,
    ).toEqual([]);
    const ranked = (await http(null, 'get', 'community/feed?type=QUESTION&pageSize=1').expect(200))
      .body.data;
    expect(ranked.items[0].id).toBe(q1);
    await http(
      users[3],
      'get',
      'community/feed?type=QUESTION&pageSize=1&cursor=' + ranked.nextCursor,
    ).expect(400);
    await http(
      null,
      'get',
      'community/feed?type=QUESTION&sectionCode=' + section + '&cursor=' + ranked.nextCursor,
    ).expect(400);
    await db.client.communityPost.update({ where: { id: q2 }, data: { status: 'HIDDEN' } });
    const hiddenPage = (
      await http(
        null,
        'get',
        'community/feed?type=QUESTION&pageSize=1&cursor=' + ranked.nextCursor,
      ).expect(200)
    ).body.data;
    expect(hiddenPage.items.some((x: { id: string }) => x.id === q2)).toBe(false);
    expect(hiddenPage.items.some((x: { id: string }) => x.id === q1)).toBe(false);
    await db.client.communityPost.update({ where: { id: q2 }, data: { status: 'PUBLISHED' } });
    await db.client.communityPost.update({ where: { id: a1 }, data: { status: 'HIDDEN' } });
    const changed = await http(null, 'get', 'community/feed?type=QUESTION').expect(200);
    expect(
      changed.body.data.items.find((x: { id: string }) => x.id === q1).topAnswer,
    ).toMatchObject({ accepted: false, usefulCount: 20 });
    await db.client.follow.create({
      data: { id: ulid(), userId: users[3], targetType: 'POST', targetId: q1 },
    });
    const following = await http(users[3], 'get', 'community/feed?tab=following').expect(200);
    expect(following.headers['cache-control']).toBe('private, no-store');
    expect(following.body.data.items.map((x: { id: string }) => x.id)).toEqual([q1]);
    for (const path of ['questions', 'spaces/general/posts']) {
      const response = await http(null, 'get', path + '?q=内容流测试').expect(200);
      const rows = response.body.data.items;
      expect(rows.find((x: { id: string }) => x.id === q1)).toMatchObject({
        answerCount: 1,
        topAnswer: { accepted: false, usefulCount: 20 },
      });
      expect(rows.find((x: { id: string }) => x.id === q2)).toMatchObject({
        answerCount: 0,
        topAnswer: null,
      });
      expect(rows.map((x: { id: string }) => x.id)).not.toEqual(expect.arrayContaining([hidden]));
      expect(rows.map((x: { id: string }) => x.id)).not.toContain(privateId);
    }
    const oldFeed = await http(users[3], 'get', 'feed').expect(200);
    expect(
      oldFeed.body.data.items.find((x: { id: string }) => x.id === q1).topAnswer,
    ).toMatchObject({ accepted: false, usefulCount: 20 });
    await http(null, 'get', 'community/feed?tab=following').expect(401);
    await http(null, 'get', 'community/feed?cursor=invalid').expect(400);
    await http(null, 'get', 'community/feed?type=SECRET').expect(400);
    const mixed = await http(users[4], 'get', 'community/feed').expect(200);
    expect(
      mixed.body.data.items.some((x: { id: string }) => [hidden, privateId].includes(x.id)),
    ).toBe(false);
  });
  test('pre-reviews new authors, ranks three personas and records acceptance exactly once', async () => {
    await db.client.team.update({
      where: { id: team },
      data: { status: 'PUBLISHED', name: { 'zh-CN': '社区测试团', en: 'Community team' } },
    });
    await db.client.featureFlag.update({ where: { key: 'community' }, data: { enabled: false } });
    await http(null, 'get', 'spaces').expect(403);
    await http(admin, 'get', 'spaces').expect(200);
    await db.client.featureFlag.update({ where: { key: 'community' }, data: { enabled: true } });
    const post = (
      await http(users[0], 'post', 'posts', {
        spaceId: square,
        type: 'QUESTION',
        title: '如何稳定预备拍？',
        body: '室外排练：容易抢拍，怎么练？（练习）',
        visibility: 'PUBLIC',
        structured: { sectionCode: 'brass', scene: '室外排练' },
        entityTags: [{ entityType: 'TEAM', entityId: team }],
      }).expect(200)
    ).body.data;
    question = post.id;
    expect(post.title).toBe('如何稳定预备拍？');
    expect(post.body).toBe('室外排练：容易抢拍，怎么练？（练习）');
    expect(post.status).toBe('PENDING_REVIEW');
    await http(null, 'get', 'posts/' + question).expect(404);
    const pendingScan = jest
      .spyOn(app.get(CommunityProviders).safety, 'inspect')
      .mockResolvedValue({
        provider: 'ALIYUN',
        verdict: 'REVIEW',
        reason: 'SCAN_PENDING',
        pending: true,
      });
    try {
      await scan();
      expect(
        (await db.client.moderationCase.findUniqueOrThrow({ where: { id: post.moderationCaseId } }))
          .machineVerdict,
      ).toBeNull();
      await http(null, 'get', 'posts/' + question).expect(404);
    } finally {
      pendingScan.mockRestore();
    }
    await scan();
    expect(
      (await http(admin, 'get', 'moderation/cases/' + post.moderationCaseId).expect(200)).body.data,
    ).toMatchObject({ machineVerdict: 'MOCK:PASS', status: 'OPEN' });
    await decide(post.moderationCaseId);
    expect(
      (await http(null, 'get', 'posts/' + question + '?lang=en').expect(200)).body.data
        .entityTags[0],
    ).toMatchObject({
      entityType: 'TEAM',
      slug: 'community-' + run.toLowerCase(),
      name: 'Community team',
    });
    await db.client.team.update({ where: { id: team }, data: { status: 'DRAFT' } });
    expect(
      (await http(null, 'get', 'posts/' + question + '?lang=en').expect(200)).body.data.entityTags,
    ).toEqual([]);
    for (const user of [users[1], users[2], users[3]]) {
      const answer = (
        await http(user, 'post', 'posts/' + question + '/answers', {
          body: '建议：使用节拍器，先慢练。',
        }).expect(200)
      ).body.data;
      expect(answer.body).toBe('建议：使用节拍器，先慢练。');
      answers.push(answer.id);
    }
    await scan();
    const detail = (await http(null, 'get', 'posts/' + question).expect(200)).body.data;
    expect(detail.answers.map((a: { id: string }) => a.id)).toEqual([
      answers[1],
      answers[0],
      answers[2],
    ]);
    await http(users[3], 'post', 'posts/' + question + '/accept/' + answers[2]).expect(403);
    for (let i = 0; i < 2; i++)
      await http(users[0], 'post', 'posts/' + question + '/accept/' + answers[1]).expect(200);
    expect(await db.client.learningCredit.count({ where: { refId: answers[1] } })).toBe(1);
    expect(
      await db.client.notification.count({ where: { userId: users[0], key: 'question_answered' } }),
    ).toBe(1);
    await http(users[0], 'patch', 'posts/' + question, {
      version: post.version,
      body: '旧版本',
    }).expect(409);
    const reaction = { targetType: 'POST', targetId: answers[0], kind: 'USEFUL' };
    for (let i = 0; i < 2; i++)
      expect(
        (await http(users[0], 'post', 'reactions', reaction).expect(200)).body.data.count,
      ).toBe(1);
    await http(users[1], 'post', 'reactions', reaction).expect(403);
    await http(users[3], 'post', 'reactions', { ...reaction, kind: 'EXPERT_ENDORSE' }).expect(403);
    await http(users[2], 'post', 'reactions', { ...reaction, kind: 'EXPERT_ENDORSE' }).expect(200);
    const mine = (await http(users[0], 'get', 'posts/' + question).expect(200)).body.data;
    expect(mine.viewerReactions).toEqual([]);
    expect(mine.answers.find((a: { id: string }) => a.id === answers[0]).viewerReactions).toEqual([
      'USEFUL',
    ]);
    const endorsed = (await http(users[2], 'get', 'posts/' + answers[0]).expect(200)).body.data;
    expect(endorsed.viewerReactions).toEqual(['EXPERT_ENDORSE']);
    const anonymous = (await http(null, 'get', 'posts/' + question).expect(200)).body.data;
    expect(anonymous.viewerReactions).toEqual([]);
    expect(
      anonymous.answers.every((a: { viewerReactions: string[] }) => a.viewerReactions.length === 0),
    ).toBe(true);
    await http(users[3], 'post', 'reactions', {
      targetType: 'POST',
      targetId: question,
      kind: 'LIKE',
    }).expect(200);
    const listed = (await http(users[3], 'get', 'spaces/' + square + '/posts').expect(200)).body
      .data.items;
    expect(listed.find((r: { id: string }) => r.id === question).viewerReactions).toEqual(['LIKE']);
    expect(
      (await http(null, 'get', 'questions/similar?q=预备拍').expect(200)).body.data.items.some(
        (r: { id: string }) => r.id === question,
      ),
    ).toBe(true);
    const suggestionIds = Array.from({ length: 4 }, () => ulid());
    await db.client.communityPost.createMany({
      data: suggestionIds.map((id, i) => ({
        id,
        spaceId: square,
        type: 'QUESTION',
        authorUserId: users[0],
        personaSnapshot: post.personaSnapshot,
        title: '如何保持行进时的预备拍稳定',
        body: '一起练习',
        structured: {},
        fileIds: [],
        visibility: i === 3 ? 'PRIVATE' : 'PUBLIC',
        status: i === 1 ? 'HIDDEN' : i === 2 ? 'REMOVED' : 'PUBLISHED',
      })),
    });
    for (const [q, firstId] of [
      ['预备拍稳定 怎么练', question],
      ['行进，预备拍', suggestionIds[0]],
    ]) {
      const items = (
        await http(null, 'get', 'questions/similar?q=' + encodeURIComponent(q)).expect(200)
      ).body.data.items;
      expect(items[0].id).toBe(firstId);
      expect(items.some((r: { id: string }) => r.id === suggestionIds[0])).toBe(true);
      expect(items.some((r: { id: string }) => suggestionIds.slice(1).includes(r.id))).toBe(false);
    }
    const comment = (
      await http(users[3], 'post', 'comments', {
        targetType: 'POST',
        targetId: question,
        body: '第三拍：先慢练，别急。',
        visibility: 'PUBLIC',
        anchor: { startMs: 2000, count: 3 },
      }).expect(200)
    ).body.data;
    expect(comment.body).toBe('第三拍：先慢练，别急。');
    await scan();
    expect(
      (
        await http(null, 'get', 'comments?targetType=POST&targetId=' + question).expect(200)
      ).body.data.items.some((r: { id: string }) => r.id === comment.id),
    ).toBe(true);
    await http(users[0], 'patch', 'comments/' + comment.id, {
      version: comment.version,
      body: '越权',
    }).expect(404);
    await http(users[3], 'delete', 'comments/' + comment.id).expect(200);
    expect(
      (await http(null, 'get', 'comments?targetType=POST&targetId=' + question).expect(200)).body
        .data.total,
    ).toBe(0);
  });
  test('FR-39 preserves original text while matching full-width safety terms', async () => {
    const term = 'fr39-' + run;
    await db.client.moderationKeyword.create({
      data: { id: keywordId, term, action: 'HIDE', enabled: true },
    });
    const body =
      '保留标点：' +
      term.replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)) +
      '，［ｍｏｃｋ：ｂｌｏｃｋ］';
    const row = (
      await http(users[0], 'post', 'posts', {
        spaceId: square,
        type: 'QUESTION',
        title: '全角文字比较',
        body,
        visibility: 'PUBLIC',
      }).expect(200)
    ).body.data;
    expect(row).toMatchObject({ body, status: 'HIDDEN' });
    const blocked = (
      await http(users[0], 'post', 'posts', {
        spaceId: square,
        type: 'UPDATE',
        body: '待机审内容 [mock:block]',
        visibility: 'PUBLIC',
      }).expect(200)
    ).body.data;
    expect(blocked.status).toBe('PENDING_REVIEW');
    expect(await personalCase(users[0], row.moderationCaseId)).toMatchObject({ canAppeal: true });
    expect(await personalCase(users[0], blocked.moderationCaseId)).toMatchObject({
      canAppeal: false,
    });
    const oldTask = await moderationTask(blocked.moderationCaseId);
    const oldHidden = await moderationTask(row.moderationCaseId);
    await scan();
    const moderation = await db.client.moderationCase.findUniqueOrThrow({
      where: { id: row.moderationCaseId },
    });
    expect(moderation).toMatchObject({
      trigger: 'KEYWORD',
      original: '全角文字比较\n' + body,
      machineVerdict: 'MOCK:BLOCK',
    });
    const current = await moderationTask(blocked.moderationCaseId);
    const hidden = await moderationTask(row.moderationCaseId);
    expect(current.version).toBe(oldTask.version + 1);
    expect(hidden.version).toBe(oldHidden.version + 1);
    const countNotices = () =>
      db.client.notification.count({ where: { userId: users[0], key: 'moderation_result' } });
    const before = await countNotices();
    await moderationBatch([hidden, oldTask]).expect(409);
    expect(await countNotices()).toBe(before);
    for (const p of [blocked, row]) {
      expect(
        (await db.client.communityPost.findUniqueOrThrow({ where: { id: p.id } })).status,
      ).toBe('HIDDEN');
      await http(null, 'get', 'posts/' + p.id).expect(404);
      const mine = (await http(users[0], 'get', 'me/moderation-cases?targetId=' + p.id).expect(200))
        .body.data.items;
      expect(mine).toContainEqual(
        expect.objectContaining({ id: p.moderationCaseId, canAppeal: true }),
      );
    }
    expect(await moderationTask(row.moderationCaseId)).toEqual(hidden);
    expect(await moderationTask(blocked.moderationCaseId)).toEqual(current);
    await moderationBatch([current], 'HIDE').expect(200);
    expect(await countNotices()).toBe(before + 1);
    await http(null, 'get', 'posts/' + blocked.id).expect(404);
    await http(users[0], 'delete', 'posts/' + row.id).expect(200);
    expect(await personalCase(users[0], row.moderationCaseId)).toMatchObject({
      status: 'SUPERSEDED',
      canAppeal: false,
    });
    await http(users[0], 'post', 'moderation-cases/' + row.moderationCaseId + '/appeal', {
      text: '删除前打开的旧表单',
    }).expect(422);
  });

  test('keeps private/minor audiences and moderator decisions within current scope', async () => {
    await http(users[4], 'post', 'posts', {
      spaceId: square,
      type: 'UPDATE',
      body: '未成年人公开投稿',
      visibility: 'PUBLIC',
    }).expect(403);
    const post = (
      await http(users[4], 'post', 'posts', {
        spaceId: sectionSpace,
        type: 'QUESTION',
        title: '本声部问题',
        body: '请老师指导',
        visibility: 'TEAM',
      }).expect(200)
    ).body.data;
    expect(post.personaSnapshot.displayName).toBe('社**');
    await decide(post.moderationCaseId);
    await http(users[3], 'get', 'posts/' + post.id).expect(404);
    await http(null, 'get', 'comments?targetType=POST&targetId=' + post.id).expect(404);
    const h = await db.client.homework.create({
      data: {
        id: ulid(),
        scopeType: 'TEAM',
        scopeId: team,
        title: '私有作业',
        instructions: '内部点评',
        kind: 'CHECKIN',
        dueAt: new Date(Date.now() + 3600000),
        createdBy: admin,
        creatorType: 'admin',
      },
    });
    const submission = await db.client.homeworkSubmission.create({
      data: {
        id: ulid(),
        homeworkId: h.id,
        userId: users[4],
        retainUntil: new Date(Date.now() + 86400000),
      },
    });
    await db.client.comment.create({
      data: {
        id: ulid(),
        targetType: 'HOMEWORK_SUBMISSION',
        targetId: submission.id,
        authorAdminId: admin,
        body: '私有作业点评',
        visibility: 'PARTIES',
        skillTags: [],
        personaSnapshot: { displayName: '老师' },
      },
    });
    await http(
      users[3],
      'get',
      'comments?targetType=HOMEWORK_SUBMISSION&targetId=' + submission.id,
    ).expect(404);
    expect(
      (
        await http(
          users[4],
          'get',
          'comments?targetType=HOMEWORK_SUBMISSION&targetId=' + submission.id,
        ).expect(200)
      ).body.data.total,
    ).toBe(1);
    await db.client.teamMember.updateMany({
      where: { userId: users[4], teamId: team },
      data: { status: 'LEFT' },
    });
    await http(users[4], 'get', 'posts/' + post.id).expect(404);
    const member = (
      await http(admin, 'post', 'spaces/' + privateSpace + '/members', {
        userId: users[3],
        role: 'MEMBER',
      }).expect(200)
    ).body.data;
    const privatePost = (
      await http(users[3], 'post', 'posts', {
        spaceId: privateSpace,
        type: 'UPDATE',
        body: '内部交流',
        visibility: 'TEAM',
      }).expect(200)
    ).body.data;
    expect(privatePost.status).toBe('PUBLISHED');
    await http(null, 'get', 'posts/' + privatePost.id).expect(404);
    await http(users[0], 'get', 'posts/' + privatePost.id).expect(404);
    await http(admin, 'patch', 'spaces/' + privateSpace + '/members/' + member.id, {
      version: member.version,
      status: 'REMOVED',
    }).expect(200);
    await http(users[3], 'get', 'posts/' + privatePost.id).expect(404);
    await db.client.scopeRole.create({
      data: {
        id: ulid(),
        userId: users[1],
        role: 'MODERATOR',
        scopeType: 'SPACE',
        scopeId: square,
        status: 'ACTIVE',
        assignedBy: admin,
      },
    });
    const squareCanModerate = async (actor: string | null) =>
      (
        (await http(actor, 'get', 'spaces?pageSize=100').expect(200)).body.data.items as {
          id: string;
          canModerate: boolean;
        }[]
      ).find((s) => s.id === square)?.canModerate;
    expect(await squareCanModerate(users[1])).toBe(true);
    expect(await squareCanModerate(users[0])).toBe(false);
    expect(await squareCanModerate(users[4])).toBe(false);
    expect(await squareCanModerate(null)).toBe(false);
    await db.client.spaceMember.create({
      data: { id: ulid(), spaceId: square, userId: users[1], role: 'MEMBER', status: 'REMOVED' },
    });
    expect(await squareCanModerate(users[1])).toBe(false);
    await http(users[1], 'get', 'spaces/' + square + '/moderation-cases').expect(403);
    await db.client.spaceMember.deleteMany({
      where: { spaceId: square, userId: users[1] },
    });
    const pending = (
      await http(users[0], 'post', 'posts', {
        spaceId: square,
        type: 'UPDATE',
        body: '版主审核',
        visibility: 'PUBLIC',
      }).expect(200)
    ).body.data;
    await db.client.communityReport.createMany({
      data: [
        {
          id: ulid(),
          targetType: 'POST',
          targetId: pending.id,
          reporterUserId: users[2],
          reason: 'FR-61 测试举报一',
          caseId: pending.moderationCaseId,
          qualified: false,
        },
        {
          id: ulid(),
          targetType: 'POST',
          targetId: pending.id,
          reporterUserId: users[3],
          reason: 'FR-61 测试举报二',
          caseId: pending.moderationCaseId,
          qualified: true,
        },
      ],
    });
    const queue = (
      await http(users[1], 'get', 'spaces/' + square + '/moderation-cases').expect(200)
    ).body.data;
    const c = queue.items.find((r: { id: string }) => r.id === pending.moderationCaseId);
    expect(c.createdAt).toEqual(expect.any(String));
    expect(c.author).toEqual({ userId: users[0], name: '社区用户0', isMinor: false });
    expect(c.reportCount).toBe(2);
    expect(c.escalatedAt).toBeNull();
    expect(c).not.toHaveProperty('escalatedBy');
    expect(c).not.toHaveProperty('canAppeal');
    const mine = (
      await http(users[0], 'get', 'me/moderation-cases?targetId=' + pending.id).expect(200)
    ).body.data;
    const mineCase = mine.items.find((r: { id: string }) => r.id === c.id);
    expect(mineCase.createdAt).toBe(c.createdAt);
    expect(mineCase.canAppeal).toBe(false);
    expect(mineCase).not.toHaveProperty('author');
    expect(mineCase).not.toHaveProperty('reportCount');
    expect(mineCase).not.toHaveProperty('escalatedAt');
    expect(mineCase).not.toHaveProperty('escalatedBy');
    const mineDetail = (await http(users[0], 'get', 'me/moderation-cases/' + c.id).expect(200)).body
      .data;
    expect(mineDetail).not.toHaveProperty('author');
    expect(mineDetail).not.toHaveProperty('reportCount');
    expect(mineDetail).not.toHaveProperty('escalatedAt');
    expect(mineDetail).not.toHaveProperty('escalatedBy');
    expect(mineDetail.canAppeal).toBe(false);
    await http(users[1], 'get', 'me/moderation-cases/' + c.id).expect(404);
    const adminCase = (await http(admin, 'get', 'moderation/cases/' + c.id).expect(200)).body.data;
    expect(adminCase.author).toEqual({ userId: users[0], name: '社区用户0', isMinor: false });
    expect(adminCase.reportCount).toBe(2);
    expect(adminCase.escalatedAt).toBeNull();
    expect(adminCase).not.toHaveProperty('escalatedBy');
    expect(adminCase).not.toHaveProperty('canAppeal');
    await http(users[1], 'post', 'spaces/' + square + '/moderation-cases/' + c.id + '/decide', {
      version: c.version,
      decision: 'BAN',
      reason: '不允许分区版主全站封禁',
    }).expect(403);
    const beforeEscalation = await moderationTask(c.id);
    const escalated = (
      await http(users[1], 'post', 'spaces/' + square + '/moderation-cases/' + c.id + '/decide', {
        version: c.version,
        decision: 'ESCALATE',
        reason: '上报平台复核',
      }).expect(200)
    ).body.data;
    expect(escalated.status).toBe('OPEN');
    expect(escalated.escalatedAt).toEqual(expect.any(String));
    expect(escalated.author).toEqual({ userId: users[0], name: '社区用户0', isMinor: false });
    expect(escalated.reportCount).toBe(2);
    expect(escalated).not.toHaveProperty('escalatedBy');
    const storedEscalation = await db.client.moderationCase.findUniqueOrThrow({
      where: { id: c.id },
    });
    expect(storedEscalation.escalatedBy).toBe(users[1]);
    expect(storedEscalation.escalatedAt?.toISOString()).toBe(escalated.escalatedAt);
    const nextTask = await moderationTask(c.id);
    expect(nextTask.version).toBe(beforeEscalation.version + 1);
    await moderationBatch([beforeEscalation]).expect(409);
    expect(await moderationTask(c.id)).toEqual(nextTask);
    expect(await db.client.moderationCase.findUniqueOrThrow({ where: { id: c.id } })).toEqual(
      storedEscalation,
    );
    const queueAll = (
      await http(users[1], 'get', 'spaces/' + square + '/moderation-cases?pageSize=100').expect(200)
    ).body.data;
    const queueEscalated = (
      await http(
        users[1],
        'get',
        'spaces/' + square + '/moderation-cases?escalated=true&pageSize=100',
      ).expect(200)
    ).body.data;
    const queueFresh = (
      await http(
        users[1],
        'get',
        'spaces/' + square + '/moderation-cases?escalated=false&pageSize=100',
      ).expect(200)
    ).body.data;
    expect(queueEscalated.items.map((r: { id: string }) => r.id)).toContain(c.id);
    expect(queueEscalated.items.every((r: { escalatedAt: string | null }) => r.escalatedAt)).toBe(
      true,
    );
    expect(queueFresh.items.map((r: { id: string }) => r.id)).not.toContain(c.id);
    expect(
      queueFresh.items.every((r: { escalatedAt: string | null }) => r.escalatedAt === null),
    ).toBe(true);
    expect(queueEscalated.total + queueFresh.total).toBe(queueAll.total);
    const repeated = await decide(c.id, 'ESCALATE');
    expect(repeated).toMatchObject({
      status: 'OPEN',
      reason: '测试审核依据',
      version: escalated.version + 1,
      author: c.author,
      reportCount: 2,
    });
    expect(repeated).not.toHaveProperty('escalatedBy');
    expect(Date.parse(repeated.escalatedAt)).toBeGreaterThan(Date.parse(escalated.escalatedAt));
    const reassigned = await db.client.moderationCase.findUniqueOrThrow({ where: { id: c.id } });
    expect(reassigned.escalatedBy).toBe(admin);
    expect(reassigned.escalatedAt?.toISOString()).toBe(repeated.escalatedAt);
    expect(reassigned.reason).toBe(repeated.reason);
    const afterEscalation = await personalCase(users[0], c.id);
    for (const key of ['author', 'reportCount', 'escalatedAt', 'escalatedBy']) {
      expect(afterEscalation).not.toHaveProperty(key);
    }
    await decideCase(c.id, escalated.version, 'APPROVE').expect(409);
    const approveTask = await moderationTask(c.id);
    const approved = (
      await http(users[1], 'post', 'spaces/' + square + '/moderation-cases/' + c.id + '/decide', {
        version: repeated.version,
        decision: 'APPROVE',
        reason: longReason,
      }).expect(200)
    ).body.data;
    expect(approved.status).toBe('DECIDED');
    expect(approved.reason).toBe(longReason);
    await expectClosed(approveTask, longReason);
    expect((await personalCase(users[0], c.id)).canAppeal).toBe(false);
    expect(approved.escalatedAt).toBe(repeated.escalatedAt);
    expect(approved).not.toHaveProperty('escalatedBy');
    const storedDecision = await db.client.moderationCase.findUniqueOrThrow({
      where: { id: c.id },
    });
    expect(storedDecision.escalatedBy).toBe(admin);
    expect(storedDecision.escalatedAt?.toISOString()).toBe(repeated.escalatedAt);
    await http(users[1], 'get', 'spaces/' + privateSpace + '/moderation-cases').expect(404);
    await db.client.verification.updateMany({
      where: { applicantId: users[1] },
      data: { validTo: new Date(Date.now() - 1000) },
    });
    await http(users[1], 'get', 'spaces/' + square + '/moderation-cases').expect(403);
    expect(await squareCanModerate(users[1])).toBe(false);
  });
  test('a hidden post retains its escalation history without exposing the operator', async () => {
    const pending = (
      await http(users[0], 'post', 'posts', {
        spaceId: square,
        type: 'UPDATE',
        body: '平台复核后保留上报记录',
        visibility: 'PUBLIC',
      }).expect(200)
    ).body.data;
    const id = pending.moderationCaseId;
    const escalated = await decide(id, 'ESCALATE');
    const hidden = await decide(id, 'HIDE');
    expect(hidden).toMatchObject({
      decision: 'HIDE',
      status: 'DECIDED',
      escalatedAt: escalated.escalatedAt,
    });
    expect(hidden).not.toHaveProperty('escalatedBy');
    const saved = await db.client.moderationCase.findUniqueOrThrow({ where: { id } });
    expect(saved.escalatedBy).toBe(admin);
    expect(saved.escalatedAt?.toISOString()).toBe(escalated.escalatedAt);
    await http(null, 'get', 'posts/' + pending.id).expect(404);
  });
  async function reportedPost(body: string) {
    const target = (
      await http(users[3], 'post', 'posts', {
        spaceId: square,
        type: 'UPDATE',
        body,
        visibility: 'PUBLIC',
      }).expect(200)
    ).body.data;
    await scan();
    let caseId = '';
    const versions: number[] = [];
    for (const id of users.slice(5)) {
      caseId = (
        await http(id, 'post', 'reports', {
          targetType: 'POST',
          targetId: target.id,
          reason: '不适当内容',
        }).expect(200)
      ).body.data.caseId;
      versions.push((await moderationTask(caseId)).version);
      expect((await personalCase(users[3], caseId)).canAppeal).toBe(versions.length === 3);
      if (versions.length === 1) {
        await http(users[3], 'post', 'moderation-cases/' + caseId + '/appeal', {
          text: '仅收到一次举报，仍公开',
        }).expect(422);
        expect(await db.client.communityAppeal.count({ where: { caseId } })).toBe(0);
      }
    }
    return { target, caseId, versions };
  }
  test('three qualified reports hide content; authorized appeal restores it without stale decisions', async () => {
    const { target, caseId, versions } = await reportedPost('待举报内容');
    expect(versions[2]).toBeGreaterThan(versions[1]);
    const currentTask = await moderationTask(caseId);
    await moderationBatch([{ ...currentTask, version: versions[1] }]).expect(409);
    expect(await moderationTask(caseId)).toEqual(currentTask);
    await http(null, 'get', 'posts/' + target.id).expect(404);
    await http(users[5], 'post', 'reports', {
      targetType: 'POST',
      targetId: target.id,
      reason: '重复举报',
    }).expect(200);
    expect(await db.client.communityReport.count({ where: { caseId } })).toBe(3);
    await http(users[0], 'post', 'moderation-cases/' + caseId + '/appeal', {
      text: '越权申诉',
    }).expect(404);
    const opened = await moderationCase(caseId);
    const appeal = (
      await http(users[3], 'post', 'moderation-cases/' + caseId + '/appeal', {
        text: '请复核上下文',
      }).expect(200)
    ).body.data;
    const pending = await moderationCase(caseId);
    const pendingTask = await moderationTask(caseId);
    expect(await personalCase(users[3], caseId)).toMatchObject({
      canAppeal: false,
      appealStatus: 'PENDING',
    });
    const appealTask = await moderationTask(appeal.id, 'COMMUNITY_APPEAL');
    expect(pending).toMatchObject({
      status: 'OPEN',
      appealStatus: 'PENDING',
      version: opened.version + 1,
    });
    expect(pendingTask.version).toBe(currentTask.version + 1);
    await decideCase(caseId, opened.version, 'WARN').expect(409);
    await moderationBatch([currentTask], 'APPROVE').expect(409);
    expect(await moderationTask(caseId)).toEqual(pendingTask);
    expect(await db.client.sanction.count({ where: { caseId } })).toBe(0);
    await http(null, 'get', 'posts/' + target.id).expect(404);
    const restoredAppeal = (
      await http(admin, 'post', 'appeals/' + appeal.id + '/review', {
        version: appeal.version,
        decision: 'APPROVE',
        reason: longReason,
      }).expect(200)
    ).body.data;
    expect(restoredAppeal).toMatchObject({ status: 'OVERTURNED', decisionReason: longReason });
    expect(await personalCase(users[3], caseId)).toMatchObject({
      canAppeal: false,
      appealStatus: 'OVERTURNED',
      reason: longReason,
    });
    await expectClosed(pendingTask, longReason);
    await expectClosed(appealTask, longReason);
    await http(null, 'get', 'posts/' + target.id).expect(200);
    expect(await db.client.communityReport.count({ where: { caseId, valid: false } })).toBe(3);
    await decideCase(caseId, pending.version, 'HIDE').expect(409);
    await moderationBatch([pendingTask], 'HIDE').expect(409);
    await http(admin, 'post', 'moderation/cases/' + caseId + '/decide', {
      version: 1,
      decision: 'HIDE',
      reason: '旧审核',
    }).expect(409);
    const warn = (
      await http(users[0], 'post', 'posts', {
        spaceId: square,
        type: 'UPDATE',
        body: '需要禁言',
        visibility: 'PUBLIC',
      }).expect(200)
    ).body.data;
    const warnCase = await moderationCase(warn.moderationCaseId);
    await http(admin, 'post', 'moderation/cases/' + warnCase.id + '/decide', {
      version: warnCase.version,
      decision: 'MUTE',
      reason: longReason,
    }).expect(200);
    await http(users[0], 'post', 'posts', {
      spaceId: square,
      type: 'UPDATE',
      body: '禁言期间',
      visibility: 'PUBLIC',
    }).expect(403);
    const sanction = (await http(users[0], 'get', 'me/sanctions').expect(200)).body.data.items[0];
    expect(sanction.reason).toBe(longReason);
    await http(admin, 'post', 'sanctions/' + sanction.id + '/revoke', {
      reason: '纠正处罚',
    }).expect(200);
    expect(
      (await http(users[0], 'get', 'me/sanctions?status=ACTIVE').expect(200)).body.data.total,
    ).toBe(0);
  });
  async function blockedPost(body: string, author = users[3]) {
    return (
      await http(author, 'post', 'posts', {
        spaceId: square,
        type: 'UPDATE',
        body: body + ' [mock:block]',
        visibility: 'PUBLIC',
      }).expect(200)
    ).body.data;
  }
  async function fileAppeal(caseId: string, author = users[3]) {
    const result = await http(author, 'post', 'moderation-cases/' + caseId + '/appeal', {
      text: '补充说明，请复核原始内容',
    }).expect(200);
    return result.body.data.id as string;
  }
  async function pendingAppeal(id: string) {
    const view = (await http(admin, 'get', 'appeals/' + id).expect(200)).body.data;
    expect(view.status).toBe('PENDING');
    return {
      id,
      version: view.version as number,
      task: await moderationTask(id, 'COMMUNITY_APPEAL'),
    };
  }
  const review = (appeal: { id: string; version: number }, decision: 'APPROVE' | 'REJECT') =>
    http(admin, 'post', 'appeals/' + appeal.id + '/review', {
      version: appeal.version,
      decision,
      reason: '复核举报和处罚依据',
    });
  const notices = () =>
    db.client.notification.count({ where: { userId: users[3], key: 'moderation_result' } });

  test('an intervening report decision invalidates a pending appeal and the entire old batch', async () => {
    const other = await blockedPost('独立的复核事项');
    const { target, caseId } = await reportedPost('请复核举报结论');
    const otherId = await fileAppeal(other.moderationCaseId);
    const otherAppeal = await pendingAppeal(otherId);
    const id = await fileAppeal(caseId);
    const opened = await pendingAppeal(id);
    await scan();
    const inspected = await pendingAppeal(id);
    expect(inspected.version).toBe(opened.version + 1);
    expect(inspected.task.version).toBe(opened.task.version + 1);
    await review(opened, 'APPROVE').expect(409);
    await moderationBatch([opened.task]).expect(409);

    await decide(caseId, 'ESCALATE');
    const escalated = await pendingAppeal(id);
    expect(escalated.version).toBe(inspected.version + 1);
    expect(escalated.task.version).toBe(inspected.task.version + 1);
    await review(inspected, 'REJECT').expect(409);
    await moderationBatch([inspected.task], 'REJECT').expect(409);

    const decision = await decide(caseId, 'WARN');
    expect(decision).toMatchObject({
      status: 'DECIDED',
      decision: 'WARN',
      appealStatus: 'PENDING',
    });
    const current = await pendingAppeal(id);
    expect(current.version).toBe(escalated.version + 1);
    expect(current.task.version).toBe(escalated.task.version + 1);
    const snapshot = async () => ({
      notices: await notices(),
      cases: await db.client.moderationCase.findMany({
        where: { id: { in: [caseId, other.moderationCaseId] } },
        orderBy: { id: 'asc' },
      }),
      sanctions: await db.client.sanction.findMany({ where: { caseId } }),
      reports: await db.client.communityReport.findMany({
        where: { caseId },
        orderBy: { id: 'asc' },
      }),
      points: await db.client.contributionLedger.findMany({
        where: { refType: 'CASE', refId: caseId },
        orderBy: { id: 'asc' },
      }),
    });
    const before = await snapshot();
    expect(before.sanctions).toMatchObject([{ level: 'WARN', revokedAt: null }]);
    expect(before.reports.filter((r) => r.valid)).toHaveLength(3);
    expect(before.points).toHaveLength(4);
    await review(escalated, 'APPROVE').expect(409);
    await moderationBatch([otherAppeal.task, escalated.task]).expect(409);
    expect(await snapshot()).toEqual(before);
    expect(await pendingAppeal(id)).toEqual(current);
    expect(await pendingAppeal(otherId)).toEqual(otherAppeal);
    for (const post of [target, other]) await http(null, 'get', 'posts/' + post.id).expect(404);

    await moderationBatch([current.task]).expect(200);
    await http(null, 'get', 'posts/' + target.id).expect(200);
    const restored = await snapshot();
    expect(restored.sanctions[0].revokedAt).not.toBeNull();
    expect(restored.reports.filter((r) => r.valid === false)).toHaveLength(3);
    expect(restored.points).toEqual([]);
    expect(restored.notices).toBe(before.notices + 1);

    const otherTask = await moderationTask(other.moderationCaseId);
    await moderationBatch([otherTask], 'HIDE').expect(200);
    const refreshed = await pendingAppeal(otherId);
    expect(refreshed.version).toBe(otherAppeal.version + 1);
    expect(refreshed.task.version).toBe(otherAppeal.task.version + 1);
    await review(otherAppeal, 'APPROVE').expect(409);
    await moderationBatch([otherAppeal.task]).expect(409);
    const denied = (
      await http(admin, 'post', 'appeals/' + refreshed.id + '/review', {
        version: refreshed.version,
        decision: 'REJECT',
        reason: longReason,
      }).expect(200)
    ).body.data;
    expect(denied).toMatchObject({ status: 'UPHELD', decisionReason: longReason });
    await expectClosed(refreshed.task, longReason);
    expect((await personalCase(users[3], other.moderationCaseId)).canAppeal).toBe(false);
    await http(null, 'get', 'posts/' + other.id).expect(404);
  });

  test('a denied appeal invalidates open case confirmations without deciding the case', async () => {
    const target = await blockedPost('申诉先完成，原审核仍待处理');
    await scan();
    const id = target.moderationCaseId;
    const appeal = await pendingAppeal(await fileAppeal(id));
    const opened = await moderationCase(id);
    const task = await moderationTask(id);
    await moderationBatch([appeal.task], 'REJECT').expect(200);
    const current = await moderationCase(id);
    expect(current).toMatchObject({
      status: 'OPEN',
      appealStatus: 'UPHELD',
      version: opened.version + 1,
    });
    const currentTask = await moderationTask(id);
    expect(currentTask.version).toBe(task.version + 1);
    expect(await personalCase(users[3], id)).toMatchObject({
      canAppeal: false,
      appealStatus: 'UPHELD',
    });
    await http(users[3], 'post', 'moderation-cases/' + id + '/appeal', {
      text: '不可重复提交',
    }).expect(422);
    const count = await notices();
    await decideCase(id, opened.version, 'APPROVE').expect(409);
    await moderationBatch([task]).expect(409);
    expect(await notices()).toBe(count);
    await http(null, 'get', 'posts/' + target.id).expect(404);
    const hidden = (
      await http(admin, 'post', 'moderation/cases/' + id + '/decide', {
        version: current.version,
        decision: 'HIDE',
        reason: longReason,
      }).expect(200)
    ).body.data;
    expect(hidden).toMatchObject({ decision: 'HIDE', reason: longReason });
    await expectClosed(currentTask, longReason);
    expect((await http(admin, 'get', 'appeals/' + appeal.id).expect(200)).body.data).toMatchObject({
      status: 'UPHELD',
      version: appeal.version + 1,
    });
  });

  test('appeal evidence stays private and a text-only appeal remains possible with uploads disabled', async () => {
    const original = await blockedPost('申诉补充证明');
    const other = await blockedPost('只提交文字', users[2]);
    await scan();
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a+HkAAAAASUVORK5CYII=',
      'base64',
    );
    const input = {
      purpose: 'OPPORTUNITY_ATTACHMENT',
      fileName: 'appeal.png',
      contentType: 'image/png',
      size: png.length,
    };
    const policy = (await http(users[3], 'post', 'uploads/policy', input).expect(200)).body.data;
    evidenceFiles.push(policy.fileId);
    const form = new FormData();
    for (const [key, value] of Object.entries(policy.fields)) form.append(key, String(value));
    form.append(
      'file',
      new Blob([new Uint8Array(png)], { type: input.contentType }),
      input.fileName,
    );
    expect((await fetch(policy.uploadUrl, { method: 'POST', body: form })).ok).toBe(true);
    const file = (
      await http(users[3], 'post', 'uploads/' + policy.fileId + '/complete').expect(200)
    ).body.data;
    expect(file).toMatchObject({ id: policy.fileId, url: null });
    expect(await db.client.file.findUniqueOrThrow({ where: { id: file.id } })).toMatchObject({
      status: 'READY',
      ownerId: users[3],
      bucket: 'PRIVATE',
      purpose: input.purpose,
    });
    for (const actor of [users[3], users[2]])
      await http(actor, 'get', 'files/' + file.id + '/url').expect(404);
    await http(users[3], 'post', 'posts', {
      spaceId: square,
      type: 'UPDATE',
      body: '禁止将申诉附件作为帖子图片',
      visibility: 'PUBLIC',
      fileIds: [file.id],
    }).expect(422);
    const withProof = { text: '补充本次活动材料', evidenceFileIds: [file.id] };
    await http(
      users[2],
      'post',
      'moderation-cases/' + other.moderationCaseId + '/appeal',
      withProof,
    ).expect(403);
    const appeal = (
      await http(
        users[3],
        'post',
        'moderation-cases/' + original.moderationCaseId + '/appeal',
        withProof,
      ).expect(200)
    ).body.data;
    expect(appeal.evidence).toMatchObject([
      { id: file.id, url: expect.any(String), expiresAt: expect.any(String) },
    ]);
    const moderator = (await http(admin, 'get', 'appeals/' + appeal.id).expect(200)).body.data;
    expect(moderator.evidence).toMatchObject([{ id: file.id, url: expect.any(String) }]);
    expect(Buffer.from(await (await fetch(moderator.evidence[0].url)).arrayBuffer())).toEqual(png);
    expect(JSON.stringify(await moderationCase(original.moderationCaseId))).not.toContain(file.id);
    await http(users[2], 'get', 'me/moderation-cases/' + original.moderationCaseId).expect(404);
    await db.client.featureFlag.update({ where: { key: 'matching' }, data: { enabled: false } });
    try {
      const flags = (await http(users[2], 'get', 'features').expect(200)).body.data;
      expect(flags).toContainEqual(expect.objectContaining({ key: 'matching', available: false }));
      await http(users[2], 'post', 'uploads/policy', input).expect(403);
      expect((await personalCase(users[2], other.moderationCaseId)).canAppeal).toBe(true);
      const textOnly = (
        await http(users[2], 'post', 'moderation-cases/' + other.moderationCaseId + '/appeal', {
          text: '文字申诉无需上传材料',
        }).expect(200)
      ).body.data;
      expect(textOnly).toMatchObject({ status: 'PENDING', evidence: [] });
    } finally {
      await db.client.featureFlag.update({ where: { key: 'matching' }, data: { enabled: true } });
    }
  });

  test('bounded feed, approved digest, trust calculation and account cleanup retain no private text', async () => {
    const retiring = await blockedPost('注销前仍在审核', users[2]);
    const independent = await blockedPost('另一名作者的正常审核');
    await scan();
    const openAppeal = await pendingAppeal(await fileAppeal(retiring.moderationCaseId, users[2]));
    const openCase = await moderationTask(retiring.moderationCaseId);
    const valid = await moderationTask(independent.moderationCaseId);
    await db.client.featureFlag.update({ where: { key: 'graph' }, data: { enabled: false } });
    await http(users[4], 'post', 'follows', {
      targetType: 'SPACE',
      targetId: square,
      level: 'DIGEST',
    }).expect(200);
    await http(users[4], 'get', 'me/follows?targetType=SPACE').expect(200);
    const feed = (await http(users[4], 'get', 'feed?pageSize=1').expect(200)).body.data;
    expect(feed.end).toBe(false);
    expect(feed.nextCursor).toBeTruthy();
    const end = (
      await http(users[4], 'get', 'feed?cursor=' + feed.nextCursor + '&pageSize=100').expect(200)
    ).body.data;
    expect(end.end).toBe(true);
    const now = new Date(),
      sunday = new Date(now);
    sunday.setUTCDate(now.getUTCDate() + ((7 - now.getUTCDay()) % 7));
    sunday.setUTCHours(11, 30, 0, 0);
    await digest(sunday);
    const draft = await db.client.communityDigest.findFirstOrThrow({
      where: { userId: users[4], status: 'DRAFT' },
    });
    expect(await db.client.notification.count({ where: { id: draft.id } })).toBe(0);
    await http(admin, 'post', 'community-digests/' + draft.id + '/review', {
      version: draft.version,
      decision: 'APPROVE',
      reason: '摘要通过',
    }).expect(200);
    await http(users[4], 'post', 'follows', {
      targetType: 'POST',
      targetId: question,
      level: 'DIGEST',
    }).expect(200);
    await http(users[4], 'delete', 'follows', { targetType: 'SPACE', targetId: square }).expect(
      200,
    );
    const narrowed = (await http(admin, 'get', 'community-digests/' + draft.id).expect(200)).body
      .data;
    expect(narrowed.posts.map((p: { id: string }) => p.id)).toEqual([question]);
    await digest(new Date(+sunday + 3 * 3600000)); // 22:30 Beijing quiet window
    expect(await db.client.notification.count({ where: { id: draft.id } })).toBe(0);
    await digest(sunday);
    await digest(sunday);
    expect(await db.client.notification.count({ where: { id: draft.id } })).toBe(1);
    expect(
      (await db.client.communityDigest.findUniqueOrThrow({ where: { id: draft.id } })).provider,
    ).toBe('INBOX');
    const trust = (await http(admin, 'get', 'trust-levels/' + users[2]).expect(200)).body.data;
    await http(admin, 'patch', 'trust-levels/' + users[2], {
      version: trust.version,
      overrideLevel: null,
      reason: 'Recalculate current contributions',
    }).expect(200);
    expect(
      (await http(users[2], 'get', 'me/trust-level').expect(200)).body.data.points,
    ).toBeGreaterThanOrEqual(10);
    await db.client.$transaction((tx) => deleteCommunityAccount(tx, users[2]));
    await expectClosed(openCase);
    await expectClosed(openAppeal.task);
    expect((await moderationCase(retiring.moderationCaseId)).status).toBe('SUPERSEDED');
    expect(
      (await http(admin, 'get', 'appeals/' + openAppeal.id).expect(200)).body.data,
    ).toMatchObject({
      status: 'CANCELLED',
      version: openAppeal.version + 1,
      evidence: [],
    });
    await moderationBatch([valid, openCase]).expect(409);
    await moderationBatch([openAppeal.task]).expect(409);
    expect(await moderationTask(independent.moderationCaseId)).toEqual(valid);
    await moderationBatch([valid], 'HIDE').expect(200);
    await expectClosed(valid);
    expect(
      (await db.client.communityPost.findUniqueOrThrow({ where: { id: answers[1] } })).body,
    ).toBe('已注销用户');
    expect(
      (await db.client.communityPost.findUniqueOrThrow({ where: { id: question } }))
        .acceptedAnswerId,
    ).toBeNull();
    expect(await db.client.learningCredit.count({ where: { userId: users[2] } })).toBe(0);
    await http(null, 'get', 'posts/' + answers[1]).expect(404);
    const redacted = (await http(admin, 'get', 'community-posts/' + answers[1]).expect(200)).body
      .data;
    expect(redacted.personaSnapshot.displayName).toBe('已注销用户');
  });
});
