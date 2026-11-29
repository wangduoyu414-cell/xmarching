import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Providers } from '../src/infra/providers';
import { Sessions } from '../src/domain/auth/sessions';
import { FeatureFlag } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';
import { ShareCardDto } from '../src/domain/ecosystem/graph.dto';
import { sha256 } from '../src/common/crypto';

describe('follows, private poster storage, public verification and attribution', () => {
  let app: INestApplication, db: Db, contract: ResponseContract;
  const userId = ulid(),
    adminId = ulid(),
    roleId = ulid(),
    teamId = ulid(),
    eventId = ulid(),
    seasonId = ulid(),
    resultId = ulid(),
    personId = ulid(),
    gearId = ulid(),
    gearCategory = ulid(),
    postId = ulid(),
    spaceId = ulid(),
    annualId = ulid();
  const cookies: Record<string, string[]> = {};
  let flags: FeatureFlag[] = [],
    card: ShareCardDto;
  async function issue(typ: 'user' | 'admin', id: string) {
    cookies[typ] = [];
    await app.get(Sessions).issue(
      typ,
      id,
      {
        cookie(name: string, value: string) {
          cookies[typ].push(name + '=' + value);
          return this;
        },
      } as Response,
      '127.0.0.1',
      'sharing-e2e',
    );
  }
  function http(
    method: 'get' | 'post' | 'put' | 'delete',
    path: string,
    who = 'user',
    body?: object,
    key = randomUUID(),
  ) {
    let req = request(app.getHttpServer())
      [method](path)
      .set('Cookie', cookies[who] ?? [])
      .set({
        Origin: who === 'admin' ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': who === 'admin' ? 'xmarching-admin' : 'xmarching-web',
        'Idempotency-Key': key,
        'User-Agent': 'sharing-e2e',
      });
    if (body) req = req.send(body);
    return req.expect((res) => {
      if (res.status < 300) contract.assert(method, path, res);
    });
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    await db.client.user.create({
      data: {
        id: userId,
        nickname: 'Sharing test',
        status: 'ACTIVE',
        isMinor: false,
        birthDate: new Date('1990-01-01'),
        locale: 'zh-CN',
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
      },
    });
    const legal = await db.client.page.findMany({
      where: { key: { in: ['USER_AGREEMENT', 'PRIVACY_POLICY'] } },
    });
    await db.client.consent.createMany({
      data: legal.map((page) => ({
        id: ulid(),
        userId,
        docKey: page.key as 'USER_AGREEMENT' | 'PRIVACY_POLICY',
        version: page.currentVersion,
        locale: 'zh-CN',
        acceptedAt: new Date(),
        ip: '127.0.0.1',
        ua: 'sharing-e2e',
      })),
    });
    await db.client.admin.create({
      data: {
        id: adminId,
        username: 'share_' + adminId,
        displayName: 'Sharing test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: roleId,
        code: 'share_' + roleId,
        name: 'Sharing test',
        permissions: ['ecosystem_graph:read', 'ecosystem_graph:write', 'revenue:read'],
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId, roleId } });
    const years = (await db.client.season.findMany()).map((s) => s.year);
    await db.client.season.create({
      data: {
        id: seasonId,
        year: Array.from({ length: 150 }, (_, i) => 2050 + i).find((y) => !years.includes(y))!,
        name: {},
        notice: {},
        scheduleNote: {},
        isCurrent: false,
        status: 'PUBLISHED',
      },
    });
    await db.client.team.create({
      data: {
        id: teamId,
        slug: 'share-' + teamId.toLowerCase(),
        name: { 'zh-CN': '同拍乐团（测试）' },
        country: 'CN',
        city: {},
        type: 'OTHER',
        socials: [],
        status: 'PUBLISHED',
      },
    });
    await db.client.event.create({
      data: {
        id: eventId,
        slug: 'share-' + eventId.toLowerCase(),
        seasonId,
        name: { 'zh-CN': '公开赛事（测试）' },
        summary: {},
        description: {},
        startAt: new Date(),
        endAt: new Date(),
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
        publishedAt: new Date(),
      },
    });
    await db.client.eventResult.create({
      data: {
        id: resultId,
        eventId,
        teamId,
        place: 1,
        totalScore: 90,
        captions: [],
        published: true,
      },
    });
    await db.client.person.create({
      data: {
        id: personId,
        slug: 'share-' + personId.toLowerCase(),
        displayName: 'Private student',
        status: 'PUBLISHED',
        visibility: 'PUBLIC',
        isMinor: true,
      },
    });
    flags = await db.client.featureFlag.findMany({
      where: { key: { in: ['graph', 'analytics', 'community', 'gear', 'yearbook'] } },
    });
    await db.client.featureFlag.updateMany({
      where: { key: { in: ['graph', 'analytics', 'community', 'gear', 'yearbook'] } },
      data: { enabled: false },
    });
    await app.init();
    contract = new ResponseContract(document(app));
    await issue('user', userId);
    await issue('admin', adminId);
  });
  afterAll(async () => {
    try {
      const shares = await db.client.shareCard.findMany({
        where: { createdBy: { in: [userId, adminId] } },
      });
      const codes = shares.map((s) => s.sourceCode);
      const files = await db.client.file.findMany({
        where: { ownerId: { in: [userId, adminId] }, purpose: 'SHARE_POSTER' },
      });
      for (const f of files) await app.get(Providers).storage.deleteObject('PRIVATE', f.objectKey);
      await db.client.marketingVisit.deleteMany({ where: { code: { in: codes } } });
      await db.client.marketingSignal.deleteMany({ where: { code: { in: codes } } });
      await db.client.marketingSource.deleteMany({ where: { code: { in: codes } } });
      await db.client.verifyCode.deleteMany({
        where: { targetId: { in: [teamId, resultId, personId, gearId, postId, annualId] } },
      });
      await db.client.shareCard.deleteMany({ where: { id: { in: shares.map((s) => s.id) } } });
      await db.client.file.deleteMany({ where: { id: { in: files.map((f) => f.id) } } });
      await db.client.follow.deleteMany({ where: { userId } });
      await db.client.activityEvent.deleteMany({
        where: { OR: [{ userId }, { targetId: resultId }] },
      });
      await db.client.yearbook.deleteMany({ where: { year: 1902, updatedBy: adminId } });
      await db.client.annualReview.deleteMany({ where: { id: annualId } });
      await db.client.communityPost.deleteMany({ where: { id: postId } });
      await db.client.space.deleteMany({ where: { id: spaceId } });
      await db.client.gearModel.deleteMany({ where: { id: gearId } });
      await db.client.gearCategory.deleteMany({ where: { id: gearCategory } });
      await db.client.eventResult.deleteMany({ where: { id: resultId } });
      await db.client.event.deleteMany({ where: { id: eventId } });
      await db.client.team.deleteMany({ where: { id: teamId } });
      await db.client.person.deleteMany({ where: { id: personId } });
      await db.client.season.deleteMany({ where: { id: seasonId } });
      await db.client.userSession.deleteMany({ where: { userId } });
      await db.client.consent.deleteMany({ where: { userId } });
      await db.client.user.deleteMany({ where: { id: userId } });
      await db.client.auditLog.deleteMany({ where: { ua: 'sharing-e2e' } });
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
  test('new follows default off; legacy event follow still works and shares one unique row', async () => {
    await http('post', '/api/v1/follows', 'user', {
      targetType: 'TEAM',
      targetId: teamId,
      level: 'DIGEST',
    }).expect(403);
    await http('get', '/api/admin/v1/follows', 'user').expect(401);
    await http('put', '/api/v1/events/' + eventId + '/follow').expect(200);
    expect(
      await db.client.follow.count({ where: { userId, targetId: eventId, level: 'INSTANT' } }),
    ).toBe(1);
    await db.client.featureFlag.updateMany({
      where: { key: { in: ['graph', 'analytics', 'community', 'gear', 'yearbook'] } },
      data: { enabled: true },
    });
    await http('post', '/api/v1/follows', 'user', {
      targetType: 'EVENT',
      targetId: eventId,
      level: 'DIGEST',
    }).expect(200);
    expect(await db.client.follow.count({ where: { userId, targetId: eventId } })).toBe(1);
    expect(
      (await http('get', '/api/v1/events/' + eventId + '/follow').expect(200)).body.data,
    ).toEqual({ following: true, followers: 1 });
    await http('get', '/api/v1/me/followed-events').expect(200);
    await http('get', '/api/v1/me/follows').expect(200);
    await http('delete', '/api/v1/events/' + eventId + '/follow').expect(200);
    expect(await db.client.follow.count({ where: { userId } })).toBe(0);
  });
  test('poster issuance rejects minors, unpublished results and wrong templates', async () => {
    await http('post', '/api/v1/share-cards', 'user', {
      targetType: 'PERSON',
      targetId: personId,
      template: 'ARCHIVE',
    }).expect(404);
    await db.client.eventResult.update({ where: { id: resultId }, data: { published: false } });
    await http('post', '/api/v1/share-cards', 'user', {
      targetType: 'PARTICIPATION_CARD',
      targetId: resultId,
      template: 'PARTICIPATION',
    }).expect(404);
    await db.client.eventResult.update({ where: { id: resultId }, data: { published: true } });
    await http('post', '/api/v1/share-cards', 'user', {
      targetType: 'TEAM',
      targetId: teamId,
      template: 'PARTICIPATION',
    })
      .expect(400)
      .expect((res) => expect(res.body.error.code).toBe('VALIDATION_FAILED'));
  });
  test('one idempotent card uploads PNG, QR destination records a deduplicated attributed visit', async () => {
    const key = randomUUID(),
      body = { targetType: 'PARTICIPATION_CARD', targetId: resultId, template: 'PARTICIPATION' };
    card = (await http('post', '/api/v1/share-cards', 'user', body, key).expect(200)).body.data;
    expect(
      (await http('post', '/api/v1/share-cards', 'user', body, key).expect(200)).body.data.id,
    ).toBe(card.id);
    const image = await fetch(card.file.url!);
    expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toContain('image/png');
    await writeFile(
      '.local/full-plan/share-poster-sample.png',
      Buffer.from(await image.arrayBuffer()),
    );
    await writeFile('.local/full-plan/share-poster-url.txt', card.shareUrl);
    const opened = await request(app.getHttpServer())
      .get(new URL(card.shareUrl).pathname)
      .expect(302);
    expect(opened.headers.location).toContain(
      '/verify/' + card.verifyCode + '?source=' + card.sourceCode,
    );
    const cookie = opened.headers['set-cookie'][0].split(';')[0];
    await request(app.getHttpServer())
      .get(new URL(card.shareUrl).pathname)
      .set('Cookie', cookie)
      .expect(302);
    expect(await db.client.marketingVisit.count({ where: { code: card.sourceCode } })).toBe(1);
    expect(
      await db.client.marketingVisit.findUnique({
        where: { tokenHash: sha256(cookie.split('=')[1]) },
      }),
    ).toMatchObject({ code: card.sourceCode });
    expect(
      (await http('get', '/api/v1/verify/' + card.verifyCode, 'anon').expect(200)).body.data,
    ).toMatchObject({
      valid: true,
      targetId: resultId,
      status: 'ACTIVE',
      source: '公开赛事（测试） · 已发布参演记录',
    });
    expect(
      await db.client.activityEvent.count({ where: { targetId: resultId, type: 'share_created' } }),
    ).toBe(1);
    expect(
      await db.client.activityEvent.count({
        where: { targetId: resultId, type: 'verify_scanned' },
      }),
    ).toBe(1);
    await http('get', '/api/admin/v1/stats/sources', 'admin').expect(200);
  });
  test('visibility changes invalidate verification; revocation removes downloads and redirects', async () => {
    await db.client.team.update({ where: { id: teamId }, data: { status: 'DRAFT' } });
    expect(
      (await http('get', '/api/v1/verify/' + card.verifyCode, 'anon').expect(200)).body.data,
    ).toEqual({ valid: false, targetType: 'UNAVAILABLE', status: 'UNAVAILABLE' });
    await request(app.getHttpServer()).get(new URL(card.shareUrl).pathname).expect(404);
    await db.client.team.update({ where: { id: teamId }, data: { status: 'PUBLISHED' } });
    await http('get', '/api/admin/v1/share-cards', 'admin').expect(200);
    expect(
      (
        await http(
          'get',
          '/api/admin/v1/share-targets?targetType=PARTICIPATION_CARD',
          'admin',
        ).expect(200)
      ).body.data.items,
    ).toContainEqual(expect.objectContaining({ id: resultId }));
    await http('get', '/api/admin/v1/verify-codes', 'admin').expect(200);
    await http('post', '/api/admin/v1/verify-codes/' + card.verifyCode + '/revoke', 'admin', {
      reason: '撤销测试',
    }).expect(200);
    const result = (await http('get', '/api/v1/verify/' + card.verifyCode, 'anon').expect(200)).body
      .data;
    expect(result).toMatchObject({ valid: false, status: 'REVOKED' });
    expect(result.targetId).toBeUndefined();
    expect(await db.client.file.findUnique({ where: { id: card.file.id } })).toMatchObject({
      status: 'DELETED',
    });
    await request(app.getHttpServer()).get(new URL(card.shareUrl).pathname).expect(404);
  });
  test('equipment, public posts and published team annual reviews share and revoke with their sources', async () => {
    await db.client.featureFlag.updateMany({
      where: { key: { in: ['graph', 'community', 'gear', 'yearbook'] } },
      data: { enabled: true },
    });
    await db.client.team.update({ where: { id: teamId }, data: { status: 'PUBLISHED' } });
    await db.client.gearCategory.create({
      data: { id: gearCategory, code: gearCategory, name: { 'zh-CN': '分享装备' } },
    });
    await db.client.gearModel.create({
      data: {
        id: gearId,
        slug: 'share-' + gearId.toLowerCase(),
        name: { 'zh-CN': '公开装备' },
        categoryCode: gearCategory,
        specs: [],
        imageFileIds: [],
        status: 'PUBLISHED',
      },
    });
    await db.client.space.create({
      data: {
        id: spaceId,
        code: spaceId,
        name: 'Share fixture',
        kind: 'TEAM',
        scopeType: 'TEAM',
        scopeId: teamId,
        tier: 'PUBLIC',
      },
    });
    await db.client.communityPost.create({
      data: {
        id: postId,
        spaceId,
        authorUserId: userId,
        type: 'UPDATE',
        title: '公开帖子',
        body: '公开正文',
        personaSnapshot: {},
        structured: {},
        fileIds: [],
        visibility: 'PUBLIC',
        status: 'PUBLISHED',
      },
    });
    await db.client.annualReview.create({
      data: {
        id: annualId,
        subjectType: 'TEAM',
        subjectId: teamId,
        year: 1902,
        data: {},
        generatedAt: new Date(),
      },
    });
    await http('post', '/api/admin/v1/share-cards', 'admin', {
      targetType: 'ANNUAL_REVIEW',
      targetId: annualId,
      template: 'ARCHIVE',
    }).expect(404);
    await db.client.yearbook.create({
      data: {
        year: 1902,
        entries: [{ id: annualId }],
        publishedAt: new Date(),
        updatedBy: adminId,
      },
    });
    for (const [targetType, targetId] of [
      ['GEAR', gearId],
      ['POST', postId],
      ['ANNUAL_REVIEW', annualId],
    ]) {
      const result = (
        await http('post', '/api/admin/v1/share-cards', 'admin', {
          targetType,
          targetId,
          template: 'ARCHIVE',
        }).expect(200)
      ).body.data;
      const verification = (
        await http('get', '/api/v1/verify/' + result.verifyCode, 'anon').expect(200)
      ).body.data;
      expect(verification.valid).toBe(true);
      if (targetType === 'ANNUAL_REVIEW')
        expect(verification.sourcePath).toBe('/community/yearbook/1902');
      if (targetType === 'GEAR')
        await db.client.gearModel.update({ where: { id: gearId }, data: { status: 'DRAFT' } });
      if (targetType === 'POST')
        await db.client.communityPost.update({
          where: { id: postId },
          data: { visibility: 'PRIVATE' },
        });
      if (targetType === 'ANNUAL_REVIEW')
        await db.client.yearbook.update({ where: { year: 1902 }, data: { publishedAt: null } });
      expect(
        (await http('get', '/api/v1/verify/' + result.verifyCode, 'anon').expect(200)).body.data
          .valid,
      ).toBe(false);
      await request(app.getHttpServer()).get(new URL(result.shareUrl).pathname).expect(404);
    }
  }, 30000);
});
