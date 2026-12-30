import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { ulid } from 'ulid';
import { randomUUID } from 'node:crypto';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';
import { ResponseContract } from './support/openapi-contract';
import {
  FeatureFlag,
  OpsDigestSetting,
  AutomationRule,
  Prisma,
} from '../src/generated/prisma/client';
import { EcosystemOperations, AUTOMATION_RULES } from '../src/domain/ecosystem/operations';
import { OpsDigests, OpsDigestAdapter } from '../src/domain/ecosystem/ops-digests';
import { Env } from '../src/config/env';
import { Jobs } from '../src/jobs/jobs';
import { BizException } from '../src/common/errors/biz.exception';

describe('operations center: real HTTP / MySQL / Redis', () => {
  let app: INestApplication, db: Db, contract: ResponseContract;
  const admin = ulid(),
    reader = ulid(),
    denied = ulid(),
    role = ulid(),
    readRole = ulid(),
    user = ulid(),
    school = ulid();
  const cookies: Record<string, string[]> = {};
  const tasks: string[] = [];
  const permissions = ['ecosystem_operations:read', 'ecosystem_operations:write'];
  let flags: FeatureFlag[] = [];
  let settings: OpsDigestSetting | null = null;
  let rules: AutomationRule[] = [];
  async function httpIssue(id: string) {
    cookies[id] = [];
    await app.get(Sessions).issue(
      'admin',
      id,
      {
        cookie(n: string, v: string) {
          cookies[id].push(n + '=' + v);
          return this;
        },
      } as Response,
      '127.0.0.1',
      'ops-test',
    );
  }
  function http(
    method: 'get' | 'post' | 'patch' | 'put',
    path: string,
    body?: object,
    who = admin,
    key = randomUUID(),
  ) {
    let req = request(app.getHttpServer())
      [method](path)
      .set('Cookie', cookies[who] ?? [])
      .set({
        Origin: 'http://localhost:3002',
        'X-Requested-With': 'xmarching-admin',
        'Idempotency-Key': key,
      });
    if (body) req = req.send(body);
    return req.expect((res) => {
      if (res.status < 300) contract.assert(method, path, res);
    });
  }
  const base = '/api/admin/v1';
  async function manual() {
    const r = await http('post', base + '/ops/tasks', {
      source: 'SYSTEM',
      refType: 'MANUAL',
      refId: ulid(),
      title: 'Operations fixture',
      assigneeAdminId: null,
      priority: 3,
      slaDueAt: '2099-11-27T00:00:00Z',
    }).expect(200);
    tasks.push(r.body.data.id);
    return r.body.data;
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    contract = new ResponseContract(document(app));
    app.get(Jobs).register('ops.dailyDigest', async () => ({ testClock: 'explicit' }));
    flags = await db.client.featureFlag.findMany({
      where: { key: { in: ['operations', 'claims'] } },
    });
    settings = await db.client.opsDigestSetting.findUnique({ where: { key: 'DAILY' } });
    rules = await db.client.automationRule.findMany({
      where: { key: { in: AUTOMATION_RULES.map((r) => r.key) } },
    });
    await db.client.automationRule.deleteMany({ where: { id: { in: rules.map((r) => r.id) } } });
    for (const key of ['operations', 'claims'])
      await db.client.featureFlag.upsert({
        where: { key },
        create: { key, enabled: false },
        update: { enabled: false },
      });
    for (const id of [admin, reader, denied])
      await db.client.admin.create({
        data: {
          id,
          username: 'ops_' + id,
          displayName: 'Operations fixture',
          passwordHash: 'not-usable',
          status: 'ACTIVE',
          mustChangePassword: false,
          totpEnabled: false,
        },
      });
    await db.client.role.create({
      data: {
        id: role,
        code: 'ops_' + role,
        name: 'Operations fixture',
        permissions,
        builtIn: false,
      },
    });
    await db.client.role.create({
      data: {
        id: readRole,
        code: 'ops_' + readRole,
        name: 'Operations reader',
        permissions: ['ecosystem_operations:read'],
        builtIn: false,
      },
    });
    await db.client.adminRole.createMany({
      data: [
        { adminId: admin, roleId: role },
        { adminId: reader, roleId: readRole },
      ],
    });
    for (const id of [admin, reader, denied]) await httpIssue(id);
    await db.client.user.create({
      data: {
        id: user,
        nickname: 'Ops school fixture',
        isMinor: false,
        status: 'ACTIVE',
        locale: 'zh-CN',
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
      },
    });
    await db.client.school.create({
      data: {
        id: school,
        name: 'Ops test school',
        aliases: [],
        regionCode: 'CN',
        type: 'OTHER',
        source: 'TEST',
        status: 'PENDING',
      },
    });
    await app.init();
  });
  afterAll(async () => {
    if (db) {
      await db.client.opsTask.deleteMany({ where: { id: { in: tasks } } });
      await db.client.opsReplyTemplate.deleteMany({ where: { updatedBy: admin } });
      await db.client.opsDigestDelivery.deleteMany({
        where: { recipientAdminId: { in: [admin, reader, denied] } },
      });
      await db.client.opsDigestPreference.deleteMany({
        where: { adminId: { in: [admin, reader, denied] } },
      });
      await db.client.opsDigestSetting.deleteMany({ where: { key: 'DAILY' } });
      if (settings)
        await db.client.opsDigestSetting.create({
          data: {
            ...settings,
            channels: settings.channels as Prisma.InputJsonValue,
            recipientAdminIds: settings.recipientAdminIds as Prisma.InputJsonValue,
          },
        });
      await db.client.automationRule.deleteMany({ where: { updatedBy: admin } });
      for (const r of rules)
        await db.client.automationRule.create({
          data: { ...r, params: r.params as Prisma.InputJsonValue },
        });
      await db.client.featureFlag.deleteMany({ where: { key: { in: ['operations', 'claims'] } } });
      for (const f of flags) await db.client.featureFlag.create({ data: f });
      await db.client.notification.deleteMany({ where: { userId: user } });
      await db.client.school.deleteMany({ where: { id: school } });
      await db.client.user.deleteMany({ where: { id: user } });
      await db.client.auditLog.deleteMany({ where: { adminId: { in: [admin, reader, denied] } } });
      await db.client.adminSession.deleteMany({
        where: { adminId: { in: [admin, reader, denied] } },
      });
      await db.client.adminRole.deleteMany({ where: { roleId: { in: [role, readRole] } } });
      await db.client.role.deleteMany({ where: { id: { in: [role, readRole] } } });
      await db.client.admin.deleteMany({ where: { id: { in: [admin, reader, denied] } } });
    }
    await app?.close();
  });
  test('permissions, default-off actions and authentic task references', async () => {
    await http('get', base + '/ops/tasks', undefined, 'none').expect(401);
    await http('get', base + '/ops/tasks', undefined, denied).expect(403);
    await http('post', base + '/ops/tasks', {}, reader).expect(403);
    const r = await manual();
    expect(r).toMatchObject({ canProcess: false, availableActions: [] });
    await http('post', base + '/ops/tasks', {
      source: 'SYSTEM',
      refType: 'MANUAL',
      refId: ulid(),
      title: 'No assignment while paused',
      priority: 3,
      assigneeAdminId: reader,
      slaDueAt: '2099-11-27T00:00:00Z',
    }).expect(403);
    await http('post', base + `/ops/tasks/${r.id}/transition`, {
      action: 'DONE',
      reason: 'done',
      version: 1,
    }).expect(403);
    await http('post', base + '/ops/tasks', {
      source: 'SCHOOL',
      refType: 'SCHOOL',
      refId: school,
      title: 'Cannot forge business task',
      priority: 1,
      slaDueAt: '2099-01-01T00:00:00Z',
    }).expect(400);
    await db.client.featureFlag.update({ where: { key: 'operations' }, data: { enabled: true } });
    const listing = base + '/ops/tasks?source=SYSTEM&status=OPEN&q=' + r.refId;
    const url = base + '/ops/tasks/' + r.id;
    for (const who of [admin, reader]) {
      const expected = {
        id: r.id,
        canProcess: who === admin,
        availableActions: who === admin ? ['ASSIGN', 'DONE', 'DISMISS'] : [],
      };
      expect(
        (await http('get', listing, undefined, who).expect(200)).body.data.items,
      ).toMatchObject([expected]);
      expect((await http('get', url, undefined, who).expect(200)).body.data).toMatchObject(
        expected,
      );
    }
    for (const refId of [' ', 'event:' + ulid() + ':results', 'knowledge:' + ulid() + ':0'])
      await http('post', base + '/ops/tasks', {
        source: 'SYSTEM',
        refType: 'MANUAL',
        refId,
        title: 'Reserved task origin',
        priority: 1,
        slaDueAt: '2099-01-01T00:00:00Z',
      }).expect(400);
    await http('get', base + '/ops/tasks?status=bad').expect(400);
    await http('get', base + '/ops/assignees').expect(200);
  });
  test('assignment, retry, stale versions and reopen retain audit', async () => {
    const r = await manual(),
      url = base + `/ops/tasks/${r.id}/transition`;
    await http('post', url, {
      action: 'ASSIGN',
      reason: 'assign',
      version: 1,
      assigneeAdminId: denied,
    }).expect(403);
    const assigned = await http('post', url, {
      action: 'ASSIGN',
      reason: 'assign',
      version: 1,
      assigneeAdminId: reader,
    }).expect(200);
    expect(assigned.body.data.assigneeAdminId).toBe(reader);
    expect(assigned.body.data.assigneeName).toBe('Operations fixture');
    for (const input of [
      { action: 'ASSIGN' },
      { action: 'ASSIGN', assigneeAdminId: null, decision: 'APPROVE' },
      { action: 'ASSIGN', assigneeAdminId: ' ' },
      { action: 'DONE', assigneeAdminId: null },
      { action: 'DISMISS', decision: 'HIDE' },
    ])
      await http('post', url, { ...input, version: 2, reason: 'invalid command' }).expect(400);
    expect((await http('get', url.replace('/transition', '')).expect(200)).body.data).toMatchObject(
      {
        assigneeAdminId: reader,
        version: 2,
      },
    );
    const key = randomUUID(),
      body = { action: 'DONE', reason: 'done', version: 2 };
    const done = await http('post', url, body, admin, key).expect(200);
    expect((await http('post', url, body, admin, key).expect(200)).body.data).toEqual(
      done.body.data,
    );
    await http('post', url, body).expect(409);
    await http('post', url, { action: 'DONE', reason: 'double', version: 3 }).expect(422);
    await http('post', url, { action: 'REOPEN', reason: 'recheck', version: 3 }).expect(200);
    await http('post', url, {
      action: 'ASSIGN',
      reason: 'unassign',
      version: 4,
      assigneeAdminId: null,
    }).expect(200);
    expect(
      await db.client.auditLog.count({ where: { resourceId: r.id, action: 'ops.done' } }),
    ).toBe(1);
  });
  test('batch is atomic with stale or duplicate entries', async () => {
    const a = await manual(),
      b = await manual();
    const command = { action: 'DONE', reason: 'batch', version: 0 };
    await http('post', base + '/ops/tasks/batch', {
      tasks: [
        { id: a.id, version: 1 },
        { id: b.id, version: 9 },
      ],
      command,
    }).expect(409);
    expect((await db.client.opsTask.findUniqueOrThrow({ where: { id: a.id } })).status).toBe(
      'OPEN',
    );
    await http('post', base + '/ops/tasks/batch', {
      tasks: [
        { id: a.id, version: 1 },
        { id: a.id, version: 1 },
      ],
      command,
    }).expect(400);
    const reverse = [a.id, b.id].sort().reverse();
    const done = await http('post', base + '/ops/tasks/batch', {
      tasks: reverse.map((id) => ({ id, version: 1 })),
      command,
    }).expect(200);
    expect(done.body.data).toMatchObject(
      reverse.map((id) => ({ id, version: 2, status: 'DONE', availableActions: ['REOPEN'] })),
    );
  });
  test('domain hook requires domain permission and commits original state, task and notification together', async () => {
    const ops = app.get(EcosystemOperations);
    const task = await db.client.$transaction((tx) =>
      ops.enqueue(tx, {
        source: 'SCHOOL',
        refType: 'TEST_SCHOOL',
        refId: school,
        title: 'Review school fixture',
        priority: 2,
      }),
    );
    tasks.push(task.id);
    const url = base + `/ops/tasks/${task.id}/transition`,
      body = { action: 'DONE', decision: 'APPROVE', reason: 'verified', version: 1 };
    await http('post', url, body).expect(422);
    ops.register('SCHOOL', 'TEST_SCHOOL', {
      permission: 'ecosystem_schools:write',
      actions: ['DONE'],
      async apply(tx, t, input) {
        if (input.decision !== 'APPROVE') throw new BizException('VALIDATION_FAILED');
        await tx.school.update({ where: { id: t.refId }, data: { status: 'ACTIVE' } });
        if (input.reason === 'rollback') throw new BizException('VALIDATION_FAILED');
        await tx.notification.create({
          data: {
            id: ulid(),
            userId: user,
            key: 'TEST_SCHOOL',
            title: 'School approved',
            body: 'Approved',
          },
        });
      },
    });
    await http('post', url, body).expect(403);
    const detail = async () =>
      (await http('get', base + '/ops/tasks/' + task.id).expect(200)).body.data;
    expect(await detail()).toMatchObject({ canProcess: false, availableActions: ['ASSIGN'] });
    await db.client.role.update({
      where: { id: role },
      data: { permissions: [...permissions, 'ecosystem_schools:write'] },
    });
    expect(await detail()).toMatchObject({
      canProcess: true,
      availableActions: ['ASSIGN', 'DONE'],
    });
    const other = await manual();
    const mixed = [task, other].map(({ id, version }) => ({ id, version }));
    const batch = base + '/ops/tasks/batch';
    await http('post', batch, { tasks: mixed, command: body }).expect(400);
    expect((await detail()).version).toBe(1);
    expect(await db.client.auditLog.count({ where: { resourceId: task.id } })).toBe(0);
    expect(await db.client.notification.count({ where: { userId: user } })).toBe(0);
    await http('post', url, { ...body, reason: 'rollback' }).expect(400);
    expect((await db.client.school.findUniqueOrThrow({ where: { id: school } })).status).toBe(
      'PENDING',
    );
    expect(await db.client.notification.count({ where: { userId: user } })).toBe(0);
    await http('post', url, body).expect(200);
    expect((await db.client.school.findUniqueOrThrow({ where: { id: school } })).status).toBe(
      'ACTIVE',
    );
    expect(await db.client.notification.count({ where: { userId: user } })).toBe(1);
  });
  test('mixed tasks allow explicit delegation but keep decisions within their original business', async () => {
    const ops = app.get(EcosystemOperations);
    const records = await db.client.$transaction(async (tx) => {
      const rows = [];
      for (const refType of ['MODERATION_CASE', 'COMMUNITY_APPEAL'])
        rows.push(
          await ops.enqueue(tx, {
            source: 'MODERATION',
            refType,
            refId: ulid(),
            title: 'Review queue',
            priority: 2,
          }),
        );
      return rows;
    });
    tasks.push(...records.map((row) => row.id));
    await db.client.role.update({
      where: { id: role },
      data: { permissions: [...permissions, 'ecosystem_moderation:write'] },
    });
    try {
      const batch = base + '/ops/tasks/batch';
      const input = records.map(({ id, version }) => ({ id, version }));
      const command = { action: 'DONE', reason: 'no implicit hiding', version: 0 };
      await http('post', batch, {
        tasks: input,
        command: { ...command, decision: 'APPROVE' },
      }).expect(400);
      await http('post', batch, {
        tasks: [input[0]],
        command: { ...command, decision: 'REJECT' },
      }).expect(400);
      const assigned = await http('post', batch, {
        tasks: input,
        command: { action: 'ASSIGN', assigneeAdminId: reader, version: 0, reason: 'triage' },
      }).expect(200);
      expect(assigned.body.data).toMatchObject(
        input.map(({ id }) => ({ id, status: 'OPEN', assigneeAdminId: reader, version: 2 })),
      );
    } finally {
      await db.client.role.update({ where: { id: role }, data: { permissions } });
    }
  });
  test('automation catalog has single policy references, bounded configurable SLA and two feature gates', async () => {
    const catalog = (await http('get', base + '/automation-rules/catalog').expect(200)).body.data;
    expect(catalog).toHaveLength(4);
    const def = catalog.find((r: { key: string }) => r.key === 'claim.autoApprove');
    const rule = (
      await http('post', base + '/automation-rules', {
        key: def.key,
        enabled: true,
        params: def.params,
      }).expect(200)
    ).body.data;
    await http('get', base + `/automation-rules/${rule.id}`).expect(200);
    expect(await app.get(EcosystemOperations).automationEnabled(def.key)).toBe(false);
    await db.client.featureFlag.update({ where: { key: 'claims' }, data: { enabled: true } });
    expect(await app.get(EcosystemOperations).automationEnabled(def.key)).toBe(true);
    await http('patch', base + `/automation-rules/${rule.id}`, {
      version: 1,
      params: [{ key: 'policyKey', value: 'other' }],
    }).expect(400);
    await http('patch', base + `/automation-rules/${rule.id}`, {
      version: 9,
      enabled: false,
    }).expect(409);
    await http('patch', base + `/automation-rules/${rule.id}`, {
      version: 1,
      enabled: false,
    }).expect(200);
    await http('get', base + '/automation-rules').expect(200);
  });
  test('configured deadlines respect the operations gate and explicit business deadlines', async () => {
    const ops = app.get(EcosystemOperations);
    const sla = AUTOMATION_RULES.find((r) => r.key === 'ops.sla')!;
    await http('post', base + '/automation-rules', {
      key: sla.key,
      enabled: true,
      params: sla.params.map((p) => ({ ...p, value: p.key === 'SCHOOL' ? '6' : p.value })),
    }).expect(200);
    const enqueue = async (slaDueAt?: string) => {
      const row = await db.client.$transaction((tx) =>
        ops.enqueue(tx, {
          source: 'SCHOOL',
          refType: 'SLA_TEST',
          refId: ulid(),
          title: 'School task',
          priority: 1,
          slaDueAt,
        }),
      );
      tasks.push(row.id);
      return row.slaDueAt;
    };
    await db.client.featureFlag.update({ where: { key: 'operations' }, data: { enabled: false } });
    try {
      const start = Date.now();
      expect(+(await enqueue())).toBeGreaterThanOrEqual(start + 72 * 3600000);
    } finally {
      await db.client.featureFlag.update({ where: { key: 'operations' }, data: { enabled: true } });
    }
    const start = Date.now();
    const due = +(await enqueue());
    expect(due).toBeGreaterThanOrEqual(start + 6 * 3600000);
    expect(due).toBeLessThanOrEqual(Date.now() + 6 * 3600000);
    expect(await enqueue('2099-01-02T00:00:00Z')).toEqual(new Date('2099-01-02T00:00:00Z'));
  });
  test('reply templates persist, reject null and use optimistic versions', async () => {
    const body = {
      name: 'Fixture reply',
      source: 'SCHOOL',
      body: 'Please provide the school name.',
      enabled: true,
    };
    const r = (await http('post', base + '/ops/reply-templates', body).expect(200)).body.data;
    await http('patch', base + `/ops/reply-templates/${r.id}`, { version: 1, name: null }).expect(
      400,
    );
    await http('patch', base + `/ops/reply-templates/${r.id}`, {
      version: 1,
      enabled: false,
    }).expect(200);
    await http('patch', base + `/ops/reply-templates/${r.id}`, {
      version: 1,
      body: 'stale',
    }).expect(409);
    await http('get', base + '/ops/reply-templates?source=SCHOOL').expect(200);
  });
  test('daily digest honors quiet hours, unsubscribe, permission revocation and daily dedupe in MOCK', async () => {
    await db.client.featureFlag.update({ where: { key: 'operations' }, data: { enabled: true } });
    const digest = app.get(OpsDigests),
      old = (await http('get', base + '/ops/digest-settings').expect(200)).body.data;
    const cfg = {
      ...old,
      enabled: true,
      recipientAdminIds: [admin, reader],
      channels: ['EMAIL'],
      time: '08:00',
      timezone: 'Asia/Shanghai',
      quietStart: '22:00',
      quietEnd: '08:00',
    };
    await http('put', base + '/ops/digest-settings', {
      ...cfg,
      channels: ['EMAIL', 'WECOM'],
    }).expect(400);
    await http('put', base + '/ops/digest-settings', {
      ...cfg,
      recipientAdminIds: [denied],
    }).expect(403);
    await http('put', base + '/ops/digest-settings', cfg).expect(200);
    const pref = (await http('get', base + '/ops/digest-preference', undefined, reader).expect(200))
      .body.data;
    await http(
      'put',
      base + '/ops/digest-preference',
      { ...pref, subscribed: false },
      reader,
    ).expect(200);
    expect(await digest.tick(new Date('2099-11-27T23:59:00Z'))).toMatchObject({ accepted: 0 });
    expect(await digest.tick(new Date('2099-11-28T00:00:00Z'))).toMatchObject({ accepted: 1 });
    expect(await digest.tick(new Date('2099-11-28T01:00:00Z'))).toMatchObject({ accepted: 0 });
    const delivered = await db.client.opsDigestDelivery.findMany({
      where: { recipientAdminId: admin },
    });
    expect(delivered).toHaveLength(1);
    expect(delivered[0]).toMatchObject({ status: 'MOCK_ACCEPTED', provider: 'MOCK' });
    expect(JSON.stringify(delivered[0].summary)).not.toContain('Operations fixture');
    await http('get', base + '/ops/digests').expect(200);
    await http('get', base + '/ops/summary').expect(200);
    await db.client.role.update({ where: { id: role }, data: { permissions: [] } });
    expect(await digest.tick(new Date('2099-11-29T00:00:00Z'))).toMatchObject({ accepted: 0 });
    await db.client.role.update({ where: { id: role }, data: { permissions } });
  });

  test('a stored SUPER_ADMIN with an empty permissions array can use new operations', async () => {
    const superRole = await db.client.role.findUniqueOrThrow({ where: { code: 'SUPER_ADMIN' } });
    await db.client.role.update({ where: { id: superRole.id }, data: { permissions: [] } });
    await db.client.adminRole.create({ data: { adminId: denied, roleId: superRole.id } });
    try {
      const task = (
        await http(
          'post',
          base + '/ops/tasks',
          {
            source: 'SYSTEM',
            refType: 'MANUAL',
            refId: ulid(),
            title: 'Operations super fixture',
            priority: 1,
            slaDueAt: '2099-12-01T00:00:00Z',
            assigneeAdminId: denied,
          },
          denied,
        ).expect(200)
      ).body.data;
      tasks.push(task.id);
      const names = (await http('get', base + '/ops/assignees', undefined, denied).expect(200)).body
        .data;
      expect(names.some((a: { id: string }) => a.id === denied)).toBe(true);
      await http(
        'post',
        base + `/ops/tasks/${task.id}/transition`,
        { action: 'DONE', reason: 'super admin compatibility', version: 1 },
        denied,
      ).expect(200);
    } finally {
      await db.client.adminRole.delete({
        where: { adminId_roleId: { adminId: denied, roleId: superRole.id } },
      });
      await db.client.role.update({
        where: { id: superRole.id },
        data: { permissions: superRole.permissions as Prisma.InputJsonValue },
      });
    }
  });
  test('a long digest batch stops at quiet hours and uncertain outcomes never auto-retry', async () => {
    const digest = app.get(OpsDigests),
      adapter = app.get(OpsDigestAdapter);
    await db.client.opsDigestPreference.update({
      where: { adminId: reader },
      data: { subscribed: true },
    });
    let clock = Date.parse('2099-12-01T13:59:59Z');
    const original = adapter.send.bind(adapter);
    let calls = 0;
    adapter.send = async (input) => {
      calls++;
      clock += 2000;
      return original(input);
    };
    try {
      expect(await digest.tick(() => new Date(clock))).toEqual({ prepared: 2, accepted: 1 });
      expect(calls).toBe(1);
      const pending = await db.client.opsDigestDelivery.findMany({
        where: { day: '2099-12-01', status: 'PENDING' },
      });
      expect(pending).toHaveLength(1);
      calls = 0;
      adapter.send = async () => {
        calls++;
        throw new Error('Simulated unknown external result');
      };
      expect(await digest.tick(new Date('2099-12-02T00:00:00Z'))).toEqual({
        prepared: 2,
        accepted: 0,
      });
      expect(calls).toBe(2);
      expect(
        await db.client.opsDigestDelivery.count({
          where: { day: '2099-12-02', status: 'UNCERTAIN' },
        }),
      ).toBe(2);
      expect(await digest.tick(new Date('2099-12-02T01:00:00Z'))).toEqual({
        prepared: 0,
        accepted: 0,
      });
      expect(calls).toBe(2);
    } finally {
      adapter.send = original;
    }
  });
  test('live digest records a robot receipt and does not repeat a group post after its owner changes', async () => {
    const env = app.get(Env).values;
    const before = { mode: env.OPS_DIGEST_MODE, url: env.OPS_DIGEST_WECOM_WEBHOOK };
    const webhook =
      'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=00000000-0000-0000-0000-000000000000';
    const original = globalThis.fetch;
    const send = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation((url, init) =>
        url === webhook
          ? Promise.resolve(globalThis.Response.json({ errcode: 0, errmsg: 'ok' }))
          : original(url, init),
      );
    env.OPS_DIGEST_MODE = 'LIVE';
    env.OPS_DIGEST_WECOM_WEBHOOK = webhook;
    try {
      const cfg = (await http('get', base + '/ops/digest-settings').expect(200)).body.data;
      await http('put', base + '/ops/digest-settings', {
        ...cfg,
        enabled: true,
        channels: ['WECOM'],
        recipientAdminIds: [admin, reader],
      }).expect(400);
      const saved = (
        await http('put', base + '/ops/digest-settings', {
          ...cfg,
          enabled: true,
          channels: ['WECOM'],
          recipientAdminIds: [admin],
        }).expect(200)
      ).body.data;
      expect(await app.get(OpsDigests).tick(new Date('2099-12-03T00:00:00Z'))).toEqual({
        prepared: 1,
        accepted: 1,
      });
      const row = await db.client.opsDigestDelivery.findUniqueOrThrow({
        where: { day_recipientAdminId: { day: '2099-12-03', recipientAdminId: admin } },
      });
      expect(row).toMatchObject({ status: 'SENT', provider: 'WECOM', providerMessageId: null });
      await http('put', base + '/ops/digest-settings', {
        ...saved,
        recipientAdminIds: [reader],
      }).expect(200);
      expect(await app.get(OpsDigests).tick(new Date('2099-12-03T01:00:00Z'))).toEqual({
        prepared: 0,
        accepted: 0,
      });
      expect(send.mock.calls.filter(([url]) => url === webhook)).toHaveLength(1);
    } finally {
      env.OPS_DIGEST_MODE = before.mode;
      if (before.url === undefined) delete env.OPS_DIGEST_WECOM_WEBHOOK;
      else env.OPS_DIGEST_WECOM_WEBHOOK = before.url;
      send.mockRestore();
    }
  });
});
