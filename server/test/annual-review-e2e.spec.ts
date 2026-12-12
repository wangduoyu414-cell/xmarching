import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Providers } from '../src/infra/providers';
import { Sessions } from '../src/domain/auth/sessions';
import { AccountDeletion } from '../src/domain/auth/account-deletion';
import { FeatureFlag } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';

describe('annual reviews and published yearbook', () => {
  let app: INestApplication, db: Db, contract: ResponseContract, flags: FeatureFlag[];
  const year = 1994,
    adminId = ulid(),
    roleId = ulid(),
    users = [ulid(), ulid()],
    teamId = ulid(),
    hiddenTeamId = ulid(),
    seasonId = ulid(),
    eventId = ulid(),
    showId = ulid(),
    hiddenShowId = ulid(),
    personId = ulid(),
    orgId = ulid(),
    suffix = ulid();
  const cookies: Record<string, string[]> = {},
    fileIds: string[] = [];
  let bookCreated = false,
    teamReviewId: string;
  const permissions = [
    'ecosystem_claims:read',
    'ecosystem_claims:write',
    'file:read',
    'file:write',
  ];
  function http(
    actor: string | null,
    method: 'get' | 'post' | 'patch',
    path: string,
    body?: object,
  ) {
    const admin = actor === adminId,
      url = (admin ? '/api/admin/v1/' : '/api/v1/') + path;
    const req = request(app.getHttpServer())
      [method](url)
      .set('Cookie', actor ? cookies[actor] : [])
      .set({
        Origin: admin ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': admin ? 'xmarching-admin' : 'xmarching-web',
        'Idempotency-Key': randomUUID(),
        'User-Agent': 'annual-e2e',
      });
    if (body) req.send(body);
    return req.expect((res) => {
      if (res.status < 300 && !path.includes('/pdf') && !path.includes('/poster'))
        contract.assert(method, url, res);
    });
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    if (await db.client.season.count({ where: { year } }))
      throw new Error('Annual fixture year already occupied');
    flags = await db.client.featureFlag.findMany({ where: { key: { in: ['yearbook', 'graph'] } } });
    await db.client.featureFlag.updateMany({
      where: { key: { in: ['yearbook', 'graph'] } },
      data: { enabled: true },
    });
    await db.client.admin.create({
      data: {
        id: adminId,
        username: 'annual_' + suffix,
        displayName: 'Annual test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: roleId,
        code: 'annual_' + suffix,
        name: 'Annual test',
        permissions,
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId, roleId } });
    for (const id of users)
      await db.client.user.create({
        data: {
          id,
          nickname: 'PRIVATE_ANNUAL_' + id.slice(-8),
          locale: 'zh-CN',
          status: 'ACTIVE',
          isMinor: false,
          birthDate: new Date('1970-01-01'),
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
    await db.client.season.create({
      data: {
        id: seasonId,
        year,
        name: { 'zh-CN': '合成年度' },
        isCurrent: false,
        notice: {},
        scheduleNote: {},
        status: 'PUBLISHED',
      },
    });
    for (const id of [teamId, hiddenTeamId])
      await db.client.team.create({
        data: {
          id,
          slug: 'annual-' + id.toLowerCase(),
          name: {
            'zh-CN': id === teamId ? '测试行进乐团' : '隐藏乐团',
            en: id === teamId ? 'Synthetic Marching Band' : 'Hidden band',
          },
          country: 'CN',
          city: {},
          type: 'COMMUNITY',
          socials: [],
          foundedYear: year,
          status: id === teamId ? 'PUBLISHED' : 'DRAFT',
        },
      });
    await db.client.event.create({
      data: {
        id: eventId,
        slug: 'annual-' + suffix.toLowerCase(),
        seasonId,
        name: { 'zh-CN': '合成年度展演', en: 'Synthetic festival' },
        summary: {},
        description: {},
        startAt: new Date(`${year}-08-01T00:00:00+08:00`),
        endAt: new Date(`${year}-08-02T00:00:00+08:00`),
        timezone: 'Asia/Shanghai',
        country: 'CN',
        city: {},
        venue: {},
        divisions: [],
        priceOverrides: {},
        allowInvitationLetter: false,
        notes: {},
        featured: false,
        status: 'PUBLISHED',
        seo: {},
      },
    });
    for (const id of [showId, hiddenShowId])
      await db.client.show.create({
        data: {
          id,
          teamId: id === showId ? teamId : hiddenTeamId,
          seasonId,
          title: { 'zh-CN': id === showId ? '共同的节奏' : '隐藏节目', en: 'Shared rhythm' },
          source: 'ADMIN',
          status: 'PUBLISHED',
        },
      });
    for (const id of [teamId, hiddenTeamId])
      await db.client.eventResult.create({
        data: {
          id: ulid(),
          teamId: id,
          eventId,
          showId: id === teamId ? showId : hiddenShowId,
          place: 1,
          totalScore: 90.5,
          award: 'GOLD',
          awardLabel: { 'zh-CN': '金奖', en: 'Gold' },
          captions: [],
          published: true,
        },
      });
    await db.client.person.create({
      data: {
        id: personId,
        slug: 'annual-' + suffix.toLowerCase(),
        userId: users[0],
        displayName: 'PRIVATE_TEACHER',
        isMinor: false,
        visibility: 'PRIVATE',
      },
    });
    await db.client.organization.create({
      data: {
        id: orgId,
        slug: 'annual-' + suffix.toLowerCase(),
        name: { 'zh-CN': '合成机构' },
        type: 'OTHER',
        categories: [],
        regionCode: 'CN',
      },
    });
    await db.client.orgMember.create({
      data: { id: ulid(), orgId, userId: users[0], role: 'OWNER', status: 'ACTIVE' },
    });
    await db.client.scopeRole.create({
      data: {
        id: ulid(),
        userId: users[0],
        scopeType: 'TEAM',
        scopeId: teamId,
        role: 'TEAM_ADMIN',
        status: 'ACTIVE',
        assignedBy: adminId,
      },
    });
    await db.client.claim.create({
      data: {
        id: ulid(),
        subjectType: 'TEAM',
        subjectId: teamId,
        claimantId: users[0],
        evidenceFileIds: [],
        status: 'APPROVED',
        activeSubjectKey: 'TEAM:' + teamId,
      },
    });
    for (const [type, id] of [
      ['PERSON', personId],
      ['ORG', orgId],
    ])
      await db.client.credit.create({
        data: {
          id: ulid(),
          showId,
          subjectType: type,
          subjectId: id,
          role: 'TEACHER',
          status: 'CONFIRMED',
          initiatedBy: 'TEAM',
          initiatorUserId: users[0],
        },
      });
    for (const [type, origin] of [
      ['checkin', 'SERVER'],
      ['checkin', 'SERVER'],
      ['lesson_completed', 'SERVER'],
      ['checkin', 'CLIENT'],
    ])
      await db.client.activityEvent.create({
        data: {
          id: ulid(),
          userId: users[0],
          type,
          origin,
          context: {},
          dedupeKey: ulid(),
          at: new Date(`${year}-06-01T00:00:00Z`),
        },
      });
    await app.init();
    contract = new ResponseContract(document(app));
    for (const id of [adminId, ...users]) {
      cookies[id] = [];
      await app.get(Sessions).issue(
        id === adminId ? 'admin' : 'user',
        id,
        {
          cookie(name: string, value: string) {
            cookies[id].push(name + '=' + value);
            return this;
          },
        } as Response,
        '127.0.0.1',
        'annual-e2e',
      );
    }
  });
  afterAll(async () => {
    try {
      if (bookCreated) await db.client.yearbook.deleteMany({ where: { year } });
      await db.client.annualReview.deleteMany({
        where: { subjectId: { in: [...users, teamId, hiddenTeamId, personId, orgId] } },
      });
      for (const file of await db.client.file.findMany({ where: { id: { in: fileIds } } }))
        await app.get(Providers).storage.deleteObject(file.bucket, file.objectKey);
      await db.client.file.deleteMany({ where: { id: { in: fileIds } } });
      await db.client.activityEvent.deleteMany({ where: { userId: { in: users } } });
      await db.client.credit.deleteMany({ where: { showId: { in: [showId, hiddenShowId] } } });
      await db.client.eventResult.deleteMany({ where: { eventId } });
      await db.client.show.deleteMany({ where: { id: { in: [showId, hiddenShowId] } } });
      await db.client.event.deleteMany({ where: { id: eventId } });
      await db.client.season.deleteMany({ where: { id: seasonId } });
      await db.client.claim.deleteMany({ where: { claimantId: { in: users } } });
      await db.client.scopeRole.deleteMany({ where: { userId: { in: users } } });
      await db.client.orgMember.deleteMany({ where: { orgId } });
      await db.client.person.deleteMany({ where: { id: personId } });
      await db.client.organization.deleteMany({ where: { id: orgId } });
      await db.client.team.deleteMany({ where: { id: { in: [teamId, hiddenTeamId] } } });
      await db.client.accountDeletion.deleteMany({ where: { userId: { in: users } } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.auditLog.deleteMany({ where: { ua: 'annual-e2e' } });
      await db.client.adminSession.deleteMany({ where: { adminId } });
      await db.client.adminRole.deleteMany({ where: { roleId } });
      await db.client.role.deleteMany({ where: { id: roleId } });
      await db.client.admin.deleteMany({ where: { id: adminId } });
      for (const flag of flags ?? [])
        await db.client.featureFlag.update({ where: { key: flag.key }, data: flag });
    } finally {
      await app?.close();
    }
  });
  test('four subject kinds, server-owned counts, reviewed publication and current visibility', async () => {
    await db.client.featureFlag.update({ where: { key: 'yearbook' }, data: { enabled: false } });
    await http(null, 'get', `yearbook/${year}`).expect(403);
    await http(users[0], 'get', `me/annual-reviews/${year}`).expect(403);
    await db.client.featureFlag.update({ where: { key: 'yearbook' }, data: { enabled: true } });
    await http(null, 'get', `yearbook/${year}`).expect(404);
    const draft = (await http(adminId, 'post', `yearbook/${year}/generate`).expect(200)).body.data;
    bookCreated = true;
    teamReviewId = draft.reviews[0].id;
    expect(draft.reviews).toHaveLength(1);
    expect(draft.reviews[0].metrics.find((m: { key: string }) => m.key === 'shows').value).toBe(1);
    for (const [subjectType, subjectId] of [
      ['USER', users[0]],
      ['PERSON', personId],
      ['ORG', orgId],
    ]) {
      const r = (
        await http(adminId, 'post', 'annual-reviews/generate', {
          subjectType,
          subjectId,
          year,
        }).expect(200)
      ).body.data;
      expect(r.metrics.find((m: { key: string }) => m.key === 'credits').value).toBe(1);
      await http(
        users[0],
        'get',
        `me/annual-reviews/${year}?targetType=${subjectType}&targetId=${subjectId}`,
      ).expect(200);
      await http(
        users[1],
        'get',
        `me/annual-reviews/${year}?targetType=${subjectType}&targetId=${subjectId}`,
      ).expect(404);
    }
    const mine = (await http(users[0], 'get', `me/annual-reviews/${year}`).expect(200)).body.data;
    expect(mine.metrics.find((m: { key: string }) => m.key === 'checkin').value).toBe(2);
    await http(adminId, 'post', `yearbook/${year}/publish`, { version: draft.version + 10 }).expect(
      409,
    );
    await http(adminId, 'post', `yearbook/${year}/publish`, { version: draft.version }).expect(200);
    const pub = await http(null, 'get', `yearbook/${year}`).expect(200);
    expect(pub.headers['cache-control']).toBe('private, no-store');
    expect(JSON.stringify(pub.body)).not.toContain('PRIVATE_');
    expect(pub.body.data.results).toHaveLength(1);
    for (const lang of ['zh-CN', 'zh-TW', 'en', 'ja', 'ko', 'fr', 'de', 'es'])
      await http(null, 'get', `yearbook/${year}?lang=${lang}`).expect(200);
    await db.client.team.update({ where: { id: teamId }, data: { status: 'DRAFT' } });
    const hidden = (await http(null, 'get', `yearbook/${year}`).expect(200)).body.data;
    expect(hidden.reviews).toHaveLength(0);
    expect(hidden.results).toHaveLength(0);
    expect(hidden.shows).toHaveLength(0);
    await http(null, 'get', `teams/${teamId}/annual-reviews/${year}`).expect(404);
    await db.client.team.update({ where: { id: teamId }, data: { status: 'PUBLISHED' } });
  });
  test('claimed team edits stay pending until publication; PDF, poster and deletion retain privacy', async () => {
    async function uploadCover(bytes: Buffer) {
      const upload = (
        await http(users[0], 'post', 'uploads/policy', {
          purpose: 'YEARBOOK_COVER',
          fileName: 'cover.png',
          contentType: 'image/png',
          size: bytes.length,
        }).expect(200)
      ).body.data;
      fileIds.push(upload.fileId);
      const form = new FormData();
      for (const [key, value] of Object.entries(upload.fields)) form.append(key, String(value));
      form.append('file', new Blob([new Uint8Array(bytes)], { type: 'image/png' }), 'cover.png');
      expect((await fetch(upload.uploadUrl, { method: 'POST', body: form })).ok).toBe(true);
      return upload;
    }
    const corrupt = await uploadCover(
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a+HkAAAAASUVORK5CYII=',
        'base64',
      ),
    );
    const rejected = await http(users[0], 'post', `uploads/${corrupt.fileId}/complete`).expect(400);
    expect(rejected.body.error.code).toBe('FILE_TYPE_NOT_ALLOWED');
    const upload = await uploadCover(
      await sharp({ create: { width: 640, height: 320, channels: 3, background: '#17384c' } })
        .png()
        .toBuffer(),
    );
    await http(users[0], 'post', `uploads/${upload.fileId}/complete`).expect(200);
    const row = (await http(adminId, 'get', 'annual-reviews/' + teamReviewId).expect(200)).body
      .data;
    const edit = {
      version: row.version,
      caption: '一起向前，留下共同的节奏。',
      coverFileId: upload.fileId,
    };
    const reviewedVersion = (await http(adminId, 'get', `yearbook/${year}`).expect(200)).body.data
      .version;
    await http(users[1], 'patch', `teams/${teamId}/annual-reviews/${year}`, edit).expect(403);
    await http(users[0], 'patch', `teams/${teamId}/annual-reviews/${year}`, edit).expect(200);
    await http(adminId, 'post', `yearbook/${year}/publish`, { version: reviewedVersion }).expect(
      409,
    );
    const before = (await http(null, 'get', `yearbook/${year}`).expect(200)).body.data;
    expect(before.reviews[0].caption).toBeUndefined();
    expect(before.reviews[0].cover).toBeUndefined();
    const preview = (await http(adminId, 'get', `yearbook/${year}`).expect(200)).body.data;
    expect(preview.reviews[0].caption).toBe(edit.caption);
    await http(adminId, 'post', `yearbook/${year}/publish`, { version: preview.version }).expect(
      200,
    );
    expect(
      (await http(null, 'get', `yearbook/${year}`).expect(200)).body.data.reviews[0].cover.id,
    ).toBe(upload.fileId);
    mkdirSync('.local/full-plan', { recursive: true });
    const pdf = await http(null, 'get', `yearbook/${year}/pdf`).expect(200);
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
    expect((await PDFDocument.load(pdf.body)).getPageCount()).toBeGreaterThanOrEqual(4);
    writeFileSync('.local/full-plan/yearbook-demo.pdf', pdf.body);
    const personal = await http(users[0], 'get', `me/annual-reviews/${year}/pdf`).expect(200);
    expect((await PDFDocument.load(personal.body)).getPageCount()).toBeGreaterThan(0);
    const poster = await http(users[0], 'get', `me/annual-reviews/${year}/poster`).expect(200);
    writeFileSync('.local/full-plan/annual-poster-demo.png', poster.body);
    await http(null, 'get', `me/annual-reviews/${year}/pdf`).expect(401);
    await db.client.user.update({ where: { id: users[0] }, data: { status: 'DELETION_PENDING' } });
    await db.client.accountDeletion.create({
      data: {
        id: ulid(),
        userId: users[0],
        status: 'PENDING',
        requestedAt: new Date(),
        scheduledAt: new Date(Date.now() - 1000),
      },
    });
    await app.get(AccountDeletion).completeDue();
    expect(
      await db.client.annualReview.count({ where: { subjectId: { in: [users[0], personId] } } }),
    ).toBe(0);
    expect(await db.client.file.count({ where: { id: upload.fileId } })).toBe(0);
    const book = (await http(adminId, 'get', `yearbook/${year}`).expect(200)).body.data;
    await http(adminId, 'post', `yearbook/${year}/hide`, {
      version: book.version,
      reason: '合成测试撤下',
    }).expect(200);
    await http(null, 'get', `yearbook/${year}`).expect(404);
    await db.client.role.update({ where: { id: roleId }, data: { permissions: [] } });
    await http(adminId, 'get', `yearbook/${year}`).expect(403);
  }, 60000);
});
