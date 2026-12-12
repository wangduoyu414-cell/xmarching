import 'reflect-metadata';
import { POLICY_CATALOG } from '../src/domain/ecosystem/policy.catalog';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { ulid } from 'ulid';
import { randomUUID } from 'node:crypto';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';
import { ResponseContract } from './support/openapi-contract';
import { FeatureFlag, PolicySetting, Prisma } from '../src/generated/prisma/client';

describe('layered policies: real HTTP / MySQL / Redis', () => {
  let app: INestApplication, db: Db, contract: ResponseContract;
  const ids = { minor: ulid(), adult: ulid(), parent: ulid(), stranger: ulid(), unknown: ulid() };
  const adminId = ulid(),
    limitedId = ulid(),
    roleId = ulid(),
    schoolId = ulid(),
    schoolB = ulid(),
    teamId = ulid(),
    independentTeamId = ulid();
  const schoolRole = ulid(),
    teamRole = ulid();
  const cookies: Record<string, string[]> = {};
  let flags: FeatureFlag[] = [],
    originalSettings: PolicySetting[] = [];
  const platformKeys = [
    'org.contactIndividuals',
    'opportunity.commercialForMinors',
    'chat.dm.student',
    'notify.quietHours',
  ];
  const enumValue = (choice: string) => ({ kind: 'ENUM', choice });
  const input = (value: object, version = 0, locked = false) => ({
    value,
    version,
    locked,
    reason: 'policy HTTP fixture',
  });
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
      'policy-e2e',
    );
  }
  function http(
    method: 'get' | 'put',
    path: string,
    who = 'admin',
    body?: object,
    key = randomUUID(),
  ) {
    let req = request(app.getHttpServer())
      [method](path)
      .set('Cookie', cookies[who] ?? [])
      .set({
        Origin: who.startsWith('u') ? 'http://localhost:3001' : 'http://localhost:3002',
        'X-Requested-With': who.startsWith('u') ? 'xmarching-web' : 'xmarching-admin',
        'Idempotency-Key': key,
      });
    if (body) req = req.send(body);
    return req.expect((res) => {
      if (res.status < 300) contract.assert(method, path, res);
    });
  }
  const resolveUrl = (key: string, context: object = {}) =>
    '/api/v1/policies/resolve?keys=' +
    encodeURIComponent(key) +
    '&context=' +
    encodeURIComponent(JSON.stringify(context));
  const scopeUrl = (type: string, id: string, key: string) =>
    `/api/v1/scopes/${type}/${id}/policies/${key}`;
  async function adminSave(
    scopeType: string,
    scopeId: string,
    key: string,
    value: object,
    version = 0,
    locked = false,
  ) {
    return http('put', '/api/admin/v1/policy-settings', 'admin', {
      key,
      scopeType,
      scopeId,
      ...input(value, version, locked),
    }).expect(200);
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    flags = await db.client.featureFlag.findMany({
      where: { key: { in: ['policies', 'im', 'identity'] } },
    });
    originalSettings = await db.client.policySetting.findMany({
      where: { scopeType: 'PLATFORM', scopeId: 'PLATFORM', key: { in: platformKeys } },
    });
    await db.client.policySetting.deleteMany({
      where: { id: { in: originalSettings.map((r) => r.id) } },
    });
    await db.client.featureFlag.updateMany({
      where: { key: { in: ['policies', 'im'] } },
      data: { enabled: false },
    });
    for (const [name, id] of Object.entries(ids))
      await db.client.user.create({
        data: {
          id,
          nickname: 'Policy fixture ' + name,
          status: 'ACTIVE',
          isMinor: name === 'minor',
          birthDate:
            name === 'unknown' ? null : new Date(name === 'minor' ? '2014-01-01' : '1990-01-01'),
          locale: 'zh-CN',
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
    for (const id of [adminId, limitedId])
      await db.client.admin.create({
        data: {
          id,
          username: 'policy_' + id,
          displayName: 'Policy fixture',
          passwordHash: 'not-a-usable-hash',
          status: 'ACTIVE',
          mustChangePassword: false,
          totpEnabled: false,
        },
      });
    await db.client.role.create({
      data: {
        id: roleId,
        code: 'policy_' + roleId,
        name: 'Policy fixture',
        permissions: ['ecosystem_foundation:read', 'ecosystem_foundation:write'],
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId, roleId } });
    for (const id of [schoolId, schoolB])
      await db.client.school.create({
        data: {
          id,
          name: 'Policy fixture',
          aliases: [],
          regionCode: 'CN-BJ',
          type: 'OTHER',
          status: 'ACTIVE',
          source: 'ALLIANCE',
        },
      });
    await db.client.team.create({
      data: {
        id: teamId,
        slug: 'policy-' + teamId.toLowerCase(),
        name: { 'zh-CN': '策略测试乐团' },
        country: 'CN',
        city: {},
        type: 'SCHOOL',
        socials: [],
        status: 'DRAFT',
        schoolId,
        regionCode: 'CN-BJ',
        createdBy: adminId,
        updatedBy: adminId,
      },
    });
    await db.client.schoolAffiliation.create({
      data: {
        id: ulid(),
        userId: ids.minor,
        schoolId,
        enrollYear: 2026,
        status: 'APPROVED',
        via: 'ADMIN',
      },
    });
    await db.client.teamMember.create({
      data: {
        id: ulid(),
        teamId,
        userId: ids.minor,
        role: 'MEMBER',
        status: 'CONFIRMED',
        joinMethod: 'ADMIN',
      },
    });
    await db.client.guardianBinding.create({
      data: {
        id: ulid(),
        childUserId: ids.minor,
        guardianUserId: ids.parent,
        relationship: 'Test guardian',
        status: 'APPROVED',
        boundAt: new Date(),
      },
    });
    for (const [id, scopeType, scopeId, role] of [
      [schoolRole, 'SCHOOL', schoolId, 'SCHOOL_ADMIN'],
      [teamRole, 'TEAM', teamId, 'TEAM_COACH'],
    ])
      await db.client.scopeRole.create({
        data: {
          id,
          scopeType,
          scopeId,
          role,
          userId: ids.adult,
          status: 'ACTIVE',
          assignedBy: adminId,
        },
      });
    await issue('admin', adminId, 'admin');
    await issue('admin', limitedId, 'limited');
    for (const [key, id] of Object.entries(ids)) await issue('user', id, 'u' + key);
    await app.init();
    contract = new ResponseContract(document(app));
  });
  afterAll(async () => {
    if (db) {
      const changedSettings = await db.client.policySetting.findMany({
        where: { updatedBy: { in: [adminId, ...Object.values(ids)] } },
        select: { id: true },
      });
      await db.client.policySetting.deleteMany({
        where: { updatedBy: { in: [adminId, ...Object.values(ids)] } },
      });
      for (const row of originalSettings)
        await db.client.policySetting.create({
          data: { ...row, value: row.value as Prisma.InputJsonValue },
        });
      for (const flag of flags)
        await db.client.featureFlag.update({ where: { key: flag.key }, data: flag });
      await db.client.policyAudit.deleteMany({
        where: { actorId: { in: [adminId, ...Object.values(ids)] } },
      });
      await db.client.auditLog.deleteMany({
        where: {
          OR: [
            { adminId },
            {
              resourceType: 'policy_settings',
              resourceId: { in: changedSettings.map((r) => r.id) },
            },
          ],
        },
      });
      await db.client.scopeRole.deleteMany({ where: { id: { in: [schoolRole, teamRole] } } });
      await db.client.guardianBinding.deleteMany({ where: { childUserId: ids.minor } });
      await db.client.teamMember.deleteMany({
        where: { teamId: { in: [teamId, independentTeamId] } },
      });
      await db.client.schoolAffiliation.deleteMany({ where: { userId: ids.minor } });
      await db.client.team.deleteMany({ where: { id: { in: [teamId, independentTeamId] } } });
      await db.client.school.deleteMany({ where: { id: { in: [schoolId, schoolB] } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: Object.values(ids) } } });
      await db.client.adminSession.deleteMany({ where: { adminId: { in: [adminId, limitedId] } } });
      await db.client.adminRole.deleteMany({ where: { roleId } });
      await db.client.role.delete({ where: { id: roleId } });
      await db.client.admin.deleteMany({ where: { id: { in: [adminId, limitedId] } } });
      await db.client.user.deleteMany({ where: { id: { in: Object.values(ids) } } });
    }
    await app?.close();
  });

  test('default-off, permission gates, full catalog and input validation', async () => {
    await http('get', resolveUrl('chat.dm.student'), 'uminor').expect(403);
    await http('get', '/api/admin/v1/policy-keys', 'limited').expect(403);
    const keys = (await http('get', '/api/admin/v1/policy-keys').expect(200)).body.data;
    expect(keys.map((entry: { key: string }) => entry.key).sort()).toEqual(
      POLICY_CATALOG.map((entry) => entry.key).sort(),
    );
    expect(
      keys
        .find((k: { key: string }) => k.key === 'channel.confidential')
        .fields.find((f: { key: string }) => f.key === 'watermark').merge,
    ).toBe('OR');
    await http('put', '/api/admin/v1/features/policies', 'admin', {
      enabled: true,
      version: flags.find((f) => f.key === 'policies')!.version,
      reason: 'policy HTTP fixture',
    }).expect(200);
    await http('put', '/api/admin/v1/policy-settings', 'admin', {
      key: 'chat.media',
      scopeType: 'PLATFORM',
      scopeId: 'PLATFORM',
      ...input({ kind: 'OBJECT', fields: [{ key: 'image', value: 'true' }] }),
    }).expect(400);
    await http('get', resolveUrl('chat.dm.student', { isMinor: false }), 'uminor').expect(400);
    await http(
      'get',
      resolveUrl('chat.dm.student', { channelId: 'unregistered' }),
      'uminor',
    ).expect(404);
    await http('get', resolveUrl('unknown.key'), 'uminor').expect(404);
  });
  test('school lock, strict inheritance, actual hierarchy, idempotency, versions and cache refresh', async () => {
    const key = randomUUID(),
      body = input(enumValue('OFF'), 0, true),
      schoolUrl = scopeUrl('SCHOOL', schoolId, 'chat.dm.student');
    const first = await http('put', schoolUrl, 'uadult', body, key).expect(200);
    expect((await http('put', schoolUrl, 'uadult', body, key).expect(200)).body.data).toEqual(
      first.body.data,
    );
    await http('put', schoolUrl, 'uadult', body).expect(409);
    const blocked = await http(
      'put',
      scopeUrl('TEAM', teamId, 'chat.dm.student'),
      'uadult',
      input(enumValue('ALL')),
    ).expect(403);
    expect(blocked.body.error.code).toBe('POLICY_DENIED');
    const resolved = await http('get', resolveUrl('chat.dm.student', { teamId }), 'uminor').expect(
      200,
    );
    expect(resolved.body.data[0].value.choice).toBe('OFF');
    expect(resolved.body.data[0].featureEnabled).toBe(false);
    await http('get', resolveUrl('chat.dm.student', { teamId }), 'ustranger').expect(403);
    await http(
      'get',
      resolveUrl('chat.dm.student', { teamId, schoolId: schoolB }),
      'uminor',
    ).expect(400);
    await http('put', schoolUrl, 'uadult', input(enumValue('TEAM'), 1)).expect(200);
    await http(
      'put',
      scopeUrl('TEAM', teamId, 'chat.dm.student'),
      'uadult',
      input(enumValue('ALL')),
    ).expect(200);
    expect(
      (await http('get', resolveUrl('chat.dm.student'), 'uminor').expect(200)).body.data[0].value
        .choice,
    ).toBe('TEAM');
    const audit = (
      await http('get', '/api/admin/v1/policy-audits?scopeType=SCHOOL&scopeId=' + schoolId).expect(
        200,
      )
    ).body.data;
    expect(audit.total).toBe(2);
    expect(audit.items[0].before.choice).toBe('OFF');
    expect(audit.items[0]).toMatchObject({
      beforeLocked: true,
      afterLocked: false,
      actorType: 'user',
    });
    await db.client.scopeRole.update({ where: { id: teamRole }, data: { status: 'REVOKED' } });
    await http(
      'put',
      scopeUrl('TEAM', teamId, 'chat.dm.student'),
      'uadult',
      input(enumValue('OFF'), 1),
    ).expect(403);
  });
  test('guardian lock and immediate revocation, own settings, and no cross-child access', async () => {
    const parentUrl = `/api/v1/me/children/${ids.minor}/policies/work.visibility`;
    await http('put', parentUrl, 'uparent', input(enumValue('PRIVATE'), 0, true)).expect(200);
    await http('put', parentUrl, 'ustranger', input(enumValue('PUBLIC'), 1)).expect(403);
    expect(
      (await http('get', resolveUrl('work.visibility'), 'uminor').expect(200)).body.data[0].value
        .choice,
    ).toBe('PRIVATE');
    await http(
      'put',
      '/api/v1/me/policies/work.visibility',
      'uminor',
      input(enumValue('PUBLIC')),
    ).expect(403);
    await db.client.guardianBinding.updateMany({
      where: { childUserId: ids.minor },
      data: { status: 'REVOKED' },
    });
    await http('put', parentUrl, 'uparent', input(enumValue('PUBLIC'), 1)).expect(403);
    const after = (await http('get', resolveUrl('work.visibility'), 'uminor').expect(200)).body
      .data[0];
    expect(after.value.choice).toBe('TEAM');
    expect(after.sources.some((s: { scopeType: string }) => s.scopeType === 'PARENT')).toBe(false);
    await http(
      'put',
      '/api/v1/me/policies/work.visibility',
      'uminor',
      input(enumValue('PRIVATE')),
    ).expect(200);
    expect(
      (await http('get', '/api/v1/me/policies/work.visibility', 'uminor').expect(200)).body.data
        .effective.value.choice,
    ).toBe('PRIVATE');
    await http(
      'get',
      resolveUrl('work.visibility', { subjectUserId: ids.minor }),
      'ustranger',
    ).expect(403);
  });
  test('platform-locked minor limits and unknown birth dates stay protected after adult platform settings', async () => {
    await adminSave('PLATFORM', 'PLATFORM', 'org.contactIndividuals', enumValue('PARTIES_ONLY'));
    await adminSave('PLATFORM', 'PLATFORM', 'opportunity.commercialForMinors', {
      kind: 'BOOL',
      boolean: true,
    });
    for (const who of ['uminor', 'uunknown']) {
      const values = (
        await http(
          'get',
          resolveUrl('org.contactIndividuals,opportunity.commercialForMinors'),
          who,
        ).expect(200)
      ).body.data;
      expect(values[0].value.choice).toBe('OFF');
      expect(values[0].isMinor).toBe(true);
      expect(values[1].value.boolean).toBe(false);
      expect(values[0].sources[0]).toMatchObject({ locked: true, default: true, applied: true });
    }
    expect(
      (await http('get', resolveUrl('org.contactIndividuals'), 'uadult').expect(200)).body.data[0]
        .value.choice,
    ).toBe('PARTIES_ONLY');
  });
  test('independent-team defaults survive a permissive school branch and its own root is configurable', async () => {
    await db.client.team.create({
      data: {
        id: independentTeamId,
        slug: 'policy-' + independentTeamId.toLowerCase(),
        name: { 'zh-CN': '独立策略测试乐团' },
        country: 'CN',
        city: {},
        type: 'OTHER',
        socials: [],
        status: 'DRAFT',
        regionCode: 'CN-BJ',
        createdBy: adminId,
        updatedBy: adminId,
      },
    });
    for (const userId of [ids.minor, ids.stranger])
      await db.client.teamMember.create({
        data: {
          id: ulid(),
          teamId: independentTeamId,
          userId,
          role: 'MEMBER',
          status: 'CONFIRMED',
          joinMethod: 'ADMIN',
        },
      });
    await adminSave('SCHOOL', schoolId, 'chat.group.create', enumValue('ON'), 0, true);
    const mixed = (await http('get', resolveUrl('chat.group.create'), 'uminor').expect(200)).body
      .data[0];
    expect(mixed.value.choice).toBe('TEACHER_APPROVAL');
    expect(
      mixed.sources.find((s: { scopeId: string }) => s.scopeId === independentTeamId),
    ).toMatchObject({ scopeType: 'TEAM', default: true });
    await adminSave('TEAM', independentTeamId, 'chat.group.create', enumValue('ON'));
    for (const who of ['uminor', 'ustranger'])
      expect(
        (await http('get', resolveUrl('chat.group.create'), who).expect(200)).body.data[0].value
          .choice,
      ).toBe('ON');
  });
  test('a permissive locked sibling school cannot hide another school default or restriction', async () => {
    await db.client.schoolAffiliation.create({
      data: {
        id: ulid(),
        userId: ids.minor,
        schoolId: schoolB,
        enrollYear: 2026,
        status: 'APPROVED',
        via: 'ADMIN',
      },
    });
    const first = (await http('get', resolveUrl('chat.group.create'), 'uminor').expect(200)).body
      .data[0];
    expect(first.value.choice).toBe('TEACHER_APPROVAL');
    expect(first.sources.find((s: { scopeId: string }) => s.scopeId === schoolB).default).toBe(
      true,
    );
    await adminSave('SCHOOL', schoolB, 'chat.group.create', enumValue('OFF'));
    expect(
      (await http('get', resolveUrl('chat.group.create'), 'uminor').expect(200)).body.data[0].value
        .choice,
    ).toBe('OFF');
  });
  test('quiet union is exact, preview is guarded, and inherited settings are distinguishable', async () => {
    const preview = await http(
      'get',
      '/api/admin/v1/policies/resolve?keys=*&context=' +
        encodeURIComponent(JSON.stringify({ teamId })),
    ).expect(200);
    expect(preview.body.data).toHaveLength(POLICY_CATALOG.length);
    await http('get', '/api/admin/v1/policy-settings?scopeType=SCHOOL&scopeId=' + schoolId).expect(
      200,
    );
    await adminSave('SCHOOL', schoolId, 'notify.quietHours', {
      kind: 'TIME_RANGE',
      start: '12:00',
      end: '13:00',
      timezone: 'Asia/Shanghai',
    });
    const result = (await http('get', resolveUrl('notify.quietHours'), 'uminor').expect(200)).body
      .data[0];
    expect(result.value.windows).toEqual([
      { startMinute: 0, endMinute: 420 },
      { startMinute: 720, endMinute: 780 },
      { startMinute: 1320, endMinute: 1440 },
    ]);
    await http('get', '/api/admin/v1/policies/resolve?keys=notify.quietHours', 'limited').expect(
      403,
    );
    const inherited = (
      await http('get', `/api/admin/v1/policy-settings/SCHOOL/${schoolB}/chat.dm.student`).expect(
        200,
      )
    ).body.data;
    expect(inherited).toMatchObject({ version: 0, configured: false });
    expect(inherited.effective.sources[0].default).toBe(true);
  });
});
