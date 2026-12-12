import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';
import { FeatureFlag, PolicySetting } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';
describe('grounded companion, handoff and usage limits', () => {
  let app: INestApplication,
    db: Db,
    contract: ResponseContract,
    flags: FeatureFlag[],
    usage: PolicySetting | null;
  const admin = ulid(),
    role = ulid(),
    student = ulid(),
    adult = ulid(),
    teacher = ulid(),
    stranger = ulid(),
    team = ulid(),
    course = ulid(),
    lesson = ulid(),
    proof = ulid(),
    person = ulid(),
    card = ulid(),
    space = ulid(),
    question = ulid(),
    answer = ulid(),
    ua = 'companion-' + ulid();
  const users = [student, adult, teacher, stranger],
    cookies: Record<string, string[]> = {},
    keys = ['companion', 'learning', 'knowledge', 'community', 'analytics'];
  function http(
    who: string,
    method: 'get' | 'post' | 'patch',
    path: string,
    body?: object,
    key = randomUUID(),
  ) {
    const back = who === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path;
    const r = request(app.getHttpServer())
      [method](url)
      .set('Cookie', cookies[who])
      .set({
        Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
        'User-Agent': ua,
        'Idempotency-Key': key,
      });
    if (body) r.send(body);
    return r.expect((res) => {
      if (res.status < 300 && !res.headers['content-type']?.includes('text/event-stream'))
        contract.assert(method, url.split('?')[0], res);
    });
  }
  const events = (res: { text: string }) =>
    res.text
      .split('\n\n')
      .filter(Boolean)
      .map(
        (s) =>
          JSON.parse(s.split('\ndata: ')[1]) as {
            event: string;
            sessionId: string;
            requestId: string;
            label: string;
            provider: string;
            text?: string;
            citations?: { type: string; id: string; authorName: string; href: string }[];
          },
      );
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
    usage = await db.client.policySetting.findUnique({
      where: {
        key_scopeType_scopeId: { key: 'ai.usage', scopeType: 'PLATFORM', scopeId: 'PLATFORM' },
      },
    });
    await db.client.admin.create({
      data: {
        id: admin,
        username: ua,
        displayName: 'AI test',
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
        name: 'AI test',
        permissions: ['ecosystem_companion:read', 'ecosystem_companion:write'],
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    const pages = await db.client.page.findMany({
      where: { key: { in: ['USER_AGREEMENT', 'PRIVACY_POLICY'] } },
    });
    for (const id of users) {
      await db.client.user.create({
        data: {
          id,
          nickname: id === teacher ? '示范专家' : 'AI participant',
          status: 'ACTIVE',
          isMinor: id === student,
          birthDate: new Date(id === student ? '2012-01-01' : '1990-01-01'),
          locale: 'zh-CN',
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      await db.client.userPersona.create({
        data: {
          id: ulid(),
          userId: id,
          persona: id === teacher ? 'EXPERT' : 'STUDENT',
          primary: true,
          status: id === teacher ? 'VERIFIED' : 'SELF_DECLARED',
          verificationId: id === teacher ? proof : null,
        },
      });
      await db.client.consent.createMany({
        data: pages.map((p) => ({
          id: ulid(),
          userId: id,
          docKey: p.key as 'USER_AGREEMENT' | 'PRIVACY_POLICY',
          version: p.currentVersion,
          locale: 'zh-CN',
          acceptedAt: new Date(),
          ip: '127.0.0.1',
          ua,
        })),
      });
    }
    await db.client.verification.create({
      data: {
        id: proof,
        subjectType: 'USER',
        subjectId: teacher,
        type: 'EXPERT',
        applicantId: teacher,
        evidenceFileIds: [],
        status: 'APPROVED',
        validTo: new Date(Date.now() + 86400000),
      },
    });
    await db.client.person.create({
      data: {
        id: person,
        slug: ua,
        displayName: '示范专家',
        isMinor: false,
        visibility: 'PUBLIC',
        status: 'PUBLISHED',
        userId: teacher,
      },
    });
    await db.client.team.create({
      data: {
        id: team,
        slug: ua,
        name: { 'zh-CN': 'AI team' },
        country: 'CN',
        city: { 'zh-CN': '北京' },
        type: 'SCHOOL',
        socials: [],
        status: 'PUBLISHED',
      },
    });
    await db.client.teamMember.create({
      data: {
        id: ulid(),
        teamId: team,
        userId: student,
        role: 'MEMBER',
        status: 'CONFIRMED',
        joinMethod: 'INVITE',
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
    await db.client.course.create({
      data: {
        id: course,
        slug: ua,
        track: 'test',
        title: { 'zh-CN': '预备拍基础' },
        status: 'PUBLISHED',
        publishedAt: new Date(),
        level: 'BEGINNER',
        learnAccess: 'FREE',
      },
    });
    await db.client.lesson.create({
      data: {
        id: lesson,
        courseId: course,
        title: { 'zh-CN': '预备拍' },
        tips: ['听稳四拍，再做预备动作。'],
        summary: { 'zh-CN': '预备拍练习需要稳定拍速。' },
        video: {
          provider: 'MOCK',
          videoId: lesson,
          status: 'READY',
          uploadStartedAt: new Date().toISOString(),
        },
      },
    });
    await db.client.knowledgeCard.create({
      data: {
        id: card,
        slug: ua,
        title: '长音练习',
        summary: '长音练习保持气流稳定。',
        keyPoints: ['均匀呼吸'],
        mistakes: [],
        demoAnchors: [],
        sourcePostIds: [],
        authorPersonIds: [person],
        skillTags: [],
        gearIds: [],
        courseIds: [],
        createdBy: admin,
        status: 'PUBLISHED',
        expertCheckedBy: teacher,
        lastCheckedAt: new Date(),
        nextReviewAt: new Date(Date.now() + 86400000),
      },
    });
    await db.client.space.create({
      data: {
        id: space,
        code: ua,
        name: '精选问答',
        kind: 'SQUARE',
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
        tier: 'PUBLIC',
      },
    });
    for (const [id, type, body] of [
      [question, 'QUESTION', '如何练习双吐？'],
      [answer, 'ANSWER', '双吐练习先慢速交替吐音。'],
    ])
      await db.client.communityPost.create({
        data: {
          id,
          spaceId: space,
          authorUserId: teacher,
          type,
          parentId: type === 'ANSWER' ? question : null,
          title: type === 'QUESTION' ? '双吐练习' : null,
          body,
          structured: {},
          fileIds: [],
          personaSnapshot: {},
          visibility: 'PUBLIC',
          status: 'PUBLISHED',
          acceptedAnswerId: type === 'QUESTION' ? answer : null,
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
        ua,
      );
    }
  });
  afterAll(async () => {
    try {
      await db.client.companionHandoff.deleteMany({ where: { userId: { in: users } } });
      await db.client.companionTurn.deleteMany({ where: { userId: { in: users } } });
      await db.client.companionSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.knowledgeCard.deleteMany({ where: { id: card } });
      await db.client.communityPost.deleteMany({ where: { spaceId: space } });
      await db.client.space.deleteMany({ where: { id: space } });
      await db.client.lesson.deleteMany({ where: { courseId: course } });
      await db.client.course.deleteMany({ where: { id: course } });
      await db.client.scopeRole.deleteMany({ where: { scopeId: team } });
      await db.client.teamMember.deleteMany({ where: { teamId: team } });
      await db.client.team.deleteMany({ where: { id: team } });
      await db.client.person.deleteMany({ where: { id: person } });
      await db.client.verification.deleteMany({ where: { id: proof } });
      await db.client.auditLog.deleteMany({ where: { OR: [{ adminId: admin }, { ua }] } });
      await db.client.activityEvent.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.adminRole.deleteMany({ where: { adminId: admin } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      const where = { key: 'ai.usage', scopeType: 'PLATFORM', scopeId: 'PLATFORM' };
      if (usage)
        await db.client.policySetting.update({
          where: { key_scopeType_scopeId: where },
          data: { value: usage.value!, version: usage.version, updatedAt: usage.updatedAt },
        });
      else await db.client.policySetting.deleteMany({ where });
      for (const key of keys) {
        const f = flags.find((f) => f.key === key);
        if (f) await db.client.featureFlag.update({ where: { key }, data: { enabled: f.enabled } });
        else await db.client.featureFlag.deleteMany({ where: { key } });
      }
    } finally {
      await app?.close();
    }
  });
  test('SSE and citations remain authorized, explicit teacher handoff resolves, quotas fail closed', async () => {
    const key = randomUUID(),
      body = { lessonId: lesson, message: '如何练习预备拍？' };
    const reply = await http(student, 'post', 'companion/messages', body, key).expect(200),
      stream = events(reply),
      sessionId = stream[0].sessionId;
    expect(reply.headers['content-type']).toContain('text/event-stream');
    expect(stream.map((e) => e.event)).toEqual(['START', 'DELTA', 'CITATIONS', 'DONE']);
    expect(stream.every((e) => e.label === 'AI' && e.provider === 'MOCK')).toBe(true);
    expect(stream.find((e) => e.event === 'CITATIONS')!.citations![0]).toMatchObject({
      type: 'LESSON',
      id: lesson,
    });
    await http(student, 'post', 'companion/messages', body, key).expect(200);
    expect(await db.client.companionTurn.count({ where: { userId: student } })).toBe(1);
    expect(
      await db.client.activityEvent.count({ where: { userId: student, type: 'companion_asked' } }),
    ).toBe(1);
    await http(stranger, 'get', 'companion/sessions/' + sessionId).expect(403);
    const refused = events(
      await http(student, 'post', 'companion/messages', {
        lessonId: lesson,
        sessionId,
        message: '如何选择股票？',
      }).expect(200),
    );
    expect(refused.some((e) => e.event === 'HANDOFF')).toBe(true);
    expect(refused.find((e) => e.event === 'DELTA')!.text).toContain('超出了');
    const preview = (await http(student, 'get', 'companion/sessions/' + sessionId).expect(200)).body
      .data;
    expect(preview.handoffRecipients.map((row: { id: string }) => row.id)).toContain(teacher);
    const choice = {
      sessionId,
      reason: '请老师解释本课练习',
      turnIds: [preview.turns[0].id],
      teacherUserIds: [teacher],
    };
    await http(student, 'post', 'companion/handoff', { sessionId, reason: choice.reason }).expect(
      400,
    );
    await http(student, 'post', 'companion/handoff', {
      ...choice,
      teacherUserIds: [stranger],
    }).expect(403);
    await http(student, 'post', 'companion/handoff', { ...choice, turnIds: [ulid()] }).expect(400);
    const handoff = (await http(student, 'post', 'companion/handoff', choice).expect(200)).body
      .data;
    await http(student, 'post', 'companion/messages', {
      lessonId: lesson,
      sessionId,
      message: '下一次如何练习预备拍？',
    }).expect(200);
    for (const account of [teacher, admin]) {
      const scoped = (
        await http(
          account,
          'get',
          (account === admin ? 'companion-handoffs/' : 'companion/handoffs/') + handoff.taskId,
        ).expect(200)
      ).body.data;
      expect(scoped.turns.map((row: { id: string }) => row.id)).toEqual(choice.turnIds);
    }
    await http(student, 'post', 'companion/handoff', {
      ...choice,
      turnIds: [preview.turns[1].id],
    }).expect(409);
    expect(handoff.teacherUserId).toBe(teacher);
    await http(stranger, 'get', 'companion/handoffs/' + handoff.taskId).expect(403);
    await db.client.verification.update({ where: { id: proof }, data: { status: 'REVOKED' } });
    await http(teacher, 'get', 'companion/handoffs/' + handoff.taskId).expect(403);
    await db.client.verification.update({ where: { id: proof }, data: { status: 'APPROVED' } });
    const assigned = (
      await http(admin, 'patch', 'companion-handoffs/' + handoff.taskId, {
        version: handoff.version,
        teacherUserId: teacher,
      }).expect(200)
    ).body.data;
    const resolved = (
      await http(teacher, 'post', `companion/handoffs/${handoff.taskId}/reply`, {
        version: assigned.version,
        text: '先用节拍器以慢速练习预备拍。',
      }).expect(200)
    ).body.data;
    expect(resolved.status).toBe('RESOLVED');
    expect(
      (await http(student, 'get', 'companion/handoffs/' + handoff.taskId).expect(200)).body.data
        .reply,
    ).toContain('节拍器');
    const cardReply = (
      await http(adult, 'post', 'knowledge/ask', { message: '长音练习要注意什么？' }).expect(200)
    ).body.data;
    expect(cardReply.citations).toHaveLength(1);
    expect(cardReply.citations[0]).toMatchObject({
      id: card,
      authorName: '示范专家',
      href: '/api/v1/cards/' + ua,
    });
    await http(adult, 'get', 'cards/' + ua).expect(200);
    const selected = (
      await http(adult, 'post', 'knowledge/ask', { message: '双吐练习' }).expect(200)
    ).body.data;
    expect(selected.citations[0].id).toBe(answer);
    await db.client.communityPost.update({ where: { id: question }, data: { visibility: 'TEAM' } });
    const hidden = (await http(adult, 'post', 'knowledge/ask', { message: '双吐练习' }).expect(200))
      .body.data;
    expect(hidden.status).toBe('NO_EVIDENCE');
    expect(hidden.citations).toEqual([]);
    await db.client.knowledgeCard.update({
      where: { id: card },
      data: { status: 'OFFLINE', version: { increment: 1 } },
    });
    const history = (
      await http(adult, 'get', 'companion/sessions/' + cardReply.sessionId).expect(200)
    ).body.data;
    expect(history.turns[0].citations).toEqual([]);
    expect(history.turns[0].answer).toContain('已变更');
    const unknown = (
      await http(adult, 'post', 'knowledge/ask', { message: '星际导航' }).expect(200)
    ).body.data;
    expect(unknown.answer).toContain('不知道');
    await http(student, 'post', 'knowledge/ask', { message: '双吐练习' }).expect(403);
    await db.client.course.update({ where: { id: course }, data: { learnAccess: 'PAID' } });
    await http(student, 'post', 'companion/messages', body, key).expect(403);
    await db.client.course.update({ where: { id: course }, data: { learnAccess: 'FREE' } });
    const limits = {
      kind: 'OBJECT',
      fields: [
        { key: 'dailyMessages', value: '2' },
        { key: 'retentionDays', value: '30' },
        { key: 'maxInputChars', value: '2000' },
      ],
    };
    await db.client.policySetting.upsert({
      where: {
        key_scopeType_scopeId: { key: 'ai.usage', scopeType: 'PLATFORM', scopeId: 'PLATFORM' },
      },
      create: {
        id: ulid(),
        key: 'ai.usage',
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
        value: limits,
        updatedBy: admin,
      },
      update: { value: limits },
    });
    expect((await http(student, 'get', 'companion/usage').expect(200)).body.data.remaining).toBe(0);
    await http(student, 'post', 'companion/messages', body).expect(429);
    await db.client
      .$executeRaw`UPDATE companion_handoffs SET shared_turn_ids = NULL WHERE id = ${handoff.taskId}`;
    await http(teacher, 'get', 'companion/handoffs/' + handoff.taskId).expect(404);
    await http(admin, 'get', 'companion-handoffs/' + handoff.taskId).expect(404);
    await db.client.featureFlag.update({ where: { key: 'companion' }, data: { enabled: false } });
    await http(student, 'get', 'companion/sessions/' + sessionId).expect(403);
  });
});
