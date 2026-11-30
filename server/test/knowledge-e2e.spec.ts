import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Sessions } from '../src/domain/auth/sessions';
import { Knowledge } from '../src/domain/ecosystem/knowledge';
import { FeatureFlag } from '../src/generated/prisma/client';
import { Db } from '../src/infra/prisma';
import { ResponseContract } from './support/openapi-contract';
describe('knowledge review, current citations and preseason topics', () => {
  let app: INestApplication,
    db: Db,
    contract: ResponseContract,
    flags: FeatureFlag[],
    remind: () => Promise<void>;
  const admin = ulid(),
    role = ulid(),
    expert = ulid(),
    other = ulid(),
    proof = ulid(),
    person = ulid(),
    space = ulid(),
    question = ulid(),
    answer = ulid(),
    course = ulid(),
    season = ulid(),
    event = ulid(),
    gear = ulid(),
    gearCategory = 'knowledge-' + ulid(),
    users = [expert, other],
    keys = ['knowledge', 'community', 'learning', 'graph', 'gear'],
    cookies: Record<string, string[]> = {},
    ua = 'knowledge-' + admin,
    cardIds: string[] = [],
    topicIds: string[] = [],
    templateIds: string[] = [];
  function http(
    who: string,
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    body?: object,
  ) {
    const back = who === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path,
      r = request(app.getHttpServer())
        [method](url)
        .set('Cookie', cookies[who] ?? [])
        .set({
          Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
          'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
          'User-Agent': ua,
          'Idempotency-Key': randomUUID(),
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
    remind = app.get(Knowledge).remind.bind(app.get(Knowledge));
    jest.spyOn(app.get(Knowledge), 'remind').mockResolvedValue(undefined);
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
        displayName: 'Knowledge fixture',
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
        name: 'Knowledge fixture',
        builtIn: false,
        permissions: [
          'ecosystem_knowledge:read',
          'ecosystem_knowledge:write',
          'ecosystem_matching:read',
          'ecosystem_matching:write',
        ],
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
          nickname: 'Knowledge fixture',
          status: 'ACTIVE',
          isMinor: false,
          birthDate: new Date('1990-01-01'),
          locale: 'zh-CN',
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      await db.client.userPersona.create({
        data: {
          id: ulid(),
          userId: id,
          persona: id === expert ? 'EXPERT' : 'ENTHUSIAST',
          primary: true,
          status: id === expert ? 'VERIFIED' : 'SELF_DECLARED',
          verificationId: id === expert ? proof : null,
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
        subjectId: expert,
        type: 'EXPERT',
        applicantId: expert,
        evidenceFileIds: [],
        status: 'APPROVED',
        validTo: new Date(Date.now() + 86400000),
      },
    });
    await db.client.person.create({
      data: {
        id: person,
        slug: ua.toLowerCase(),
        displayName: 'Knowledge author',
        names: { en: 'English author' },
        userId: expert,
        isMinor: false,
        visibility: 'PUBLIC',
        status: 'PUBLISHED',
      },
    });
    await db.client.space.create({
      data: {
        id: space,
        code: ua,
        name: 'Knowledge fixture',
        kind: 'SQUARE',
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
        tier: 'PUBLIC',
      },
    });
    for (const [id, type] of [
      [question, 'QUESTION'],
      [answer, 'ANSWER'],
    ])
      await db.client.communityPost.create({
        data: {
          id,
          spaceId: space,
          authorUserId: expert,
          type,
          parentId: type === 'ANSWER' ? question : null,
          title: type === 'QUESTION' ? '预备拍练习' : null,
          body: type === 'QUESTION' ? '如何练习预备拍？' : '预备拍练习先听稳节拍，再配合呼吸。',
          structured: {},
          fileIds: [],
          personaSnapshot: {},
          visibility: 'PUBLIC',
          status: 'PUBLISHED',
          acceptedAnswerId: type === 'QUESTION' ? answer : null,
        },
      });
    await db.client.gearCategory.create({
      data: { id: ulid(), code: gearCategory, name: { 'zh-CN': '测试装备' } },
    });
    await db.client.gearModel.create({
      data: {
        id: gear,
        slug: ua.toLowerCase(),
        name: { 'zh-CN': '测试鼓', en: 'Test drum' },
        categoryCode: gearCategory,
        status: 'PUBLISHED',
        specs: [],
        imageFileIds: [],
      },
    });
    await db.client.course.create({
      data: {
        id: course,
        slug: ua.toLowerCase(),
        track: 'PERCUSSION',
        level: 'BEGINNER',
        title: { 'zh-CN': 'Knowledge fixture', en: 'English course' },
        learnAccess: 'FREE',
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    });
    const years = (await db.client.season.findMany({ select: { year: true } })).map((s) => s.year);
    await db.client.season.create({
      data: {
        id: season,
        year: Array.from({ length: 150 }, (_, i) => 2050 + i).find((y) => !years.includes(y))!,
        name: { 'zh-CN': 'Knowledge fixture' },
        notice: {},
        scheduleNote: {},
        isCurrent: false,
        status: 'PUBLISHED',
      },
    });
    const startAt = new Date(Date.now() + 80 * 86400000);
    await db.client.event.create({
      data: {
        id: event,
        slug: ua.toLowerCase(),
        seasonId: season,
        name: { 'zh-CN': 'Knowledge event' },
        summary: {},
        description: {},
        startAt,
        endAt: new Date(+startAt + 86400000),
        timezone: 'Asia/Shanghai',
        country: 'CN',
        city: {},
        venue: {},
        divisions: [],
        priceOverrides: {},
        notes: {},
        allowInvitationLetter: false,
        featured: false,
        status: 'PUBLISHED',
        seo: {},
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
      await db.client.checklistTemplate.deleteMany({ where: { id: { in: templateIds } } });
      await db.client.knowledgeTopic.deleteMany({ where: { id: { in: topicIds } } });
      const comments = await db.client.comment.findMany({
        where: { targetType: 'CARD', targetId: { in: cardIds } },
        select: { id: true },
      });
      const cases = await db.client.moderationCase.findMany({
        where: { targetId: { in: comments.map((c) => c.id) } },
        select: { id: true },
      });
      await db.client.opsTask.deleteMany({ where: { refId: { in: cases.map((c) => c.id) } } });
      await db.client.moderationCase.deleteMany({ where: { id: { in: cases.map((c) => c.id) } } });
      await db.client.comment.deleteMany({ where: { id: { in: comments.map((c) => c.id) } } });
      await db.client.reaction.deleteMany({
        where: { targetType: 'CARD', targetId: { in: cardIds } },
      });
      await db.client.knowledgeCard.deleteMany({ where: { id: { in: cardIds } } });
      for (const id of cardIds)
        await db.client.opsTask.deleteMany({
          where: { refId: { startsWith: 'knowledge:' + id + ':' } },
        });
      await db.client.auditLog.deleteMany({ where: { ua } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.communityPost.deleteMany({ where: { id: { in: [question, answer] } } });
      await db.client.space.deleteMany({ where: { id: space } });
      await db.client.person.deleteMany({ where: { id: person } });
      await db.client.verification.deleteMany({ where: { id: proof } });
      await db.client.course.deleteMany({ where: { id: course } });
      await db.client.gearModel.deleteMany({ where: { id: gear } });
      await db.client.gearCategory.deleteMany({ where: { code: gearCategory } });
      await db.client.event.deleteMany({ where: { id: event } });
      await db.client.season.deleteMany({ where: { id: season } });
      await db.client.userPersona.deleteMany({ where: { userId: { in: users } } });
      await db.client.consent.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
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
  test('drafts require human review; edits, expiry and private sources revoke publication; topics schedule and filter references', async () => {
    let card = (
      await http(admin, 'post', 'cards/draft', {
        slug: 'draft-' + admin.toLowerCase(),
        sourcePostIds: [answer],
      }).expect(200)
    ).body.data;
    cardIds.push(card.id);
    expect(card).toMatchObject({ aiProvider: 'MOCK', status: 'DRAFT', authorPersonIds: [person] });
    card = (
      await http(admin, 'patch', `cards/${card.id}`, {
        version: card.version,
        courseIds: [course],
        gearIds: [gear],
      }).expect(200)
    ).body.data;
    await http('', 'get', 'cards/' + card.slug).expect(404);
    await http(admin, 'post', `cards/${card.id}/publish`, { version: card.version }).expect(422);
    expect(
      (await http(admin, 'get', 'card-reviewers?q=Knowledge').expect(200)).body.data,
    ).toContainEqual({ id: expert, displayName: 'Knowledge fixture' });
    card = (
      await http(admin, 'post', `cards/${card.id}/assign`, {
        version: card.version,
        reviewerUserId: expert,
      }).expect(200)
    ).body.data;
    await http(other, 'get', `card-reviews/${card.id}`).expect(403);
    await http(expert, 'get', 'me/card-reviews').expect(200);
    card = (
      await http(expert, 'post', `card-reviews/${card.id}/decide`, {
        version: card.version,
        decision: 'APPROVE',
      }).expect(200)
    ).body.data;
    card = (
      await http(admin, 'post', `cards/${card.id}/publish`, { version: card.version }).expect(200)
    ).body.data;
    expect(
      (await http('', 'get', 'cards/' + card.slug + '?lang=en').expect(200)).body.data,
    ).toMatchObject({
      authors: [{ slug: ua.toLowerCase(), name: 'English author' }],
      courses: [{ slug: ua.toLowerCase(), title: 'English course' }],
      gear: [{ slug: ua.toLowerCase(), name: 'Test drum' }],
      reviewer: { name: 'Knowledge fixture' },
    });
    expect(
      (await http('', 'get', `posts/${question}/cards`).expect(200)).body.data.map(
        (r: { id: string }) => r.id,
      ),
    ).toContain(card.id);
    await db.client.gearModel.update({ where: { id: gear }, data: { status: 'HIDDEN' } });
    expect(
      (await http('', 'get', 'cards/' + card.slug + '?lang=en').expect(200)).body.data.gear,
    ).toEqual([]);
    await db.client.gearModel.update({ where: { id: gear }, data: { status: 'PUBLISHED' } });
    await http(other, 'post', 'reactions', {
      targetType: 'CARD',
      targetId: card.id,
      kind: 'LIKE',
    }).expect(200);
    await http(other, 'post', 'comments', {
      targetType: 'CARD',
      targetId: card.id,
      body: '希望补充节拍练习',
      visibility: 'PUBLIC',
    }).expect(200);

    const oldVersion = card.version;
    card = (
      await http(admin, 'patch', `cards/${card.id}`, {
        version: card.version,
        summary: '先稳定拍速，再配合呼吸完成预备动作。',
      }).expect(200)
    ).body.data;
    expect(card.lastCheckedAt).toBeUndefined();
    await http(other, 'post', 'reactions', {
      targetType: 'CARD',
      targetId: card.id,
      kind: 'LIKE',
    }).expect(404);
    await http('', 'get', 'cards/' + card.slug).expect(404);
    await http(expert, 'post', `card-reviews/${card.id}/decide`, {
      version: oldVersion,
      decision: 'APPROVE',
    }).expect(409);
    card = (
      await http(expert, 'post', `card-reviews/${card.id}/decide`, {
        version: card.version,
        decision: 'APPROVE',
      }).expect(200)
    ).body.data;
    card = (
      await http(admin, 'post', `cards/${card.id}/publish`, { version: card.version }).expect(200)
    ).body.data;
    await db.client.knowledgeCard.update({
      where: { id: card.id },
      data: { nextReviewAt: new Date(Date.now() - 1) },
    });
    await http('', 'get', 'cards/' + card.slug).expect(404);
    expect((await http('', 'get', `posts/${question}/cards`).expect(200)).body.data).toEqual([]);
    await remind();
    await remind();
    expect(
      await db.client.opsTask.count({
        where: { refId: { startsWith: 'knowledge:' + card.id + ':' } },
      }),
    ).toBe(1);
    card = (
      await http(expert, 'post', `card-reviews/${card.id}/decide`, {
        version: card.version,
        decision: 'APPROVE',
      }).expect(200)
    ).body.data;
    await http('', 'get', 'cards/' + card.slug).expect(200);
    const template = (
      await http(admin, 'post', 'checklist-templates', {
        itemKey: 'knowledge-' + admin,
        title: 'Review preparation',
        leadDays: 42,
        dependsOn: [],
        cardIds: [card.id],
        enabled: true,
      }).expect(200)
    ).body.data;
    templateIds.push(template.id);
    let topic = (
      await http(admin, 'post', 'topics', {
        slug: 'topic-' + admin.toLowerCase(),
        title: '赛前集训',
        intro: '按顺序完成练习。',
        kind: 'PRESEASON',
        eventId: event,
        items: [
          { targetType: 'CARD', targetId: card.id, sort: 0 },
          { targetType: 'COURSE', targetId: course, sort: 1 },
        ],
      }).expect(200)
    ).body.data;
    topicIds.push(topic.id);
    expect(new Date(topic.publishAt).getTime()).toBe(
      (await db.client.event.findUniqueOrThrow({ where: { id: event } })).startAt.getTime() -
        42 * 86400000,
    );
    topic = (
      await http(admin, 'post', `topics/${topic.id}/publish`, { version: topic.version }).expect(
        200,
      )
    ).body.data;
    await http('', 'get', 'topics/' + topic.slug).expect(404);
    await db.client.knowledgeTopic.update({
      where: { id: topic.id },
      data: { publishAt: new Date(Date.now() - 1000) },
    });
    expect(
      (await http('', 'get', 'topics/' + topic.slug).expect(200)).body.data.items,
    ).toHaveLength(2);
    await db.client.communityPost.update({
      where: { id: answer },
      data: { visibility: 'PRIVATE' },
    });
    await http('', 'get', 'cards/' + card.slug).expect(404);
    expect((await http('', 'get', 'topics/' + topic.slug).expect(200)).body.data.items).toEqual([
      {
        targetType: 'COURSE',
        targetId: course,
        sort: 1,
        slug: ua.toLowerCase(),
        title: 'Knowledge fixture',
      },
    ]);
    await http(admin, 'post', 'checklist-templates', {
      itemKey: 'invalid-' + admin,
      title: 'Unavailable card',
      leadDays: 42,
      dependsOn: [],
      cardIds: [card.id],
      enabled: true,
    }).expect(400);
    await http(admin, 'post', `topics/${topic.id}/unpublish`, { version: topic.version }).expect(
      200,
    );
    await http('', 'get', 'topics/' + topic.slug).expect(404);
    await db.client.featureFlag.update({ where: { key: 'knowledge' }, data: { enabled: false } });
    await http('', 'get', 'cards/' + card.slug).expect(403);
  });
});
