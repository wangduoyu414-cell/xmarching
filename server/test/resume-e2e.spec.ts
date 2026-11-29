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
import { ResponseContract } from './support/openapi-contract';
import { ContentPacks } from '../src/domain/ecosystem/content-packs';
import { PDFDocument } from 'pdf-lib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Opportunities } from '../src/domain/ecosystem/opportunities';
describe('resume evidence, private exports and certificate verification', () => {
  let app: INestApplication, db: Db, contract: ResponseContract, flags: FeatureFlag[];
  const admin = ulid(),
    role = ulid(),
    user = ulid(),
    outsider = ulid(),
    person = ulid(),
    team = ulid(),
    event = ulid(),
    season = ulid(),
    show = ulid(),
    credit = ulid(),
    result = ulid(),
    work = ulid(),
    expert = ulid(),
    course = ulid(),
    lesson = ulid(),
    opportunity = ulid(),
    application = ulid(),
    ua = 'resume-' + ulid();
  const keys = ['season', 'graph', 'operations', 'learning', 'matching'],
    users = [user, outsider],
    cookies: Record<string, string[]> = {};
  function http(
    who: string | null,
    method: 'get' | 'post' | 'patch' | 'put',
    path: string,
    body?: object,
    key = randomUUID(),
  ) {
    const back = who === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path;
    const req = request(app.getHttpServer())
      [method](url)
      .set('Cookie', who ? cookies[who] : [])
      .set({
        Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
        'User-Agent': ua,
        'Idempotency-Key': key,
      });
    if (body) req.send(body);
    if (path.endsWith('/file'))
      req.buffer(true).parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    return req.expect((res) => {
      if (res.status < 300 && !path.endsWith('/file'))
        contract.assert(method, url.split('?')[0], res);
    });
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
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
        displayName: 'Pack test',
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
        name: 'Pack test',
        permissions: [
          'ecosystem_season:read',
          'ecosystem_season:write',
          'ecosystem_graph:read',
          'ecosystem_graph:write',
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
          nickname: 'Pack participant',
          status: 'ACTIVE',
          isMinor: id === outsider,
          birthDate: new Date(id === outsider ? '2012-01-01' : '1990-01-01'),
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
    await db.client.person.create({
      data: {
        id: person,
        slug: ua.toLowerCase(),
        displayName: 'Confirmed performer',
        userId: user,
        expertId: expert,
        isMinor: false,
        visibility: 'PUBLIC',
        status: 'PUBLISHED',
      },
    });
    await db.client.team.create({
      data: {
        id: team,
        slug: team.toLowerCase(),
        name: { 'zh-CN': '参演队', en: 'Pack team' },
        country: 'CN',
        city: {},
        type: 'SCHOOL',
        socials: [],
        status: 'PUBLISHED',
      },
    });
    const years = (await db.client.season.findMany({ select: { year: true } })).map((s) => s.year);
    await db.client.season.create({
      data: {
        id: season,
        year: Array.from({ length: 150 }, (_, i) => 2050 + i).find((y) => !years.includes(y))!,
        name: { 'zh-CN': 'Pack season' },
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
        name: { 'zh-CN': '演出测试', en: 'Pack event' },
        summary: {},
        description: {},
        startAt: new Date(Date.now() - 2 * 86400000),
        endAt: new Date(Date.now() - 3600000),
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
    await db.client.show.create({
      data: {
        id: show,
        source: 'MANUAL',
        teamId: team,
        seasonId: season,
        title: { 'zh-CN': '演出节目', en: 'Pack show' },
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
        initiatedBy: 'SELF',
        initiatorUserId: user,
        confirmedAt: new Date(),
      },
    });
    await db.client.eventResult.create({
      data: {
        id: result,
        eventId: event,
        teamId: team,
        showId: show,
        place: 1,
        totalScore: 90,
        captions: [],
        published: true,
      },
    });
    await db.client.work.create({
      data: {
        id: work,
        eventId: event,
        teamId: team,
        seasonId: season,
        showId: show,
        title: { 'zh-CN': '演出作品', en: 'Pack work' },
        video: {},
        featured: false,
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    });
    for (const id of users)
      await db.client.teamMember.create({
        data: {
          id: ulid(),
          userId: id,
          teamId: team,
          role: 'MEMBER',
          status: 'CONFIRMED',
          joinMethod: 'INVITED',
          fromYear: 2026,
        },
      });
    await db.client.expert.create({
      data: {
        id: expert,
        name: { en: 'Test teacher' },
        photoFileId: ulid(),
        country: 'CN',
        city: {},
        specialties: [],
        title: {},
        featured: false,
        status: 'PUBLISHED',
      },
    });
    await db.client.course.create({
      data: {
        id: course,
        slug: course.toLowerCase(),
        track: 'MUSIC',
        level: 'BEGINNER',
        title: { en: 'Evidence course', 'zh-CN': 'Course' },
        teacherId: expert,
        status: 'PUBLISHED',
        publishedAt: new Date(Date.now() - 86400000),
      },
    });
    await db.client.lesson.create({
      data: { id: lesson, courseId: course, title: { en: 'Lesson' }, video: {}, durationSec: 60 },
    });
    await db.client.lessonProgress.create({
      data: {
        userId: user,
        lessonId: lesson,
        courseId: course,
        completed: true,
        positionSec: 60,
        durationSec: 60,
      },
    });
    await db.client.verification.create({
      data: {
        id: ulid(),
        subjectType: 'USER',
        subjectId: user,
        applicantId: user,
        type: 'REAL_NAME',
        evidenceFileIds: [],
        status: 'APPROVED',
      },
    });
    await db.client.opportunity.create({
      data: {
        id: opportunity,
        posterType: 'TEAM',
        posterId: team,
        type: 'BAND_RECRUIT',
        title: 'Confirmed recruitment',
        description: 'Test',
        requirements: 'Test',
        regionCode: 'CN-BJ',
        startsAt: new Date(),
        endsAt: new Date(Date.now() + 86400000),
        deadline: new Date(Date.now() + 3600000),
        status: 'CLOSED',
      },
    });
    await db.client.opportunityApplication.create({
      data: {
        id: application,
        opportunityId: opportunity,
        opportunityVersion: 1,
        applicantUserId: user,
        resumeSnapshot: [],
        message: 'Test',
        attachments: [],
        status: 'ACCEPTED',
        resumeConfirmedAt: new Date(),
        resumeVisibility: 'PRIVATE',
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
      const exports = await db.client.resumeExport.findMany({ where: { userId: { in: users } } });
      await db.client.activityEvent.deleteMany({
        where: { targetId: { in: exports.map((e) => e.id) } },
      });
      await db.client.verifyCode.deleteMany({ where: { issuedTo: { in: users } } });
      await db.client.resumeExport.deleteMany({ where: { userId: { in: users } } });
      await db.client.resumeCertificate.deleteMany({ where: { userId: { in: users } } });
      await db.client.resumePrivacy.deleteMany({ where: { userId: { in: users } } });
      await db.client.opportunityApplication.deleteMany({ where: { opportunityId: opportunity } });
      await db.client.opportunity.deleteMany({ where: { id: opportunity } });
      await db.client.lessonProgress.deleteMany({ where: { userId: { in: users } } });
      await db.client.lesson.deleteMany({ where: { id: lesson } });
      await db.client.course.deleteMany({ where: { id: course } });
      await db.client.expert.deleteMany({ where: { id: expert } });
      await db.client.teamMember.deleteMany({ where: { userId: { in: users } } });
      await db.client.verification.deleteMany({ where: { subjectId: { in: users } } });
      await db.client.opsTask.deleteMany({ where: { refId: event } });
      await db.client.participationCard.deleteMany({ where: { eventId: event } });
      await db.client.contentPack.deleteMany({ where: { eventId: event } });
      await db.client.work.deleteMany({ where: { id: work } });
      await db.client.eventResult.deleteMany({ where: { eventId: event } });
      await db.client.credit.deleteMany({ where: { showId: show } });
      await db.client.show.deleteMany({ where: { id: show } });
      await db.client.event.deleteMany({ where: { id: event } });
      await db.client.season.deleteMany({ where: { id: season } });
      await db.client.team.deleteMany({ where: { id: team } });
      await db.client.person.deleteMany({ where: { id: person } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.userPersona.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.auditLog.deleteMany({ where: { OR: [{ ua }, { adminId: admin }] } });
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
  test('source aggregation, private PDF and poster, opt-in publicity and revocation', async () => {
    await app.get(ContentPacks).generateDue();
    const pack = (await http(admin, 'get', `events/${event}/content-pack`).expect(200)).body.data;
    await http(admin, 'post', `events/${event}/content-pack/publish`, {
      version: pack.version,
    }).expect(200);
    const own = (await http(user, 'get', 'me/resume?lang=en').expect(200)).body.data;
    expect(own.items.map((i: { kind: string }) => i.kind)).toEqual(
      expect.arrayContaining([
        'TEAM_MEMBER',
        'CREDIT',
        'RESULT',
        'COURSE',
        'TEACHING',
        'VERIFICATION',
        'OPPORTUNITY',
        'PARTICIPATION_CARD',
      ]),
    );
    const member = own.items.find((i: { kind: string }) => i.kind === 'TEAM_MEMBER');
    await http(user, 'patch', `me/resume/items/${member.key}`, {
      visibility: 'PRIVATE',
      version: member.version,
    }).expect(200);
    await http(user, 'patch', `me/resume/items/${member.key}`, {
      visibility: 'PUBLIC',
      version: member.version,
    }).expect(409);
    const publicResume = (await http(null, 'get', `people/${person}/resume`).expect(200)).body.data;
    expect(publicResume.items.some((i: { id: string }) => i.id === member.id)).toBe(false);
    expect(
      (await db.client.$transaction((tx) => app.get(Opportunities).snapshot(tx, user))).some(
        (i) => i.id === member.id || i.id === application,
      ),
    ).toBe(false);
    const minorResume = (await http(outsider, 'get', 'me/resume').expect(200)).body.data;
    expect(minorResume.maxVisibility).toBe('TEAM');
    const minorMember = minorResume.items.find((i: { kind: string }) => i.kind === 'TEAM_MEMBER');
    await http(outsider, 'patch', `me/resume/items/${minorMember.key}`, {
      visibility: 'PUBLIC',
      version: minorMember.version,
    }).expect(403);
    await http(admin, 'post', 'resume-certificates', {
      userId: user,
      sourceKey: 'COURSE:missing',
      title: 'Invalid',
      reason: 'Test',
    }).expect(400);
    const certificate = (
      await http(admin, 'post', 'resume-certificates', {
        userId: user,
        sourceKey: 'COURSE:' + course,
        title: 'Verified course completion',
        reason: 'Checked current lesson completion',
      }).expect(200)
    ).body.data;
    const english = (await http(user, 'get', 'me/resume?lang=en').expect(200)).body.data;
    expect(english.items.some((i: { id: string }) => i.id === certificate.id)).toBe(true);
    const certKey = 'CERTIFICATE:' + certificate.id,
      key = randomUUID(),
      input = {
        itemKeys: [certKey, 'COURSE:' + course],
        format: 'PDF',
        visibility: 'PRIVATE',
        lang: 'en',
      };
    const pdf = (await http(user, 'post', 'me/resume/exports', input, key).expect(200)).body.data;
    expect(
      (await http(user, 'post', 'me/resume/exports', input, key).expect(200)).body.data.id,
    ).toBe(pdf.id);
    const binary = await http(user, 'get', `me/resume/exports/${pdf.id}/file`).expect(200);
    expect(binary.headers['content-type']).toContain('application/pdf');
    expect((await PDFDocument.load(binary.body)).getPageCount()).toBeGreaterThan(1);
    mkdirSync('.local/full-plan', { recursive: true });
    writeFileSync('.local/full-plan/resume-sample.pdf', binary.body);
    const verified = (await http(null, 'get', 'verify/' + pdf.verifyCode).expect(200)).body.data;
    expect(verified.valid).toBe(true);
    expect(verified.displayName).not.toBe(own.displayName);
    const poster = (
      await http(user, 'post', 'me/resume/exports', { ...input, format: 'POSTER' }).expect(200)
    ).body.data;
    const png = await http(user, 'get', `me/resume/exports/${poster.id}/file`).expect(200);
    expect(png.headers['content-type']).toContain('image/png');
    expect(png.body.subarray(1, 4).toString()).toBe('PNG');
    writeFileSync('.local/full-plan/resume-sample.png', png.body);
    await http(outsider, 'get', `me/resume/exports/${pdf.id}/file`).expect(404);
    await http(null, 'get', `me/resume/exports/${pdf.id}/file`).expect(401);
    const cert = english.items.find((i: { key: string }) => i.key === certKey);
    await http(user, 'patch', `me/resume/items/${certKey}`, {
      visibility: 'PUBLIC',
      version: cert.version,
    }).expect(200);
    const pub = (
      await http(user, 'post', 'me/resume/exports', {
        itemKeys: [certKey],
        format: 'PDF',
        visibility: 'PUBLIC',
      }).expect(200)
    ).body.data;
    expect(
      (await http(null, 'get', 'verify/' + pub.verifyCode).expect(200)).body.data.displayName,
    ).toBe(own.displayName);
    const card = own.items.find((i: { kind: string }) => i.kind === 'PARTICIPATION_CARD');
    await http(user, 'patch', `me/resume/items/${card.key}`, {
      visibility: 'PUBLIC',
      version: card.version,
    }).expect(200);
    expect(
      (await http(user, 'get', `participation-cards/${card.id}`).expect(200)).body.data.visibility,
    ).toBe('PUBLIC');
    await db.client.lessonProgress.update({
      where: { userId_lessonId: { userId: user, lessonId: lesson } },
      data: { completed: false },
    });
    expect((await http(null, 'get', 'verify/' + pub.verifyCode).expect(200)).body.data.valid).toBe(
      false,
    );
    await http(user, 'get', `me/resume/exports/${pub.id}/file`).expect(409);
    const fresh = (
      await http(user, 'post', 'me/resume/exports', {
        itemKeys: ['CREDIT:' + credit],
        format: 'POSTER',
        visibility: 'PRIVATE',
      }).expect(200)
    ).body.data;
    await http(user, 'post', `me/resume/exports/${fresh.id}/revoke`).expect(200);
    expect(
      (await http(null, 'get', 'verify/' + fresh.verifyCode).expect(200)).body.data.status,
    ).toBe('REVOKED');
    await http(admin, 'post', `resume-certificates/${certificate.id}/revoke`, {
      version: certificate.version,
      reason: 'Course evidence withdrawn',
    }).expect(200);
    await db.client.featureFlag.update({ where: { key: 'graph' }, data: { enabled: false } });
    await http(user, 'get', 'me/resume').expect(403);
  });
});
