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

describe('disclosures and seed programs', () => {
  let app: INestApplication, db: Db, contract: ResponseContract;
  const adminId = ulid(),
    roleId = ulid(),
    orgId = ulid(),
    aliasId = ulid(),
    gearId = ulid(),
    eventId = ulid(),
    productId = ulid(),
    categoryId = ulid(),
    suffix = ulid().toLowerCase(),
    region = 'DS-' + suffix.slice(-8);
  const cookies: string[] = [],
    disclosureIds: string[] = [],
    seedIds: string[] = [];
  let flags: FeatureFlag[] = [];
  function http(
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    body?: object,
    publicRead = false,
  ) {
    const url = (publicRead ? '/api/v1/' : '/api/admin/v1/') + path;
    const req = request(app.getHttpServer())
      [method](url)
      .set('Cookie', publicRead ? [] : cookies)
      .set({
        Origin: 'http://localhost:3002',
        'X-Requested-With': 'xmarching-admin',
        'Idempotency-Key': randomUUID(),
        'User-Agent': 'disclosures-e2e',
      });
    if (body) req.send(body);
    return req.expect((res) => {
      if (res.status < 300) contract.assert(method, url, res);
    });
  }
  async function create(extra: object = {}) {
    const res = await http('post', 'disclosures', {
      relationType: 'AGENT',
      statement: { 'zh-CN': '演示：联盟为品牌代理', en: 'Demo agency relationship' },
      targets: [{ targetType: 'ORG', targetId: orgId }],
      public: true,
      ...extra,
    }).expect(200);
    disclosureIds.push(res.body.data.id);
    return res.body.data;
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    flags = await db.client.featureFlag.findMany({
      where: { key: { in: ['graph', 'organizations', 'gear'] } },
    });
    await db.client.featureFlag.updateMany({
      where: { key: { in: ['graph', 'organizations'] } },
      data: { enabled: false },
    });
    await db.client.admin.create({
      data: {
        id: adminId,
        username: 'ds_' + suffix,
        displayName: 'Disclosure test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: roleId,
        code: 'ds_' + suffix,
        name: 'Disclosure test',
        permissions: [
          'ecosystem_graph:read',
          'ecosystem_graph:write',
          'ecosystem_organizations:read',
          'ecosystem_organizations:write',
        ],
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId, roleId } });
    await db.client.region.create({ data: { code: region, name: '测试地区', enabled: true } });
    for (const id of [orgId, aliasId])
      await db.client.organization.create({
        data: {
          id,
          slug: 'ds-' + id.toLowerCase(),
          name: { 'zh-CN': '演示品牌', en: 'Demo brand' },
          type: 'OTHER',
          regionCode: region,
          categories: [],
          status: 'PUBLISHED',
        },
      });
    await app.init();
    contract = new ResponseContract(document(app));
    await app.get(Sessions).issue(
      'admin',
      adminId,
      {
        cookie(name: string, value: string) {
          cookies.push(name + '=' + value);
          return this;
        },
      } as Response,
      '127.0.0.1',
      'disclosures-e2e',
    );
  });
  afterAll(async () => {
    try {
      await db.client.disclosure.deleteMany({ where: { id: { in: disclosureIds } } });
      await db.client.seedProgramEntry.deleteMany({ where: { id: { in: seedIds } } });
      await db.client.gearModel.deleteMany({ where: { id: gearId } });
      await db.client.gearCategory.deleteMany({ where: { id: categoryId } });
      await db.client.event.deleteMany({ where: { id: eventId } });
      await db.client.season.deleteMany({ where: { id: eventId } });
      await db.client.product.deleteMany({ where: { id: productId } });
      await db.client.productCategory.deleteMany({ where: { id: categoryId } });
      await db.client.organization.deleteMany({ where: { id: { in: [orgId, aliasId] } } });
      await db.client.region.delete({ where: { code: region } });
      await db.client.auditLog.deleteMany({ where: { ua: 'disclosures-e2e' } });
      await db.client.adminSession.deleteMany({ where: { adminId } });
      await db.client.adminRole.deleteMany({ where: { roleId } });
      await db.client.role.delete({ where: { id: roleId } });
      await db.client.admin.delete({ where: { id: adminId } });
      for (const flag of flags)
        await db.client.featureFlag.update({ where: { key: flag.key }, data: flag });
    } finally {
      await app?.close();
    }
  });

  test('public disclosures honor flags, target visibility, effective dates, versions and removal', async () => {
    await http('get', 'disclosures', undefined, true).expect(403);
    const active = await create(),
      privateRow = await create({ public: false });
    await create({ endsAt: new Date(Date.now() - 60000).toISOString() });
    await create({ startsAt: new Date(Date.now() + 60000).toISOString() });
    await db.client.featureFlag.updateMany({
      where: { key: { in: ['graph', 'organizations'] } },
      data: { enabled: true },
    });
    const path = 'disclosures?lang=zh-CN&targetType=ORG&targetId=' + orgId;
    expect(
      (await http('get', path, undefined, true).expect(200)).body.data.map(
        (r: { id: string }) => r.id,
      ),
    ).toEqual([active.id]);
    const english = (await http('get', path.replace('zh-CN', 'en'), undefined, true).expect(200))
      .body.data[0];
    expect(english.statement).toBe('Demo agency relationship');
    expect(english.targets).toEqual([
      { targetType: 'ORG', targetId: orgId, name: 'Demo brand', slug: 'ds-' + orgId.toLowerCase() },
    ]);
    expect(active.targets).toEqual([{ targetType: 'ORG', targetId: orgId }]);
    await http('patch', 'disclosures/' + active.id, {
      version: active.version + 1,
      public: false,
    }).expect(409);
    await http('patch', 'disclosures/' + active.id, {
      version: active.version,
      statement: { 'zh-CN': '已更新代理范围' },
    }).expect(200);
    expect((await http('get', path, undefined, true)).body.data[0].statement).toBe(
      '已更新代理范围',
    );
    await db.client.organization.update({ where: { id: orgId }, data: { status: 'HIDDEN' } });
    const global = await http('get', 'disclosures?pageSize=100', undefined, true).expect(200);
    expect(global.body.data.some((r: { id: string }) => r.id === active.id)).toBe(false);
    await db.client.organization.update({ where: { id: orgId }, data: { status: 'PUBLISHED' } });
    await http('delete', 'disclosures/' + active.id).expect(200);
    await http('get', 'disclosures/' + active.id).expect(404);
    expect((await http('get', path, undefined, true)).body.data).toEqual([]);
    await http('get', 'disclosures/' + privateRow.id).expect(200);
    await http('post', 'disclosures', {
      relationType: 'AGENT',
      statement: { 'zh-CN': 'invalid' },
      targets: [],
      public: true,
      startsAt: '2026-12-01',
      endsAt: '2026-01-01',
    }).expect(400);
  });

  test('FR-38 resolves all four target links and hides the entire disclosure for an unavailable target', async () => {
    const slug = 'ds-' + suffix;
    const name = { 'zh-CN': '演示对象', en: 'Demo object' };
    await db.client.featureFlag.updateMany({
      where: { key: { in: ['graph', 'organizations', 'gear'] } },
      data: { enabled: true },
    });
    await db.client.gearCategory.create({ data: { id: categoryId, code: slug, name } });
    await db.client.gearModel.create({
      data: {
        id: gearId,
        slug,
        name,
        categoryCode: slug,
        specs: {},
        imageFileIds: [],
        status: 'PUBLISHED',
      },
    });
    const year = (await db.client.season.aggregate({ _max: { year: true } }))._max.year ?? 2026;
    const season = await db.client.season.create({
      data: {
        id: eventId,
        year: year + 1,
        name,
        isCurrent: false,
        notice: {},
        scheduleNote: {},
        status: 'PUBLISHED',
      },
    });
    await db.client.event.create({
      data: {
        id: eventId,
        slug,
        name,
        seasonId: season.id,
        summary: {},
        description: {},
        startAt: new Date(),
        endAt: new Date(),
        timezone: 'Asia/Shanghai',
        country: 'CN',
        city: {},
        venue: {},
        divisions: [],
        priceOverrides: {},
        allowInvitationLetter: false,
        notes: {},
        featured: false,
        status: 'PUBLISHED',
        seo: {},
      },
    });
    await db.client.productCategory.create({ data: { id: categoryId, slug, name, enabled: true } });
    await db.client.product.create({
      data: {
        id: productId,
        slug,
        name,
        categoryId,
        images: [],
        description: {},
        badges: [],
        specs: {},
        status: 'ON_SALE',
        minPriceBase: 100,
        seo: {},
      },
    });
    const targets = [
      { targetType: 'ORG', targetId: orgId },
      { targetType: 'GEAR', targetId: gearId },
      { targetType: 'EVENT', targetId: eventId },
      { targetType: 'PRODUCT', targetId: productId },
    ];
    const row = await create({ targets });
    const read = async () =>
      (
        await http('get', 'disclosures?lang=en&pageSize=100', undefined, true).expect(200)
      ).body.data.find((item: { id: string }) => item.id === row.id);
    expect((await read()).targets).toEqual(
      targets.map((target) => ({
        ...target,
        name: target.targetType === 'ORG' ? 'Demo brand' : 'Demo object',
        slug: target.targetType === 'ORG' ? 'ds-' + orgId.toLowerCase() : slug,
      })),
    );
    await db.client.product.update({ where: { id: productId }, data: { status: 'OFF_SALE' } });
    expect(await read()).toBeUndefined();
    await db.client.product.update({ where: { id: productId }, data: { status: 'ON_SALE' } });
    await db.client.featureFlag.update({ where: { key: 'gear' }, data: { enabled: false } });
    expect(await read()).toBeUndefined();
    await db.client.featureFlag.update({ where: { key: 'gear' }, data: { enabled: true } });
    await db.client.event.update({ where: { id: eventId }, data: { status: 'DRAFT' } });
    expect(await read()).toBeUndefined();
    await http('delete', 'disclosures/' + row.id).expect(200);
  });

  test('seed tracking stays private, transitions do not grant roles, and merge keeps references', async () => {
    const res = await http('post', 'seed-entries', {
      program: 'ORG',
      targetType: 'ORG',
      targetId: aliasId,
      owner: adminId,
      contactNote: '测试联系备注',
      benefits: '试用',
      obligations: '提供资料',
    }).expect(200);
    const seed = res.body.data;
    seedIds.push(seed.id);
    expect(seed.status).toBe('CANDIDATE');
    await http('post', 'seed-entries', {
      program: 'ORG',
      targetType: 'ORG',
      targetId: aliasId,
    }).expect(422);
    await http('patch', 'seed-entries/' + seed.id, {
      version: seed.version,
      status: 'JOINED',
    }).expect(200);
    expect(await db.client.scopeRole.count({ where: { scopeType: 'ORG', scopeId: aliasId } })).toBe(
      0,
    );
    await request(app.getHttpServer()).get('/api/admin/v1/seed-entries').expect(401);
    const disclosure = await create({ targets: [{ targetType: 'ORG', targetId: aliasId }] });
    await http('post', 'entities/merge', {
      entityType: 'ORG',
      sourceIds: [aliasId],
      targetId: orgId,
      reason: '测试档案归并',
    }).expect(200);
    expect((await http('get', 'seed-entries/' + seed.id)).body.data.targetId).toBe(orgId);
    const list = await http(
      'get',
      'disclosures?targetType=ORG&targetId=' + orgId,
      undefined,
      true,
    ).expect(200);
    expect(list.body.data.map((r: { id: string }) => r.id)).toContain(disclosure.id);
    expect(
      list.body.data.find((r: { id: string }) => r.id === disclosure.id).targets[0],
    ).toMatchObject({ targetId: orgId, slug: 'ds-' + orgId.toLowerCase(), name: '演示品牌' });
    expect(JSON.stringify(list.body)).not.toContain('测试联系备注');
    await http('delete', 'seed-entries/' + seed.id).expect(200);
    await http('get', 'seed-entries/' + seed.id).expect(404);
  });

  test('founding partner fields are editable by administrators and expire on public reads', async () => {
    const org = (await http('get', 'orgs/' + orgId).expect(200)).body.data;
    await http('patch', 'orgs/' + orgId, { version: org.version, foundingPartner: true }).expect(
      400,
    );
    const changed = await http('patch', 'orgs/' + orgId, {
      version: org.version,
      foundingPartner: true,
      foundingPartnerUntil: new Date(Date.now() + 86400000).toISOString(),
      foundingBenefits: '首年免费，按套餐开通',
      foundingObligations: '提交真实资料',
    }).expect(200);
    const path = 'orgs/ds-' + orgId.toLowerCase();
    expect((await http('get', path, undefined, true)).body.data.foundingPartner).toBe(true);
    await http('patch', 'orgs/' + orgId, {
      version: changed.body.data.version,
      foundingPartnerUntil: new Date(Date.now() - 1).toISOString(),
    }).expect(200);
    expect((await http('get', path, undefined, true)).body.data.foundingPartner).toBe(false);
    await db.client.role.update({
      where: { id: roleId },
      data: { permissions: ['ecosystem_graph:read'] },
    });
    await http('post', 'seed-entries', {
      program: 'ORG',
      targetType: 'ORG',
      targetId: orgId,
    }).expect(403);
  });
});
