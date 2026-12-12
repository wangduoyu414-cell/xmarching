import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Consents, REGISTRATION_CONSENTS } from '../src/domain/auth/consents';
import { Sessions } from '../src/domain/auth/sessions';
import { Db } from '../src/infra/prisma';
import { contractRequest } from './support/openapi-contract';

describe('event schedule changes and registration acknowledgements', () => {
  let app: INestApplication, db: Db, api: ReturnType<typeof contractRequest>;
  const run = ulid().slice(-12).toLowerCase();
  const ua = 'schedule-' + run;
  const back = {
    Origin: 'http://localhost:3002',
    'X-Requested-With': 'xmarching-admin',
    'User-Agent': ua,
  };
  const front = {
    Origin: 'http://localhost:3001',
    'X-Requested-With': 'xmarching-web',
    'User-Agent': ua,
  };
  const seasonId = ulid(),
    teams = [ulid(), ulid()],
    users = [ulid(), ulid()];
  const admins = [ulid(), ulid(), ulid()],
    roles = admins.map(() => ulid());
  const events: string[] = [],
    adminCookies: string[][] = [],
    userCookies: string[][] = [];
  const at = (minutes: number) => new Date(Date.UTC(2095, 2, 4, 1, minutes)).toISOString();

  async function session(type: 'user' | 'admin', id: string) {
    const cookies: string[] = [];
    await app.get(Sessions).issue(
      type,
      id,
      {
        cookie(name: string, value: string) {
          cookies.push(name + '=' + value);
          return this;
        },
      } as Response,
      '127.0.0.1',
      ua,
    );
    return cookies;
  }

  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    await app.init();
    api = contractRequest(app);
    const years = (await db.client.season.findMany({ select: { year: true } })).map((s) => s.year);
    await db.client.season.create({
      data: {
        id: seasonId,
        year: Array.from({ length: 200 }, (_, i) => 2000 + i).find((y) => !years.includes(y))!,
        name: { 'zh-CN': '赛程测试' },
        isCurrent: false,
        notice: {},
        scheduleNote: {},
        status: 'PUBLISHED',
      },
    });
    for (const [i, id] of admins.entries()) {
      const code = ua + i;
      await db.client.admin.create({
        data: {
          id,
          username: code,
          displayName: 'Schedule operator',
          passwordHash: 'unused',
          status: 'ACTIVE',
          mustChangePassword: false,
          totpEnabled: false,
        },
      });
      await db.client.role.create({
        data: {
          id: roles[i],
          code,
          name: code,
          builtIn: false,
          permissions: [
            'event:read',
            'event:write',
            ...(i !== 1 ? ['registration:read'] : []),
            ...(i !== 2 ? ['event:publish'] : []),
          ],
        },
      });
      await db.client.adminRole.create({ data: { adminId: id, roleId: roles[i] } });
      adminCookies.push(await session('admin', id));
    }
    const docs = await app.get(Consents).current(REGISTRATION_CONSENTS, 'zh-CN');
    for (const [i, id] of users.entries()) {
      await db.client.team.create({
        data: {
          id: teams[i],
          slug: ua + i,
          country: 'CN',
          city: {},
          type: 'SCHOOL',
          socials: {},
          status: 'PUBLISHED',
          name: { 'zh-CN': '队伍' + i },
        },
      });
      await db.client.user.create({
        data: {
          id,
          nickname: '报名人' + i,
          status: 'ACTIVE',
          isMinor: false,
          locale: 'zh-CN',
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      await db.client.consent.createMany({
        data: docs.map((doc) => ({
          id: ulid(),
          userId: id,
          docKey: doc.key,
          version: doc.version,
          acceptedAt: new Date(),
          locale: 'zh-CN',
          ip: '127.0.0.1',
          ua,
        })),
      });
      userCookies.push(await session('user', id));
    }
  });

  async function fixture() {
    const eventId = ulid();
    events.push(eventId);
    await db.client.event.create({
      data: {
        id: eventId,
        seasonId,
        slug: ua + events.length,
        name: { 'zh-CN': '日程测试' },
        summary: {},
        description: {},
        startAt: new Date(at(0)),
        endAt: new Date(at(240)),
        timezone: 'Asia/Shanghai',
        country: 'CN',
        city: {},
        venue: {},
        divisions: [],
        priceOverrides: {},
        notes: {},
        seo: {},
        allowInvitationLetter: false,
        featured: false,
        status: 'PUBLISHED',
        publishedAt: new Date(),
        registrationMode: 'ONLINE',
      },
    });
    const nos = users.map(() => ulid().slice(-20));
    for (const [i, userId] of users.entries()) {
      await db.client.registration.create({
        data: {
          id: ulid(),
          no: nos[i],
          userId,
          targetType: 'EVENT',
          targetId: eventId,
          teamId: teams[i],
          teamName: '队伍' + i,
          teamNameKey: 'team' + i,
          country: 'CN',
          city: '北京',
          // Deliberately name the other account as the leader. This grants no access.
          leaderName: '报名人' + (1 - i),
          leaderPhoneCountryCode: '+86',
          leaderPhone: '13000000000',
          leaderEmail: 'leader@example.test',
          memberCount: 12,
          needInvitationLetter: false,
          attachments: [],
          quote: { finalBase: 1000 },
          status: i === 0 ? 'CONFIRMED' : 'AWAITING_PAYMENT',
          paidAmount: i === 0 ? 1000 : null,
          paidCurrency: i === 0 ? 'CNY' : null,
          submittedAt: new Date(Date.now() - 60000),
          locale: 'zh-CN',
          activeKey: 'EVENT:' + eventId + ':' + userId,
        },
      });
    }
    const root = '/api/admin/v1/events/' + eventId;
    const slots = root + '/schedule-items',
      changes = root + '/schedule-changes';
    const modify = (
      method: 'post' | 'patch' | 'delete',
      path: string,
      body: object = {},
      admin = 0,
    ) => api[method](path).set(back).set('Cookie', adminCookies[admin]).send(body);
    return {
      eventId,
      nos,
      create: (teamId: string | null, title = '检录') =>
        modify('post', slots, { teamId, title: { 'zh-CN': title }, startAt: at(10) }).expect(201),
      patch: (id: string, body: object) => modify('patch', slots + '/' + id, body).expect(200),
      remove: (id: string) => modify('delete', slots + '/' + id).expect(204),
      list: (admin = 0) => api.get(changes).set(back).set('Cookie', adminCookies[admin]),
      send: (id: string, admin = 0) => modify('post', changes + '/' + id + '/notify', {}, admin),
    };
  }
  const path = (no: string) => '/api/v1/registrations/' + no + '/schedule-changes';
  const list = (no: string, account = 0) =>
    api.get(path(no)).set(front).set('Cookie', userCookies[account]);
  const mine = async (no: string, account = 0) => (await list(no, account).expect(200)).body.data;
  const ack = (no: string, id: string, account = 0) => {
    const action = api.post(path(no) + '/' + id + '/acknowledge').set(front);
    if (account >= 0) action.set('Cookie', userCookies[account]);
    return action.send({});
  };

  test('only the affected registration account can see or acknowledge a session, independently of follows and inbox reads', async () => {
    const event = await fixture(),
      other = await fixture();
    const [a, b] = event.nos;
    const slot = (await event.create(teams[0])).body.data;
    const [first] = await mine(a);
    expect(first).toMatchObject({
      itemId: slot.id,
      before: null,
      after: { title: '检录' },
      acknowledgedAt: null,
      canAcknowledge: true,
    });
    expect(await mine(b, 1)).toEqual([]);
    await list(a, 1).expect(404);
    await ack(a, first.id, -1).expect(401);
    await ack(a, first.id, 1).expect(404);
    await ack(b, first.id, 1).expect(404);
    await ack(other.nos[0], first.id).expect(404);
    await other.send(first.id).expect(404);
    await event.list(1).expect(403);
    await event.send(first.id, 2).expect(403);
    const [review] = (await event.list().expect(200)).body.data.items;
    expect(review.recipients).toEqual([
      { no: a, teamName: '队伍0', acknowledgedAt: null, notifiedAt: null, canAcknowledge: true },
    ]);
    expect(JSON.stringify(review)).not.toContain('leader@example.test');
    expect((await event.send(first.id).expect(200)).body.data.sent).toBe(1);
    expect((await event.send(first.id).expect(200)).body.data.sent).toBe(0);
    const messages = await db.client.notification.findMany({
      where: {
        userId: { in: users },
        key: 'EVENT_SCHEDULE_CHANGED',
        link: '/me/registrations/' + a + '#schedule-changes',
      },
    });
    expect(messages.map((m) => m.userId)).toEqual([users[0]]);
    await api
      .post('/api/v1/me/notifications/read')
      .set(front)
      .set('Cookie', userCookies[0])
      .send({ all: true })
      .expect(204);
    expect((await mine(a))[0]).toMatchObject({ acknowledgedAt: null, canAcknowledge: true });
    await ack(a, first.id).expect(204);
    expect(
      (await event.list().expect(200)).body.data.items[0].recipients[0].acknowledgedAt,
    ).toEqual(expect.any(String));
  });

  test('consecutive retimings supersede stale requests without acknowledging another session or altering payment', async () => {
    const event = await fixture(),
      [a, b] = event.nos;
    const slot = (await event.create(teams[0])).body.data;
    const [first] = await mine(a);
    await ack(a, first.id).expect(204);
    const time = (await mine(a))[0].acknowledgedAt;
    expect(time).toEqual(expect.any(String));
    await event.patch(slot.id, { startAt: at(30) });
    await event.patch(slot.id, { startAt: at(45) });
    const [latest, stale, original] = await mine(a);
    expect(latest).toMatchObject({
      before: { startAt: at(30) },
      after: { startAt: at(45) },
      acknowledgedAt: null,
      supersededAt: null,
    });
    expect(stale).toMatchObject({
      canAcknowledge: false,
      before: { startAt: at(10) },
      after: { startAt: at(30) },
      supersededAt: expect.any(String),
    });
    expect(original.acknowledgedAt).toBe(time);
    await ack(a, stale.id).expect(422);
    expect((await event.send(stale.id).expect(200)).body.data.sent).toBe(0);
    await event.create(null, '集合');
    const [shared] = await mine(b, 1);
    await Promise.all([ack(a, latest.id).expect(204), ack(a, latest.id).expect(204)]);
    const [pending, confirmed] = await mine(a);
    expect(pending).toMatchObject({ id: shared.id, acknowledgedAt: null });
    expect(confirmed).toMatchObject({ acknowledgedAt: expect.any(String), canAcknowledge: false });
    await ack(a, latest.id).expect(204);
    expect((await mine(a))[1].acknowledgedAt).toBe(confirmed.acknowledgedAt);
    await ack(b, shared.id, 1).expect(204);
    expect((await mine(a))[0].acknowledgedAt).toBeNull();
    expect(await db.client.registration.findUnique({ where: { no: a } })).toMatchObject({
      status: 'CONFIRMED',
      paidAmount: 1000,
      paidCurrency: 'CNY',
    });
    expect(await db.client.registration.findUnique({ where: { no: b } })).toMatchObject({
      status: 'AWAITING_PAYMENT',
      paidAmount: null,
    });
  });

  test('changing the assigned team hides the replacement from the old team and keeps its removal actionable', async () => {
    const event = await fixture(),
      [a, b] = event.nos;
    const slot = (await event.create(teams[0], '甲队集合')).body.data;
    await event.patch(slot.id, { teamId: teams[1], title: { 'zh-CN': '乙队集合' } });
    const [removed] = await mine(a),
      [added] = await mine(b, 1);
    expect(removed).toMatchObject({ before: { title: '甲队集合' }, after: null });
    expect(added).toMatchObject({ id: removed.id, before: null, after: { title: '乙队集合' } });
    await event.patch(slot.id, { startAt: at(60) });
    expect((await mine(a))[0].supersededAt).toBeNull();
    await ack(b, added.id, 1).expect(422);
    await ack(a, removed.id).expect(204);
    await event.remove(slot.id);
    const [last] = await mine(b, 1);
    expect(last).toMatchObject({ before: { title: '乙队集合', startAt: at(60) }, after: null });
    await db.client.registration.update({
      where: { no: b },
      data: { status: 'CANCELLED', activeKey: null },
    });
    await ack(b, last.id, 1).expect(422);
    expect(await mine(b, 1)).toEqual([]);
    expect((await event.list().expect(200)).body.data.items[0].recipients).toEqual([]);
  });

  test('archived events keep receipt history without reminders or further acknowledgements', async () => {
    const event = await fixture();
    const [a, b] = event.nos;
    await event.create(null);
    const [pending] = await mine(a);
    await ack(b, pending.id, 1).expect(204);
    await db.client.event.update({ where: { id: event.eventId }, data: { status: 'ARCHIVED' } });
    expect((await mine(a))[0]).toMatchObject({
      id: pending.id,
      canAcknowledge: false,
      acknowledgedAt: null,
    });
    expect((await mine(b, 1))[0]).toMatchObject({
      canAcknowledge: false,
      acknowledgedAt: expect.any(String),
    });
    const [review] = (await event.list().expect(200)).body.data.items;
    expect(review.recipients).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ no: a, canAcknowledge: false, notifiedAt: null }),
        expect.objectContaining({
          no: b,
          canAcknowledge: false,
          acknowledgedAt: expect.any(String),
        }),
      ]),
    );
    await ack(a, pending.id).expect(422);
    await event.send(pending.id).expect(422);
    expect((await mine(a))[0].acknowledgedAt).toBeNull();
  });

  afterAll(async () => {
    try {
      if (!db) return;
      const eventId = { in: events },
        userId = { in: users },
        adminId = { in: admins };
      await db.client.eventScheduleReceipt.deleteMany({ where: { change: { eventId } } });
      await db.client.eventScheduleChange.deleteMany({ where: { eventId } });
      await db.client.eventScheduleItem.deleteMany({ where: { eventId } });
      await db.client.registration.deleteMany({ where: { targetId: eventId } });
      await db.client.event.deleteMany({ where: { id: eventId } });
      await db.client.season.deleteMany({ where: { id: seasonId } });
      await db.client.team.deleteMany({ where: { id: { in: teams } } });
      await db.client.notification.deleteMany({ where: { userId } });
      await db.client.consent.deleteMany({ where: { userId } });
      await db.client.userSession.deleteMany({ where: { userId } });
      await db.client.user.deleteMany({ where: { id: userId } });
      await db.client.auditLog.deleteMany({ where: { adminId } });
      await db.client.adminSession.deleteMany({ where: { adminId } });
      await db.client.adminRole.deleteMany({ where: { adminId } });
      await db.client.role.deleteMany({ where: { id: { in: roles } } });
      await db.client.admin.deleteMany({ where: { id: adminId } });
    } finally {
      await app?.close();
    }
  });
});
