import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { ulid } from 'ulid';
import { randomUUID } from 'node:crypto';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';
import { EcosystemIdentity } from '../src/domain/ecosystem/identity';
import { ResponseContract } from './support/openapi-contract';
import { FeatureFlag, TabConfig, Prisma } from '../src/generated/prisma/client';

describe('identity and scope assignment: actual HTTP / MySQL / Redis', () => {
  let app: INestApplication, db: Db, contract: ResponseContract;
  const users = [ulid(), ulid()],
    adminId = ulid(),
    limitedId = ulid(),
    roleId = ulid(),
    schoolId = ulid(),
    teamId = ulid();
  const regionCode = 'ZZ-' + ulid().slice(-8),
    childRegion = regionCode + '-CHILD';
  const cookies: Record<string, string[]> = {};
  let oldFlag: FeatureFlag | null = null,
    oldTab: TabConfig | null = null;
  const roleIds: string[] = [],
    phaseIds: string[] = [];
  async function issue(typ: 'user' | 'admin', id: string, key: string) {
    cookies[key] = [];
    await app.get(Sessions).issue(
      typ,
      id,
      {
        cookie(name: string, value: string) {
          cookies[key].push(name + '=' + value);
          return this;
        },
      } as Response,
      '127.0.0.1',
      'identity-e2e',
    );
  }
  function http(
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    who = 'admin',
    body?: object,
    key = randomUUID(),
  ) {
    let call = request(app.getHttpServer())
      [method](path)
      .set('Cookie', cookies[who] ?? [])
      .set({
        Origin: who.startsWith('user') ? 'http://localhost:3001' : 'http://localhost:3002',
        'X-Requested-With': who.startsWith('user') ? 'xmarching-web' : 'xmarching-admin',
        'Idempotency-Key': key,
      });
    if (body !== undefined) call = call.send(body);
    return call.expect((res) => {
      if (res.status < 300) contract.assert(method, path, res);
    });
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    for (const id of users)
      await db.client.user.create({
        data: {
          id,
          nickname: 'Identity test',
          status: 'ACTIVE',
          isMinor: false,
          birthDate: new Date('1990-01-01'),
          locale: 'zh-CN',
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
    for (const id of [adminId, limitedId])
      await db.client.admin.create({
        data: {
          id,
          username: 'identity_' + id,
          displayName: 'Identity test',
          passwordHash: 'not-a-usable-hash',
          status: 'ACTIVE',
          mustChangePassword: false,
          totpEnabled: false,
        },
      });
    await db.client.role.create({
      data: {
        id: roleId,
        code: 'identity_' + roleId,
        name: 'Identity test',
        permissions: ['ecosystem_foundation:read', 'ecosystem_foundation:write', 'team:read'],
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId, roleId } });
    await issue('admin', adminId, 'admin');
    await issue('admin', limitedId, 'limited');
    await issue('user', users[0], 'user0');
    await issue('user', users[1], 'user1');
    oldFlag = await db.client.featureFlag.findUnique({ where: { key: 'identity' } });
    oldTab = await db.client.tabConfig.findUnique({ where: { persona: 'TEACHER' } });
    await db.client.featureFlag.update({ where: { key: 'identity' }, data: { enabled: false } });
    await app.init();
    contract = new ResponseContract(document(app));
  });
  afterAll(async () => {
    if (db) {
      if (oldFlag)
        await db.client.featureFlag.update({ where: { key: 'identity' }, data: oldFlag });
      if (oldTab)
        await db.client.tabConfig.update({
          where: { id: oldTab.id },
          data: { ...oldTab, tabs: oldTab.tabs as Prisma.InputJsonValue },
        });
      await db.client.scopeRole.deleteMany({
        where: { OR: [{ id: { in: roleIds } }, { assignedBy: adminId }] },
      });
      await db.client.seasonPhase.deleteMany({ where: { id: { in: phaseIds } } });
      await db.client.team.deleteMany({ where: { id: teamId } });
      await db.client.school.deleteMany({ where: { id: schoolId } });
      await db.client.region.deleteMany({ where: { code: { in: [regionCode, childRegion] } } });
      await db.client.activityEvent.deleteMany({ where: { userId: { in: users } } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.userPersona.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.adminSession.deleteMany({ where: { adminId: { in: [adminId, limitedId] } } });
      await db.client.auditLog.deleteMany({ where: { adminId: { in: [adminId, limitedId] } } });
      await db.client.adminRole.deleteMany({ where: { roleId } });
      await db.client.role.deleteMany({ where: { id: roleId } });
      await db.client.admin.deleteMany({ where: { id: { in: [adminId, limitedId] } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
    }
    await app?.close();
  });
  test('default-off gate, permission boundary and optimistic feature changes', async () => {
    const features = await http('get', '/api/v1/features', 'user0').expect(200);
    expect(features.body.data.find((f: { key: string }) => f.key === 'identity').enabled).toBe(
      false,
    );
    await http('get', '/api/v1/me/personas', 'user0').expect(403);
    await http('get', '/api/admin/v1/scope-roles', 'limited').expect(403);
    await http('put', '/api/admin/v1/features/identity', 'admin', {
      enabled: true,
      version: oldFlag!.version,
      reason: 'identity fixture',
    }).expect(200);
    await http('put', '/api/admin/v1/features/identity', 'admin', {
      enabled: false,
      version: oldFlag!.version,
      reason: 'stale fixture',
    }).expect(409);
  });
  test('multiple personas, retry replay, primary switching, snapshots and ownership', async () => {
    const key = randomUUID(),
      input = { persona: 'TEACHER', primary: true };
    const teacher = (await http('post', '/api/v1/me/personas', 'user0', input, key).expect(200))
      .body.data;
    expect(
      (await http('post', '/api/v1/me/personas', 'user0', input, key).expect(200)).body.data,
    ).toEqual(teacher);
    await http(
      'post',
      '/api/v1/me/personas',
      'user0',
      { persona: 'PARENT', primary: false },
      key,
    ).expect(409);
    const snapshot = (await http('get', '/api/v1/me/identity-snapshot', 'user0').expect(200)).body
      .data;
    const parent = (
      await http('post', '/api/v1/me/personas', 'user0', {
        persona: 'PARENT',
        primary: false,
      }).expect(200)
    ).body.data;
    await http('patch', '/api/v1/me/personas/' + parent.id, 'user1', {
      primary: true,
      version: parent.version,
    }).expect(404);
    await http('patch', '/api/v1/me/personas/' + parent.id, 'user0', {
      primary: true,
      version: parent.version,
    }).expect(200);
    await http('patch', '/api/v1/me/personas/' + teacher.id, 'user0', {
      primary: true,
      version: teacher.version,
    }).expect(409);
    const tabs = (await http('get', '/api/v1/tab-config', 'user0').expect(200)).body.data;
    expect(tabs.tabs.map((t: { key: string }) => t.key)).toEqual([
      'children',
      'teams',
      'events',
      'messages',
      'me',
    ]);
    await http('patch', '/api/v1/me/personas/' + parent.id, 'user0', {
      primary: null,
      version: parent.version + 1,
    }).expect(400);
    expect(snapshot.persona).toBe('TEACHER');
    expect(
      (await http('get', '/api/v1/me/identity-snapshot', 'user0').expect(200)).body.data.persona,
    ).toBe('PARENT');
    expect(
      await db.client.activityEvent.count({ where: { userId: users[0], targetId: teacher.id } }),
    ).toBe(1);
    await Promise.all(
      ['COACH', 'EXPERT'].map((persona) =>
        http('post', '/api/v1/me/personas', 'user0', { persona, primary: true }).expect(200),
      ),
    );
    const all = (await http('get', '/api/v1/me/personas', 'user0').expect(200)).body.data;
    expect(all.filter((p: { primary: boolean }) => p.primary)).toHaveLength(1);
    const primary = all.find((p: { primary: boolean }) => p.primary);
    await http('delete', '/api/v1/me/personas/' + primary.id, 'user0').expect(200);
    expect(
      await db.client.userPersona.count({
        where: { userId: users[0], primary: true, status: { not: 'REVOKED' } },
      }),
    ).toBe(1);
  });
  test('region hierarchy rejects cycles; school vacancies fall back through live assignees', async () => {
    await http('post', '/api/admin/v1/regions', 'admin', {
      code: regionCode,
      parentCode: 'CN',
      name: 'Test region',
      enabled: true,
    }).expect(200);
    await http('post', '/api/admin/v1/regions', 'admin', {
      code: childRegion,
      parentCode: regionCode,
      name: 'Test child',
      enabled: true,
    }).expect(200);
    await http('patch', '/api/admin/v1/regions/' + regionCode, 'admin', {
      parentCode: childRegion,
      version: 1,
    }).expect(400);
    await http('get', '/api/admin/v1/regions/' + childRegion).expect(200);
    await db.client.school.create({
      data: {
        id: schoolId,
        name: 'Test school',
        aliases: [],
        regionCode: childRegion,
        type: 'OTHER',
        status: 'ACTIVE',
        source: 'TEST',
      },
    });
    const save = async (input: object) => {
      const row = (await http('post', '/api/admin/v1/scope-roles', 'admin', input).expect(200)).body
        .data;
      roleIds.push(row.id);
      return row;
    };
    const vacancy = await save({
      role: 'SCHOOL_ADMIN',
      scopeType: 'SCHOOL',
      scopeId: schoolId,
      label: 'Awaiting assignment',
    });
    expect(vacancy.status).toBe('PLACEHOLDER');
    const identity = app.get(EcosystemIdentity);
    expect(await identity.reviewOwner(schoolId)).toEqual({
      scopeType: 'PLATFORM',
      scopeId: 'PLATFORM',
    });
    const regional = await save({
      role: 'REGION_ADMIN',
      scopeType: 'REGION',
      scopeId: regionCode,
      userId: users[0],
    });
    expect(await identity.reviewOwner(schoolId)).toEqual({
      scopeType: 'REGION',
      scopeId: regionCode,
    });
    const assigned = (
      await http('patch', '/api/admin/v1/scope-roles/' + vacancy.id, 'admin', {
        userId: users[1],
        version: vacancy.version,
      }).expect(200)
    ).body.data;
    expect(await identity.reviewOwner(schoolId)).toEqual({
      scopeType: 'SCHOOL',
      scopeId: schoolId,
    });
    await db.client.user.update({ where: { id: users[1] }, data: { status: 'DISABLED' } });
    expect(await identity.reviewOwner(schoolId)).toEqual({
      scopeType: 'REGION',
      scopeId: regionCode,
    });
    await db.client.user.update({ where: { id: users[1] }, data: { status: 'ACTIVE' } });
    const tree = (await http('get', '/api/admin/v1/scope-tree').expect(200)).body.data;
    expect(tree.find((n: { scopeId: string }) => n.scopeId === schoolId)).toMatchObject({
      parentId: 'REGION:' + childRegion,
      assignedCount: 1,
      placeholderCount: 0,
    });
    const scopes = (await http('get', '/api/v1/me/scopes', 'user1').expect(200)).body.data;
    expect(scopes).toHaveLength(1);
    expect(scopes[0].name).toBe(
      (await db.client.school.findUniqueOrThrow({ where: { id: schoolId } })).name,
    );
    await db.client.scopeRole.update({
      where: { id: assigned.id },
      data: { endsAt: new Date(Date.now() - 1000) },
    });
    expect((await http('get', '/api/v1/me/scopes', 'user1').expect(200)).body.data).toHaveLength(0);
    expect(await identity.reviewOwner(schoolId)).toEqual({
      scopeType: 'REGION',
      scopeId: regionCode,
    });
    await http('delete', '/api/admin/v1/scope-roles/' + assigned.id).expect(200);
    await http('delete', '/api/admin/v1/scope-roles/' + regional.id).expect(200);
    expect((await http('get', '/api/v1/me/scopes', 'user0').expect(200)).body.data).toHaveLength(0);
    expect(await identity.reviewOwner(schoolId)).toEqual({
      scopeType: 'PLATFORM',
      scopeId: 'PLATFORM',
    });
    expect(
      await db.client.notification.count({
        where: { userId: { in: users }, key: 'scope_role_changed' },
      }),
    ).toBeGreaterThanOrEqual(4);
    expect(
      await db.client.auditLog.count({ where: { adminId, action: 'scope_role.assign' } }),
    ).toBe(3);
  });
  test('revoked assignments cannot reactivate, and overlapping future terms are rejected', async () => {
    const roleId = roleIds[0];
    const revoked = (await http('get', '/api/admin/v1/scope-roles/' + roleId).expect(200)).body
      .data;
    expect(revoked.status).toBe('REVOKED');
    for (const patch of [
      { version: revoked.version },
      { version: revoked.version, label: 'Only a label edit' },
    ])
      await http('patch', '/api/admin/v1/scope-roles/' + roleId, 'admin', patch).expect(422);
    const now = Date.now(),
      day = 86400000;
    const term = {
      role: 'REGION_ADMIN',
      scopeType: 'REGION',
      scopeId: regionCode,
      userId: users[0],
      startsAt: new Date(now + day).toISOString(),
      endsAt: new Date(now + 2 * day).toISOString(),
    };
    const first = (await http('post', '/api/admin/v1/scope-roles', 'admin', term).expect(200)).body
      .data;
    roleIds.push(first.id);
    await http('post', '/api/admin/v1/scope-roles', 'admin', term).expect(422);
    const next = (
      await http('post', '/api/admin/v1/scope-roles', 'admin', {
        ...term,
        startsAt: term.endsAt,
        endsAt: new Date(now + 3 * day).toISOString(),
      }).expect(200)
    ).body.data;
    roleIds.push(next.id);
    const cleared = (
      await http('patch', '/api/admin/v1/scope-roles/' + first.id, 'admin', {
        userId: null,
        startsAt: null,
        endsAt: null,
        version: first.version,
      }).expect(200)
    ).body.data;
    expect(cleared.status).toBe('PLACEHOLDER');
    expect(cleared).not.toHaveProperty('userId');
    expect(cleared).not.toHaveProperty('startsAt');
    expect(cleared).not.toHaveProperty('endsAt');
    const candidates = (await http('get', '/api/admin/v1/scope-assignees').expect(200)).body.data
      .items;
    expect(candidates.find((u: { id: string }) => u.id === users[0])).toEqual({
      id: users[0],
      displayName: 'Identity test',
    });
  });
  test('new internal team hierarchy fields do not leak into the existing admin contract', async () => {
    await db.client.team.create({
      data: {
        id: teamId,
        slug: 'identity-test-' + teamId.toLowerCase(),
        name: { 'zh-CN': 'Contract team' },
        city: { 'zh-CN': '北京' },
        country: 'CN',
        type: 'SCHOOL',
        socials: [],
        status: 'DRAFT',
        schoolId,
        regionCode,
      },
    });
    const result = (await http('get', '/api/admin/v1/teams/' + teamId).expect(200)).body.data;
    expect(result).not.toHaveProperty('schoolId');
    expect(result).not.toHaveProperty('regionCode');
  });
  test('navigation administration and season windows retain optimistic versions', async () => {
    const tab = oldTab!;
    await http('get', '/api/admin/v1/tab-configs').expect(200);
    await http('get', '/api/admin/v1/tab-configs/' + tab.id).expect(200);
    await http('patch', '/api/admin/v1/tab-configs/' + tab.id, 'admin', {
      version: tab.version,
      tabs: tab.tabs,
    }).expect(200);
    await http('patch', '/api/admin/v1/tab-configs/' + tab.id, 'admin', {
      version: tab.version,
      tabs: tab.tabs,
    }).expect(409);
    const phase = (
      await http('post', '/api/admin/v1/season-phases', 'admin', {
        year: 2095,
        phase: 'WINTER',
        startsAt: '2094-12-01T00:00:00Z',
        endsAt: '2095-03-01T00:00:00Z',
        modules: ['learning'],
      }).expect(200)
    ).body.data;
    phaseIds.push(phase.id);
    await http('post', '/api/admin/v1/season-phases', 'admin', {
      year: 2096,
      phase: 'SPRING',
      startsAt: '2095-02-01T00:00:00Z',
      endsAt: '2095-05-01T00:00:00Z',
      modules: [],
    }).expect(422);
    await http('get', '/api/admin/v1/season-phases/' + phase.id).expect(200);
    await http('patch', '/api/admin/v1/season-phases/' + phase.id, 'admin', {
      version: phase.version,
      modules: ['learning', 'graph'],
    }).expect(200);
  });
});
