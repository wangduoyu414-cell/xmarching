import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';
import { FeatureFlag } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';

describe('FR-55 sponsorship credits', () => {
  let app: INestApplication,
    db: Db,
    contract: ResponseContract,
    flags: FeatureFlag[],
    year = 2002;
  const run = ulid(),
    admin = ulid(),
    role = ulid(),
    adult = ulid(),
    minor = ulid(),
    org = ulid(),
    course = ulid(),
    challenge = ulid(),
    clinic = ulid(),
    event = ulid(),
    season = ulid();
  const keys = ['commercial', 'organizations', 'community', 'learning', 'yearbook', 'graph'],
    cookies: Record<string, string[]> = {};
  const http = (
    actor: string | null,
    method: 'get' | 'post' | 'patch',
    path: string,
    body?: object,
  ) => {
    const prefix = actor === admin ? '/api/admin/v1/' : '/api/v1/';
    const r = request(app.getHttpServer())
      [method](prefix + path)
      .set('Cookie', actor ? cookies[actor] : [])
      .set('Origin', actor === admin ? 'http://localhost:3002' : 'http://localhost:3001')
      .set('X-Requested-With', actor === admin ? 'xmarching-admin' : 'xmarching-web')
      .set('Idempotency-Key', randomUUID());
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
    for (const id of [adult, minor])
      await db.client.user.create({
        data: {
          id,
          nickname: 'Sponsor fixture',
          locale: 'zh-CN',
          status: 'ACTIVE',
          birthDate: new Date(id === minor ? '2014-01-01' : '1990-01-01'),
          isMinor: id === minor,
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
    await db.client.admin.create({
      data: {
        id: admin,
        username: 'sponsor-' + run,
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
        code: 'sponsor-' + run,
        name: 'Test',
        permissions: ['ecosystem_operations:read', 'ecosystem_operations:write'],
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    await db.client.organization.create({
      data: {
        id: org,
        slug: 'sponsor-' + run,
        name: { 'zh-CN': '示例赞助方', en: 'Sponsor fixture' },
        type: 'BRAND',
        categories: [],
        regionCode: 'CN-BJ',
        status: 'PUBLISHED',
      },
    });
    const title = { 'zh-CN': '赞助联调', en: 'Sponsor fixture' };
    await db.client.course.create({
      data: {
        id: course,
        slug: 'sponsor-' + run,
        title,
        track: 'PERCUSSION',
        level: 'BEGINNER',
        access: 'LOGIN',
        learnAccess: 'FREE',
        status: 'PUBLISHED',
        publishedAt: new Date(Date.now() - 1000),
      },
    });
    await db.client.challenge.create({
      data: {
        id: challenge,
        title: 'Sponsor challenge',
        kind: 'FESTIVAL',
        rules: 'Test rules',
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
        startAt: new Date(Date.now() - 1000),
        endAt: new Date(Date.now() + 86400000),
        status: 'OPEN',
      },
    });
    await db.client.clinicSession.create({
      data: {
        id: clinic,
        title: 'Sponsor clinic',
        date: new Date(),
        expertPersonIds: [],
        audience: 'PUBLIC',
        status: 'OPEN',
      },
    });
    const max = await db.client.season.aggregate({ _max: { year: true } });
    await db.client.season.create({
      data: {
        id: season,
        year: Math.max(2200, (max._max.year ?? 0) + 1),
        name: title,
        isCurrent: false,
        notice: {},
        scheduleNote: {},
        status: 'PUBLISHED',
      },
    });
    await db.client.event.create({
      data: {
        id: event,
        slug: 'sponsor-' + run,
        seasonId: season,
        name: title,
        summary: {},
        description: {},
        startAt: new Date(Date.now() + 86400000),
        endAt: new Date(Date.now() + 172800000),
        timezone: 'Asia/Shanghai',
        country: 'CN',
        city: {},
        venue: { lat: null, lng: null },
        divisions: [],
        priceOverrides: {},
        allowInvitationLetter: false,
        notes: {},
        featured: false,
        status: 'PUBLISHED',
        seo: {},
      },
    });
    while (await db.client.yearbook.count({ where: { year } })) year++;
    await db.client.yearbook.create({ data: { year, entries: [], publishedAt: new Date() } });
    await app.init();
    contract = new ResponseContract(document(app));
    for (const id of [admin, adult, minor]) {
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
        'sponsor-test',
      );
    }
  });
  afterAll(async () => {
    if (db) {
      await db.client.contentSponsor.deleteMany({ where: { orgId: org } });
      await db.client.contentSponsor.deleteMany({
        where: { targetId: { in: [course, challenge, clinic, event, String(year)] } },
      });
      await db.client.course.deleteMany({ where: { id: course } });
      await db.client.challenge.deleteMany({ where: { id: challenge } });
      await db.client.clinicSession.deleteMany({ where: { id: clinic } });
      await db.client.event.deleteMany({ where: { id: event } });
      await db.client.season.deleteMany({ where: { id: season } });
      await db.client.yearbook.deleteMany({ where: { year } });
      await db.client.organization.deleteMany({ where: { id: org } });
      await db.client.userSession.deleteMany({ where: { userId: { in: [adult, minor] } } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.adminRole.deleteMany({ where: { adminId: admin } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.user.deleteMany({ where: { id: { in: [adult, minor] } } });
      for (const f of flags)
        await db.client.featureFlag.update({ where: { key: f.key }, data: { enabled: f.enabled } });
    }
    if (app) await app.close();
  });
  test('admin configures five types, minors receive credit only, cached responses honor withdrawal', async () => {
    const targets = [
      ['COURSE', course, 'courses/sponsor-' + run],
      ['CHALLENGE', challenge, 'challenges/' + challenge],
      ['CLINIC', clinic, 'clinics/' + clinic],
      ['EVENT', event, 'events/sponsor-' + run],
      ['YEARBOOK', String(year), 'yearbook/' + year],
    ];
    let courseSponsor = '';
    for (const [targetType, targetId, path] of targets) {
      const saved = (
        await http(admin, 'post', 'sponsorships', { targetType, targetId, orgId: org }).expect(200)
      ).body.data;
      if (targetType === 'COURSE') courseSponsor = saved.id;
      const grown = (await http(adult, 'get', path + '?lang=en').expect(200)).body.data;
      expect(grown.sponsor).toMatchObject({
        orgId: org,
        orgName: 'Sponsor fixture',
        orgSlug: 'sponsor-' + run,
        label: '赞助',
      });
      for (const viewer of [minor, null])
        expect((await http(viewer, 'get', path).expect(200)).body.data.sponsor).toEqual({
          orgId: null,
          orgName: '示例赞助方',
          orgSlug: null,
          label: '赞助',
        });
    }
    await http(admin, 'patch', 'sponsorships/' + courseSponsor, { version: 1, orgId: null }).expect(
      200,
    );
    expect(
      (await http(null, 'get', 'courses/sponsor-' + run).expect(200)).body.data.sponsor,
    ).toBeNull();
    await http(admin, 'patch', 'sponsorships/' + courseSponsor, { version: 1, orgId: org }).expect(
      409,
    );
    await db.client.organization.update({ where: { id: org }, data: { status: 'DRAFT' } });
    expect(
      (await http(adult, 'get', 'events/sponsor-' + run).expect(200)).body.data.sponsor,
    ).toBeNull();
  });
});
