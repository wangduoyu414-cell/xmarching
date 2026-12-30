import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Sessions } from '../src/domain/auth/sessions';
import { FeatureFlag } from '../src/generated/prisma/client';
import { Db } from '../src/infra/prisma';
import { Providers } from '../src/infra/providers';
import { pendingObjectKey } from '../src/domain/files/files';
import { ResponseContract } from './support/openapi-contract';
describe('equipment library and team walls', () => {
  let app: INestApplication, db: Db, contract: ResponseContract, flags: FeatureFlag[];
  const run = ulid(),
    admin = ulid(),
    role = ulid(),
    manager = ulid(),
    stranger = ulid(),
    org = ulid(),
    team1 = ulid(),
    team2 = ulid(),
    category = 'gear-' + run;
  const cookies: Record<string, string[]> = {},
    models: string[] = [],
    keys = ['gear', 'graph', 'organizations'];
  const slug = 'gear-' + run.toLowerCase();
  let model: string, categoryId: string, wall: string, wallVersion: number;
  function http(
    who: string | null,
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    body?: object,
  ) {
    const back = who === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path;
    const r = request(app.getHttpServer())
      [method](url)
      .set('Cookie', who ? cookies[who] : [])
      .set({
        Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
        'Idempotency-Key': randomUUID(),
        'User-Agent': 'gear-e2e',
      });
    if (body) r.send(body);
    return r.expect((res) => {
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
        username: 'gear_' + run,
        displayName: 'Gear test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: role,
        code: 'gear_' + run,
        name: 'Gear test',
        builtIn: false,
        permissions: [
          'file:write',
          'ecosystem_gear:read',
          'ecosystem_gear:write',
          'ecosystem_graph:read',
          'ecosystem_graph:write',
          'ecosystem_operations:read',
          'ecosystem_operations:write',
        ],
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    for (const id of [manager, stranger])
      await db.client.user.create({
        data: {
          id,
          nickname: '装备测试',
          realName: '测试',
          locale: 'zh-CN',
          status: 'ACTIVE',
          birthDate: new Date('1990-01-01'),
          isMinor: false,
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
    for (const id of [team1, team2])
      await db.client.team.create({
        data: {
          id,
          slug: slug + '-' + id.toLowerCase(),
          name: { 'zh-CN': '测试团' },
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
        userId: manager,
        role: 'TEAM_ADMIN',
        scopeType: 'TEAM',
        scopeId: team1,
        status: 'ACTIVE',
        assignedBy: admin,
      },
    });
    await db.client.organization.create({
      data: {
        id: org,
        slug,
        name: { 'zh-CN': '测试品牌' },
        type: 'MANUFACTURER',
        categories: [],
        regionCode: 'CN-BJ',
        status: 'PUBLISHED',
      },
    });
    await db.client.orgMember.create({
      data: { id: ulid(), orgId: org, userId: manager, role: 'OWNER', status: 'ACTIVE' },
    });
    await app.init();
    contract = new ResponseContract(document(app));
    for (const id of [admin, manager, stranger]) {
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
        'gear-e2e',
      );
    }
  });
  afterAll(async () => {
    try {
      await db.client.gearOrganization.deleteMany({ where: { orgId: org } });
      await db.client.teamGear.deleteMany({ where: { teamId: { in: [team1, team2] } } });
      await db.client.follow.deleteMany({ where: { userId: { in: [manager, stranger] } } });
      await db.client.disclosure.deleteMany({
        where: { targets: { array_contains: [{ targetType: 'ORG', targetId: org }] } },
      });
      await db.client.gearModel.deleteMany({ where: { id: { in: models } } });
      for (const file of await db.client.file.findMany({
        where: { ownerType: 'ADMIN', ownerId: admin },
      })) {
        for (const key of [file.objectKey, pendingObjectKey(file.objectKey)])
          await app.get(Providers).storage.deleteObject(file.bucket, key);
        await db.client.file.delete({ where: { id: file.id } });
      }
      await db.client.gearCategory.deleteMany({ where: { code: category } });
      await db.client.orgMember.deleteMany({ where: { orgId: org } });
      await db.client.organization.deleteMany({ where: { id: org } });
      await db.client.scopeRole.deleteMany({ where: { userId: manager } });
      await db.client.activityEvent.deleteMany({ where: { teamId: { in: [team1, team2] } } });
      await db.client.team.deleteMany({ where: { id: { in: [team1, team2] } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: [manager, stranger] } } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.auditLog.deleteMany({
        where: { OR: [{ ua: 'gear-e2e' }, { adminId: admin }] },
      });
      await db.client.user.deleteMany({ where: { id: { in: [manager, stranger] } } });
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
  test('publishing, scoped edits, distinct team counts, organization links and disclosure', async () => {
    await db.client.featureFlag.update({ where: { key: 'gear' }, data: { enabled: false } });
    await http(null, 'get', 'gear').expect(403);
    const c = (
      await http(admin, 'post', 'gear-categories', {
        code: category,
        name: { 'zh-CN': '打击乐测试', en: 'Percussion test' },
      }).expect(200)
    ).body.data;
    categoryId = c.id;
    expect(c.name.en).toBe('Percussion test');
    await db.client.featureFlag.update({ where: { key: 'gear' }, data: { enabled: true } });
    let m = (
      await http(admin, 'post', 'gear-models', {
        slug,
        name: { 'zh-CN': '测试小鼓', en: 'Test snare' },
        categoryCode: category,
        brandOrgId: org,
        imageFileIds: [],
        specs: [
          { key: { 'zh-CN': '尺寸', en: 'Size' }, value: { 'zh-CN': '14 英寸', en: '14 inches' } },
        ],
      }).expect(200)
    ).body.data;
    model = m.id;
    models.push(model);
    await http(null, 'get', 'gear/' + slug).expect(404);
    m = (
      await http(admin, 'post', 'gear-models/' + model + '/publish', { version: m.version }).expect(
        200,
      )
    ).body.data;
    const json = Buffer.from('{"asset":{"version":"2.0"}}'.padEnd(28, ' ')),
      bytes = Buffer.alloc(20 + json.length);
    [0x46546c67, 2, bytes.length, json.length, 0x4e4f534a].forEach((v, i) =>
      bytes.writeUInt32LE(v, 4 * i),
    );
    json.copy(bytes, 20);
    const uploadInput = {
      purpose: 'GEAR_MODEL_3D',
      fileName: 'test.glb',
      contentType: 'model/gltf-binary',
      size: bytes.length,
    };
    await http(manager, 'post', 'uploads/policy', uploadInput).expect(400);
    const policy = (await http(admin, 'post', 'uploads/policy', uploadInput).expect(200)).body.data;
    const form = new FormData();
    for (const [key, value] of Object.entries(policy.fields)) form.append(key, String(value));
    form.append(
      'file',
      new Blob([new Uint8Array(bytes)], { type: 'model/gltf-binary' }),
      'test.glb',
    );
    expect((await fetch(policy.uploadUrl, { method: 'POST', body: form })).ok).toBe(true);
    const file = (await http(admin, 'post', 'uploads/' + policy.fileId + '/complete').expect(200))
      .body.data;
    m = (
      await http(admin, 'patch', 'gear-models/' + model, {
        version: m.version,
        model3dFileId: file.id.toLowerCase(),
      }).expect(200)
    ).body.data;
    const publicModel = (await http(null, 'get', 'gear/' + slug + '?lang=en').expect(200)).body
      .data;
    expect(publicModel).toMatchObject({
      name: 'Test snare',
      locale: 'en',
      isFallback: false,
      images: [],
      specs: [{ key: 'Size', value: '14 inches' }],
    });
    expect(publicModel.model3d).toEqual({ url: expect.any(String) });
    expect(publicModel.brand).toEqual({ slug: expect.any(String), name: expect.any(String) });
    for (const field of ['imageFileIds', 'brandOrgId', 'model3dFileId'])
      expect(publicModel).not.toHaveProperty(field);
    expect(publicModel.organizations.every((o: object) => !('orgId' in o))).toBe(true);
    expect(m.model3d.id).toBe(file.id);
    expect(m.specs[0].key.en).toBe('Size');
    expect(
      (await http(null, 'get', 'gear-categories?q=' + category + '&lang=en').expect(200)).body.data
        .items[0],
    ).toMatchObject({ name: 'Percussion test', locale: 'en', isFallback: false });
    expect(
      (await http(null, 'get', 'gear?q=' + slug + '&lang=fr').expect(200)).body.data.items[0],
    ).toMatchObject({
      name: 'Test snare',
      locale: 'en',
      isFallback: true,
      model3d: publicModel.model3d,
    });
    await http(admin, 'patch', 'gear-models/' + model, {
      version: m.version,
      model3dFileId: null,
    }).expect(200);
    await http(stranger, 'post', 'teams/' + team1 + '/gear', { gearModelId: model }).expect(403);
    const w = (
      await http(manager, 'post', 'teams/' + team1 + '/gear', {
        gearModelId: model,
        sinceYear: 2025,
      }).expect(200)
    ).body.data;
    wall = w.id;
    wallVersion = w.version;
    expect(
      (await http(manager, 'post', 'teams/' + team1 + '/gear', { gearModelId: model }).expect(200))
        .body.data.id,
    ).toBe(wall);
    await http(admin, 'post', 'teams/' + team1 + '/gear', {
      gearModelId: model,
      sectionCode: 'PERCUSSION',
    }).expect(200);
    await http(admin, 'post', 'teams/' + team2 + '/gear', { gearModelId: model }).expect(200);
    expect((await http(null, 'get', 'gear/' + slug).expect(200)).body.data.teamCount).toBe(2);
    await db.client.team.update({ where: { id: team2 }, data: { status: 'DRAFT' } });
    expect((await http(null, 'get', 'gear/' + slug).expect(200)).body.data.teamCount).toBe(1);
    await db.client.team.update({ where: { id: team2 }, data: { status: 'PUBLISHED' } });
    const rel = (
      await http(manager, 'post', 'orgs/' + org + '/gear', {
        gearModelId: model,
        role: 'SELLER',
      }).expect(200)
    ).body.data;
    await http(stranger, 'delete', 'org-gear/' + rel.id).expect(403);
    expect(
      (await http(null, 'get', 'orgs/' + org + '/gear').expect(200)).body.data.items.map(
        (v: { id: string }) => v.id,
      ),
    ).toContain(model);
    await db.client.disclosure.create({
      data: {
        id: ulid(),
        relationType: 'SPONSOR',
        statement: { 'zh-CN': '测试利益关系' },
        targets: [{ targetType: 'ORG', targetId: org }],
        public: true,
      },
    });
    expect(
      (await http(null, 'get', 'disclosures?targetType=GEAR&targetId=' + model).expect(200)).body
        .data,
    ).toHaveLength(1);
    await db.client.teamGear.update({ where: { id: wall }, data: { dealId: ulid() } });
    expect(
      (await http(null, 'get', 'teams/' + team1 + '/gear').expect(200)).body.data.items.every(
        (v: { dealId?: string }) => !v.dealId,
      ),
    ).toBe(true);
    await http(manager, 'patch', 'team-gear/' + wall, {
      version: wallVersion,
      status: 'RETIRED',
    }).expect(200);
    await http(manager, 'patch', 'team-gear/' + wall, {
      version: wallVersion,
      status: 'IN_USE',
    }).expect(409);
    expect(
      await db.client.activityEvent.count({ where: { type: 'gear_added', teamId: team1 } }),
    ).toBe(2);
  });
  test('model merge preserves links, canonical URL and follows; disabled category hides models', async () => {
    let s = (
      await http(admin, 'post', 'gear-models', {
        slug: slug + '-old',
        name: { 'zh-CN': '旧型号' },
        categoryCode: category,
        specs: [],
        imageFileIds: [],
      }).expect(200)
    ).body.data;
    models.push(s.id);
    s = (
      await http(admin, 'post', 'gear-models/' + s.id + '/publish', { version: s.version }).expect(
        200,
      )
    ).body.data;
    await http(admin, 'post', 'teams/' + team2 + '/gear', { gearModelId: s.id }).expect(200);
    await http(admin, 'post', 'gear-models/' + s.id + '/organizations', {
      orgId: org,
      role: 'REPAIRER',
    }).expect(200);
    await http(manager, 'post', 'follows', {
      targetType: 'GEAR',
      targetId: s.id,
      level: 'DIGEST',
    }).expect(200);
    await http(admin, 'post', 'gear-models/' + model + '/merge', {
      entityType: 'GEAR',
      targetId: model,
      sourceIds: [slug],
      reason: '拒绝将别名当作独立型号',
    }).expect(400);
    expect(await db.client.teamGear.count({ where: { gearModelId: model } })).toBe(3);
    await http(admin, 'post', 'gear-models/' + model + '/merge', {
      entityType: 'GEAR',
      targetId: model,
      sourceIds: [s.id],
      reason: '同一型号去重',
    }).expect(200);
    expect((await http(null, 'get', 'gear/' + slug + '-old').expect(308)).headers.location).toBe(
      '/api/v1/gear/' + slug,
    );
    expect(await db.client.teamGear.count({ where: { gearModelId: s.id } })).toBe(0);
    expect(
      await db.client.follow.count({
        where: { userId: manager, targetId: model, targetType: 'GEAR' },
      }),
    ).toBe(1);
    expect(
      (await http(null, 'get', 'gear/' + slug).expect(200)).body.data.organizations
        .map((v: { role: string }) => v.role)
        .sort(),
    ).toEqual(['MAKER', 'REPAIRER', 'SELLER']);
    const ranking = (await http(null, 'get', 'gear/rankings?q=' + slug).expect(200)).body.data
      .items;
    expect(ranking).toHaveLength(1);
    expect(ranking[0].teamCount).toBe(2);
    expect(typeof ranking[0].gear.name).toBe('string');
    expect(ranking[0].gear.model3d).toBeNull();
    await http(admin, 'patch', 'gear-categories/' + categoryId, {
      version: 1,
      enabled: false,
    }).expect(200);
    await http(null, 'get', 'gear/' + slug).expect(404);
    await db.client.scopeRole.updateMany({
      where: { userId: manager },
      data: { status: 'REVOKED' },
    });
    await http(manager, 'delete', 'team-gear/' + wall).expect(403);
  });
});
