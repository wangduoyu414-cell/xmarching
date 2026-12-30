import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { createHmac } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Sessions } from '../src/domain/auth/sessions';
import { EventFollows } from '../src/domain/events/event-follows';
import { decrypt } from '../src/common/crypto';
import { Env } from '../src/config/env';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';

/**
 * 2026-11 revamp: online courses, activity sign-ups, team popularity voting, award tiers,
 * followed events with reminders, season documents and the shared discipline dictionary.
 */
describe('learning, season and team revamp', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    admin: string[],
    seasonId: string,
    seasonYear: number;
  const users: string[][] = [],
    userIds: string[] = [];
  const run = ulid(),
    back = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' },
    front = { Origin: 'http://localhost:3001', 'X-Requested-With': 'xmarching-web' },
    created: { courses: string[]; articles: string[]; events: string[]; teams: string[] } = {
      courses: [],
      articles: [],
      events: [],
      teams: [],
    };
  const adminPost = (path: string) =>
    api
      .post('/api/admin/v1/' + path)
      .set(back)
      .set('Cookie', admin);
  const userPost = (path: string, i = 0) =>
    api
      .post('/api/v1/' + path)
      .set(front)
      .set('Cookie', users[i]);
  const callback = (videoId: string) => {
    const body = JSON.stringify({ videoId, status: 'READY' });
    return api
      .post('/api/internal/vod/callback')
      .set('Content-Type', 'application/json')
      .set(
        'x-signature',
        createHmac('sha256', process.env.VOD_CALLBACK_SECRET!).update(body).digest('hex'),
      )
      .send(body);
  };
  async function session(type: 'user' | 'admin', id: string) {
    const values: string[] = [];
    await app
      .get(Sessions)
      .issue(
        type,
        id,
        { cookie: (n: string, v: string) => values.push(`${n}=${v}`) } as unknown as Response,
        '127.0.0.1',
        'revamp test',
      );
    return values;
  }
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = 'revamp_' + run.slice(-12);
    process.env.ADMIN_BOOTSTRAP_PASSWORD = 'RevampTestPassword123';
    process.env.VOD_CALLBACK_SECRET = 'Revamp-callback-test-secret-only';
    process.env.VOD_MOCK_HLS_URL = '';
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    await app.init();
    api = contractRequest(app);
    const a = await db.client.admin.update({
      where: { username: process.env.ADMIN_BOOTSTRAP_USERNAME },
      data: { mustChangePassword: false },
    });
    admin = await session('admin', a.id);
    for (let i = 0; i < 2; i++) {
      const id = ulid(),
        email = `revamp-${run.toLowerCase()}-${i}@example.test`;
      await db.client.user.create({
        data: {
          id,
          nickname: 'Learner ' + i,
          locale: 'zh-CN',
          status: 'ACTIVE',
          isMinor: false,
          email,
          verifiedEmailKey: email,
          emailVerifiedAt: new Date(),
          phone: '1380000' + String(1000 + i),
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      await db.client.consent.createMany({
        data: ['USER_AGREEMENT', 'PRIVACY_POLICY'].map((docKey) => ({
          id: ulid(),
          userId: id,
          docKey: docKey as 'USER_AGREEMENT' | 'PRIVACY_POLICY',
          version: 1,
          locale: 'zh-CN',
          acceptedAt: new Date(),
          ip: '127.0.0.1',
          ua: 'revamp test',
        })),
      });
      userIds.push(id);
      users.push(await session('user', id));
    }
    seasonId = ulid();
    const used = (await db.client.season.findMany()).map((s) => s.year);
    seasonYear = [...Array(200)].map((_, i) => 2100 + i).find((y) => !used.includes(y))!;
    await db.client.season.create({
      data: {
        id: seasonId,
        year: seasonYear,
        name: { 'zh-CN': '测试赛季', en: 'Test season' },
        notice: {},
        scheduleNote: {},
        isCurrent: false,
        status: 'PUBLISHED',
      },
    });
  });
  afterAll(async () => {
    if (db) {
      await db.client.lessonProgress.deleteMany({ where: { userId: { in: userIds } } });
      await db.client.lesson.deleteMany({ where: { courseId: { in: created.courses } } });
      await db.client.course.deleteMany({ where: { id: { in: created.courses } } });
      await db.client.enrollment.deleteMany({ where: { articleId: { in: created.articles } } });
      await db.client.article.deleteMany({ where: { id: { in: created.articles } } });
      await db.client.favorite.deleteMany({ where: { userId: { in: userIds } } });
      await db.client.eventNotice.deleteMany({ where: { eventId: { in: created.events } } });
      await db.client.voteItem.deleteMany({ where: { teamId: { in: created.teams } } });
      await db.client.eventResult.deleteMany({ where: { eventId: { in: created.events } } });
      await db.client.eventScheduleItem.deleteMany({ where: { eventId: { in: created.events } } });
      await db.client.registration.deleteMany({ where: { targetId: { in: created.events } } });
      await db.client.event.deleteMany({ where: { id: { in: created.events } } });
      await db.client.team.deleteMany({ where: { id: { in: created.teams } } });
      await db.client.seasonDocument.deleteMany({ where: { seasonId } });
      await db.client.season.deleteMany({ where: { id: seasonId } });
    }
    await app?.close();
  });

  test('discipline dictionary marks course tracks and renames are migrated', async () => {
    const list = (await api.get('/api/v1/expert-specialties').expect(200)).body.data as {
      code: string;
      name: string;
      track: boolean;
    }[];
    const tracks = list.filter((s) => s.track).map((s) => s.code);
    expect(tracks).toEqual(
      expect.arrayContaining(['MARCHING', 'COLOR_GUARD', 'PERCUSSION', 'DRILL_DESIGN']),
    );
    expect(list.find((s) => s.code === 'DRILL_DESIGN')?.name).toBe('行进编导');
    expect(list.find((s) => s.code === 'CONDUCTING')?.name).toBe('行进指挥');
  });

  test('a course is published only with a ready lesson, plays with a watermark and one device at a time', async () => {
    const slug = 'test-course-' + run.toLowerCase().slice(-8);
    const course = (
      await adminPost('courses')
        .send({
          slug,
          track: 'COLOR_GUARD',
          level: 'BEGINNER',
          title: { 'zh-CN': '行进旗舞初级', en: 'Color guard basics' },
          access: 'MEMBER',
        })
        .expect(201)
    ).body.data;
    created.courses.push(course.id);
    await adminPost('courses')
      .send({
        slug: slug + '-x',
        track: 'VISUAL',
        level: 'BEGINNER',
        title: { 'zh-CN': '不是课程方向', en: 'Not a track' },
      })
      .expect(400);
    await adminPost(`courses/${course.id}/publish`).expect(400);
    const lesson = (
      await adminPost('lessons')
        .send({ courseId: course.id, title: { 'zh-CN': '第一课：持旗', en: 'Lesson 1' } })
        .expect(201)
    ).body.data;
    const preview = (
      await adminPost('lessons')
        .send({
          courseId: course.id,
          title: { 'zh-CN': '试看：认识旗舞', en: 'Preview' },
          freePreview: true,
        })
        .expect(201)
    ).body.data;
    for (const id of [lesson.id, preview.id]) {
      const auth = (
        await adminPost(`lessons/${id}/video/upload-auth`)
          .send({ fileName: 'lesson.mp4', size: 1000 })
          .expect(200)
      ).body.data;
      await callback(auth.videoId).expect(204);
    }
    await adminPost(`courses/${course.id}/publish`).expect(200);

    const catalog = (await api.get('/api/v1/courses/catalog').expect(200)).body.data;
    expect(catalog.levels).toEqual(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']);
    expect(catalog.courses).toContainEqual(expect.objectContaining({ slug, catalogReady: false }));

    const anonymous = (await api.get('/api/v1/courses/' + slug).expect(200)).body.data;
    expect(anonymous.accessState).toBe('LOGIN_REQUIRED');
    expect(anonymous).not.toHaveProperty('catalogReady');
    expect(anonymous.lessons).toHaveLength(2);
    await api.post(`/api/v1/lessons/${lesson.id}/play`).set(front).expect(401);

    const mine = (
      await api
        .get('/api/v1/courses/' + slug)
        .set('Cookie', users[0])
        .expect(200)
    ).body.data;
    expect(mine.accessState).toBe('MEMBERSHIP_REQUIRED');
    const denied = await userPost(`lessons/${lesson.id}/play`).expect(403);
    expect(denied.body.error.code).toBe('MEMBERSHIP_REQUIRED');

    const first = (await userPost(`lessons/${preview.id}/play`).expect(200)).body.data;
    expect(first.mode).toBe('HLS');
    expect(first.hlsUrl).toContain('.m3u8');
    expect(first.watermark).toContain('Learner 0');
    expect(first.watermark).toContain('*1000');
    await userPost(`lessons/${preview.id}/progress`)
      .send({ playToken: first.playToken, positionSec: 2 })
      .expect(200);
    // Starting on a second device invalidates the first device's token.
    const second = (await userPost(`lessons/${preview.id}/play`).expect(200)).body.data;
    const taken = await userPost(`lessons/${preview.id}/progress`)
      .send({ playToken: first.playToken, positionSec: 3 })
      .expect(409);
    expect(taken.body.error.code).toBe('PLAYBACK_TAKEN_OVER');
    const done = (
      await userPost(`lessons/${preview.id}/progress`)
        .send({ playToken: second.playToken, positionSec: 4 })
        .expect(200)
    ).body.data;
    expect(done.completed).toBe(true);
    const learning = (await api.get('/api/v1/me/learning').set('Cookie', users[0]).expect(200)).body
      .data;
    expect(learning[0].course.slug).toBe(slug);
    expect(learning[0].completedLessons).toBe(1);

    // A member can watch the whole course.
    const level = await db.client.membershipLevel.findFirstOrThrow({ where: { deletedAt: null } });
    await db.client.membership.create({
      data: {
        id: ulid(),
        userId: userIds[0],
        levelId: level.id,
        type: 'INDIVIDUAL',
        role: 'ENTHUSIAST',
        idType: 'ID_CARD',
        idNumberKeyVersion: 1,
        country: 'CN',
        region: '浙江',
        occupation: '教师',
        consentVersions: {},
        status: 'APPROVED',
        validFrom: new Date(Date.now() - 1000),
        memberNo: 'XM-T-' + run.slice(-8),
        submittedAt: new Date(),
      },
    });
    await userPost(`lessons/${lesson.id}/play`).expect(200);
    await db.client.membership.deleteMany({ where: { userId: userIds[0] } });
  });

  test('training sign-ups count people against the quota and keep ID numbers encrypted', async () => {
    const category = await db.client.articleCategory.findFirstOrThrow({
      where: { channel: 'LEARNING' },
    });
    const article = (
      await adminPost('articles')
        .send({
          slug: 'study-tour-' + run.toLowerCase().slice(-8),
          categoryCode: category.code,
          title: { 'zh-CN': '日本研学', en: 'Study tour' },
          summary: { 'zh-CN': '研学', en: 'Study tour' },
          content: { 'zh-CN': '<p>行程</p>', en: '<p>Itinerary</p>' },
          tags: [],
          pinned: false,
          seo: { title: {}, description: {} },
          activity: {
            startAt: new Date(Date.now() + 30 * 86400000).toISOString(),
            endAt: new Date(Date.now() + 35 * 86400000).toISOString(),
            timezone: 'Asia/Tokyo',
            location: { 'zh-CN': '东京', en: 'Tokyo' },
            priceBase: 120000,
            priceOverrides: null,
            quota: 3,
            registrationMode: 'ONLINE',
            collectParticipants: true,
            maxPerEnrollment: 5,
          },
        })
        .expect(201)
    ).body.data;
    created.articles.push(article.id);
    await adminPost(`articles/${article.id}/publish`).send({}).expect(200);
    const person = (name: string, idNumber: string) => ({
      name,
      birthDate: '2012-05-01',
      gender: 'FEMALE',
      idType: 'PASSPORT',
      idNumber,
    });
    const body = (count: number, people = count) => ({
      articleId: article.id,
      contactName: '王老师',
      contactPhone: { countryCode: '+86', number: '13800001000' },
      participantCount: count,
      participants: [...Array(people)].map((_, i) => person('学员' + i, 'E1234567' + i)),
    });
    await userPost('enrollments')
      .set('Idempotency-Key', crypto.randomUUID())
      .send(body(2, 1))
      .expect(400);
    const first = (
      await userPost('enrollments')
        .set('Idempotency-Key', crypto.randomUUID())
        .send(body(2))
        .expect(201)
    ).body.data;
    expect(first.no).toMatch(/^E\d{8}\d{6}$/);
    expect(first.quote.finalBase).toBe(240000);
    expect(first.participants[0].idNumberMasked).toBe('E1****70');
    const stored = await db.client.enrollment.findUniqueOrThrow({ where: { no: first.no } });
    const cipher = (stored.participants as { idCipher: string }[])[0].idCipher;
    expect(cipher).not.toContain('E12345670');
    expect(decrypt(cipher, app.get(Env))).toBe('E12345670');
    await userPost('enrollments', 1)
      .set('Idempotency-Key', crypto.randomUUID())
      .send(body(2))
      .expect(422)
      .expect((r) => expect(r.body.error.code).toBe('REGISTRATION_FULL'));
    const marker = 'INTERNAL-' + run;
    const transition = async (id: string, input: object) =>
      (await adminPost(`enrollments/${id}/transition`).send(input).expect(200)).body.data;
    const read = async (path: string) => {
      const response = await api
        .get('/api/v1/' + path)
        .set('Cookie', users[0])
        .expect(200);
      expect(response.text).not.toContain(marker);
      return response.body.data;
    };
    const approved = await transition(stored.id, { action: 'APPROVE', reason: marker });
    expect(approved.status).toBe('AWAITING_PAYMENT');
    const confirmed = await transition(stored.id, {
      action: 'CONFIRM_PAYMENT',
      paymentMethod: 'BANK_TRANSFER',
      paymentRemark: marker,
    });
    expect(confirmed).toMatchObject({ status: 'CONFIRMED', paymentRemark: marker });
    expect(JSON.stringify(confirmed.timeline)).not.toContain(marker);
    const view = (await api.get('/api/v1/articles/' + article.slug).expect(200)).body.data;
    expect(view.activity.registrationStatus).toBe('OPEN');
    expect(view.activity.remainingQuota).toBe(1);
    const mine = await read('me/enrollments');
    expect(mine.items[0].timeline.map((t: { action: string }) => t.action)).toEqual([
      'SUBMIT',
      'APPROVE',
      'CONFIRM_PAYMENT',
    ]);
    // Reproduce legacy logs that copied arbitrary approval or payment notes.
    const legacyRemarks = (entityId: string) =>
      db.client.statusLog.updateMany({
        where: { entityType: 'ENROLLMENT', entityId },
        data: { remark: marker },
      });
    const cancelReason = '本次行程改期';
    await transition(stored.id, { action: 'CANCEL', reason: cancelReason });
    await legacyRemarks(stored.id);
    const cancelled = await read('enrollments/' + first.no);
    expect(cancelled).toMatchObject({
      status: 'CANCELLED',
      refundStatus: 'REFUND_PENDING',
      refundAmountBase: 240000,
      refundedAt: null,
    });
    expect(cancelled.cancelReason).toBe(cancelReason);
    expect(cancelled.timeline).toMatchObject([
      { remark: null },
      { remark: null },
      { remark: null },
      { action: 'CANCEL', remark: cancelReason },
    ]);
    const ledger = await api
      .get('/api/admin/v1/enrollments/' + stored.id)
      .set('Cookie', admin)
      .expect(200);
    expect(ledger.body.data).toMatchObject({
      paymentMethod: 'BANK_TRANSFER',
      paymentRemark: marker,
    });
    const refund = { refundReference: marker + '-refund', refundAmountBase: 240000 };
    const path = `enrollments/${stored.id}/refund`;
    await adminPost(path)
      .send({ ...refund, refundReference: '   ' })
      .expect(400);
    await adminPost(path)
      .send({ ...refund, refundAmountBase: 1 })
      .expect(400);
    const queue = (
      await api
        .get('/api/admin/v1/enrollments?refundStatus=REFUND_PENDING&articleId=' + article.id)
        .set('Cookie', admin)
        .expect(200)
    ).body.data;
    expect(queue.items.map((r: { id: string }) => r.id)).toEqual([stored.id]);
    expect(JSON.stringify(queue)).not.toContain(marker);
    expect(queue.items[0]).not.toHaveProperty('paymentRemark');
    expect(queue.items[0]).not.toHaveProperty('adminRemark');
    const attempts = await Promise.all([
      adminPost(path).send(refund),
      adminPost(path).send(refund),
    ]);
    expect(attempts.map((r) => r.status).sort()).toEqual([200, 422]);
    const recorded = attempts.find((r) => r.status === 200)!.body.data;
    expect(recorded).toMatchObject({
      ...refund,
      paymentRemark: marker,
      status: 'REFUNDED',
      refundStatus: 'REFUNDED',
      refundedAt: expect.any(String),
      refundedBy: expect.any(String),
    });
    const completeLedger = (
      await api
        .get('/api/admin/v1/enrollments/' + stored.id)
        .set('Cookie', admin)
        .expect(200)
    ).body.data;
    expect(completeLedger).toMatchObject({
      ...refund,
      paymentRemark: marker,
      refundedBy: recorded.refundedBy,
    });
    expect(completeLedger.timeline[0].remark).toBe(marker);
    const refunded = await read('enrollments/' + first.no);
    expect(refunded).toMatchObject({
      status: 'REFUNDED',
      refundStatus: 'REFUNDED',
      refundAmountBase: 240000,
    });
    expect(refunded).not.toHaveProperty('refundedBy');
    expect(refunded).not.toHaveProperty('refundReference');
    expect(refunded.timeline.at(-1)).toMatchObject({ action: 'REFUND', remark: null });
    const audits = await db.client.auditLog.findMany({
      where: { action: 'enrollment.refund', resourceId: stored.id },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0].adminId).toBe(recorded.refundedBy);
    expect(JSON.stringify(audits)).not.toContain(marker);
    const reapply = async () => {
      const result = await userPost('enrollments')
        .set('Idempotency-Key', crypto.randomUUID())
        .send(body(1))
        .expect(201);
      return db.client.enrollment.findUniqueOrThrow({ where: { no: result.body.data.no } });
    };
    const second = await reapply();
    const rejectReason = '请核对参加人员信息';
    await transition(second.id, { action: 'REJECT', reason: rejectReason, paymentRemark: marker });
    await legacyRemarks(second.id);
    const rejected = await read('enrollments/' + second.no);
    expect(rejected.rejectReason).toBe(rejectReason);
    expect(rejected.timeline.at(-1)).toMatchObject({ action: 'REJECT', remark: rejectReason });
    const third = await reapply();
    await userPost('enrollments/' + third.no + '/cancel')
      .send({})
      .expect(200);
    await legacyRemarks(third.id);
    const withdrawn = await read('enrollments/' + third.no);
    expect(withdrawn.refundStatus).toBeNull();
    await adminPost(`enrollments/${third.id}/refund`).send(refund).expect(422);
    expect(withdrawn.timeline.at(-1)).toMatchObject({ action: 'CANCEL', remark: null });
    expect((await read('me/enrollments')).items).toHaveLength(3);
    const inbox = await read('me/notifications');
    expect(inbox.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: 'ENROLLMENT_CONFIRMED',
          body: expect.stringContaining(first.no),
        }),
        expect.objectContaining({
          key: 'ENROLLMENT_CANCELLED',
          body: expect.stringContaining(cancelReason),
        }),
        expect.objectContaining({
          key: 'ENROLLMENT_REJECTED',
          body: expect.stringContaining(rejectReason),
        }),
      ]),
    );
  });

  test('approval creates a private team, separate publication allows voting and authorized results', async () => {
    const eventId = ulid();
    created.events.push(eventId);
    const now = Date.now();
    await db.client.event.create({
      data: {
        id: eventId,
        slug: 'revamp-' + run.toLowerCase().slice(-10),
        seasonId,
        name: { 'zh-CN': '测试大赛', en: 'Test championship' },
        summary: {},
        description: {},
        startAt: new Date(now + 40 * 86400000),
        endAt: new Date(now + 41 * 86400000),
        timezone: 'Asia/Shanghai',
        country: 'CN',
        city: { 'zh-CN': '天津', en: 'Tianjin' },
        venue: { name: {}, address: {}, lat: null, lng: null },
        divisions: [],
        priceOverrides: {},
        registrationMode: 'ONLINE',
        registrationOpensAt: new Date(now - 86400000),
        registrationClosesAt: new Date(now + 2 * 86400000),
        allowInvitationLetter: false,
        notes: {},
        featured: false,
        status: 'PUBLISHED',
        publishedAt: new Date(),
        seo: { title: {}, description: {} },
      },
    });
    const registration = await db.client.registration.create({
      data: {
        id: ulid(),
        no: 'R' + run.slice(-12),
        targetType: 'EVENT',
        targetId: eventId,
        userId: userIds[1],
        teamName: '测试行进乐团',
        teamNameKey: '测试行进乐团',
        country: 'JP',
        city: '大阪',
        leaderName: '佐藤',
        leaderPhoneCountryCode: '+81',
        leaderPhone: '9012345678',
        leaderEmail: 'leader@example.test',
        memberCount: 40,
        needInvitationLetter: false,
        attachments: [],
        teamIntro: '我们来自大阪。\n\n热爱行进。',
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
      await adminPost(`registrations/${registration.id}/transition`)
        .send({ action: 'APPROVE' })
        .expect(200)
    ).body.data;
    expect(approved.status).toBe('CONFIRMED');
    const team = await db.client.team.findUniqueOrThrow({ where: { id: approved.teamId } });
    created.teams.push(team.id);
    expect(approved.publication).toMatchObject({ mode: 'NONE' });
    expect(team).toMatchObject({ status: 'DRAFT', country: 'JP', intro: null });
    await api.get('/api/v1/teams/' + team.slug).expect(404);

    const campaign = (
      await adminPost('vote-campaigns')
        .send({
          title: { 'zh-CN': '本季人气队伍', en: 'Most popular team' },
          seasonId,
          startAt: new Date(now - 1000).toISOString(),
          endAt: new Date(now + 86400000).toISOString(),
          rules: {
            votesPerUserPerDay: 3,
            maxVotesPerItemPerUserPerDay: 1,
            requirePhoneVerified: false,
            captchaAfterVotes: null,
            resultVisibility: 'ALWAYS',
          },
        })
        .expect(201)
    ).body.data;
    const importTeams = () =>
      adminPost(`vote-campaigns/${campaign.id}/items/import-teams`).expect(200);
    expect((await importTeams()).body.data).toEqual({ created: 0, existing: 0, skipped: 1 });
    await adminPost(`teams/${team.id}/publish`).expect(200);
    const imported = (await importTeams()).body.data;
    expect(imported).toEqual({ created: 1, existing: 0, skipped: 0 });
    await adminPost(`vote-campaigns/${campaign.id}/publish`).expect(200);
    const view = (await api.get('/api/v1/vote-campaigns/' + campaign.id).expect(200)).body.data;
    expect(view.items[0].team.countryCode).toBe('JP');
    expect(view.items[0].work).toBeNull();
    await userPost(`vote-campaigns/${campaign.id}/votes`)
      .send({ itemId: view.items[0].itemId })
      .expect(200);
    const teamView = (await api.get('/api/v1/teams/' + team.slug).expect(200)).body.data;
    expect(teamView.votes[0]).toMatchObject({ voteCount: 1, rank: 1 });
    expect(JSON.stringify(teamView)).not.toContain('我们来自大阪');
    const ranking = (
      await api.get('/api/v1/rankings?type=POPULAR&campaignId=' + campaign.id).expect(200)
    ).body.data;
    expect(ranking.entries[0].team.countryCode).toBe('JP');

    await db.client.eventScheduleItem.create({
      data: {
        id: ulid(),
        eventId,
        teamId: team.id,
        startAt: new Date(now + 40 * 86400000),
        title: { 'zh-CN': '演出' },
      },
    });
    const eventPath = '/api/v1/events/revamp-' + run.toLowerCase().slice(-10);
    const scheduled = async () => (await api.get(eventPath).expect(200)).body.data.scheduleItems[0];
    const grant = await api
      .put(`/api/admin/v1/registrations/${approved.id}/publication`)
      .set(back)
      .set('Cookie', admin)
      .send({
        mode: 'NAME',
        reference: 'Organizer permission for this event only',
        expectedUpdatedAt: approved.updatedAt,
      })
      .expect(200);
    await api
      .put(`/api/admin/v1/events/${eventId}/results`)
      .set(back)
      .set('Cookie', admin)
      .send({
        published: true,
        items: [
          {
            teamId: team.id,
            place: 1,
            totalScore: 92.5,
            award: 'GOLD',
            awardLabel: { 'zh-CN': '金奖' },
            captions: [],
          },
        ],
      })
      .expect(200);
    const winners = (await api.get(`/api/v1/seasons/${seasonYear}/winners`).expect(200)).body.data;
    const nameOnly = { name: registration.teamName, publicProfile: false, logo: null };
    expect((await scheduled()).team).toEqual(nameOnly);
    const winner = winners.events[0].divisions[0].entries[0];
    expect(winner).toMatchObject({
      award: 'GOLD',
      awardLabel: '金奖',
    });
    expect(winner.team).toEqual(nameOnly);
    await api
      .put(`/api/admin/v1/registrations/${approved.id}/publication`)
      .set(back)
      .set('Cookie', admin)
      .send({
        mode: 'NONE',
        reference: 'Withdrawn for this event',
        expectedUpdatedAt: grant.body.data.updatedAt,
      })
      .expect(200);
    expect((await scheduled()).team).toBeNull();
    const results = (await api.get(eventPath + '/results').expect(200)).body.data;
    expect(results.divisions).toEqual([]);
    const withdrawn = (await api.get(`/api/v1/seasons/${seasonYear}/winners`).expect(200)).body
      .data;
    expect(withdrawn.events).toEqual([]);
    expect((await api.get('/api/v1/teams/' + team.slug).expect(200)).body.data).toMatchObject({
      id: team.id,
      countryCode: 'JP',
      results: [],
    });
    expect(
      await db.client.eventResult.findFirst({ where: { eventId, teamId: team.id } }),
    ).toMatchObject({ published: true, place: 1, award: 'GOLD' });
    await db.client.voteRecord.deleteMany({ where: { campaignId: campaign.id } });
    await db.client.voteDailyCounter.deleteMany({ where: { campaignId: campaign.id } });
    await db.client.voteItem.deleteMany({ where: { campaignId: campaign.id } });
    await db.client.voteCampaign.delete({ where: { id: campaign.id } });
  });

  test('followed events remind once per timing point and listed events need an organizer', async () => {
    const eventId = created.events[0];
    const followed = (
      await api
        .put(`/api/v1/events/${eventId}/follow`)
        .set(front)
        .set('Cookie', users[0])
        .expect(200)
    ).body.data;
    expect(followed).toEqual({ following: true, followers: 1 });
    const mine = (await api.get('/api/v1/me/followed-events').set('Cookie', users[0]).expect(200))
      .body.data;
    expect(mine.items[0].id).toBe(eventId);
    const follows = app.get(EventFollows);
    await follows.reminders();
    await follows.reminders();
    const notices = await db.client.eventNotice.findMany({ where: { eventId } });
    expect(notices.map((n) => n.kind.split(':')[0]).sort()).toEqual(['CLOSE', 'OPEN']);
    expect(notices.every((n) => n.sentCount === 1)).toBe(true);
    const inbox = await db.client.notification.count({
      where: {
        userId: userIds[0],
        key: { in: ['EVENT_REGISTRATION_OPEN', 'EVENT_REGISTRATION_CLOSING'] },
      },
    });
    expect(inbox).toBe(2);
    const sent = (
      await adminPost(`events/${eventId}/notify-followers`)
        .send({ message: '章程已更新，请重新下载' })
        .expect(200)
    ).body.data;
    expect(sent).toEqual({ sent: 1 });

    const event = await db.client.event.findUniqueOrThrow({ where: { id: eventId } });
    const listed = await api
      .patch('/api/admin/v1/events/' + eventId)
      .set(back)
      .set('Cookie', admin)
      .send({ version: event.version, allianceRole: 'LISTED', registrationMode: 'EXTERNAL' })
      .expect(400);
    expect(JSON.stringify(listed.body)).toContain('officialUrl');
    const card = (await api.get(`/api/v1/seasons/${seasonYear}`).expect(200)).body.data;
    expect(card.quarters.flatMap((q: { events: unknown[] }) => q.events)[0]).toMatchObject({
      allianceRole: 'HOST',
      datePrecision: 'DAY',
    });
    expect(card.planning).toBe(false);
    expect(card.seasons.some((s: { year: number }) => s.year === seasonYear)).toBe(true);
  });

  test('season documents attach published PDFs to the season page', async () => {
    const file = await db.client.file.create({
      data: {
        id: ulid(),
        bucket: 'PUBLIC',
        objectKey: `document/test/${run}.pdf`,
        purpose: 'DOCUMENT',
        originalName: '2027章程.pdf',
        mime: 'application/pdf',
        size: 1234,
        ownerType: 'ADMIN',
        ownerId: (
          await db.client.admin.findFirstOrThrow({
            where: { username: process.env.ADMIN_BOOTSTRAP_USERNAME },
          })
        ).id,
        status: 'READY',
        readyAt: new Date(),
      },
    });
    const doc = (
      await adminPost(`seasons/${seasonId}/documents`)
        .send({ fileId: file.id, title: { 'zh-CN': '赛季章程', en: 'Season rules' } })
        .expect(201)
    ).body.data;
    const season = (await api.get(`/api/v1/seasons/${seasonYear}`).expect(200)).body.data;
    expect(season.documents).toEqual([
      expect.objectContaining({ id: doc.id, title: '赛季章程', name: '2027章程.pdf' }),
    ]);
    await db.client.seasonDocument.deleteMany({ where: { seasonId } });
    await db.client.file.delete({ where: { id: file.id } });
  });
});
