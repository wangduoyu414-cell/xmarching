import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Sessions } from '../src/domain/auth/sessions';
import { Db } from '../src/infra/prisma';
import { FeatureFlag } from '../src/generated/prisma/client';
import { Alumni } from '../src/domain/ecosystem/alumni';
import { currentMemberWhere } from '../src/domain/ecosystem/activity-facts';
import { liveAudience } from '../src/domain/ecosystem/live-access';
import { ResponseContract } from './support/openapi-contract';
describe('graduation, private commemorative poster and alumni opportunities', () => {
  let app: INestApplication,
    db: Db,
    contract: ResponseContract,
    flags: FeatureFlag[] = [],
    digest: () => Promise<void>;
  const admin = ulid(),
    role = ulid(),
    teacher = ulid(),
    student = ulid(),
    minor = ulid(),
    outsider = ulid(),
    team = ulid(),
    foreign = ulid(),
    person = ulid(),
    show = ulid(),
    season = ulid(),
    credit = ulid(),
    opportunity = ulid(),
    hidden = ulid(),
    m1 = ulid(),
    m2 = ulid(),
    ua = 'alumni-' + admin;
  const users = [teacher, student, minor, outsider],
    keys = ['season', 'schools', 'graph', 'matching'],
    cookies: Record<string, string[]> = {},
    exportIds: string[] = [];
  function http(
    who: string,
    method: 'get' | 'post' | 'patch',
    path: string,
    body?: object,
    key = randomUUID(),
  ) {
    const back = who === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path,
      r = request(app.getHttpServer())
        [method](url)
        .set('Cookie', cookies[who] ?? [])
        .set({
          Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
          'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
          'Idempotency-Key': key,
          'User-Agent': ua,
        });
    if (body) r.send(body);
    return r.expect((res) => {
      if (res.status < 300 && !path.endsWith('/file'))
        contract.assert(method, url.split('?')[0], res);
    });
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    contract = new ResponseContract(document(app));
    const service = app.get(Alumni);
    digest = service.digest.bind(service);
    jest.spyOn(service, 'digest').mockResolvedValue(undefined);
    flags = await db.client.featureFlag.findMany({ where: { key: { in: keys } } });
    for (const key of keys)
      await db.client.featureFlag.upsert({
        where: { key },
        create: { key, enabled: true },
        update: { enabled: true },
      });
    await db.client.admin.create({
      data: {
        id: admin,
        username: ua,
        displayName: 'Alumni fixture',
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
        name: 'Alumni fixture',
        builtIn: false,
        permissions: [
          'ecosystem_schools:read',
          'ecosystem_schools:write',
          'ecosystem_graph:read',
          'ecosystem_graph:write',
        ],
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
          nickname:
            id === student ? '毕业示例' : id === minor ? 'Minor fixture private' : 'Alumni fixture',
          status: 'ACTIVE',
          isMinor: id === minor,
          birthDate: new Date(id === minor ? '2012-01-01' : '1990-01-01'),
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
    for (const id of [team, foreign])
      await db.client.team.create({
        data: {
          id,
          slug: 'alumni-' + id.toLowerCase(),
          name: { 'zh-CN': '毕业示例乐团', en: 'Alumni team' },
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
        scopeType: 'TEAM',
        scopeId: team,
        role: 'TEAM_COACH',
        status: 'ACTIVE',
        assignedBy: admin,
      },
    });
    await db.client.person.create({
      data: {
        id: person,
        slug: 'alumni-' + person.toLowerCase(),
        displayName: '毕业示例',
        userId: student,
        isMinor: false,
        visibility: 'PUBLIC',
        status: 'PUBLISHED',
      },
    });
    await db.client.teamMember.createMany({
      data: [
        {
          id: m1,
          teamId: team,
          userId: student,
          personId: person,
          role: 'SECTION_LEADER',
          status: 'CONFIRMED',
          joinMethod: 'ADMIN',
          fromYear: 2025,
        },
        {
          id: m2,
          teamId: team,
          userId: minor,
          role: 'MEMBER',
          status: 'CONFIRMED',
          joinMethod: 'ADMIN',
          fromYear: 2025,
        },
      ],
    });
    const years = (await db.client.season.findMany({ select: { year: true } })).map((s) => s.year);
    await db.client.season.create({
      data: {
        id: season,
        year: Array.from({ length: 150 }, (_, i) => 2050 + i).find((y) => !years.includes(y))!,
        name: { 'zh-CN': 'Alumni fixture' },
        notice: {},
        scheduleNote: {},
        isCurrent: false,
        status: 'PUBLISHED',
      },
    });
    await db.client.show.create({
      data: {
        id: show,
        source: 'MANUAL',
        teamId: team,
        seasonId: season,
        title: { 'zh-CN': '毕业前最后一场' },
        status: 'PUBLISHED',
      },
    });
    await db.client.credit.create({
      data: {
        id: credit,
        showId: show,
        subjectType: 'PERSON',
        subjectId: person,
        role: 'PERFORMER',
        status: 'CONFIRMED',
        initiatedBy: 'ADMIN',
        initiatorUserId: teacher,
        confirmedAt: new Date(),
      },
    });
    for (const id of [opportunity, hidden])
      await db.client.opportunity.create({
        data: {
          id,
          posterType: 'TEAM',
          posterId: id === opportunity ? team : foreign,
          type: 'COACH_JOB',
          title: id === opportunity ? '校友教练招募' : 'Other team private fixture',
          description: 'Fixture',
          requirements: 'Adult',
          regionCode: 'CN-BJ',
          startsAt: new Date(Date.now() + 86400000),
          endsAt: new Date(Date.now() + 172800000),
          deadline: new Date(Date.now() + 3600000),
          status: 'OPEN',
        },
      });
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
    await app.init();
  });
  afterAll(async () => {
    try {
      await db.client.verifyCode.deleteMany({
        where: { OR: [{ issuedTo: { in: users } }, { targetId: { in: exportIds } }] },
      });
      await db.client.resumeExport.deleteMany({ where: { userId: { in: users } } });
      await db.client.resumePrivacy.deleteMany({ where: { userId: { in: users } } });
      await db.client.alumniPreference.deleteMany({ where: { userId: { in: users } } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.opportunity.deleteMany({ where: { id: { in: [opportunity, hidden] } } });
      await db.client.teamActivityChange.deleteMany({ where: { teamId: team } });
      await db.client.credit.deleteMany({ where: { id: credit } });
      await db.client.show.deleteMany({ where: { id: show } });
      await db.client.season.deleteMany({ where: { id: season } });
      await db.client.teamMember.deleteMany({ where: { teamId: team } });
      await db.client.person.deleteMany({ where: { id: person } });
      await db.client.scopeRole.deleteMany({ where: { userId: teacher } });
      await db.client.team.deleteMany({ where: { id: { in: [team, foreign] } } });
      await db.client.userPersona.deleteMany({ where: { userId: { in: users } } });
      await db.client.consent.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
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
  test('atomic scoped graduation, one notice, privacy, weekly opt-in and reversible source validity', async () => {
    const route = `teams/${team}/graduations`,
      base = {
        members: [{ id: m1, version: 1 }],
        lastShowId: show,
        reason: 'Confirmed final performance and graduation',
      };
    await http(outsider, 'post', route, base).expect(403);
    await http(teacher, 'post', route, {
      ...base,
      members: [
        { id: m1, version: 1 },
        { id: m2, version: 1 },
      ],
    }).expect(400);
    expect(
      (await db.client.teamMember.findUniqueOrThrow({ where: { id: m1 } })).graduatedAt,
    ).toBeNull();
    await http(teacher, 'post', route, {
      members: [
        { id: m1, version: 1 },
        { id: m2, version: 99 },
      ],
      reason: 'Version conflict must roll back',
    }).expect(409);
    expect(
      (await db.client.teamMember.findUniqueOrThrow({ where: { id: m1 } })).graduatedAt,
    ).toBeNull();
    const key = randomUUID(),
      result = (await http(teacher, 'post', route, base, key).expect(200)).body.data;
    expect((await http(teacher, 'post', route, base, key).expect(200)).body.data).toEqual(result);
    expect(
      await db.client.notification.count({
        where: { userId: student, key: 'graduation_recorded' },
      }),
    ).toBe(1);
    expect(
      await db.client.teamMember.count({ where: { ...currentMemberWhere(student), teamId: team } }),
    ).toBe(0);
    expect(
      await db.client.$transaction((tx) =>
        liveAudience(tx, { scopeType: 'TEAM', scopeId: team }, student),
      ),
    ).toBe(false);
    expect(
      (await http(student, 'get', 'me/alumni?lang=en').expect(200)).body.data.items[0],
    ).toMatchObject({ role: 'ALUMNI', teamName: 'Alumni team', lastShowId: show });
    const resume = (await http(student, 'get', 'me/resume').expect(200)).body.data;
    expect(resume.items.find((r: { key: string }) => r.key === 'ALUMNI:' + m1).visibility).toBe(
      'PRIVATE',
    );
    const posterKey = randomUUID(),
      poster = (await http(student, 'post', `me/alumni/${m1}/poster`, {}, posterKey).expect(200))
        .body.data;
    exportIds.push(poster.id);
    expect(poster.visibility).toBe('PRIVATE');
    await http(outsider, 'post', `me/alumni/${m1}/poster`, {}).expect(404);
    const png = await http(student, 'get', poster.downloadPath.replace('/api/v1/', '')).expect(200);
    expect(png.headers['content-type']).toContain('image/png');
    expect(png.body.length).toBeGreaterThan(1000);
    writeFileSync('.local/full-plan/alumni-poster.png', png.body);
    expect((await http(student, 'get', 'me/alumni/preferences').expect(200)).body.data).toEqual({
      opportunityDigest: false,
      version: 0,
    });
    const pref = (
      await http(student, 'patch', 'me/alumni/preferences', {
        opportunityDigest: true,
        version: 0,
      }).expect(200)
    ).body.data;
    await digest();
    await digest();
    expect(
      await db.client.notification.count({ where: { userId: student, key: 'opportunity_digest' } }),
    ).toBe(1);
    expect(
      (await http(student, 'get', 'me/alumni/opportunities').expect(200)).body.data.items.map(
        (o: { id: string }) => o.id,
      ),
    ).toEqual([opportunity]);
    await http(admin, 'post', route, {
      members: [{ id: m2, version: 1 }],
      reason: 'Minor graduation without unconfirmed show',
    }).expect(200);
    expect(
      (await http(minor, 'get', 'me/alumni/opportunities').expect(200)).body.data.items,
    ).toHaveLength(0);
    await http(student, 'patch', 'me/alumni/preferences', {
      opportunityDigest: false,
      version: pref.version,
    }).expect(200);
    await http(teacher, 'post', `team-members/${m1}/graduation/revoke`, {
      version: result[0].version,
      reason: 'Correct mistaken graduation',
    }).expect(200);
    expect(await db.client.teamMember.findUniqueOrThrow({ where: { id: m1 } })).toMatchObject({
      role: 'SECTION_LEADER',
      graduatedAt: null,
      toYear: null,
      rejoinRequiresApproval: false,
    });
    await http(student, 'get', poster.downloadPath.replace('/api/v1/', '')).expect(409);
    await http(student, 'post', `me/alumni/${m1}/poster`, {}, posterKey).expect(404);
    await db.client.scopeRole.updateMany({
      where: { userId: teacher },
      data: { status: 'REVOKED' },
    });
    await http(teacher, 'get', route).expect(403);
  });
});
