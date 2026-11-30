import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';
import { ResponseContract } from './support/openapi-contract';
import { FeatureFlag } from '../src/generated/prisma/client';

describe('FR-54 commercial feed', () => {
  let app: INestApplication, db: Db, contract: ResponseContract, flags: FeatureFlag[];
  const run = ulid(),
    space = ulid(),
    admin = ulid(),
    role = ulid(),
    users = [ulid(), ulid(), ulid()],
    orgs = [ulid(), ulid(), ulid(), ulid()];
  const cookies: Record<string, string[]> = {};
  const keys = ['commercial', 'community', 'organizations', 'analytics'];
  const http = (user: string | null, method: 'get' | 'post', path: string, body?: object) => {
    const prefix = user === admin ? '/api/admin/v1/' : '/api/v1/';
    const r = request(app.getHttpServer())
      [method](prefix + path)
      .set('Cookie', user ? cookies[user] : [])
      .set('Origin', user === admin ? 'http://localhost:3002' : 'http://localhost:3001')
      .set('X-Requested-With', user === admin ? 'xmarching-admin' : 'xmarching-web');
    if (body) r.send(body);
    return r.expect((res) => {
      if (res.status < 300) contract.assert(method, (prefix + path).split('?')[0], res);
    });
  };
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    flags = await db.client.featureFlag.findMany({ where: { key: { in: keys } } });
    await db.client.featureFlag.updateMany({
      where: { key: { in: keys } },
      data: { enabled: true },
    });
    for (const [i, id] of users.entries())
      await db.client.user.create({
        data: {
          id,
          nickname: 'Commercial fixture',
          locale: 'zh-CN',
          status: 'ACTIVE',
          birthDate: new Date(i === 1 ? '2014-01-01' : '1990-01-01'),
          isMinor: i === 1,
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
    await db.client.admin.create({
      data: {
        id: admin,
        username: 'ad-' + run,
        displayName: 'Test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: role,
        code: 'ad-' + run,
        name: 'Test',
        permissions: ['ecosystem_operations:read'],
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    await db.client.space.create({
      data: {
        id: space,
        code: 'ad-' + run,
        name: 'Test section',
        kind: 'SQUARE',
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
        tier: 'PUBLIC',
      },
    });
    for (const id of orgs)
      await db.client.organization.create({
        data: {
          id,
          slug: 'ad-' + id,
          name: { 'zh-CN': '演示品牌' },
          type: 'BRAND',
          categories: [],
          regionCode: 'CN-BJ',
          status: 'PUBLISHED',
        },
      });
    for (let i = 0; i < 40; i++)
      await db.client.communityPost.create({
        data: {
          id: ulid(),
          spaceId: space,
          type: 'QUESTION',
          authorUserId: users[0],
          personaSnapshot: {
            userId: users[0],
            displayName: 'Test',
            persona: 'ENTHUSIAST',
            verificationStatus: 'SELF_DECLARED',
            scopeRoles: [],
            capturedAt: new Date().toISOString(),
          },
          title: 'Commercial test ' + i,
          body: 'Fixture',
          structured: {},
          fileIds: [],
          visibility: 'PUBLIC',
          status: 'PUBLISHED',
          createdAt: new Date(Date.now() + i),
          ...(i < 4 ? { isBrandContent: true, sponsorOrgId: orgs[i] } : {}),
        },
      });
    await app.init();
    contract = new ResponseContract(document(app));
    for (const id of [...users, admin]) {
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
        'commercial-test',
      );
    }
  });
  afterAll(async () => {
    if (db) {
      await db.client.commercialDelivery.deleteMany({ where: { userId: { in: users } } });
      await db.client.follow.deleteMany({ where: { userId: { in: users } } });
      await db.client.commercialBrowse.deleteMany({ where: { userId: { in: users } } });
      await db.client.activityEvent.deleteMany({ where: { userId: { in: users } } });
      await db.client.communityPost.deleteMany({ where: { spaceId: space } });
      await db.client.space.deleteMany({ where: { id: space } });
      await db.client.organization.deleteMany({ where: { id: { in: orgs } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.adminRole.deleteMany({ where: { adminId: admin } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      for (const f of flags)
        await db.client.featureFlag.update({ where: { key: f.key }, data: { enabled: f.enabled } });
    }
    if (app) await app.close();
  });
  test('spacing, daily caps, ownership, hide feedback, minors and mature retention', async () => {
    const base = 'community/feed?type=QUESTION&pageSize=12&spaceCode=ad-' + run;
    const first = (await http(users[0], 'get', base).expect(200)).body.data;
    const second = (
      await http(
        users[0],
        'get',
        base + '&cursor=' + first.nextCursor + '&browseId=' + first.browseId,
      ).expect(200)
    ).body.data;
    const combined = [...first.items, ...second.items];
    expect(combined.flatMap((r, i) => (r.commercial ? [i] : []))).toEqual([8, 17, 26]);
    const delivery = first.items[8].commercial.deliveryId;
    await http(users[2], 'post', 'community/commercial/' + delivery + '/feedback', {
      action: 'IMPRESSION',
    }).expect(404);
    await http(users[0], 'post', 'community/commercial/' + delivery + '/feedback', {
      action: 'IMPRESSION',
    }).expect(200);
    await http(users[0], 'post', 'community/commercial/' + delivery + '/feedback', {
      action: 'HIDE',
    }).expect(200);
    const third = (
      await http(
        users[0],
        'get',
        base + '&cursor=' + second.nextCursor + '&browseId=' + first.browseId,
      ).expect(200)
    ).body.data;
    expect(third.items.every((r: { commercial: unknown }) => !r.commercial)).toBe(true);
    await http(
      users[0],
      'get',
      base + '&cursor=' + first.nextCursor + '&browseId=' + first.browseId,
    ).expect(400);
    const refresh = await Promise.all([
      http(users[0], 'get', base).expect(200),
      http(users[0], 'get', base).expect(200),
    ]);
    expect(refresh.flatMap((r) => r.body.data.items).filter((i) => i.commercial)).toHaveLength(1);
    for (const who of [null, users[1]]) {
      const data = (await http(who, 'get', base).expect(200)).body.data;
      expect(data.browseId).toBeNull();
      expect(data.items.every((i: { commercial: unknown }) => !i.commercial)).toBe(true);
    }
    const control = (
      await http(users[2], 'get', 'community/feed?type=QUESTION&pageSize=3').expect(200)
    ).body.data;
    const start = new Date(Date.now() - 32 * 86400000);
    await db.client.commercialBrowse.update({
      where: { id: first.browseId },
      data: { createdAt: start },
    });
    await db.client.commercialBrowse.update({
      where: { id: control.browseId },
      data: { createdAt: start },
    });
    await db.client.commercialDelivery.update({
      where: { id: delivery },
      data: { shownAt: new Date(+start + 1000) },
    });
    await db.client.activityEvent.create({
      data: {
        id: ulid(),
        userId: users[0],
        type: 'lesson.complete',
        context: {},
        origin: 'SERVER',
        dedupeKey: run,
        at: new Date(+start + 7 * 86400000 + 1000),
      },
    });
    const stats = (
      await http(
        admin,
        'get',
        'community/commercial/retention?year=' +
          (await db.client.commercialBrowse.findUniqueOrThrow({ where: { id: first.browseId } }))
            .seasonYear,
      ).expect(200)
    ).body.data;
    expect(stats.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ exposed: true, day: 7, returned: 1 }),
        expect.objectContaining({ exposed: false, day: 7, returned: 0 }),
      ]),
    );
  });
  test('following shows only explicitly followed brands under the same spacing and daily limits', async () => {
    for (const [targetType, targetId] of [
      ['SPACE', space],
      ['ORG', orgs[0]],
    ])
      await db.client.follow.create({
        data: { id: ulid(), userId: users[2], targetType, targetId },
      });
    const data = (
      await http(users[2], 'get', 'community/feed?tab=following&pageSize=12').expect(200)
    ).body.data;
    expect(data.items.filter((r: { commercial: unknown }) => r.commercial)).toHaveLength(1);
    expect(data.items[8].commercial.orgSlug).toBe('ad-' + orgs[0]);
    const again = (
      await http(users[2], 'get', 'community/feed?tab=following&pageSize=12').expect(200)
    ).body.data;
    expect(again.items.some((r: { commercial: unknown }) => r.commercial)).toBe(false);
  });
});
