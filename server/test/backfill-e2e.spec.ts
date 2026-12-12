import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Providers } from '../src/infra/providers';
import { Sessions } from '../src/domain/auth/sessions';
import { BACKFILL_COLUMNS } from '../src/domain/ecosystem/backfill';
import { workbook, XLSX_MIME } from '../src/common/exports';
import { ResponseContract } from './support/openapi-contract';

describe('archive import and merge', () => {
  let app: INestApplication, db: Db, contract: ResponseContract, year: number;
  const adminId = ulid(),
    roleId = ulid(),
    seasonId = ulid(),
    targetId = ulid(),
    sessionId = ulid(),
    seatMemberId = ulid(),
    participant = ulid(),
    notificationId = ulid(),
    cardId = ulid(),
    draftId = ulid(),
    suffix = ulid().toLowerCase();
  const cookies: string[] = [],
    fileIds: string[] = [],
    teamIds = [targetId],
    personIds: string[] = [],
    orgIds: string[] = [];
  let graphEnabled = false,
    orgEnabled = false;
  let teamId: string, showId: string, eventId: string;
  function http(method: 'get' | 'post' | 'put', path: string, body?: object) {
    const route = '/api/admin/v1/' + path;
    const req = request(app.getHttpServer())[method](route).set('Cookie', cookies).set({
      Origin: 'http://localhost:3002',
      'X-Requested-With': 'xmarching-admin',
      'Idempotency-Key': randomUUID(),
      'User-Agent': 'backfill-e2e',
    });
    if (body) req.send(body);
    return req.expect((res) => {
      if (res.status < 300 && !path.startsWith('backfill-templates'))
        contract.assert(method, route, res);
    });
  }
  async function batch(kind: keyof typeof BACKFILL_COLUMNS, rows: (string | number | null)[][]) {
    const id = ulid(),
      bytes = await workbook([...BACKFILL_COLUMNS[kind]], rows);
    fileIds.push(id);
    await app.get(Providers).storage.putObject('PRIVATE', 'backfill-e2e/' + id, bytes, XLSX_MIME);
    await db.client.file.create({
      data: {
        id,
        bucket: 'PRIVATE',
        objectKey: 'backfill-e2e/' + id,
        purpose: 'RESULT_IMPORT',
        originalName: 'test.xlsx',
        mime: XLSX_MIME,
        size: bytes.length,
        ownerType: 'ADMIN',
        ownerId: adminId,
        status: 'READY',
      },
    });
    const created = await http('post', 'backfill-batches', { kind, fileId: id }).expect(200);
    const preview = await http(
      'post',
      `backfill-batches/${created.body.data.id}/preview`,
      {},
    ).expect(200);
    return preview.body.data as { id: string; rows: { action: string; entityId: string }[] };
  }
  async function merge(entityType: string, sourceIds: string[], targetId: string) {
    return http('post', 'entities/merge', {
      entityType,
      sourceIds,
      targetId,
      reason: '同一档案经运营核对',
    });
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    graphEnabled = (await db.client.featureFlag.findUniqueOrThrow({ where: { key: 'graph' } }))
      .enabled;
    orgEnabled = (
      await db.client.featureFlag.findUniqueOrThrow({ where: { key: 'organizations' } })
    ).enabled;
    await db.client.admin.create({
      data: {
        id: adminId,
        username: 'backfill_' + suffix,
        displayName: 'Import test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: roleId,
        code: 'backfill_' + suffix,
        name: 'Import test',
        permissions: [
          'ecosystem_graph:read',
          'ecosystem_graph:write',
          'ecosystem_organizations:write',
          'team:write',
        ],
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId, roleId } });
    const years = (await db.client.season.findMany()).map((s) => s.year);
    year = Array.from({ length: 150 }, (_, i) => 2050 + i).find((y) => !years.includes(y))!;
    await db.client.season.create({
      data: {
        id: seasonId,
        year,
        name: {},
        notice: {},
        scheduleNote: {},
        isCurrent: false,
        status: 'PUBLISHED',
      },
    });
    await db.client.team.create({
      data: {
        id: targetId,
        slug: 'canonical-' + suffix,
        name: { 'zh-CN': '主档案' },
        country: 'CN',
        city: {},
        type: 'OTHER',
        socials: [],
        status: 'PUBLISHED',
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
      'backfill-e2e',
    );
  });
  afterAll(async () => {
    try {
      for (const id of fileIds)
        await app.get(Providers).storage.deleteObject('PRIVATE', 'backfill-e2e/' + id);
      await db.client.backfillBatch.deleteMany({ where: { createdBy: adminId } });
      await db.client.file.deleteMany({ where: { id: { in: fileIds } } });
      const shows = await db.client.show.findMany({ where: { seasonId } });
      await db.client.credit.deleteMany({ where: { showId: { in: shows.map((s) => s.id) } } });
      const events = await db.client.event.findMany({ where: { seasonId }, select: { id: true } });
      await db.client.notification.deleteMany({ where: { id: notificationId } });
      await db.client.rehearsalSeat.deleteMany({ where: { rehearsalId: sessionId } });
      await db.client.teamRehearsal.deleteMany({ where: { id: sessionId } });
      await db.client.teamMember.deleteMany({ where: { id: seatMemberId } });
      await db.client.participationCard.deleteMany({ where: { id: cardId } });
      await db.client.resumePrivacy.deleteMany({ where: { userId: participant } });
      await db.client.resultDraft.deleteMany({
        where: { eventId: { in: events.map((e) => e.id) } },
      });
      await db.client.eventResult.deleteMany({
        where: { eventId: { in: events.map((e) => e.id) } },
      });
      await db.client.event.deleteMany({ where: { seasonId } });
      await db.client.show.deleteMany({ where: { seasonId } });
      await db.client.follow.deleteMany({ where: { targetId: { in: teamIds } } });
      await db.client.verifyCode.deleteMany({ where: { targetId: { in: teamIds } } });
      await db.client.team.deleteMany({ where: { id: { in: teamIds } } });
      await db.client.person.deleteMany({ where: { id: { in: personIds } } });
      await db.client.organization.deleteMany({ where: { id: { in: orgIds } } });
      await db.client.season.delete({ where: { id: seasonId } });
      await db.client.auditLog.deleteMany({ where: { ua: 'backfill-e2e' } });
      await db.client.adminSession.deleteMany({ where: { adminId } });
      await db.client.adminRole.deleteMany({ where: { roleId } });
      await db.client.role.delete({ where: { id: roleId } });
      await db.client.admin.delete({ where: { id: adminId } });
      await db.client.featureFlag.update({
        where: { key: 'graph' },
        data: { enabled: graphEnabled },
      });
      await db.client.featureFlag.update({
        where: { key: 'organizations' },
        data: { enabled: orgEnabled },
      });
    } finally {
      await app?.close();
    }
  });

  test('all five templates import drafts, skip duplicates and reject errors or stale previews', async () => {
    const slug = 'import-' + suffix;
    const imported = await batch('TEAMS', [
      [slug, '历史乐团', 'CN', '北京', 'OTHER', 2020],
      [slug, '重复行', 'CN', '', 'OTHER', 2020],
    ]);
    teamId = imported.rows[0].entityId;
    teamIds.push(teamId);
    expect(imported.rows.map((r) => r.action)).toEqual(['CREATE', 'SKIP']);
    await http('post', `backfill-batches/${imported.id}/commit`, {}).expect(200);
    await http('post', `backfill-batches/${imported.id}/commit`, {}).expect(200);
    expect((await db.client.team.findUniqueOrThrow({ where: { id: teamId } })).status).toBe(
      'DRAFT',
    );
    const events = await batch('EVENTS', [
      [
        slug,
        '历史赛事',
        year,
        `${year}-05-01T00:00:00Z`,
        `${year}-05-02T00:00:00Z`,
        'CN',
        '北京',
        'Asia/Shanghai',
      ],
    ]);
    eventId = events.rows[0].entityId;
    await http('post', `backfill-batches/${events.id}/commit`, {}).expect(200);
    const shows = await batch('SHOWS', [[slug, year, '同拍']]);
    showId = shows.rows[0].entityId;
    await http('post', `backfill-batches/${shows.id}/commit`, {}).expect(200);
    const results = await batch('RESULTS', [[slug, slug, '', 1, 90, '', showId]]);
    await http('post', `backfill-batches/${results.id}/commit`, {}).expect(200);
    const credits = await batch('CREDITS', [[showId, 'NAME_ONLY', '', '待确认老师', 'OTHER']]);
    await http('post', `backfill-batches/${credits.id}/commit`, {}).expect(200);
    expect((await db.client.credit.findFirstOrThrow({ where: { showId } })).status).toBe('INVITED');
    expect((await db.client.eventResult.findFirstOrThrow({ where: { eventId } })).published).toBe(
      false,
    );
    const invalid = await batch('EVENTS', [
      ['bad-' + suffix, '错误赛事', year, 'not-a-date', '2026-01-01', 'CN', '', 'Asia/Shanghai'],
    ]);
    expect(invalid.rows[0].action).toBe('ERROR');
    await http('post', `backfill-batches/${invalid.id}/commit`, {}).expect(400);
    const stale = await batch('SHOWS', [[slug, year, '主档案变化']]);
    await db.client.team.update({ where: { id: teamId }, data: { slug: 'changed-' + suffix } });
    await http('post', `backfill-batches/${stale.id}/commit`, {}).expect(400);
    await db.client.team.update({ where: { id: teamId }, data: { slug } });
    await http('get', 'backfill-templates/TEAMS')
      .expect(200)
      .expect('Content-Type', new RegExp('spreadsheetml'));
    await http('get', 'completeness?targetType=TEAM').expect(200);
  });

  async function expectLinkedRecords(
    canonicalTeam: string,
    canonicalShow: string,
    version: number,
  ) {
    const h = await db.client.teamRehearsal.findUniqueOrThrow({ where: { id: sessionId } });
    expect(h).toMatchObject({
      teamId: canonicalTeam,
      showId: canonicalShow,
      version,
      edition: '7',
    });
    expect(
      await db.client.rehearsalSeat.findFirst({ where: { rehearsalId: sessionId } }),
    ).toMatchObject({
      memberId: seatMemberId,
      userId: participant,
      version: 5,
      intent: 'NO',
      confirmation: 'READY',
      attendance: null,
      position: '07',
    });
    expect(
      await db.client.notification.findUnique({ where: { id: notificationId } }),
    ).toMatchObject({
      userId: participant,
      link: '/learn/teams?teamId=' + canonicalTeam + '&rehearsal=' + sessionId,
    });
    expect(await db.client.participationCard.findUnique({ where: { id: cardId } })).toMatchObject({
      userId: participant,
      visibility: 'PRIVATE',
      teamId: canonicalTeam,
      showId: canonicalShow,
      version,
    });
    expect(
      await db.client.resumePrivacy.findFirst({ where: { userId: participant } }),
    ).toMatchObject({
      itemKey: 'PARTICIPATION_CARD:' + cardId,
      visibility: 'PRIVATE',
      version: 6,
    });
    const draft = await db.client.resultDraft.findUniqueOrThrow({ where: { eventId } });
    expect(draft.updatedBy).toBe(adminId);
    expect(draft.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: draftId,
          teamId: canonicalTeam,
          showId: canonicalShow,
          divisionCode: null,
          totalScore: 91.3,
          published: false,
        }),
      ]),
    );
  }

  test('team merge moves references and verification, preserves follow preference, redirects and blocks restore', async () => {
    await db.client.follow.createMany({
      data: [
        { id: ulid(), userId: adminId, targetType: 'TEAM', targetId: teamId, level: 'INSTANT' },
        { id: ulid(), userId: adminId, targetType: 'TEAM', targetId, level: 'DIGEST' },
      ],
    });
    await db.client.verifyCode.create({
      data: { code: suffix, targetType: 'TEAM', targetId: teamId },
    });
    await db.client.teamMember.create({
      data: {
        id: seatMemberId,
        teamId,
        userId: participant,
        role: 'MEMBER',
        joinMethod: 'INVITE',
        status: 'CONFIRMED',
      },
    });
    await db.client.teamRehearsal.create({
      data: {
        id: sessionId,
        teamId,
        showId,
        createdBy: adminId,
        title: '集训',
        venue: '东门',
        edition: '7',
        startsAt: new Date(Date.now() + 86400000),
      },
    });
    await db.client.rehearsalSeat.create({
      data: {
        rehearsalId: sessionId,
        memberId: seatMemberId,
        userId: participant,
        version: 5,
        intent: 'NO',
        confirmation: 'READY',
        position: '07',
      },
    });
    await db.client.notification.create({
      data: {
        id: notificationId,
        userId: participant,
        key: 'team_notice',
        title: '排练',
        body: '安排已更新',
        link: '/learn/teams?teamId=' + teamId + '&rehearsal=' + sessionId,
      },
    });
    const credit = await db.client.credit.findFirstOrThrow({ where: { showId } });
    await db.client.participationCard.create({
      data: {
        id: cardId,
        userId: participant,
        eventId,
        showId,
        teamId,
        creditId: credit.id,
        visibility: 'PRIVATE',
      },
    });
    await db.client.resumePrivacy.create({
      data: {
        userId: participant,
        itemKey: 'PARTICIPATION_CARD:' + cardId,
        visibility: 'PRIVATE',
        version: 6,
      },
    });
    const first = {
      id: draftId,
      eventId,
      teamId,
      showId,
      divisionCode: null,
      totalScore: 91.3,
      published: false,
    };
    await db.client.resultDraft.create({ data: { eventId, items: [first], updatedBy: adminId } });
    const conflictingResult = ulid();
    await db.client.eventResult.create({
      data: {
        id: conflictingResult,
        eventId,
        teamId: targetId,
        place: 2,
        totalScore: 80,
        captions: [],
        published: false,
      },
    });
    expect((await merge('TEAM', [teamId], targetId)).status).toBe(422);
    expect((await db.client.show.findUniqueOrThrow({ where: { id: showId } })).teamId).toBe(teamId);
    expect(
      (await db.client.team.findUniqueOrThrow({ where: { id: teamId } })).mergedIntoId,
    ).toBeNull();
    await expectLinkedRecords(teamId, showId, 1);
    await db.client.eventResult.delete({ where: { id: conflictingResult } });
    const other = {
      ...first,
      id: ulid(),
      teamId: targetId,
      showId: null,
      divisionCode: '',
      totalScore: 88.2,
    };
    await db.client.resultDraft.update({ where: { eventId }, data: { items: [first, other] } });
    expect((await merge('TEAM', [teamId], targetId)).status).toBe(422);
    await expectLinkedRecords(teamId, showId, 1);
    const distinct = { ...other, divisionCode: 'OPEN' };
    await db.client.resultDraft.update({ where: { eventId }, data: { items: [first, distinct] } });
    const response = await merge('TEAM', [teamId], targetId);
    expect(response.status).toBe(200);
    await expectLinkedRecords(targetId, showId, 2);
    expect(
      (await db.client.resultDraft.findUniqueOrThrow({ where: { eventId } })).items,
    ).toContainEqual(distinct);
    expect((await db.client.show.findUniqueOrThrow({ where: { id: showId } })).teamId).toBe(
      targetId,
    );
    expect((await db.client.eventResult.findFirstOrThrow({ where: { eventId } })).teamId).toBe(
      targetId,
    );
    expect(
      (await db.client.verifyCode.findUniqueOrThrow({ where: { code: suffix } })).targetId,
    ).toBe(targetId);
    expect(await db.client.follow.count({ where: { userId: adminId } })).toBe(1);
    expect((await db.client.follow.findFirstOrThrow({ where: { userId: adminId } })).level).toBe(
      'DIGEST',
    );
    await request(app.getHttpServer())
      .get('/api/v1/teams/import-' + suffix)
      .expect(308)
      .expect('Location', '/api/v1/teams/canonical-' + suffix + '?lang=zh-CN');
    await http('post', 'teams/' + teamId + '/restore', {}).expect(422);
    await merge('TEAM', [targetId], targetId).then((res) => expect(res.status).toBe(400));
  });

  test('person merges preserve privacy, organization aliases redirect, conflicts and lost permissions roll back', async () => {
    await db.client.featureFlag.updateMany({
      where: { key: { in: ['graph', 'organizations'] } },
      data: { enabled: true },
    });
    personIds.push(ulid(), ulid(), ulid(), ulid());
    for (const [i, id] of personIds.entries())
      await db.client.person.create({
        data: {
          id,
          slug: 'p-' + id.toLowerCase(),
          displayName: 'Person',
          status: 'PUBLISHED',
          visibility: i === 0 ? 'PRIVATE' : 'PUBLIC',
          isMinor: i === 0,
          userId: i >= 2 ? ulid() : null,
        },
      });
    expect((await merge('PERSON', [personIds[0]], personIds[1])).status).toBe(200);
    const person = await db.client.person.findUniqueOrThrow({ where: { id: personIds[1] } });
    expect(person.visibility).toBe('PRIVATE');
    expect(person.isMinor).toBe(true);
    await request(app.getHttpServer())
      .get('/api/v1/people/' + personIds[0])
      .expect(404);
    expect((await merge('PERSON', [personIds[2]], personIds[3])).status).toBe(422);
    expect(
      (await db.client.person.findUniqueOrThrow({ where: { id: personIds[2] } })).mergedIntoId,
    ).toBeNull();
    orgIds.push(ulid(), ulid());
    for (const id of orgIds)
      await db.client.organization.create({
        data: {
          id,
          slug: 'org-' + id.toLowerCase(),
          name: { 'zh-CN': '机构' },
          type: 'OTHER',
          regionCode: 'CN-BJ',
          categories: [],
          status: 'PUBLISHED',
        },
      });
    expect((await merge('ORG', [orgIds[0]], orgIds[1])).status).toBe(200);
    await request(app.getHttpServer())
      .get('/api/v1/orgs/org-' + orgIds[0].toLowerCase())
      .expect(308)
      .expect('Location', '/api/v1/orgs/org-' + orgIds[1].toLowerCase());
    const targetShowId = ulid();
    await db.client.show.create({
      data: {
        id: targetShowId,
        teamId: targetId,
        seasonId,
        title: { 'zh-CN': '新节目档案' },
        source: 'ADMIN',
        status: 'PUBLISHED',
      },
    });
    expect((await merge('SHOW', [showId], targetShowId)).status).toBe(200);
    await expectLinkedRecords(targetId, targetShowId, 3);
    expect((await db.client.eventResult.findFirstOrThrow({ where: { eventId } })).showId).toBe(
      targetShowId,
    );
    await request(app.getHttpServer())
      .get('/api/v1/shows/' + showId)
      .expect(308)
      .expect('Location', '/api/v1/shows/' + targetShowId);
    await db.client.role.update({
      where: { id: roleId },
      data: { permissions: ['ecosystem_graph:read'] },
    });
    await http('post', 'entities/merge', {
      entityType: 'TEAM',
      sourceIds: [teamId],
      targetId,
      reason: 'no write',
    }).expect(403);
    await http('get', 'backfill-batches').expect(200);
  });
});
