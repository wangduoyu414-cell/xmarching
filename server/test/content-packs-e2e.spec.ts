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
import { ContentPacks } from '../src/domain/ecosystem/content-packs';
import { CONTENT_PACK_LANGUAGES, ContentPackProviders } from '../src/infra/content-pack-provider';
import { DashscopeCompanion } from '../src/infra/dashscope-companion';
import { participationResumeItems } from '../src/domain/ecosystem/content-pack-sources';
describe('post-event content pack and private participation cards', () => {
  let app: INestApplication, db: Db, contract: ResponseContract, flags: FeatureFlag[];
  const admin = ulid(),
    role = ulid(),
    user = ulid(),
    outsider = ulid(),
    person = ulid(),
    team = ulid(),
    event = ulid(),
    season = ulid(),
    show = ulid(),
    credit = ulid(),
    result = ulid(),
    work = ulid(),
    ua = 'packs-' + ulid();
  const keys = ['season', 'graph', 'operations'],
    users = [user, outsider],
    cookies: Record<string, string[]> = {};
  function http(
    who: string | null,
    method: 'get' | 'post' | 'patch' | 'put',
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
        'User-Agent': ua,
        'Idempotency-Key': key,
      });
    if (body) req.send(body);
    return req.expect((res) => {
      if (res.status < 300) contract.assert(method, url.split('?')[0], res);
    });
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
        username: ua,
        displayName: 'Pack test',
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
        name: 'Pack test',
        permissions: [
          'ecosystem_season:read',
          'ecosystem_season:write',
          'ecosystem_operations:read',
          'ecosystem_operations:write',
        ],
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
          nickname: 'Pack participant',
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
          persona: 'ENTHUSIAST',
          primary: true,
          status: 'SELF_DECLARED',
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
    await db.client.person.create({
      data: {
        id: person,
        slug: ua.toLowerCase(),
        displayName: 'Confirmed performer',
        userId: user,
        isMinor: false,
        visibility: 'PUBLIC',
        status: 'PUBLISHED',
      },
    });
    await db.client.team.create({
      data: {
        id: team,
        slug: team.toLowerCase(),
        name: { 'zh-CN': '参演队', en: 'Pack team' },
        country: 'CN',
        city: {},
        type: 'SCHOOL',
        socials: [],
        status: 'PUBLISHED',
      },
    });
    const years = (await db.client.season.findMany({ select: { year: true } })).map((s) => s.year);
    await db.client.season.create({
      data: {
        id: season,
        year: Array.from({ length: 150 }, (_, i) => 2050 + i).find((y) => !years.includes(y))!,
        name: { 'zh-CN': 'Pack season' },
        notice: {},
        scheduleNote: {},
        isCurrent: false,
        status: 'PUBLISHED',
      },
    });
    await db.client.event.create({
      data: {
        id: event,
        slug: ua.toLowerCase(),
        seasonId: season,
        name: { 'zh-CN': '演出测试', en: 'Pack event' },
        summary: {},
        description: {},
        startAt: new Date(Date.now() - 2 * 86400000),
        endAt: new Date(Date.now() - 3600000),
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
        publishedAt: new Date(Date.now() - 86400000),
        seo: {},
      },
    });
    await db.client.show.create({
      data: {
        id: show,
        source: 'MANUAL',
        teamId: team,
        seasonId: season,
        title: { 'zh-CN': '演出节目', en: 'Pack show' },
        status: 'PUBLISHED',
      },
    });
    await db.client.credit.create({
      data: {
        id: credit,
        showId: show,
        subjectType: 'PERSON',
        subjectId: person,
        role: 'PERFORMER',
        status: 'CONFIRMED',
        initiatedBy: 'SELF',
        initiatorUserId: user,
        confirmedAt: new Date(),
      },
    });
    await db.client.eventResult.create({
      data: {
        id: result,
        eventId: event,
        teamId: team,
        showId: show,
        place: 1,
        totalScore: 90,
        captions: [],
        published: true,
      },
    });
    await db.client.work.create({
      data: {
        id: work,
        eventId: event,
        teamId: team,
        seasonId: season,
        showId: show,
        title: { 'zh-CN': '演出作品', en: 'Pack work' },
        video: {},
        featured: false,
        status: 'PUBLISHED',
        publishedAt: new Date(),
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
      await db.client.opsTask.deleteMany({ where: { refId: event } });
      await db.client.participationCard.deleteMany({ where: { eventId: event } });
      await db.client.contentPack.deleteMany({ where: { eventId: event } });
      await db.client.work.deleteMany({ where: { id: work } });
      await db.client.eventResult.deleteMany({ where: { eventId: event } });
      await db.client.credit.deleteMany({ where: { showId: show } });
      await db.client.show.deleteMany({ where: { id: show } });
      await db.client.event.deleteMany({ where: { id: event } });
      await db.client.season.deleteMany({ where: { id: season } });
      await db.client.team.deleteMany({ where: { id: team } });
      await db.client.person.deleteMany({ where: { id: person } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.userPersona.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.auditLog.deleteMany({ where: { OR: [{ ua }, { adminId: admin }] } });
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
  test('auto draft, human publication, receipt privacy and withdrawal', async () => {
    const model = new DashscopeCompanion(
      {
        baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        apiKey: 'test-only',
        model: 'test-only',
      },
      async (_url, init) => {
        const sent = JSON.parse(JSON.parse(String(init?.body)).messages[1].content);
        if (sent.event.id === event) {
          expect(sent.facts).toEqual(
            expect.arrayContaining([
              { id: result, type: 'RESULT', title: '参演队', place: 1, score: '90' },
            ]),
          );
          expect(sent.facts.some((f: { type: string }) => f.type === 'CREDIT')).toBe(false);
        }
        return globalThis.Response.json({
          choices: [
            {
              finish_reason: 'stop',
              message: {
                content: JSON.stringify({
                  newsDrafts: Object.fromEntries(
                    CONTENT_PACK_LANGUAGES.map((lang) => [lang, 'Draft for review ' + lang]),
                  ),
                  sourceIds: [sent.event.id],
                }),
              },
            },
          ],
        });
      },
    );
    jest
      .spyOn(app.get(ContentPackProviders).news, 'draft')
      .mockImplementation((input) => model.news(input, CONTENT_PACK_LANGUAGES));
    await app.get(ContentPacks).generateDue();
    let pack = (await http(admin, 'get', `events/${event}/content-pack`).expect(200)).body.data;
    expect(pack).toMatchObject({ status: 'DRAFT', provider: 'DASHSCOPE', aiGenerated: true });
    expect(Object.keys(pack.newsDrafts)).toHaveLength(8);
    expect(pack.items.map((i: { type: string }) => i.type)).toEqual(
      expect.arrayContaining(['RESULT', 'WORK', 'PARTICIPATION_CARD', 'CREDIT']),
    );
    await http(null, 'get', `events/${event}/content-pack`).expect(404);
    expect(
      (await http(user, 'get', 'me/participation-cards').expect(200)).body.data.items,
    ).toHaveLength(0);
    const unchanged = await http(admin, 'post', `events/${event}/content-pack/generate`).expect(
      200,
    );
    expect(unchanged.body.data.version).toBe(pack.version);
    const task = await db.client.opsTask.findUniqueOrThrow({
      where: { source_refType_refId: { source: 'CONTENT', refType: 'CONTENT_PACK', refId: event } },
    });
    const taskView = async () =>
      (await http(admin, 'get', 'ops/tasks/' + task.id).expect(200)).body.data;
    const approve = (version: number) =>
      http(admin, 'post', 'ops/tasks/batch', {
        tasks: [{ id: task.id, version }],
        command: { action: 'DONE', decision: 'APPROVE', reason: '逐项核对稿件', version },
      });
    const oldTask = await taskView();
    await http(admin, 'put', `events/${event}/content-pack`, {
      items: pack.items,
      newsDrafts: { en: 2 },
      version: pack.version,
    }).expect(400);
    expect((await taskView()).version).toBe(oldTask.version);
    const newsDrafts = Object.fromEntries(
      Object.keys(pack.newsDrafts).map((lang) => [lang, 'Human reviewed ' + lang]),
    );
    pack = (
      await http(admin, 'put', `events/${event}/content-pack`, {
        items: pack.items
          .slice()
          .reverse()
          .map((i: object, sort: number) => ({ ...i, sort })),
        newsDrafts,
        version: pack.version,
      }).expect(200)
    ).body.data;
    expect(await taskView()).toMatchObject({ status: 'OPEN', version: oldTask.version + 1 });
    await approve(oldTask.version).expect(409);
    expect(
      (await http(admin, 'get', `events/${event}/content-pack`).expect(200)).body.data,
    ).toMatchObject({ status: 'DRAFT', version: pack.version, newsDrafts });
    await http(null, 'get', `events/${event}/content-pack`).expect(404);
    expect(await db.client.participationCard.count({ where: { eventId: event } })).toBe(0);
    expect(
      await db.client.notification.count({ where: { userId: user, key: 'participation_card' } }),
    ).toBe(0);
    pack = (
      await http(admin, 'post', `events/${event}/content-pack/publish`, {
        version: pack.version,
      }).expect(200)
    ).body.data;
    expect(pack.status).toBe('PUBLISHED');
    expect(
      (await http(null, 'get', `events/${event}/content-pack?lang=en`).expect(200)).body.data.news,
    ).toBe('Human reviewed en');
    let card = (await http(user, 'get', 'me/participation-cards?lang=en').expect(200)).body.data
      .items[0];
    expect(card).toMatchObject({ visibility: 'PRIVATE', teamName: 'Pack team', resultId: result });
    expect(
      await db.client.notification.count({ where: { userId: user, key: 'participation_card' } }),
    ).toBe(1);
    await http(outsider, 'get', `participation-cards/${card.id}`).expect(404);
    expect(await db.client.$transaction((tx) => participationResumeItems(tx, user, true))).toEqual(
      [],
    );
    const privacyKey = randomUUID(),
      privacyBody = { visibility: 'PUBLIC', version: card.version };
    card = (
      await http(user, 'patch', `participation-cards/${card.id}`, privacyBody, privacyKey).expect(
        200,
      )
    ).body.data;
    expect(
      await db.client.$transaction((tx) => participationResumeItems(tx, user, true)),
    ).toHaveLength(1);
    await db.client.work.update({ where: { id: work }, data: { status: 'DRAFT' } });
    const withdrawn = (await http(null, 'get', `events/${event}/content-pack`).expect(200)).body
      .data;
    expect(withdrawn.items.some((i: { targetId: string }) => i.targetId === work)).toBe(false);
    pack = (
      await http(admin, 'post', `events/${event}/content-pack/unpublish`, {
        version: pack.version,
      }).expect(200)
    ).body.data;
    await http(null, 'get', `events/${event}/content-pack`).expect(404);
    await http(user, 'patch', `participation-cards/${card.id}`, privacyBody, privacyKey).expect(
      404,
    );
    await http(admin, 'post', `events/${event}/content-pack/publish`, {
      version: pack.version,
    }).expect(400);
    pack = (
      await http(admin, 'put', `events/${event}/content-pack`, {
        items: pack.items.filter((i: { targetId: string }) => i.targetId !== work),
        newsDrafts,
        version: pack.version,
      }).expect(200)
    ).body.data;
    await http(admin, 'post', `events/${event}/content-pack/publish`, {
      version: pack.version,
    }).expect(200);
    const current = (await http(admin, 'get', `events/${event}/content-pack`).expect(200)).body
      .data;
    const reopened = (
      await http(admin, 'post', `events/${event}/content-pack/unpublish`, {
        version: current.version,
      }).expect(200)
    ).body.data;
    const beforeChange = await taskView();
    await http(admin, 'put', `events/${event}/content-pack`, {
      version: reopened.version,
      items: reopened.items,
      newsDrafts: { ...newsDrafts, en: 'Reviewed again' },
    }).expect(200);
    await approve(beforeChange.version).expect(409);
    expect((await approve((await taskView()).version).expect(200)).body.data).toMatchObject([
      { id: task.id, status: 'DONE' },
    ]);
    expect(
      (await http(null, 'get', `events/${event}/content-pack?lang=en`).expect(200)).body.data.news,
    ).toBe('Reviewed again');
    expect(await db.client.participationCard.count({ where: { eventId: event } })).toBe(1);
    expect(
      await db.client.notification.count({ where: { userId: user, key: 'participation_card' } }),
    ).toBe(1);
    await db.client.credit.update({ where: { id: credit }, data: { status: 'WITHDRAWN' } });
    await http(user, 'get', `participation-cards/${card.id}`).expect(404);
    await db.client.featureFlag.update({ where: { key: 'season' }, data: { enabled: false } });
    await http(null, 'get', `events/${event}/content-pack`).expect(403);
  });
});
