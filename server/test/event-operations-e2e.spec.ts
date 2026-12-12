import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Sessions } from '../src/domain/auth/sessions';
import { Db } from '../src/infra/prisma';
import { FeatureFlag } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';
describe('event broadcast switch and duty preparation', () => {
  let app: INestApplication,
    db: Db,
    contract: ResponseContract,
    flags: FeatureFlag[] = [];
  const admin = ulid(),
    role = ulid(),
    event = ulid(),
    season = ulid(),
    live = ulid(),
    host = ulid(),
    ua = 'event-ops-' + admin,
    cookies: string[] = [],
    keys = ['season', 'live', 'operations'];
  function http(
    back: boolean,
    method: 'get' | 'post' | 'patch',
    path: string,
    body?: object,
    key = randomUUID(),
  ) {
    const url = (back ? '/api/admin/v1/' : '/api/v1/') + path,
      r = request(app.getHttpServer())
        [method](url)
        .set('Cookie', back ? cookies : [])
        .set({
          Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
          'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
          'Idempotency-Key': key,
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
    contract = new ResponseContract(document(app));
    flags = await db.client.featureFlag.findMany({ where: { key: { in: keys } } });
    for (const key of keys)
      await db.client.featureFlag.upsert({
        where: { key },
        create: { key, enabled: key !== 'live' },
        update: { enabled: key !== 'live' },
      });
    await db.client.admin.create({
      data: {
        id: admin,
        username: ua,
        displayName: 'Event fixture',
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
        name: 'Event fixture',
        builtIn: false,
        permissions: [
          'ecosystem_season:read',
          'ecosystem_season:write',
          'ecosystem_operations:read',
          'ecosystem_operations:write',
        ],
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    const years = (await db.client.season.findMany({ select: { year: true } })).map((s) => s.year);
    await db.client.season.create({
      data: {
        id: season,
        year: Array.from({ length: 150 }, (_, i) => 2050 + i).find((y) => !years.includes(y))!,
        name: { 'zh-CN': 'Event fixture' },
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
        name: { 'zh-CN': '测试演出' },
        summary: {},
        description: {},
        startAt: new Date(Date.now() - 3600000),
        endAt: new Date(Date.now() + 3600000),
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
    await db.client.user.create({
      data: {
        id: host,
        nickname: 'Event fixture host',
        status: 'ACTIVE',
        isMinor: false,
        birthDate: new Date('1990-01-01'),
        locale: 'zh-CN',
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
      },
    });
    await db.client.liveSession.create({
      data: {
        id: live,
        title: 'Event fixture live',
        hostUserId: host,
        assistantIds: [],
        scopeType: 'TEAM',
        scopeId: ulid(),
        startAt: new Date(Date.now() - 3600000),
        endAt: new Date(Date.now() + 3600000),
        status: 'LIVE',
        presentation: { kind: 'NONE' },
        quizzes: [],
        createdBy: admin,
      },
    });
    await app.get(Sessions).issue(
      'admin',
      admin,
      {
        cookie(n: string, v: string) {
          cookies.push(n + '=' + v);
          return this;
        },
      } as Response,
      '127.0.0.1',
      ua,
    );
    await app.init();
  });
  afterAll(async () => {
    try {
      await db.client.opsTask.deleteMany({
        where: { refId: { startsWith: 'event:' + event + ':' } },
      });
      await db.client.eventBroadcast.deleteMany({ where: { eventId: event } });
      await db.client.liveSession.deleteMany({ where: { id: live } });
      await db.client.user.deleteMany({ where: { id: host } });
      await db.client.event.deleteMany({ where: { id: event } });
      await db.client.season.deleteMany({ where: { id: season } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.auditLog.deleteMany({ where: { OR: [{ adminId: admin }, { ua }] } });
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
  test('public eligibility, RTC-to-CDN fallback, private contacts and idempotent assigned duty tasks', async () => {
    const route = `events/${event}/operations`,
      pub = `events/${event}/broadcast?lang=en`;
    const initial = (await http(true, 'get', route).expect(200)).body.data;
    expect(initial).toMatchObject({ version: 0, mode: 'OFF' });
    expect((await http(false, 'get', pub).expect(200)).body.data).toMatchObject({
      mode: 'OFF',
      provider: 'NONE',
    });
    const input = {
      version: 0,
      mode: 'CDN',
      cdnUrl: 'https://cdn.example.test/event.m3u8',
      fallbackUrl: 'https://backup.example.test/event.m3u8',
      notice: { 'zh-CN': '备用直播', en: 'Backup broadcast' },
      escalation: 'Private lead contact: fixture-only',
      reason: 'Prepare broadcast',
    };
    await http(true, 'patch', route, {
      ...input,
      cdnUrl: 'http://cdn.example.test/event.m3u8',
    }).expect(400);
    let saved = (await http(true, 'patch', route, input).expect(200)).body.data;
    await http(true, 'patch', route, input).expect(409);
    const disabled = (await http(false, 'get', pub).expect(200)).body.data;
    expect(disabled.url).toBeUndefined();
    expect(JSON.stringify(disabled)).not.toContain('Private lead');
    await db.client.featureFlag.update({ where: { key: 'live' }, data: { enabled: true } });
    const cdn = await http(false, 'get', pub).expect(200);
    expect(cdn.headers['cache-control']).toBe('no-store');
    expect(cdn.body.data).toMatchObject({
      mode: 'CDN',
      url: input.cdnUrl,
      fallbackUrl: input.fallbackUrl,
      notice: 'Backup broadcast',
      requiresLogin: false,
    });
    await http(true, 'patch', route, {
      ...input,
      version: saved.version,
      mode: 'RTC',
      liveSessionId: live,
    }).expect(400);
    await db.client.liveSession.update({
      where: { id: live },
      data: { scopeType: 'PLATFORM', scopeId: 'PLATFORM' },
    });
    saved = (
      await http(true, 'patch', route, {
        ...input,
        version: saved.version,
        mode: 'RTC',
        liveSessionId: live,
      }).expect(200)
    ).body.data;
    expect((await http(false, 'get', pub).expect(200)).body.data).toMatchObject({
      mode: 'RTC',
      provider: 'MOCK',
      liveSessionId: live,
      requiresLogin: true,
    });
    await db.client.liveSession.update({ where: { id: live }, data: { status: 'ENDED' } });
    expect((await http(false, 'get', pub).expect(200)).body.data.mode).toBe('OFF');
    saved = (
      await http(true, 'patch', route, {
        ...input,
        version: saved.version,
        mode: 'CDN',
        liveSessionId: live,
      }).expect(200)
    ).body.data;
    expect((await http(false, 'get', pub).expect(200)).body.data.mode).toBe('CDN');
    const first = (await http(true, 'post', route + '/prepare').expect(200)).body.data,
      again = (await http(true, 'post', route + '/prepare').expect(200)).body.data;
    expect(first.taskIds).toHaveLength(5);
    expect(again.taskIds).toEqual(first.taskIds);
    const tasks = (await http(true, 'get', `ops/tasks?eventId=${event}`).expect(200)).body.data;
    expect(tasks.total).toBe(5);
    const task = tasks.items[0],
      assigned = (
        await http(true, 'post', `ops/tasks/${task.id}/transition`, {
          action: 'ASSIGN',
          assigneeAdminId: admin,
          version: task.version,
          reason: 'Duty owner assigned',
        }).expect(200)
      ).body.data;
    expect(assigned.assigneeAdminId).toBe(admin);
    await http(true, 'post', `ops/tasks/${task.id}/transition`, {
      action: 'DONE',
      version: assigned.version,
      reason: 'Duty drill complete',
    }).expect(200);
    const beforeImpact = (await http(true, 'get', route + '/impact').expect(200)).body.data;
    expect(beforeImpact.duties).toHaveLength(5);
    expect(beforeImpact.duties.find((d: { taskId: string }) => d.taskId === task.id)).toMatchObject(
      { status: 'DONE', assigneeAdminId: admin, assigneeActive: true, deadlineChanged: false },
    );
    const savedTasks = await db.client.opsTask.findMany({
      where: { id: { in: first.taskIds } },
      orderBy: { id: 'asc' },
    });
    const sourceEvent = await db.client.event.findUniqueOrThrow({ where: { id: event } });
    for (const shift of [3600000, 7200000]) {
      await db.client.event.update({
        where: { id: event },
        data: {
          startAt: new Date(+sourceEvent.startAt + shift),
          endAt: new Date(+sourceEvent.endAt + shift),
          version: { increment: 1 },
        },
      });
      const impact = (await http(true, 'get', route + '/impact').expect(200)).body.data;
      expect(impact.eventVersion).toBeGreaterThan(beforeImpact.eventVersion);
      expect(
        impact.duties.filter((d: { deadlineChanged: boolean }) => d.deadlineChanged),
      ).toHaveLength(5);
      expect(impact.duties.find((d: { taskId: string }) => d.taskId === task.id)).toMatchObject({
        status: 'DONE',
        assigneeAdminId: admin,
      });
    }
    expect(
      await db.client.opsTask.findMany({
        where: { id: { in: first.taskIds } },
        orderBy: { id: 'asc' },
      }),
    ).toEqual(savedTasks);
    await db.client.event.update({
      where: { id: event },
      data: { startAt: new Date(Date.now() - 3600000), endAt: new Date(Date.now() - 1) },
    });
    expect((await http(false, 'get', pub).expect(200)).body.data).toMatchObject({
      phase: 'ENDED',
      mode: 'OFF',
    });
    await db.client.event.update({ where: { id: event }, data: { status: 'DRAFT' } });
    await http(false, 'get', pub).expect(404);
    await db.client.featureFlag.update({ where: { key: 'season' }, data: { enabled: false } });
    await http(false, 'get', pub).expect(403);
  });
});
