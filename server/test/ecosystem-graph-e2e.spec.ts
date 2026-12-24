import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';
import { FeatureFlag } from '../src/generated/prisma/client';
import {
  PersonDto,
  ShowDto,
  CreditDto,
  TeamRosterMemberDto,
  ResumeItemDto,
} from '../src/domain/ecosystem/graph.dto';
import { ResponseContract } from './support/openapi-contract';

describe('archive graph: HTTP, permissions, privacy and registration integration', () => {
  let app: INestApplication, db: Db, contract: ResponseContract;
  const ids = Object.fromEntries(
    ['manager', 'artist', 'minor', 'outsider'].map((k) => [k, ulid()]),
  );
  const adminId = ulid(),
    roleId = ulid(),
    seasonId = ulid(),
    teamId = ulid(),
    eventId = ulid(),
    archiveEventId = ulid(),
    linkedWorkId = ulid(),
    registrationId = ulid();
  const run = ulid(),
    region = 'G-' + run.slice(-10),
    cookies: Record<string, string[]> = {};
  const personIds: string[] = [],
    showIds: string[] = [],
    musicIds: string[] = [],
    orgIds: string[] = [],
    categoryIds: string[] = [];
  let flags: FeatureFlag[] = [],
    artist: PersonDto,
    minor: PersonDto,
    show: ShowDto,
    credit: CreditDto;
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
      'graph-e2e',
    );
  }
  function http(
    method: 'get' | 'post' | 'patch' | 'delete' | 'put',
    path: string,
    who = 'admin',
    body?: object,
    key = randomUUID(),
  ) {
    const admin = who === 'admin';
    let req = request(app.getHttpServer())
      [method](path)
      .set('Cookie', cookies[who] ?? [])
      .set({
        Origin: admin ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': admin ? 'xmarching-admin' : 'xmarching-web',
        'Idempotency-Key': key,
        'User-Agent': 'graph-e2e',
      });
    if (body !== undefined) req = req.send(body);
    return req.expect((res) => {
      if (res.status < 300) contract.assert(method, path, res);
    });
  }
  async function publish(kind: string, row: { id: string; version: number }) {
    return (
      await http('post', '/api/admin/v1/' + kind + '/' + row.id + '/publish', 'admin', {
        version: row.version,
      }).expect(200)
    ).body.data;
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    for (const [key, id] of Object.entries(ids))
      await db.client.user.create({
        data: {
          id,
          nickname: 'Graph ' + key,
          status: 'ACTIVE',
          isMinor: key === 'minor',
          birthDate: new Date(key === 'minor' ? '2013-01-01' : '1990-01-01'),
          locale: 'zh-CN',
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
    await db.client.admin.create({
      data: {
        id: adminId,
        username: 'graph_' + adminId,
        displayName: 'Graph test',
        passwordHash: 'not-a-hash',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: roleId,
        code: 'graph_' + roleId,
        name: 'Graph test',
        permissions: [
          'ecosystem_graph:read',
          'ecosystem_graph:write',
          'ecosystem_organizations:read',
          'ecosystem_organizations:write',
          'ecosystem_schools:read',
          'ecosystem_schools:write',
          'registration:process',
          'result:write',
        ],
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId, roleId } });
    await db.client.region.create({ data: { code: region, name: 'Graph test' } });
    const used = (await db.client.season.findMany({ select: { year: true } })).map((s) => s.year);
    await db.client.season.create({
      data: {
        id: seasonId,
        year: Array.from({ length: 150 }, (_, i) => 2050 + i).find((y) => !used.includes(y))!,
        name: { 'zh-CN': 'Graph season' },
        notice: {},
        scheduleNote: {},
        isCurrent: false,
        status: 'PUBLISHED',
      },
    });
    await db.client.team.create({
      data: {
        id: teamId,
        slug: 'graph-' + run.toLowerCase(),
        name: { 'zh-CN': 'Graph team' },
        country: 'CN',
        city: {},
        type: 'OTHER',
        socials: [],
        status: 'PUBLISHED',
        regionCode: region,
      },
    });
    await db.client.scopeRole.create({
      data: {
        id: ulid(),
        userId: ids.manager,
        role: 'TEAM_ADMIN',
        scopeType: 'TEAM',
        scopeId: teamId,
        status: 'ACTIVE',
        assignedBy: adminId,
      },
    });
    flags = await db.client.featureFlag.findMany({
      where: { key: { in: ['graph', 'organizations', 'schools'] } },
    });
    await db.client.featureFlag.updateMany({
      where: { key: { in: ['graph', 'organizations', 'schools'] } },
      data: { enabled: false },
    });
    await issue('admin', adminId, 'admin');
    for (const [key, id] of Object.entries(ids)) await issue('user', id, key);
    await app.init();
    contract = new ResponseContract(document(app));
  });
  afterAll(async () => {
    try {
      if (!db) return;
      const userIds = Object.values(ids);
      await db.client.credit.deleteMany({ where: { showId: { in: showIds } } });
      await db.client.verifyCode.deleteMany({ where: { code: 'G' + run } });
      await db.client.work.deleteMany({ where: { id: linkedWorkId } });
      await db.client.mentorship.deleteMany({
        where: {
          OR: [{ mentorPersonId: { in: personIds } }, { menteePersonId: { in: personIds } }],
        },
      });
      await db.client.showMusic.deleteMany({ where: { showId: { in: showIds } } });
      await db.client.registration.deleteMany({ where: { id: registrationId } });
      await db.client.statusLog.deleteMany({ where: { entityId: registrationId } });
      await db.client.eventResult.deleteMany({
        where: { eventId: { in: [eventId, archiveEventId] } },
      });
      await db.client.event.deleteMany({ where: { id: { in: [eventId, archiveEventId] } } });
      await db.client.show.deleteMany({
        where: { OR: [{ id: { in: showIds } }, { sourceKey: 'registration:' + registrationId }] },
      });
      await db.client.teamMember.deleteMany({ where: { teamId } });
      await db.client.person.deleteMany({
        where: { OR: [{ id: { in: personIds } }, { userId: { in: userIds } }] },
      });
      await db.client.musicPiece.deleteMany({ where: { id: { in: musicIds } } });
      await db.client.orgMember.deleteMany({ where: { orgId: { in: orgIds } } });
      await db.client.metricSnapshot.deleteMany({ where: { scope: { in: orgIds } } });
      await db.client.organization.deleteMany({ where: { id: { in: orgIds } } });
      await db.client.orgCategory.deleteMany({ where: { id: { in: categoryIds } } });
      await db.client.scopeRole.deleteMany({ where: { assignedBy: adminId } });
      await db.client.teamActivityChange.deleteMany({ where: { teamId } });
      await db.client.activityEvent.deleteMany({
        where: { OR: [{ teamId }, { userId: { in: userIds } }] },
      });
      await db.client.team.deleteMany({ where: { id: teamId } });
      await db.client.season.deleteMany({ where: { id: seasonId } });
      await db.client.region.deleteMany({ where: { code: region } });
      await db.client.notification.deleteMany({ where: { userId: { in: userIds } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: userIds } } });
      await db.client.user.deleteMany({ where: { id: { in: userIds } } });
      await db.client.auditLog.deleteMany({ where: { OR: [{ adminId }, { ua: 'graph-e2e' }] } });
      await db.client.adminSession.deleteMany({ where: { adminId } });
      await db.client.adminRole.deleteMany({ where: { roleId } });
      await db.client.role.deleteMany({ where: { id: roleId } });
      await db.client.admin.deleteMany({ where: { id: adminId } });
      for (const flag of flags)
        await db.client.featureFlag.update({ where: { key: flag.key }, data: flag });
    } finally {
      await app?.close();
    }
  });
  test('FR-32 roster distinguishes visitors, current members and teachers without exposing minors', async () => {
    const path = '/api/v1/teams/' + teamId + '/roster',
      adultMember = ulid(),
      childMember = ulid(),
      publicPerson = ulid(),
      policyId = ulid();
    try {
      await http('get', path, 'guest').expect(403);
      await db.client.featureFlag.update({ where: { key: 'graph' }, data: { enabled: true } });
      await db.client.team.update({ where: { id: teamId }, data: { status: 'DRAFT' } });
      await db.client.person.create({
        data: {
          id: publicPerson,
          slug: 'roster-' + run.toLowerCase(),
          displayName: 'Public adult name',
          isMinor: false,
          visibility: 'PUBLIC',
          status: 'PUBLISHED',
        },
      });
      await db.client.teamMember.createMany({
        data: [
          {
            id: adultMember,
            teamId,
            userId: ids.artist,
            personId: publicPerson,
            role: 'MEMBER',
            sectionCode: 'BRASS_WOODWIND',
            status: 'CONFIRMED',
            joinMethod: 'ADMIN',
          },
          {
            id: childMember,
            teamId,
            userId: ids.minor,
            role: 'MEMBER',
            sectionCode: 'PERCUSSION',
            status: 'CONFIRMED',
            joinMethod: 'ADMIN',
          },
        ],
      });
      await db.client.policySetting.create({
        data: {
          id: policyId,
          key: 'roster.display',
          scopeType: 'TEAM',
          scopeId: teamId,
          value: { kind: 'ENUM', choice: 'DOT' },
          updatedBy: adminId,
        },
      });
      await http('get', path, 'guest').expect(404);
      await http('get', path, 'outsider').expect(404);
      const dots = (await http('get', path, 'artist').expect(200)).body.data;
      expect(dots).toHaveLength(2);
      expect(
        dots.every(
          (m: TeamRosterMemberDto) => m.displayMode === 'DOT' && !m.nickname && !m.personId,
        ),
      ).toBe(true);
      await db.client.policySetting.update({
        where: { id: policyId },
        data: { value: { kind: 'ENUM', choice: 'NICKNAME' } },
      });
      for (const who of ['artist', 'minor', 'manager']) {
        const response = await http('get', path, who).expect(200);
        expect(response.headers['cache-control']).toContain('no-store');
        expect(
          response.body.data.find((m: TeamRosterMemberDto) => m.id === adultMember),
        ).toMatchObject({
          displayMode: 'NICKNAME',
          nickname: 'Graph artist',
          personId: publicPerson,
        });
        const child = response.body.data.find((m: TeamRosterMemberDto) => m.id === childMember);
        expect(child).toMatchObject({ displayMode: 'DOT', sectionCode: 'PERCUSSION' });
        expect(child.nickname).toBeUndefined();
        expect(child.personId).toBeUndefined();
      }
      await db.client.team.update({ where: { id: teamId }, data: { status: 'PUBLISHED' } });
      for (const who of ['guest', 'outsider']) {
        const rows = (await http('get', path, who).expect(200)).body.data;
        expect(rows).toHaveLength(2);
        expect(
          rows.every(
            (m: TeamRosterMemberDto) => m.displayMode === 'DOT' && !m.nickname && !m.personId,
          ),
        ).toBe(true);
      }
      await db.client.team.update({ where: { id: teamId }, data: { status: 'DRAFT' } });
      for (const data of [
        { status: 'PENDING' },
        { status: 'LEFT' },
        { status: 'CONFIRMED', graduatedAt: new Date() },
        { graduatedAt: null, toYear: 2000 },
        { toYear: null, fromYear: 2200 },
      ]) {
        await db.client.teamMember.update({ where: { id: adultMember }, data });
        await http('get', path, 'artist').expect(404);
        expect((await http('get', path, 'manager').expect(200)).body.data).toHaveLength(1);
      }
      await db.client.scopeRole.updateMany({
        where: { userId: ids.manager, scopeId: teamId },
        data: { status: 'REVOKED' },
      });
      await http('get', path, 'manager').expect(404);
    } finally {
      await db.client.policySetting.deleteMany({ where: { id: policyId } });
      await db.client.teamMember.deleteMany({ where: { id: { in: [adultMember, childMember] } } });
      await db.client.person.deleteMany({ where: { id: publicPerson } });
      await db.client.scopeRole.updateMany({
        where: { userId: ids.manager, scopeId: teamId },
        data: { status: 'ACTIVE' },
      });
      await db.client.team.update({ where: { id: teamId }, data: { status: 'PUBLISHED' } });
      await db.client.featureFlag.update({ where: { key: 'graph' }, data: { enabled: false } });
    }
  });
  test('default-off public gate, private self profile, age enforcement and stale version', async () => {
    await http('get', '/api/v1/people/' + ulid(), 'outsider').expect(403);
    await http('get', '/api/admin/v1/people', 'outsider').expect(401);
    const unknown = (
      await http('post', '/api/admin/v1/people', 'admin', {
        slug: 'unknown-' + run.toLowerCase(),
        displayName: 'Unknown age',
        visibility: 'PUBLIC',
      }).expect(200)
    ).body.data;
    personIds.push(unknown.id);
    await http('post', '/api/admin/v1/people/' + unknown.id + '/publish', 'admin', {
      version: 1,
    }).expect(403);
    await db.client.featureFlag.updateMany({
      where: { key: { in: ['graph', 'schools', 'organizations'] } },
      data: { enabled: true },
    });
    artist = (
      await http('patch', '/api/v1/me/person', 'artist', {
        version: 0,
        displayName: 'Graph artist',
        visibility: 'PUBLIC',
      }).expect(200)
    ).body.data;
    personIds.push(artist.id);
    minor = (
      await http('patch', '/api/v1/me/person', 'minor', {
        version: 0,
        displayName: 'Private child',
        visibility: 'PUBLIC',
      }).expect(200)
    ).body.data;
    personIds.push(minor.id);
    await http('patch', '/api/v1/me/person', 'artist', { version: 0, displayName: 'stale' }).expect(
      409,
    );
    await http('patch', '/api/v1/me/person', 'minor', {
      version: minor.version,
      isMinor: false,
    }).expect(400);
    await http('post', '/api/admin/v1/people/' + minor.id + '/publish', 'admin', {
      version: minor.version,
    }).expect(403);
    artist = await publish('people', artist);
    const view = (await http('get', '/api/v1/people/' + artist.id, 'outsider').expect(200)).body
      .data;
    expect(view.userId).toBeUndefined();
    expect(view.displayName).toBe('Graph artist');
    await db.client.user.update({ where: { id: ids.artist }, data: { isMinor: true } });
    await http('get', '/api/v1/people/' + artist.id, 'outsider').expect(404);
    await db.client.user.update({ where: { id: ids.artist }, data: { isMinor: false } });
  });
  test('member invitations need the recipient; applications need a manager; public minors become dots', async () => {
    const path = '/api/v1/teams/' + teamId + '/members';
    const member = (
      await http('post', path, 'manager', {
        userId: ids.minor,
        personId: minor.id,
        role: 'MEMBER',
        fromYear: 2026,
      }).expect(200)
    ).body.data;
    await http('post', '/api/v1/team-members/' + member.id + '/confirm', 'manager', {
      reason: 'manager cannot impersonate invitee',
    }).expect(403);
    await http('post', '/api/v1/team-members/' + member.id + '/confirm', 'minor', {
      reason: '接受邀请',
    }).expect(200);
    const pending = (
      await http('post', '/api/v1/teams/' + teamId + '/join-requests', 'artist', {}).expect(200)
    ).body.data;
    await http('post', '/api/v1/team-members/' + pending.id + '/confirm', 'artist', {
      reason: 'self approval',
    }).expect(403);
    await http('post', '/api/v1/team-members/' + pending.id + '/confirm', 'manager', {
      reason: '核对通过',
    }).expect(200);
    const own = (await http('get', '/api/v1/me/team-members', 'artist').expect(200)).body.data
      .items;
    expect(own.find((r: { teamId: string }) => r.teamId === teamId).team).toMatchObject({
      id: teamId,
      slug: expect.any(String),
      name: expect.any(String),
    });
    const roster = (
      await http('get', '/api/v1/teams/' + teamId + '/roster', 'outsider').expect(200)
    ).body.data;
    expect(roster.find((r: TeamRosterMemberDto) => r.id === member.id)).toEqual(
      expect.objectContaining({ displayMode: 'DOT' }),
    );
    expect(JSON.stringify(roster)).not.toContain('Private child');
    await http('post', '/api/v1/teams/' + teamId + '/members', 'outsider', {
      userId: ids.manager,
      role: 'LEADER',
    }).expect(403);
  });
  test('FR-44 public claim state follows active team admins and linked people without exposing their accounts', async () => {
    await db.client.featureFlag.update({ where: { key: 'graph' }, data: { enabled: true } });
    const team = await db.client.team.findUniqueOrThrow({ where: { id: teamId } });
    const role = await db.client.scopeRole.findFirstOrThrow({
      where: { scopeType: 'TEAM', scopeId: teamId, role: 'TEAM_ADMIN', userId: ids.manager },
    });
    const path = '/api/v1/teams/' + team.slug;
    const claimed = (await http('get', path, 'anonymous').expect(200)).body.data;
    expect(claimed.claimStatus).toBe('CLAIMED');
    expect(JSON.stringify(claimed)).not.toContain(ids.manager);
    try {
      await db.client.scopeRole.update({
        where: { id: role.id },
        data: { endsAt: new Date(Date.now() - 1000) },
      });
      expect((await http('get', path, 'anonymous').expect(200)).body.data.claimStatus).toBe(
        'UNCLAIMED',
      );
      await db.client.scopeRole.update({
        where: { id: role.id },
        data: { endsAt: null, startsAt: new Date(Date.now() + 60000) },
      });
      expect((await http('get', path, 'anonymous').expect(200)).body.data.claimStatus).toBe(
        'UNCLAIMED',
      );
    } finally {
      await db.client.scopeRole.update({
        where: { id: role.id },
        data: { startsAt: role.startsAt, endsAt: role.endsAt },
      });
    }
    const person = await db.client.person.create({
      data: {
        id: ulid(),
        slug: 'claim-state-' + run.toLowerCase(),
        displayName: '公开人物',
        isMinor: false,
        status: 'PUBLISHED',
        visibility: 'PUBLIC',
      },
    });
    personIds.push(person.id);
    const personPath = '/api/v1/people/' + person.slug;
    expect((await http('get', personPath, 'anonymous').expect(200)).body.data.claimed).toBe(false);
    await db.client.person.update({ where: { id: person.id }, data: { userId: ids.outsider } });
    const linked = (await http('get', personPath, 'anonymous').expect(200)).body.data;
    expect(linked.claimed).toBe(true);
    expect(linked).not.toHaveProperty('userId');
    expect(JSON.stringify(linked)).not.toContain(ids.outsider);
    await db.client.person.update({ where: { id: person.id }, data: { visibility: 'PRIVATE' } });
    await http('get', personPath, 'anonymous').expect(404);
  });

  test('FR-43 own credits identify private shows in the requested language without exposing them to others', async () => {
    await db.client.featureFlag.update({ where: { key: 'graph' }, data: { enabled: true } });
    const person = await db.client.person.upsert({
      where: { userId: ids.artist },
      create: {
        id: ulid(),
        slug: 'credit-' + run.toLowerCase(),
        displayName: '作者',
        userId: ids.artist,
        isMinor: false,
      },
      update: {},
    });
    personIds.push(person.id);
    const originalTeam = await db.client.team.findUniqueOrThrow({ where: { id: teamId } });
    const season = await db.client.season.findUniqueOrThrow({ where: { id: seasonId } });
    const draft = await db.client.show.create({
      data: {
        id: ulid(),
        teamId,
        seasonId,
        title: { 'zh-CN': '待公开节目', en: 'Private show' },
        status: 'DRAFT',
        source: 'TEAM',
      },
    });
    showIds.push(draft.id);
    const own = await db.client.credit.create({
      data: {
        id: ulid(),
        showId: draft.id,
        subjectType: 'PERSON',
        subjectId: person.id,
        role: 'ARRANGER',
        status: 'INVITED',
        initiatedBy: 'TEAM',
        initiatorUserId: ids.manager,
      },
    });
    await db.client.team.update({
      where: { id: teamId },
      data: { name: { 'zh-CN': '测试团', en: 'Test band' }, status: 'PUBLISHED' },
    });
    await db.client.season.update({ where: { id: seasonId }, data: { status: 'PUBLISHED' } });
    const path = '/api/v1/me/credits?scopeId=' + draft.id + '&lang=en';
    const read = async () => (await http('get', path, 'artist').expect(200)).body.data.items[0];
    try {
      expect(await read()).toMatchObject({
        id: own.id,
        show: {
          id: draft.id,
          slug: draft.id,
          title: 'Private show',
          teamName: 'Test band',
          seasonYear: season.year,
          public: false,
        },
      });
      expect((await http('get', path, 'outsider').expect(200)).body.data.items).toEqual([]);
      await http('get', '/api/v1/shows/' + draft.id, 'outsider').expect(404);
      await db.client.show.update({ where: { id: draft.id }, data: { status: 'PUBLISHED' } });
      expect((await read()).show.public).toBe(true);
      await db.client.team.update({ where: { id: teamId }, data: { status: 'DRAFT' } });
      expect((await read()).show.public).toBe(false);
      await db.client.team.update({ where: { id: teamId }, data: { status: 'PUBLISHED' } });
      await db.client.season.update({ where: { id: seasonId }, data: { status: 'DRAFT' } });
      expect((await read()).show).toMatchObject({ title: 'Private show', public: false });
    } finally {
      await db.client.team.update({
        where: { id: teamId },
        data: { name: originalTeam.name!, status: originalTeam.status },
      });
      await db.client.season.update({ where: { id: seasonId }, data: { status: season.status } });
    }
  });

  test('show publication, bilateral credit, disputes and public resume use authoritative visibility', async () => {
    show = (
      await http('post', '/api/v1/teams/' + teamId + '/shows', 'manager', {
        teamId,
        seasonId,
        title: { 'zh-CN': 'Graph show' },
      }).expect(200)
    ).body.data;
    showIds.push(show.id);
    await http('get', '/api/v1/shows/' + show.id, 'outsider').expect(404);
    show = await publish('shows', show);
    const creditBody = {
        showId: show.id,
        subjectType: 'PERSON',
        subjectId: artist.id,
        role: 'ARRANGER',
      },
      key = randomUUID();
    credit = (
      await http(
        'post',
        '/api/v1/shows/' + show.id + '/credits',
        'manager',
        creditBody,
        key,
      ).expect(200)
    ).body.data;
    expect(
      (
        await http(
          'post',
          '/api/v1/shows/' + show.id + '/credits',
          'manager',
          creditBody,
          key,
        ).expect(200)
      ).body.data.id,
    ).toBe(credit.id);
    await http('post', '/api/v1/credits/' + credit.id + '/confirm', 'manager', {
      reason: 'same side',
    }).expect(403);
    await http('post', '/api/v1/credits/' + credit.id + '/confirm', 'artist', {
      reason: '确认合作',
    }).expect(200);
    const publicShow = (await http('get', '/api/v1/shows/' + show.id, 'outsider').expect(200)).body
      .data;
    expect(publicShow).toMatchObject({
      title: 'Graph show',
      team: { id: teamId },
      season: { id: seasonId },
      music: [],
      works: [],
      results: [],
    });
    expect(publicShow.credits[0].subject).toMatchObject({
      id: artist.id,
      slug: artist.slug,
      name: 'Graph artist',
    });
    expect(publicShow.credits[0]).not.toHaveProperty('dealId');
    await db.client.verifyCode.create({
      data: { code: 'G' + run, targetType: 'CREDIT', targetId: credit.id },
    });
    const personView = (await http('get', '/api/v1/people/' + artist.slug, 'outsider').expect(200))
      .body.data;
    expect(personView.items.find((r: ResumeItemDto) => r.id === credit.id)).toMatchObject({
      role: 'ARRANGER',
      slug: show.id,
      verifyCode: 'G' + run,
    });
    expect(
      (await http('get', '/api/v1/shows/' + show.id + '/credits', 'outsider').expect(200)).body
        .data,
    ).toHaveLength(1);
    expect(
      (
        await http('get', '/api/v1/people/' + artist.id + '/resume', 'outsider').expect(200)
      ).body.data.items.some((r: ResumeItemDto) => r.kind === 'CREDIT'),
    ).toBe(true);
    await http('post', '/api/v1/credits/' + credit.id + '/dispute', 'manager', {
      reason: '核实署名',
    }).expect(200);
    expect(
      (await http('get', '/api/v1/shows/' + show.id + '/credits', 'outsider').expect(200)).body
        .data,
    ).toHaveLength(0);
  });
  test('music linkage and mentorship require actual records and counterpart confirmation', async () => {
    let music = (
      await http('post', '/api/admin/v1/music', 'admin', {
        title: 'Demo march',
        rightsStatus: 'UNKNOWN',
      }).expect(200)
    ).body.data;
    musicIds.push(music.id);
    music = await publish('music', music);
    await http('post', '/api/v1/shows/' + show.id + '/music', 'manager', {
      musicId: music.id,
      arrangedByPersonId: artist.id,
      sort: 0,
    }).expect(200);
    expect(
      (await http('get', '/api/v1/shows/' + show.id + '/links', 'outsider').expect(200)).body.data
        .music[0].music.id,
    ).toBe(music.id);
    expect(
      (await http('get', '/api/v1/shows/' + show.id, 'outsider').expect(200)).body.data.music[0]
        .music.title,
    ).toBe('Demo march');
    expect(
      (await http('get', '/api/admin/v1/shows/' + show.id + '/links').expect(200)).body.data.music,
    ).toHaveLength(1);
    await http('post', '/api/admin/v1/shows/' + show.id + '/music/remove', 'admin', {
      musicId: music.id,
    }).expect(200);
    expect(
      (await http('get', '/api/v1/shows/' + show.id + '/links', 'outsider').expect(200)).body.data
        .music,
    ).toHaveLength(0);
    const link = (
      await http('post', '/api/v1/mentorships', 'artist', {
        mentorPersonId: artist.id,
        menteePersonId: minor.id,
        sinceYear: 2024,
      }).expect(200)
    ).body.data;
    await http('post', '/api/v1/mentorships/' + link.id + '/confirm', 'artist', {
      reason: 'same side',
    }).expect(403);
    await http('post', '/api/v1/mentorships/' + link.id + '/confirm', 'minor', {
      reason: '确认',
    }).expect(200);
    expect(
      JSON.stringify(
        (await http('get', '/api/v1/people/' + artist.id + '/resume', 'outsider').expect(200)).body
          .data,
      ),
    ).not.toContain('Private child');
  });
  test('organization category, owner permission and last-owner protection', async () => {
    await db.client.featureFlag.update({
      where: { key: 'organizations' },
      data: { enabled: true },
    });
    const cat = (
      await http('post', '/api/admin/v1/org-categories', 'admin', {
        code: 'graph-' + run,
        name: { 'zh-CN': '编配', en: 'Arrangement' },
        defaultLeadDays: 14,
      }).expect(200)
    ).body.data;
    categoryIds.push(cat.id);
    expect(cat.name).toEqual({ 'zh-CN': '编配', en: 'Arrangement' });
    const localized = (await http('get', '/api/v1/org-categories?lang=en', 'outsider').expect(200))
      .body.data;
    expect(localized.find((r: { id: string }) => r.id === cat.id)).toMatchObject({
      name: 'Arrangement',
      locale: 'en',
      isFallback: false,
    });
    const fallback = (await http('get', '/api/v1/org-categories?lang=ja', 'outsider').expect(200))
      .body.data;
    expect(fallback.find((r: { id: string }) => r.id === cat.id)).toMatchObject({
      name: 'Arrangement',
      locale: 'en',
      isFallback: true,
    });
    let org = (
      await http('post', '/api/admin/v1/orgs', 'admin', {
        slug: 'graph-org-' + run.toLowerCase(),
        name: { 'zh-CN': 'Graph studio' },
        type: 'STUDIO',
        regionCode: region,
        categories: [cat.code],
      }).expect(200)
    ).body.data;
    orgIds.push(org.id);
    const member = (
      await http('post', '/api/admin/v1/orgs/' + org.id + '/members', 'admin', {
        userId: ids.artist,
        role: 'OWNER',
      }).expect(200)
    ).body.data;
    await http(
      'post',
      '/api/admin/v1/orgs/' + org.id + '/members/' + member.id + '/revoke',
      'admin',
      { version: member.version },
    ).expect(422);
    await http('patch', '/api/v1/org-center/' + org.id + '/profile', 'outsider', {
      version: org.version,
      city: 'bad',
    }).expect(403);
    org = (
      await http('patch', '/api/v1/org-center/' + org.id + '/profile', 'artist', {
        version: org.version,
        city: '北京',
      }).expect(200)
    ).body.data;
    org = await publish('orgs', org);
    const publicOrg = (
      await http('get', '/api/v1/orgs/' + org.slug + '?lang=en', 'outsider').expect(200)
    ).body.data;
    expect(publicOrg).toMatchObject({
      name: 'Graph studio',
      locale: 'zh-CN',
      isFallback: true,
      logo: null,
      membershipStatus: 'NONE',
    });
    for (const key of [
      'payoutStatus',
      'foundingBenefits',
      'foundingObligations',
      'foundingPartnerUntil',
      'partnerId',
      'baseId',
    ])
      expect(publicOrg).not.toHaveProperty(key);
    expect(
      (await http('get', '/api/v1/orgs/' + org.slug, 'outsider').expect(200)).body.data.city,
    ).toBe('北京');
  });
  async function createGraphEvent(id: string) {
    await db.client.event.create({
      data: {
        id,
        slug: 'graph-' + id.toLowerCase(),
        seasonId,
        name: { 'zh-CN': 'Graph event' },
        summary: {},
        description: {},
        startAt: new Date(Date.now() + 86400000),
        endAt: new Date(Date.now() + 172800000),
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
  }
  test('approval preserves a selected draft without creating a member or releasing private links', async () => {
    await createGraphEvent(eventId);
    const draft = await db.client.show.create({
      data: {
        id: ulid(),
        teamId,
        seasonId,
        title: { 'zh-CN': '报名时选中的节目' },
        status: 'DRAFT',
        source: 'TEAM',
      },
    });
    showIds.push(draft.id);
    const members = () => db.client.teamMember.count({ where: { teamId, userId: ids.manager } });
    const count = await members();
    await db.client.registration.create({
      data: {
        id: registrationId,
        no: 'G' + run.slice(-12),
        targetType: 'EVENT',
        targetId: eventId,
        userId: ids.manager,
        teamId,
        showId: draft.id,
        teamName: 'Graph team',
        teamNameKey: 'graph team',
        country: 'CN',
        city: '北京',
        leaderName: '领队',
        leaderPhoneCountryCode: '+86',
        leaderPhone: '13800000000',
        leaderEmail: 'leader@example.test',
        memberCount: 30,
        programTitle: 'Graph program',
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
    const approved = (
      await http('post', '/api/admin/v1/registrations/' + registrationId + '/transition', 'admin', {
        action: 'APPROVE',
      }).expect(200)
    ).body.data;
    expect(approved).toMatchObject({
      status: 'CONFIRMED',
      teamId,
      showId: draft.id,
      publication: { mode: 'NONE' },
    });
    expect(await db.client.show.findUnique({ where: { id: draft.id } })).toEqual(
      expect.objectContaining({ status: 'DRAFT', teamId, seasonId }),
    );
    expect(await members()).toBe(count);
    const linked = (
      await http('put', '/api/admin/v1/events/' + eventId + '/results', 'admin', {
        published: false,
        items: [{ teamId, place: 1, totalScore: 90, captions: [] }],
      }).expect(200)
    ).body.data;
    expect(linked[0].showId).toBe(draft.id);
    await publish('shows', draft);
    await db.client.eventResult.update({ where: { id: linked[0].id }, data: { published: true } });
    const withheld = (await http('get', '/api/v1/shows/' + draft.id, 'outsider').expect(200)).body
      .data;
    expect(withheld.results).toEqual([]);
    await http('patch', '/api/admin/v1/registrations/' + registrationId, 'admin', {
      teamId: null,
    }).expect(422);
  });
  test('independent public events expose linked works and results until withdrawn', async () => {
    await createGraphEvent(archiveEventId);
    const draft = await db.client.show.create({
      data: {
        id: ulid(),
        teamId,
        seasonId,
        title: { 'zh-CN': '独立公开节目' },
        status: 'DRAFT',
        source: 'TEAM',
      },
    });
    showIds.push(draft.id);
    const results = (
      await http('put', '/api/admin/v1/events/' + archiveEventId + '/results', 'admin', {
        published: false,
        items: [{ teamId, showId: draft.id, place: 1, totalScore: 90, captions: [] }],
      }).expect(200)
    ).body.data;
    expect(results[0].showId).toBe(draft.id);
    await publish('shows', draft);
    await db.client.work.create({
      data: {
        id: linkedWorkId,
        showId: draft.id,
        teamId,
        eventId: archiveEventId,
        seasonId,
        title: { 'zh-CN': '联调作品' },
        video: { provider: 'MOCK', videoId: linkedWorkId, status: 'READY', durationSec: 30 },
        featured: false,
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    });
    await db.client.eventResult.update({
      where: { id: results[0].id },
      data: { published: true, award: 'GOLD', awardLabel: { 'zh-CN': '金奖' } },
    });
    const view = (await http('get', '/api/v1/shows/' + draft.id, 'outsider').expect(200)).body.data;
    expect(view.works[0]).toMatchObject({
      id: linkedWorkId,
      title: '联调作品',
      play: { hlsUrl: expect.any(String) },
    });
    expect(view.results[0]).toMatchObject({
      event: { id: archiveEventId, name: 'Graph event' },
      totalScore: 90,
      awardLabel: '金奖',
    });
    await db.client.eventResult.update({
      where: { id: results[0].id },
      data: { published: false },
    });
    await db.client.work.update({ where: { id: linkedWorkId }, data: { status: 'OFFLINE' } });
    const hidden = (await http('get', '/api/v1/shows/' + draft.id, 'outsider').expect(200)).body
      .data;
    expect(hidden.works).toEqual([]);
    expect(hidden.results).toEqual([]);
    await db.client.season.update({ where: { id: seasonId }, data: { status: 'DRAFT' } });
    await http('get', '/api/v1/shows/' + draft.id, 'outsider').expect(404);
    expect(
      (await http('get', '/api/v1/teams/' + teamId + '/shows', 'outsider').expect(200)).body.data,
    ).toEqual([]);
  });
});
