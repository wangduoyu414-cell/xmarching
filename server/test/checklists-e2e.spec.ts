import 'reflect-metadata';
import type { Prisma } from '../src/generated/prisma/client';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';
import { Checklists, checklistDate } from '../src/domain/ecosystem/checklists';
import { FeatureFlag } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';

describe('season checklist registration, assignment, request and reminder', () => {
  let app: INestApplication, db: Db, contract: ResponseContract, flags: FeatureFlag[];
  const run = ulid(),
    admin = ulid(),
    role = ulid(),
    teacher = ulid(),
    member = ulid(),
    stranger = ulid(),
    team = ulid(),
    event = ulid(),
    seasonId = ulid(),
    registration = ulid(),
    category = 'CHK_' + run.slice(-10),
    categoryId = ulid(),
    rfq = ulid();
  const users = [teacher, member, stranger],
    cookies: Record<string, string[]> = {},
    templateIds: string[] = [];
  const keys = ['matching', 'graph', 'season'],
    startAt = new Date(Date.now() + 60 * 86400000),
    ua = 'checklists-' + run;
  function http(who: string | null, method: 'get' | 'post' | 'patch', path: string, body?: object) {
    const back = who === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path;
    const r = request(app.getHttpServer())
      [method](url)
      .set('Cookie', who ? cookies[who] : [])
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
    flags = await db.client.featureFlag.findMany({ where: { key: { in: keys } } });
    for (const key of keys)
      await db.client.featureFlag.upsert({
        where: { key },
        create: { key, enabled: key !== 'graph' },
        update: { enabled: key !== 'graph' },
      });
    await db.client.admin.create({
      data: {
        id: admin,
        username: ua,
        displayName: 'Checklist test',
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
        name: 'Checklist test',
        permissions: [
          'ecosystem_matching:read',
          'ecosystem_matching:write',
          'registration:process',
          'registration:read',
          'event:read',
          'event:write',
        ],
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    const pages = await db.client.page.findMany({
      where: { key: { in: ['USER_AGREEMENT', 'PRIVACY_POLICY'] } },
    });
    for (const id of users) {
      await db.client.user.create({
        data: {
          id,
          nickname: 'Checklist participant',
          status: 'ACTIVE',
          isMinor: id === member,
          birthDate: new Date(id === member ? '2012-01-01' : '1990-01-01'),
          locale: 'zh-CN',
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      await db.client.userPersona.create({
        data: {
          id: ulid(),
          userId: id,
          persona: 'ENTHUSIAST',
          primary: true,
          status: 'SELF_DECLARED',
        },
      });
      await db.client.consent.createMany({
        data: pages.map((p) => ({
          id: ulid(),
          userId: id,
          docKey: p.key as 'USER_AGREEMENT' | 'PRIVACY_POLICY',
          version: p.currentVersion,
          locale: 'zh-CN',
          acceptedAt: new Date(),
          ip: '127.0.0.1',
          ua,
        })),
      });
    }
    await db.client.team.create({
      data: {
        id: team,
        slug: ua.toLowerCase(),
        name: { 'zh-CN': 'Checklist team' },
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
        userId: teacher,
        role: 'TEAM_ADMIN',
        scopeType: 'TEAM',
        scopeId: team,
        status: 'ACTIVE',
        assignedBy: admin,
      },
    });
    await db.client.teamMember.create({
      data: {
        id: ulid(),
        teamId: team,
        userId: member,
        role: 'MEMBER',
        status: 'CONFIRMED',
        joinMethod: 'INVITE',
      },
    });
    const used = (await db.client.season.findMany({ select: { year: true } })).map((s) => s.year);
    await db.client.season.create({
      data: {
        id: seasonId,
        year: Array.from({ length: 150 }, (_, i) => 2050 + i).find((y) => !used.includes(y))!,
        name: { 'zh-CN': 'Checklist season' },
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
        seasonId,
        name: { 'zh-CN': 'Checklist event' },
        summary: {},
        description: {},
        startAt,
        endAt: new Date(+startAt + 86400000),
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
        seo: {},
      },
    });
    await db.client.registration.create({
      data: {
        id: registration,
        no: 'C' + run.slice(-12),
        targetType: 'EVENT',
        targetId: event,
        userId: teacher,
        teamId: team,
        teamName: 'Checklist team',
        teamNameKey: 'checklist team',
        country: 'CN',
        city: '北京',
        leaderName: 'Teacher',
        leaderPhoneCountryCode: '+86',
        leaderPhone: '13800000000',
        leaderEmail: 'checklist@example.test',
        memberCount: 30,
        programTitle: 'Program',
        needInvitationLetter: false,
        attachments: [],
        quote: {
          feeUnit: 'PER_TEAM',
          unitPriceBase: 0,
          quantity: 1,
          subtotalBase: 0,
          discountRate: null,
          discountSource: 'NONE',
          finalBase: 0,
          display: { amount: 0, currency: 'CNY' },
          rateSnapshotId: ulid(),
          rateUpdatedAt: new Date().toISOString(),
        },
        status: 'SUBMITTED',
        locale: 'zh-CN',
        submittedAt: new Date(),
      },
    });
    await db.client.orgCategory.create({
      data: { id: categoryId, code: category, name: { 'zh-CN': '旗面' }, defaultLeadDays: 30 },
    });
    await db.client.rfqTemplate.create({
      data: {
        id: rfq,
        categoryCode: category,
        fields: [],
        requiredAttachments: [],
        enabled: true,
      },
    });
    await app.init();
    contract = new ResponseContract(document(app));
    for (const id of [admin, ...users]) {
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
        ua,
      );
    }
  });
  afterAll(async () => {
    try {
      await db.client.seasonChecklist.deleteMany({ where: { teamId: team } });
      await db.client.checklistTemplate.deleteMany({ where: { id: { in: templateIds } } });
      await db.client.matchingRequest.deleteMany({ where: { buyerId: team } });
      await db.client.rfqTemplate.deleteMany({ where: { id: rfq } });
      await db.client.orgCategory.deleteMany({ where: { id: categoryId } });
      await db.client.registration.deleteMany({ where: { id: registration } });
      await db.client.event.deleteMany({ where: { id: event } });
      await db.client.season.deleteMany({ where: { id: seasonId } });
      await db.client.scopeRole.deleteMany({ where: { scopeId: team } });
      await db.client.teamMember.deleteMany({ where: { teamId: team } });
      await db.client.team.deleteMany({ where: { id: team } });
      await db.client.activityEvent.deleteMany({ where: { userId: { in: users } } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.auditLog.deleteMany({ where: { adminId: admin } });
      await db.client.auditLog.deleteMany({ where: { ua } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.adminRole.deleteMany({ where: { adminId: admin } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      for (const flag of flags)
        await db.client.featureFlag.update({
          where: { key: flag.key },
          data: { enabled: flag.enabled },
        });
    } finally {
      await app?.close();
    }
  });
  test('FR-52 my events follows current team scope and returns deadline and checklist progress without registration secrets', async () => {
    const id = ulid(),
      due = new Date(Date.now() + 86400000);
    await db.client.seasonChecklist.create({
      data: {
        id,
        teamId: team,
        eventId: event,
        eventDate: startAt,
        items: {
          create: [
            {
              id: ulid(),
              itemKey: 'done',
              title: '已完成',
              dependsOn: [],
              cardIds: [],
              dueDate: due,
              status: 'DONE',
            },
            {
              id: ulid(),
              itemKey: 'next',
              title: '下一项',
              dependsOn: ['done'],
              cardIds: [],
              dueDate: due,
              status: 'TODO',
            },
          ],
        },
      },
    });
    for (const user of [teacher, member]) {
      const response = await http(user, 'get', 'me/events').expect(200);
      const item = response.body.data.items.find((r: { id: string }) => r.id === event);
      expect(item).toMatchObject({
        team: { id: team },
        registration: { id: registration, status: 'SUBMITTED' },
        checklist: { total: 2, completed: 1, nextItem: { title: '下一项' } },
        nextDeadline: { kind: 'CHECKLIST' },
      });
      expect(JSON.stringify(item)).not.toContain('13800000000');
      expect(JSON.stringify(item)).not.toContain('checklist@example.test');
    }
    expect((await http(stranger, 'get', 'me/events').expect(200)).body.data.total).toBe(0);
    await db.client.teamMember.updateMany({
      where: { teamId: team, userId: member },
      data: { status: 'LEFT' },
    });
    expect((await http(member, 'get', 'me/events').expect(200)).body.data.total).toBe(0);
    await http(null, 'get', 'me/events').expect(401);
    await db.client.featureFlag.update({ where: { key: 'matching' }, data: { enabled: false } });
    expect(
      (await http(teacher, 'get', 'me/events').expect(200)).body.data.items[0].checklist,
    ).toBeNull();
    await db.client.featureFlag.update({ where: { key: 'season' }, data: { enabled: false } });
    await http(teacher, 'get', 'me/events').expect(403);
    await db.client.featureFlag.update({ where: { key: 'matching' }, data: { enabled: true } });
    await db.client.featureFlag.update({ where: { key: 'season' }, data: { enabled: true } });
    await db.client.teamMember.updateMany({
      where: { teamId: team, userId: member },
      data: { status: 'CONFIRMED' },
    });
    await db.client.seasonChecklist.delete({ where: { id } });
  });
  test('approval snapshots deadlines; current members, dependencies, linked requests and one reminder are enforced', async () => {
    const base = { title: 'Program', leadDays: 60, dependsOn: [], cardIds: [], enabled: true };
    const a = (
      await http(admin, 'post', 'checklist-templates', { ...base, itemKey: 'a_' + run }).expect(200)
    ).body.data;
    templateIds.push(a.id);
    const b = (
      await http(admin, 'post', 'checklist-templates', {
        ...base,
        itemKey: 'b_' + run,
        title: 'Flag order',
        categoryCode: category,
        leadDays: 30,
        dependsOn: [a.itemKey],
      }).expect(200)
    ).body.data;
    templateIds.push(b.id);
    await http(admin, 'patch', 'checklist-templates/' + a.id, {
      version: a.version,
      dependsOn: [b.itemKey],
    }).expect(422);
    const retry = 'registrations/' + registration + '/checklist';
    expect((await http(admin, 'get', retry).expect(200)).body.data.status).toBe('NONE');
    await http(admin, 'post', retry, {}).expect(422);
    const policy = 'events/' + event + '/checklist-policy';
    expect((await http(admin, 'get', policy).expect(200)).body.data).toEqual({
      enabled: false,
      version: 0,
      templatesReady: true,
      serviceEnabled: true,
    });
    await http(admin, 'patch', policy, { enabled: true, version: 0, templatesReady: true }).expect(
      400,
    );
    const other = ulid(),
      original = await db.client.registration.findUniqueOrThrow({ where: { id: registration } });
    const sample = JSON.parse(JSON.stringify(original)) as Prisma.RegistrationUncheckedCreateInput;
    try {
      await db.client.registration.create({
        data: { ...sample, id: other, no: 'E' + run.slice(-12) },
      });
      await http(admin, 'post', 'registrations/' + other + '/transition', {
        action: 'APPROVE',
      }).expect(200);
      expect(
        await db.client.registrationChecklistTask.count({ where: { registrationId: other } }),
      ).toBe(0);
      expect(
        await db.client.seasonChecklist.count({ where: { teamId: team, eventId: event } }),
      ).toBe(0);
      await http(admin, 'patch', policy, { enabled: true, version: 0 }).expect(200);
      await http(admin, 'post', 'registrations/' + other + '/checklist', {}).expect(422);
    } finally {
      await db.client.registration.deleteMany({ where: { id: other } });
    }
    await http(admin, 'patch', policy, { enabled: false, version: 0 }).expect(409);
    const activeTemplates = await db.client.checklistTemplate.findMany({
      where: { enabled: true },
      select: { id: true },
    });
    const activeIds = activeTemplates.map((t) => t.id);
    try {
      await db.client.checklistTemplate.updateMany({
        where: { id: { in: activeIds } },
        data: { enabled: false },
      });
      expect((await http(admin, 'get', policy).expect(200)).body.data).toMatchObject({
        enabled: true,
        templatesReady: false,
      });
      await db.client.registration.create({
        data: { ...sample, id: other, no: 'H' + run.slice(-12) },
      });
      await http(admin, 'post', 'registrations/' + other + '/transition', {
        action: 'APPROVE',
      }).expect(200);
      const missing = 'registrations/' + other + '/checklist';
      expect((await http(admin, 'get', missing).expect(200)).body.data).toMatchObject({
        status: 'FAILED',
        retryable: false,
        missingTemplates: true,
      });
      const saved = await db.client.registration.findUniqueOrThrow({ where: { id: other } });
      expect(saved.approvedAt).not.toBeNull();
      await db.client.checklistTemplate.updateMany({
        where: { id: { in: activeIds } },
        data: { enabled: true },
      });
      expect((await http(admin, 'get', missing).expect(200)).body.data.retryable).toBe(true);
      expect((await http(admin, 'post', missing, {}).expect(200)).body.data.status).toBe('DONE');
      expect(await db.client.registration.findUniqueOrThrow({ where: { id: other } })).toEqual(
        saved,
      );
    } finally {
      await db.client.checklistTemplate.updateMany({
        where: { id: { in: activeIds } },
        data: { enabled: true },
      });
      await db.client.seasonChecklist.deleteMany({ where: { teamId: team, eventId: event } });
      await db.client.registration.deleteMany({ where: { id: other } });
    }
    await db.client.checklistTemplate.update({
      where: { id: b.id },
      data: { dependsOn: ['unavailable_' + run] },
    });
    await http(admin, 'post', 'registrations/' + registration + '/transition', {
      action: 'APPROVE',
    }).expect(200);
    expect((await http(admin, 'get', retry).expect(200)).body.data).toEqual({
      status: 'FAILED',
      retryable: true,
    });
    const approved = await db.client.registration.findUniqueOrThrow({
      where: { id: registration },
    });
    expect(approved.approvedAt).not.toBeNull();
    expect(await db.client.seasonChecklist.count({ where: { teamId: team, eventId: event } })).toBe(
      0,
    );
    await db.client.checklistTemplate.update({
      where: { id: b.id },
      data: { dependsOn: [a.itemKey] },
    });
    await db.client.featureFlag.update({ where: { key: 'matching' }, data: { enabled: false } });
    await http(admin, 'post', retry, {}).expect(422);
    await db.client.featureFlag.update({ where: { key: 'matching' }, data: { enabled: true } });
    for (let i = 0; i < 2; i++)
      expect((await http(admin, 'post', retry, {}).expect(200)).body.data.status).toBe('DONE');
    expect(await db.client.registration.findUniqueOrThrow({ where: { id: registration } })).toEqual(
      approved,
    );
    const listed = (await http(teacher, 'get', `teams/${team}/checklists`).expect(200)).body.data
      .items;
    expect(listed).toHaveLength(1);
    let checklist = listed[0];
    const aid = checklist.items.find((i: { itemKey: string }) => i.itemKey === a.itemKey).id,
      bid = checklist.items.find((i: { itemKey: string }) => i.itemKey === b.itemKey).id;
    expect(checklist.items.find((i: { id: string }) => i.id === bid).dueDate).toBe(
      checklistDate(startAt, 30).toISOString().slice(0, 10),
    );
    expect(
      (await http(teacher, 'post', `teams/${team}/checklists`, { eventId: event }).expect(200)).body
        .data.id,
    ).toBe(checklist.id);
    await http(admin, 'patch', 'checklist-templates/' + b.id, {
      version: b.version,
      leadDays: 45,
    }).expect(200);
    await http(null, 'get', `teams/${team}/checklists/${checklist.id}`).expect(401);
    await http(stranger, 'get', `teams/${team}/checklists/${checklist.id}`).expect(403);
    await http(member, 'get', `teams/${team}/checklists/${checklist.id}`).expect(200);
    const assignees = (
      await http(admin, 'get', 'checklist-assignees?checklistId=' + checklist.id).expect(200)
    ).body.data.items;
    expect(assignees.map((r: { id: string }) => r.id)).toEqual([member]);
    let first = checklist.items.find((i: { id: string }) => i.id === aid),
      second = checklist.items.find((i: { id: string }) => i.id === bid);
    await http(teacher, 'patch', 'checklist-items/' + bid, {
      version: second.version,
      status: 'DONE',
    }).expect(409);
    first = (
      await http(teacher, 'patch', 'checklist-items/' + aid, {
        version: first.version,
        assigneeUserId: member,
      }).expect(200)
    ).body.data;
    await http(member, 'patch', 'checklist-items/' + aid, {
      version: first.version,
      dueDate: '2030-01-01',
    }).expect(403);
    first = (
      await http(member, 'patch', 'checklist-items/' + aid, {
        version: first.version,
        status: 'DONE',
      }).expect(200)
    ).body.data;
    await http(member, 'patch', 'checklist-items/' + aid, {
      version: first.version - 1,
      status: 'TODO',
    }).expect(409);
    expect(
      await db.client.activityEvent.count({
        where: { type: 'checklist_item_done', targetId: aid },
      }),
    ).toBe(1);
    const rfqBody = {
      buyerType: 'TEAM',
      buyerId: team,
      categoryCode: category,
      templateVersion: 1,
      fields: [],
      quantity: 1,
      deliveryDate: checklistDate(startAt, 0).toISOString().slice(0, 10),
      currency: 'CNY',
      regionCode: 'CN-BJ',
      attachments: [],
      audience: 'ALL',
      selectedOrgIds: [],
      anonymous: false,
      checklistItemId: bid,
    };
    const req = (await http(teacher, 'post', 'requests', rfqBody).expect(200)).body.data;
    expect(req.checklistItemId).toBe(bid);
    expect(req.eventId).toBe(event);
    await http(teacher, 'post', 'requests', rfqBody).expect(422);
    second = (await http(admin, 'get', 'checklist-items/' + bid).expect(200)).body.data;
    expect(second.requestId).toBe(req.id);
    second = (
      await http(teacher, 'patch', 'checklist-items/' + bid, {
        version: second.version,
        assigneeUserId: member,
        dueDate: checklistDate(new Date(), 0).toISOString().slice(0, 10),
        status: 'DOING',
      }).expect(200)
    ).body.data;
    const before = await db.client.notification.count({
      where: { userId: { in: users }, key: 'checklist_due' },
    });
    await app.get(Checklists).remind();
    await app.get(Checklists).remind();
    expect(
      await db.client.notification.count({
        where: { userId: { in: users }, key: 'checklist_due' },
      }),
    ).toBe(before + 2);
    await db.client.teamMember.updateMany({
      where: { teamId: team, userId: member },
      data: { status: 'REVOKED' },
    });
    await http(member, 'patch', 'checklist-items/' + bid, {
      version: second.version,
      status: 'DONE',
    }).expect(403);
    checklist = (await http(admin, 'get', 'season-checklists/' + checklist.id).expect(200)).body
      .data;
    expect(checklist.items.find((i: { id: string }) => i.id === bid).requestId).toBe(req.id);
    await db.client.featureFlag.update({ where: { key: 'matching' }, data: { enabled: false } });
    await http(teacher, 'get', `teams/${team}/checklists`).expect(403);
    await http(admin, 'get', 'checklist-templates').expect(200);
  });
});
