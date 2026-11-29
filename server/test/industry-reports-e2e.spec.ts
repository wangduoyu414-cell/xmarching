import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Sessions } from '../src/domain/auth/sessions';
import { Db } from '../src/infra/prisma';
import { ResponseContract } from './support/openapi-contract';
describe('anonymous industry reports', () => {
  let app: INestApplication,
    db: Db,
    contract: ResponseContract,
    oldFlag: boolean | undefined,
    reportId: string;
  const admin = ulid(),
    role = ulid(),
    season = ulid(),
    show = ulid(),
    gear = ulid(),
    teams = Array.from({ length: 6 }, () => ulid()),
    ua = 'industry-' + ulid(),
    code = ua.toLowerCase(),
    hidden = code + '-small',
    cookie: string[] = [],
    year = 1901;
  function http(back: boolean, method: 'get' | 'post' | 'patch', path: string, body?: object) {
    const url = (back ? '/api/admin/v1/' : '/api/v1/') + path,
      r = request(app.getHttpServer())
        [method](url)
        .set('Cookie', back ? cookie : [])
        .set({
          Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
          'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
          'Idempotency-Key': randomUUID(),
          'User-Agent': ua,
        });
    if (body) r.send(body);
    return r.expect((res) => {
      if (res.status < 300) contract.assert(method, url.split('?')[0], res);
    });
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    oldFlag = (await db.client.featureFlag.findUnique({ where: { key: 'yearbook' } }))?.enabled;
    await db.client.featureFlag.upsert({
      where: { key: 'yearbook' },
      create: { key: 'yearbook', enabled: true },
      update: { enabled: true },
    });
    await db.client.admin.create({
      data: {
        id: admin,
        username: ua,
        displayName: 'Industry test',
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
        name: 'Industry test',
        builtIn: false,
        permissions: ['ecosystem_operations:read', 'ecosystem_operations:write'],
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    await db.client.team.createMany({
      data: teams.map((id, i) => ({
        id,
        slug: code + '-' + i,
        name: { 'zh-CN': '私密测试标识 ' + i },
        country: 'CN',
        city: { 'zh-CN': '北京' },
        type: 'SCHOOL' as const,
        socials: [],
        status: 'PUBLISHED' as const,
        createdAt: new Date('1901-01-01'),
      })),
    });
    await db.client.season.create({
      data: {
        id: season,
        year,
        name: { 'zh-CN': '测试' },
        isCurrent: false,
        notice: {},
        scheduleNote: {},
        status: 'PUBLISHED',
      },
    });
    await db.client.show.create({
      data: {
        id: show,
        teamId: teams[0],
        seasonId: season,
        title: { 'zh-CN': '私密测试节目名' },
        source: 'ADMIN',
        status: 'PUBLISHED',
      },
    });
    await db.client.gearCategory.create({ data: { id: ulid(), code, name: 'Test equipment' } });
    await db.client.gearModel.create({
      data: {
        id: gear,
        slug: code,
        name: { 'zh-CN': '私密测试型号' },
        categoryCode: code,
        specs: [],
        imageFileIds: [],
        status: 'PUBLISHED',
      },
    });
    await db.client.teamGear.createMany({
      data: teams
        .slice(0, 5)
        .map((teamId) => ({
          id: ulid(),
          teamId,
          gearModelId: gear,
          source: 'ADMIN',
          sinceYear: year,
          verified: true,
        })),
    });
    await db.client.orgCategory.createMany({
      data: [
        { id: ulid(), code, name: { 'zh-CN': '可展示分类', en: 'Visible category' } },
        { id: ulid(), code: hidden, name: { 'zh-CN': '不应展示分类' } },
      ],
    });
    for (const [category, buyers] of [
      [code, teams.slice(0, 5)],
      [hidden, Array(7).fill(teams[5])],
    ] as [string, string[]][])
      await db.client.matchingRequest.createMany({
        data: buyers.map((buyerId) => ({
          id: ulid(),
          buyerType: 'TEAM',
          buyerId,
          createdBy: admin,
          categoryCode: category,
          templateVersion: 1,
          templateSnapshot: {},
          fields: [],
          quantity: 1,
          deliveryDate: new Date('1901-06-01'),
          currency: 'CNY',
          regionCode: 'CN-BJ',
          attachments: [],
          audience: 'ALL',
          selectedOrgIds: [],
          anonymous: true,
          status: 'OPEN',
          expiresAt: new Date('1902-01-01'),
          publishedAt: new Date('1901-05-01'),
        })),
      });
    await app.init();
    contract = new ResponseContract(document(app));
    await app.get(Sessions).issue(
      'admin',
      admin,
      {
        cookie(n: string, v: string) {
          cookie.push(n + '=' + v);
          return this;
        },
      } as Response,
      '127.0.0.1',
      ua,
    );
  });
  afterAll(async () => {
    try {
      if (reportId) await db.client.industryReport.deleteMany({ where: { id: reportId } });
      await db.client.matchingRequest.deleteMany({
        where: { categoryCode: { in: [code, hidden] } },
      });
      await db.client.orgCategory.deleteMany({ where: { code: { in: [code, hidden] } } });
      await db.client.teamGear.deleteMany({ where: { gearModelId: gear } });
      await db.client.gearModel.deleteMany({ where: { id: gear } });
      await db.client.gearCategory.deleteMany({ where: { code } });
      await db.client.show.deleteMany({ where: { id: show } });
      await db.client.season.deleteMany({ where: { id: season } });
      await db.client.team.deleteMany({ where: { id: { in: teams } } });
      await db.client.auditLog.deleteMany({ where: { ua } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.adminRole.deleteMany({ where: { roleId: role } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      if (oldFlag === undefined)
        await db.client.featureFlag.deleteMany({ where: { key: 'yearbook' } });
      else
        await db.client.featureFlag.update({
          where: { key: 'yearbook' },
          data: { enabled: oldFlag },
        });
    } finally {
      await app?.close();
    }
  });
  test('aggregate, editorial publish and regenerate preserve anonymity and clear prior approval', async () => {
    let r = (
      await http(true, 'post', 'industry-reports', {
        year,
        title: '年度行业样本',
        summary: '经核对的平台登记样本',
      }).expect(200)
    ).body.data;
    reportId = r.id;
    expect(r.publicTeams).toBeGreaterThanOrEqual(6);
    expect(r.shows).toBe(1);
    expect(r.gear).toEqual([{ code, label: 'Test equipment', count: 5 }]);
    expect(r.requests).toEqual([{ code, label: '可展示分类', count: 5 }]);
    await http(false, 'get', 'industry-reports/' + year).expect(404);
    r = (
      await http(true, 'post', `industry-reports/${r.id}/status`, {
        version: r.version,
        status: 'PUBLISHED',
      }).expect(200)
    ).body.data;
    const published = (await http(false, 'get', `industry-reports/${year}?lang=en`).expect(200))
      .body.data;
    expect(published.requests[0].label).toBe('Visible category');
    expect(JSON.stringify(published)).not.toContain(teams[0]);
    expect(JSON.stringify(published)).not.toContain('私密测试');
    expect(JSON.stringify(published)).not.toContain(hidden);
    expect(JSON.stringify(published)).not.toContain('participants');
    await db.client.show.update({ where: { id: show }, data: { status: 'DRAFT' } });
    r = (
      await http(true, 'patch', 'industry-reports/' + r.id, {
        version: r.version,
        summary: '重新核对',
        minGroupSize: 6,
      }).expect(200)
    ).body.data;
    expect(r.status).toBe('DRAFT');
    expect(r.shows).toBe(0);
    expect(r.gear).toEqual([]);
    expect(r.requests).toEqual([]);
    expect(r.publishedAt).toBeUndefined();
    await http(false, 'get', 'industry-reports/' + year).expect(404);
    await http(true, 'post', `industry-reports/${r.id}/status`, {
      version: r.version - 1,
      status: 'PUBLISHED',
    }).expect(409);
    r = (
      await http(true, 'post', `industry-reports/${r.id}/status`, {
        version: r.version,
        status: 'PUBLISHED',
      }).expect(200)
    ).body.data;
    await http(true, 'post', `industry-reports/${r.id}/status`, {
      version: r.version,
      status: 'OFFLINE',
    }).expect(200);
    await http(false, 'get', 'industry-reports/' + year).expect(404);
    await db.client.featureFlag.update({ where: { key: 'yearbook' }, data: { enabled: false } });
    await http(false, 'get', 'industry-reports').expect(403);
  }, 30000);
});
