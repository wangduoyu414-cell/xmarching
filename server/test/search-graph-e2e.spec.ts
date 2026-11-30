import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';
import { Search } from '../src/domain/search/search';
import { FeatureFlag } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';

describe('archive search and managed synonyms', () => {
  let app: INestApplication, db: Db, search: Search, contract: ResponseContract;
  const adminId = ulid(),
    roleId = ulid(),
    teamId = ulid(),
    showId = ulid(),
    orgId = ulid(),
    personId = ulid(),
    privateId = ulid(),
    minorId = ulid(),
    userId = ulid(),
    linkedId = ulid(),
    glossaryId = ulid();
  const suffix = ulid().toLowerCase(),
    needle = 'archive' + suffix.slice(-8),
    alias = 'quads' + suffix.slice(-8),
    termIds: string[] = [],
    cookies: string[] = [];
  let flags: FeatureFlag[] = [];
  function http(method: 'get' | 'post' | 'patch' | 'delete', path: string, body?: object) {
    const url = '/api/admin/v1/' + path;
    const req = request(app.getHttpServer())[method](url).set('Cookie', cookies).set({
      Origin: 'http://localhost:3002',
      'X-Requested-With': 'xmarching-admin',
      'Idempotency-Key': randomUUID(),
      'User-Agent': 'search-graph-e2e',
    });
    if (body) req.send(body);
    return req.expect((res) => {
      if (res.status < 300) contract.assert(method, url, res);
    });
  }
  async function query(q = needle, type?: string) {
    const url = '/api/v1/search';
    const response = await request(app.getHttpServer())
      .get(url)
      .query({ q, type, lang: 'zh-CN' })
      .expect(200);
    contract.assert('get', url, response);
    expect(response.headers['cache-control']).toBe('no-store');
    return response.body.data;
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    search = app.get(Search);
    Object.defineProperty(search, 'prefix', { value: 'test_content_graph_' + suffix + '_' });
    flags = await db.client.featureFlag.findMany({
      where: { key: { in: ['graph', 'organizations', 'learning', 'community', 'gear'] } },
    });
    await db.client.featureFlag.updateMany({
      where: { key: { in: ['graph', 'organizations', 'learning', 'community', 'gear'] } },
      data: { enabled: true },
    });
    await db.client.admin.create({
      data: {
        id: adminId,
        username: 'search_' + suffix,
        displayName: 'Search test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: roleId,
        code: 'search_' + suffix,
        name: 'Search test',
        permissions: [
          'ecosystem_community:read',
          'ecosystem_community:write',
          'search:manage',
          'setting:read',
          'setting:write',
        ],
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId, roleId } });
    await db.client.team.create({
      data: {
        id: teamId,
        slug: needle,
        name: { 'zh-CN': needle + ' 乐团' },
        intro: { 'zh-CN': '多音鼓' + suffix },
        country: 'CN',
        city: {},
        type: 'COMMUNITY',
        socials: [],
        status: 'PUBLISHED',
      },
    });
    await db.client.show.create({
      data: {
        id: showId,
        teamId,
        seasonId: ulid(),
        title: { 'zh-CN': needle + ' 节目' },
        status: 'PUBLISHED',
        source: 'ADMIN',
      },
    });
    await db.client.organization.create({
      data: {
        id: orgId,
        slug: needle,
        name: { 'zh-CN': needle + ' 机构' },
        type: 'OTHER',
        categories: [],
        regionCode: 'CN',
        status: 'PUBLISHED',
      },
    });
    await db.client.user.create({
      data: {
        id: userId,
        nickname: 'Search test',
        locale: 'zh-CN',
        status: 'ACTIVE',
        isMinor: false,
        birthDate: new Date('1990-01-01'),
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
      },
    });
    for (const id of [personId, privateId, minorId, linkedId])
      await db.client.person.create({
        data: {
          id,
          slug: 'search-' + id.toLowerCase(),
          displayName: needle + ' 人物',
          status: 'PUBLISHED',
          visibility: id === privateId ? 'PRIVATE' : 'PUBLIC',
          isMinor: id === minorId,
          ...(id === linkedId ? { userId } : {}),
        },
      });
    await db.client.policySetting.create({
      data: {
        id: ulid(),
        key: 'resume.visibility',
        scopeType: 'USER',
        scopeId: userId,
        value: { choice: 'PUBLIC' },
        updatedBy: adminId,
      },
    });
    await db.client.glossaryTerm.create({
      data: {
        id: glossaryId,
        sourceLocale: 'zh-CN',
        term: '多音鼓' + suffix,
        translations: { en: 'linked' + suffix },
        enabled: true,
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
      'search-graph-e2e',
    );
  });
  afterAll(async () => {
    try {
      await db.client.communityTerm.deleteMany({ where: { id: { in: termIds } } });
      await db.client.glossaryTerm.deleteMany({ where: { id: glossaryId } });
      await db.client.person.deleteMany({
        where: { id: { in: [personId, privateId, minorId, linkedId] } },
      });
      await db.client.policySetting.deleteMany({ where: { scopeType: 'USER', scopeId: userId } });
      await db.client.user.delete({ where: { id: userId } });
      await db.client.show.delete({ where: { id: showId } });
      await db.client.team.delete({ where: { id: teamId } });
      await db.client.organization.delete({ where: { id: orgId } });
      await db.client.auditLog.deleteMany({ where: { ua: 'search-graph-e2e' } });
      await db.client.adminSession.deleteMany({ where: { adminId } });
      await db.client.adminRole.deleteMany({ where: { roleId } });
      await db.client.role.delete({ where: { id: roleId } });
      await db.client.admin.delete({ where: { id: adminId } });
      for (const flag of flags)
        await db.client.featureFlag.update({ where: { key: flag.key }, data: flag });
    } finally {
      await app?.close();
    }
    for (const index of (await search.client.getIndexes({ limit: 1000 })).results)
      if (index.uid.startsWith(search.prefix))
        await search.client.deleteIndex(index.uid).waitTask();
  });
  test('FR-51 learning search covers seven types and filters private, minor and inaccessible content before counts', async () => {
    const course = ulid(),
      lesson = ulid(),
      locked = ulid(),
      question = ulid(),
      hidden = ulid(),
      gear = ulid(),
      category = ulid();
    const general = await db.client.space.findUniqueOrThrow({ where: { code: 'general' } });
    try {
      await db.client.course.create({
        data: {
          id: course,
          slug: 'learn-' + suffix,
          title: { 'zh-CN': needle + ' 课程' },
          track: 'PERCUSSION',
          level: 'BEGINNER',
          access: 'LOGIN',
          learnAccess: 'FREE',
          status: 'PUBLISHED',
          publishedAt: new Date(Date.now() - 1000),
        },
      });
      await db.client.lesson.createMany({
        data: [
          {
            id: lesson,
            courseId: course,
            title: { 'zh-CN': needle + ' 课时' },
            video: { provider: 'MOCK', status: 'READY', videoId: 'preview' },
          },
          {
            id: locked,
            courseId: course,
            title: { 'zh-CN': needle + ' 草稿课时' },
            video: { provider: 'MOCK', status: 'UPLOADING' },
          },
        ],
      });
      await db.client.communityPost.createMany({
        data: [question, hidden].map((id) => ({
          id,
          spaceId: general.id,
          authorUserId: userId,
          type: 'QUESTION',
          title: needle + ' 问题',
          body: '公开讨论',
          personaSnapshot: {},
          structured: {},
          fileIds: [],
          status: id === hidden ? 'HIDDEN' : 'PUBLISHED',
          visibility: 'PUBLIC',
        })),
      });
      await db.client.gearCategory.create({
        data: {
          id: category,
          code: 'LRN' + category,
          name: { 'zh-CN': '搜索测试' },
          enabled: true,
        },
      });
      await db.client.gearModel.create({
        data: {
          id: gear,
          slug: 'learn-' + suffix,
          name: { 'zh-CN': needle + ' 装备' },
          categoryCode: 'LRN' + category,
          specs: {},
          imageFileIds: [],
          status: 'PUBLISHED',
        },
      });
      const get = async (type?: string) => {
        const res = await request(app.getHttpServer())
          .get('/api/v1/search')
          .query({ scope: 'learn', q: needle, type, lang: 'zh-CN' })
          .expect(200);
        contract.assert('get', '/api/v1/search', res);
        return res.body.data;
      };
      const initial = await get();
      expect(Object.keys(initial.facets.types).sort()).toEqual(
        ['COURSE', 'LESSON', 'QUESTION', 'TEAM', 'PERSON', 'ORG', 'GEAR'].sort(),
      );
      for (const id of [minorId, privateId, hidden, locked])
        expect(initial.items.map((r: { id: string }) => r.id)).not.toContain(id);
      expect(initial.items.find((r: { id: string }) => r.id === lesson).learnHref).toBe(
        '/learn/lessons/' + lesson,
      );
      expect(initial.items.find((r: { id: string }) => r.id === question).learnHref).toBe(
        '/learn/community/q/' + question,
      );
      await db.client.course.update({ where: { id: course }, data: { learnAccess: 'PAID' } });
      expect((await get('LESSON')).total).toBe(0);
      await db.client.communityPost.update({
        where: { id: question },
        data: { visibility: 'PRIVATE' },
      });
      expect((await get('QUESTION')).total).toBe(0);
      await db.client.featureFlag.update({ where: { key: 'gear' }, data: { enabled: false } });
      expect((await get('GEAR')).total).toBe(0);
      await request(app.getHttpServer())
        .get('/api/v1/search')
        .query({ scope: 'web', q: needle, type: 'LESSON' })
        .expect(400);
    } finally {
      await db.client.communityPost.deleteMany({ where: { id: { in: [question, hidden] } } });
      await db.client.lesson.deleteMany({ where: { courseId: course } });
      await db.client.course.deleteMany({ where: { id: course } });
      await db.client.gearModel.deleteMany({ where: { id: gear } });
      await db.client.gearCategory.deleteMany({ where: { id: category } });
      await db.client.featureFlag.update({ where: { key: 'gear' }, data: { enabled: true } });
    }
  });
  test('four types honor privacy, account policy, offline teams and flags even before index removal', async () => {
    await search.rebuild();
    const initial = await query();
    expect(initial.total).toBe(5);
    expect(initial.facets.types).toMatchObject({ TEAM: 1, SHOW: 1, ORG: 1, PERSON: 2 });
    expect(initial.items.map((r: { id: string }) => r.id).sort()).toEqual(
      [teamId, showId, orgId, personId, linkedId].sort(),
    );
    await db.client.person.update({ where: { id: personId }, data: { visibility: 'PRIVATE' } });
    await db.client.policySetting.updateMany({
      where: { scopeType: 'USER', scopeId: userId },
      data: { value: { choice: 'PRIVATE' } },
    });
    expect((await query(needle, 'PERSON')).total).toBe(0);
    await db.client.team.update({ where: { id: teamId }, data: { status: 'DRAFT' } });
    const hidden = await query();
    expect(hidden.total).toBe(1);
    expect(hidden.facets.types).toEqual({ ORG: 1 });
    await db.client.featureFlag.update({ where: { key: 'graph' }, data: { enabled: false } });
    expect((await query()).total).toBe(0);
    await db.client.featureFlag.update({ where: { key: 'graph' }, data: { enabled: true } });
    await db.client.team.update({ where: { id: teamId }, data: { status: 'PUBLISHED' } });
  }, 90000);
  test('term CRUD expands real search, validates versions, updates linked translations and enforces permissions', async () => {
    const input = {
      term: '多音鼓' + suffix,
      synonyms: [alias],
      broader: [],
      narrower: [],
      domain: 'SECTION',
      glossaryTermId: glossaryId,
    };
    const created = (await http('post', 'community-terms', input).expect(200)).body.data;
    termIds.push(created.id);
    await http('post', 'community-terms', input).expect(422);
    await http('patch', 'community-terms/' + created.id, {
      version: created.version + 1,
      synonyms: [],
    }).expect(409);
    expect(
      (await http('get', 'community-terms?q=' + encodeURIComponent(input.term)).expect(200)).body
        .data.items[0].id,
    ).toBe(created.id);
    await http('get', 'community-terms/' + created.id).expect(200);
    await search.rebuild();
    expect((await query(alias, 'TEAM')).items[0].id).toBe(teamId);
    expect((await query('linked' + suffix, 'TEAM')).items[0].id).toBe(teamId);
    await http('delete', 'glossary-terms/' + glossaryId).expect(204);
    const unlinked = (await http('get', 'community-terms/' + created.id).expect(200)).body.data;
    expect(unlinked.glossaryTermId).toBeUndefined();
    expect(unlinked.version).toBe(created.version + 1);
    await http('patch', 'community-terms/' + created.id, {
      version: unlinked.version,
      synonyms: [alias, 'another' + suffix],
    }).expect(200);
    await db.client.role.update({
      where: { id: roleId },
      data: { permissions: ['ecosystem_community:read'] },
    });
    await http('delete', 'community-terms/' + created.id).expect(403);
    await db.client.role.update({
      where: { id: roleId },
      data: { permissions: ['ecosystem_community:read', 'ecosystem_community:write'] },
    });
    await http('delete', 'community-terms/' + created.id).expect(200);
    await http('get', 'community-terms/' + created.id).expect(404);
  }, 90000);
});
