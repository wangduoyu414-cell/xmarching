import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Jobs } from '../src/jobs/jobs';
import { Events } from '../src/domain/events/events';
import { FilePurpose, Prisma } from '../src/generated/prisma/client';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('P1 seasons, events, schedule and public documents', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    admin: string[],
    adminId: string,
    seasonId: string,
    otherSeasonId: string,
    previousCurrent: string[];
  const run = randomUUID().replaceAll('-', '').slice(0, 8),
    username = 'events_' + run,
    password = 'EventsPassword123';
  const headers = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const articleIds: string[] = [];
  const teamIds: string[] = [],
    seasonIds: string[] = [],
    eventIds: string[] = [],
    fileIds: Record<string, string> = {};
  const create = async (path: string, body: object) => {
    const r = await api
      .post('/api/admin/v1/' + path)
      .set(headers)
      .set('Cookie', admin)
      .send(body)
      .expect(201);
    if (path === 'events') eventIds.push(r.body.data.id);
    if (path === 'seasons') seasonIds.push(r.body.data.id);
    return r.body.data;
  };
  const get = (path: string) => api.get('/api/admin/v1/' + path).set('Cookie', admin);
  const patch = (path: string, body: object) =>
    api
      .patch('/api/admin/v1/' + path)
      .set(headers)
      .set('Cookie', admin)
      .send(body);
  const action = (path: string, data: object = {}) =>
    api
      .post('/api/admin/v1/' + path)
      .set(headers)
      .set('Cookie', admin)
      .send(data);
  const publishEvent = (row: { id: string; version: number }) =>
    action('events/' + row.id + '/publish', { expectedVersion: row.version });
  const date = (offset: number) => new Date(Date.now() + offset).toISOString();
  const body = (suffix: string, extra: object = {}) => ({
    slug: 'event-' + run + '-' + suffix,
    seasonId,
    name: { 'zh-CN': '赛事' + suffix, en: 'Event ' + suffix },
    summary: { 'zh-CN': '摘要' },
    description: { 'zh-CN': '<p>赛事介绍</p>' },
    coverFileId: fileIds.CONTENT_IMAGE,
    startAt: date(86400000 * 2),
    endAt: date(86400000 * 3),
    timezone: 'Asia/Shanghai',
    country: 'CN',
    city: { 'zh-CN': '北京' },
    venue: { name: { 'zh-CN': '场馆' }, address: { 'zh-CN': '地址' }, lat: 39.9, lng: 116.4 },
    divisions: [],
    priceBase: 10000,
    priceOverrides: { USD: 2800 },
    feeUnit: 'PER_TEAM',
    feeNote: { 'zh-CN': '团体费用' },
    memberDiscountRate: null,
    registrationMode: 'CONTACT',
    registrationOpensAt: null,
    registrationClosesAt: null,
    quota: null,
    registrationStatusOverride: null,
    allowInvitationLetter: true,
    notes: {},
    featured: false,
    seo: { title: {}, description: {} },
    ...extra,
  });
  const update = async (id: string, values: object) => {
    const row = await get('events/' + id).expect(200);
    return patch('events/' + id, { version: row.body.data.version, ...values }).expect(200);
  };
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = username;
    process.env.ADMIN_BOOTSTRAP_PASSWORD = password;
    process.env.ASSISTANCE_ENABLED = 'true';
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    previousCurrent = (await db.client.season.findMany({ where: { isCurrent: true } })).map(
      (s) => s.id,
    );
    await app.init();
    api = contractRequest(app);
    const login = await api
      .post('/api/admin/v1/auth/login')
      .set(headers)
      .send({ username, password, captchaTicket: 'dev-pass' })
      .expect(200);
    admin = login.headers['set-cookie'] as unknown as string[];
    adminId = login.body.data.admin.id;
    await api
      .put('/api/admin/v1/auth/password')
      .set(headers)
      .set('Cookie', admin)
      .send({ oldPassword: password, newPassword: 'ChangedEventsPassword456' })
      .expect(204);
    for (const purpose of ['CONTENT_IMAGE', 'DOCUMENT'] as FilePurpose[]) {
      const id = ulid();
      await db.client.file.create({
        data: {
          id,
          bucket: 'PUBLIC',
          objectKey: 'test/' + run + '/' + id,
          purpose,
          originalName: purpose === 'DOCUMENT' ? 'rules.pdf' : 'cover.png',
          mime: purpose === 'DOCUMENT' ? 'application/pdf' : 'image/png',
          size: 64,
          ownerType: 'ADMIN',
          ownerId: adminId,
          status: 'READY',
          readyAt: new Date(),
          alt: { 'zh-CN': '图片' },
        },
      });
      fileIds[purpose] = id;
    }
    const years = (await db.client.season.findMany({ select: { year: true } })).map((s) => s.year);
    const year = [...Array(200)]
      .map((_, i) => 2000 + i)
      .find((y) => !years.includes(y) && !years.includes(y + 1))!;
    const a = await create('seasons', {
      year,
      name: { 'zh-CN': '测试赛季 ' + run, en: 'Season ' + run },
      isCurrent: true,
      notice: { 'zh-CN': '<p>须知</p>' },
      scheduleNote: { 'zh-CN': '日程待定' },
    });
    seasonId = a.id;
    const b = await create('seasons', {
      year: year + 1,
      name: { 'zh-CN': '其他赛季 ' + run },
      isCurrent: false,
      notice: {},
      scheduleNote: {},
    });
    otherSeasonId = b.id;
    await action('seasons/' + a.id + '/publish').expect(200);
    await action('seasons/' + b.id + '/publish').expect(200);
  });
  afterAll(async () => {
    if (db) {
      await db.client.article.deleteMany({ where: { id: { in: articleIds } } });
      await db.client.eventScheduleItem.deleteMany({ where: { eventId: { in: eventIds } } });
      await db.client.eventMedia.deleteMany({ where: { eventId: { in: eventIds } } });
      await db.client.registration.deleteMany({ where: { targetId: { in: eventIds } } });
      await db.client.event.deleteMany({ where: { id: { in: eventIds } } });
      await db.client.season.deleteMany({ where: { id: { in: seasonIds } } });
      if (previousCurrent?.length)
        await db.client.season.updateMany({
          where: { id: { in: previousCurrent } },
          data: { isCurrent: true },
        });
      await db.client.team.deleteMany({ where: { id: { in: teamIds } } });
      await db.client.file.deleteMany({ where: { id: { in: Object.values(fileIds) } } });
    }
    await app?.close();
  });
  test('same-season news uses the optional association, latest three visible NEWS articles only', async () => {
    const event = await create('events', body('news'));
    await publishEvent(event).expect(200);
    const news = await db.client.articleCategory.findFirstOrThrow({ where: { channel: 'NEWS' } }),
      learning = await db.client.articleCategory.findFirstOrThrow({
        where: { channel: 'LEARNING' },
      });
    const articleBody = (suffix: string, extra: object = {}) => ({
      slug: 'event-news-' + run + '-' + suffix,
      categoryCode: news.code,
      seasonId: seasonId.toLowerCase(),
      title: { 'zh-CN': '赛季新闻' + suffix },
      summary: {},
      content: { 'zh-CN': '<p>报道</p>' },
      tags: [],
      pinned: false,
      seo: { title: {}, description: {} },
      ...extra,
    });
    await api
      .post('/api/admin/v1/articles')
      .set(headers)
      .set('Cookie', admin)
      .send(articleBody('bad', { seasonId: ulid() }))
      .expect(400);
    const wanted: string[] = [];
    for (let i = 0; i < 8; i++) {
      const a = await create(
        'articles',
        articleBody(
          String(i),
          i === 4
            ? { seasonId: otherSeasonId }
            : i === 5
              ? { seasonId: null }
              : i === 6
                ? { categoryCode: learning.code }
                : {},
        ),
      );
      articleIds.push(a.id);
      expect(a.seasonId).toBe(i === 4 ? otherSeasonId : i === 5 ? null : seasonId);
      if (i !== 7) {
        await action('articles/' + a.id + '/publish').expect(200);
        await db.client.article.update({
          where: { id: a.id },
          data: { publishedAt: new Date(Date.now() - (10 - i) * 1000) },
        });
      }
      if (i < 4) wanted.push(a.id);
    }
    const view = (await api.get('/api/v1/events/' + event.slug).expect(200)).body.data;
    expect(view.relatedArticles.map((a: { id: string }) => a.id)).toEqual(
      wanted.slice(1).reverse(),
    );
    const current = (await get('articles/' + wanted[3]).expect(200)).body.data;
    await patch('articles/' + wanted[3], { version: current.version, seasonId: null }).expect(200);
    expect(
      (await api.get('/api/v1/events/' + event.slug).expect(200)).body.data.relatedArticles.map(
        (a: { id: string }) => a.id,
      ),
    ).toEqual(wanted.slice(0, 3).reverse());
  });
  test('current season changes are serialized and optimistic updates reject stale versions', async () => {
    const set = (id: string) =>
      api
        .put(`/api/admin/v1/seasons/${id}/current`)
        .set(headers)
        .set('Cookie', admin)
        .send({})
        .expect(200);
    await Promise.all([set(seasonId), set(otherSeasonId)]);
    expect(await db.client.season.count({ where: { isCurrent: true } })).toBe(1);
    const current = await api.get('/api/v1/seasons/current').expect(200);
    expect([seasonId, otherSeasonId]).toContain(current.body.data.id);
    await set(seasonId);
    const old = await get('seasons/' + seasonId).expect(200);
    await patch('seasons/' + seasonId, {
      version: old.body.data.version,
      scheduleNote: { en: 'Schedule pending' },
    }).expect(200);
    await patch('seasons/' + seasonId, {
      version: old.body.data.version,
      name: { 'zh-CN': 'stale' },
    }).expect(409);
    await api
      .delete('/api/admin/v1/seasons/' + seasonId)
      .set(headers)
      .set('Cookie', admin)
      .expect(422);
    await get('seasons?q=' + run + '&status=PUBLISHED')
      .expect(200)
      .expect((r) => expect(r.body.data.total).toBe(2));
  });
  test('A1-23 season quarters use event-local timezone; fixed currency prices and filters use published events', async () => {
    const a = await create(
      'events',
      body('quarter-la', {
        startAt: '2027-04-01T00:30:00Z',
        endAt: '2027-04-02T00:00:00Z',
        timezone: 'America/Los_Angeles',
        country: 'US',
      }),
    );
    const b = await create(
      'events',
      body('quarter-cn', {
        startAt: '2027-04-01T00:30:00Z',
        endAt: '2027-04-02T00:00:00Z',
        featured: true,
      }),
    );
    await api.get('/api/v1/events/' + a.slug).expect(404);
    await publishEvent(a).expect(200);
    await publishEvent(b).expect(200);
    const current = await api.get('/api/v1/seasons/current?lang=en').expect(200);
    expect(
      current.body.data.quarters
        .find((q: { quarter: number }) => q.quarter === 1)
        .events.some((e: { id: string }) => e.id === a.id),
    ).toBe(true);
    expect(
      current.body.data.quarters
        .find((q: { quarter: number }) => q.quarter === 2)
        .events.some((e: { id: string }) => e.id === b.id),
    ).toBe(true);
    await api
      .get('/api/v1/events?year=2027&quarter=1&country=US')
      .expect(200)
      .expect((r) =>
        expect(r.body.data.items.some((e: { id: string }) => e.id === a.id)).toBe(true),
      );
    const detail = await api.get('/api/v1/events/' + a.slug + '?lang=en').expect(200);
    expect(detail.body.data.price.display.USD).toBe(2800);
    expect(detail.body.data).toMatchObject({
      memberDiscountRate: null,
      works: [],
      quota: null,
      remainingQuota: null,
    });
    await action('events/' + a.id + '/archive').expect(200);
    await api.get('/api/v1/events/' + a.slug).expect(200);
    await api
      .get('/api/v1/events?seasonId=' + seasonId)
      .expect(200)
      .expect((r) =>
        expect(r.body.data.items.some((e: { id: string }) => e.id === a.id)).toBe(false),
      );
    await api
      .delete('/api/admin/v1/seasons/' + seasonId)
      .set(headers)
      .set('Cookie', admin)
      .expect(422);
  });
  test('A1-23 cached responses change when registration window opens, close and override; window job refreshes tags', async () => {
    const row = await create(
      'events',
      body('window', {
        registrationMode: 'ONLINE',
        registrationOpensAt: date(4000),
        registrationClosesAt: date(3600000),
        quota: 0,
      }),
    );
    await publishEvent(row).expect(200);
    const first = await api.get('/api/v1/events/' + row.slug).expect(200);
    expect(first.body.data.registrationStatus).toBe('COMING_SOON');
    const wait = new Date(first.body.data.registrationOpensAt).getTime() - Date.now() + 30;
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    await api
      .get('/api/v1/events/' + row.slug)
      .expect(200)
      .expect((r) => expect(r.body.data.registrationStatus).toBe('FULL'));
    await update(row.id, { quota: 2 });
    await api
      .get('/api/v1/events/' + row.slug)
      .expect(200)
      .expect((r) => expect(r.body.data.registrationStatus).toBe('OPEN'));
    await update(row.id, {
      registrationOpensAt: date(-3600000),
      registrationClosesAt: date(-1000),
    });
    await api
      .get('/api/v1/events/' + row.slug)
      .expect(200)
      .expect((r) => expect(r.body.data.registrationStatus).toBe('CLOSED'));
    await update(row.id, { registrationStatusOverride: 'OPEN' });
    await api
      .get('/api/v1/events/' + row.slug)
      .expect(200)
      .expect((r) => expect(r.body.data.registrationStatus).toBe('OPEN'));
    await update(row.id, {
      registrationMode: 'CONTACT',
      registrationStatusOverride: null,
      registrationOpensAt: null,
    });
    await api
      .get('/api/v1/events/' + row.slug)
      .expect(200)
      .expect((r) => expect(r.body.data.registrationStatus).toBe('NOT_OPEN'));
    const spy = jest.spyOn(app.get(Jobs), 'revalidate');
    try {
      await app.get(RedisStore).client.del('event-window:' + row.id);
      await app.get(Events).windowTick();
      expect(
        spy.mock.calls.some(
          ([tags]) =>
            ['events', 'event:' + row.slug, 'home'].every((t) => tags.includes(t)) &&
            tags.some((t) => t.startsWith('season:')),
        ),
      ).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });
  test('quota occupancy uses active statuses and optionally includes submitted applications', async () => {
    const row = await create(
      'events',
      body('quota-count', {
        registrationMode: 'ONLINE',
        registrationOpensAt: date(-1000),
        quota: 3,
      }),
    );
    await publishEvent(row).expect(200);
    const original = await db.client.siteSetting.findUniqueOrThrow({
      where: { key: 'registration.config' },
    });
    try {
      for (const [index, status] of (
        ['AWAITING_PAYMENT', 'CONFIRMED', 'SUBMITTED', 'CANCELLED'] as const
      ).entries()) {
        await db.client.registration.create({
          data: {
            id: ulid(),
            no: 'T-' + run + '-' + index,
            targetType: 'EVENT',
            targetId: row.id,
            userId: ulid(),
            teamName: 'Test team ' + index,
            teamNameKey: 'test-' + run + '-' + index,
            country: 'CN',
            city: 'Beijing',
            leaderName: 'Test leader',
            leaderPhoneCountryCode: '+86',
            leaderPhone: '13800138000',
            leaderEmail: 'test@example.test',
            memberCount: 10,
            needInvitationLetter: false,
            attachments: [],
            quote: {},
            status,
            locale: 'zh-CN',
            submittedAt: new Date(),
          },
        });
      }
      await db.client.siteSetting.update({
        where: { key: 'registration.config' },
        data: { value: { ...(original.value as Prisma.JsonObject), quotaCountsSubmitted: false } },
      });
      await api
        .get('/api/v1/events/' + row.slug)
        .expect(200)
        .expect((r) =>
          expect(r.body.data).toMatchObject({ registrationStatus: 'OPEN', remainingQuota: 1 }),
        );
      await db.client.siteSetting.update({
        where: { key: 'registration.config' },
        data: { value: { ...(original.value as Prisma.JsonObject), quotaCountsSubmitted: true } },
      });
      await app.get(Jobs).revalidate(['events']);
      await api
        .get('/api/v1/events/' + row.slug)
        .expect(200)
        .expect((r) =>
          expect(r.body.data).toMatchObject({ registrationStatus: 'FULL', remainingQuota: 0 }),
        );
    } finally {
      await db.client.siteSetting.update({
        where: { key: 'registration.config' },
        data: { value: original.value! },
      });
      await app.get(Jobs).revalidate(['events']);
    }
  });
  test('event previews and soft-delete visibility, publication validation and JSON price storage', async () => {
    const row = await create('events', body('preview', { registrationMode: 'ONLINE' }));
    await publishEvent(row).expect(400);
    const token = await api
      .post('/api/admin/v1/preview-tokens')
      .set(headers)
      .set('Cookie', admin)
      .send({ type: 'event', id: row.id })
      .expect(200);
    await api
      .get(`/api/v1/preview/event/${row.id}?token=${token.body.data.token}`)
      .expect(200)
      .expect((r) => expect(r.headers['cache-control']).toContain('no-store'));
    const version = row.version;
    const revised = await update(row.id, { registrationOpensAt: date(-1000) });
    await publishEvent(revised.body.data).expect(200);
    await patch('events/' + row.id, { version, name: { 'zh-CN': 'stale' } }).expect(409);
    const stored = await db.client.event.findUniqueOrThrow({ where: { id: row.id } });
    expect(stored.priceOverrides).toEqual({ USD: 2800 });
    await api
      .delete('/api/admin/v1/events/' + row.id)
      .set(headers)
      .set('Cookie', admin)
      .expect(204);
    await api.get('/api/v1/events/' + row.slug).expect(404);
    await api.get(`/api/v1/preview/event/${row.id}?token=${token.body.data.token}`).expect(404);
    await action('events/' + row.id + '/restore').expect(200);
    await api.get('/api/v1/events/' + row.slug).expect(200);
    await api
      .post('/api/admin/v1/events')
      .set(headers)
      .set('Cookie', admin)
      .send(body('invalid-timezone', { timezone: 'wrong' }))
      .expect(400);
    await api
      .post('/api/admin/v1/events')
      .set(headers)
      .set('Cookie', admin)
      .send(body('invalid-price', { priceOverrides: { CNY: 10 } }))
      .expect(400);
  });
  test('schedule and media remain scoped to their event, update parent version and expose public captions', async () => {
    const row = await create('events', body('children')),
      other = await create('events', body('other-parent'));
    const schedule = await create(`events/${row.id}/schedule-items`, {
      startAt: row.startAt,
      endAt: null,
      title: { 'zh-CN': '开幕' },
      description: { en: 'Opening' },
    });
    const photo = await create(`events/${row.id}/media`, {
        type: 'PHOTO',
        fileId: fileIds.CONTENT_IMAGE,
        caption: { 'zh-CN': '照片' },
      }),
      doc = await create(`events/${row.id}/media`, {
        type: 'DOCUMENT',
        fileId: fileIds.DOCUMENT.toLowerCase(),
        caption: { 'zh-CN': '规则' },
      });
    expect((await db.client.eventMedia.findUniqueOrThrow({ where: { id: doc.id } })).fileId).toBe(
      fileIds.DOCUMENT,
    );
    await patch(`events/${other.id}/schedule-items/${schedule.id}`, {
      title: { 'zh-CN': '侵入' },
    }).expect(404);
    await api
      .delete(`/api/admin/v1/events/${other.id}/media/${photo.id}`)
      .set(headers)
      .set('Cookie', admin)
      .expect(404);
    await get(`events/${row.id}/schedule-items`).expect(200);
    await get(`events/${row.id}/media`).expect(200);
    await patch(`events/${row.id}/schedule-items/${schedule.id}`, {
      title: { en: 'Opening ceremony' },
      expectedUpdatedAt: schedule.updatedAt,
    }).expect(200);
    await patch(`events/${row.id}/schedule-items/${schedule.id}`, {
      title: { en: 'Stale session title' },
      expectedUpdatedAt: schedule.updatedAt,
    }).expect(409);
    const current = await db.client.eventScheduleItem.findUniqueOrThrow({
      where: { id: schedule.id },
    });
    expect(current.title).toMatchObject({ en: 'Opening ceremony' });
    expect(+current.updatedAt).toBeGreaterThan(Date.parse(schedule.updatedAt));
    await patch(`events/${row.id}/media/${doc.id}`, { caption: { en: 'Rules' } }).expect(200);
    for (const [path, id] of [
      ['schedule-items', schedule.id],
      ['media', doc.id],
    ])
      await api
        .put(`/api/admin/v1/events/${row.id}/${path}/sort`)
        .set(headers)
        .set('Cookie', admin)
        .send({ items: [{ id, sort: 3 }] })
        .expect(204);
    const reviewed = await get('events/' + row.id)
      .expect(200)
      .expect((r) => expect(r.body.data.version).toBeGreaterThan(row.version));
    await publishEvent(reviewed.body.data).expect(200);
    const teamId = ulid();
    teamIds.push(teamId);
    await db.client.team.create({
      data: {
        id: teamId,
        slug: 'team-' + run,
        name: { 'zh-CN': '已发布队伍', en: 'Published team' },
        country: 'CN',
        city: {},
        type: 'SCHOOL',
        socials: [],
        status: 'PUBLISHED',
      },
    });
    await patch(`events/${row.id}/schedule-items/${schedule.id}`, { teamId }).expect(200);
    // Simulate a pre-normalization record as well as the lowercase request above.
    await db.client.eventMedia.update({
      where: { id: doc.id },
      data: { fileId: fileIds.DOCUMENT.toLowerCase() },
    });
    const pub = await api.get('/api/v1/events/' + row.slug + '?lang=en').expect(200);
    expect(pub.body.data.scheduleItems[0]).toMatchObject({
      title: 'Opening ceremony',
      team: { id: teamId, name: 'Published team', logo: null },
    });
    expect(pub.body.data.documents[0]).toMatchObject({ mime: 'application/pdf', caption: 'Rules' });
    expect(pub.body.data.gallery[0]).toMatchObject({ id: fileIds.CONTENT_IMAGE, caption: '照片' });
    await db.client.team.update({ where: { id: teamId }, data: { status: 'DRAFT' } });
    await app.get(Jobs).revalidate(['teams']);
    await api
      .get('/api/v1/events/' + row.slug)
      .expect(200)
      .expect((r) => expect(r.body.data.scheduleItems[0].team).toBeNull());
    await api
      .post(`/api/admin/v1/events/${row.id}/media`)
      .set(headers)
      .set('Cookie', admin)
      .send({ type: 'DOCUMENT', fileId: fileIds.CONTENT_IMAGE })
      .expect(422);
    await api
      .delete(`/api/admin/v1/events/${row.id}/media/${photo.id}`)
      .set(headers)
      .set('Cookie', admin)
      .expect(204);
    await api
      .delete(`/api/admin/v1/events/${row.id}/schedule-items/${schedule.id}`)
      .set(headers)
      .set('Cookie', admin)
      .expect(204);
  });
  test('division reordering retains machine provenance, edits mark translation outdated and removed fields clear it', async () => {
    const row = await create(
      'events',
      body('divisions', {
        divisions: [
          { code: 'A', name: { 'zh-CN': '甲', en: 'A' }, priceBase: 20000 },
          { code: 'B', name: { 'zh-CN': '乙', en: 'B' } },
        ],
      }),
    );
    const stored = await db.client.event.findUniqueOrThrow({ where: { id: row.id } });
    const meta = stored.translationMeta as unknown as Record<
      string,
      {
        source: string;
        reviewed: boolean;
        fields: Record<
          string,
          { source: string; reviewed: boolean; outdated: boolean; updatedAt: string }
        >;
      }
    >;
    meta.en.fields['divisions.0.name'] = {
      source: 'MACHINE',
      reviewed: false,
      outdated: false,
      updatedAt: new Date().toISOString(),
    };
    meta.en.source = 'MACHINE';
    meta.en.reviewed = false;
    await db.client.event.update({
      where: { id: row.id },
      data: { translationMeta: meta as unknown as Prisma.InputJsonValue },
    });
    const reordered = await update(row.id, {
      divisions: [
        { code: 'B', name: { 'zh-CN': '乙' } },
        { code: 'A', name: { 'zh-CN': '甲' }, priceBase: 20000 },
      ],
    });
    expect(reordered.body.data.translationMeta.en.fields['divisions.1.name']).toMatchObject({
      source: 'MACHINE',
      reviewed: false,
      outdated: false,
    });
    const edited = await update(row.id, {
      divisions: [
        { code: 'B', name: { 'zh-CN': '乙' } },
        { code: 'A', name: { 'zh-CN': '新甲' } },
      ],
    });
    expect(edited.body.data.translationStatus.en).toBe('OUTDATED');
    const removed = await update(row.id, { divisions: [{ code: 'B', name: { 'zh-CN': '乙' } }] });
    expect(removed.body.data.translationStatus.en).toBe('REVIEWED');
    expect(removed.body.data.translationMeta.en.fields).not.toHaveProperty('divisions.1.name');
  });
  test('assistant skips deleted events before paging schedule items', async () => {
    const kept = await create('events', body('kept-schedule'));
    const removed = await create('events', body('removed-schedule'));
    const entries = Array.from({ length: 25 }, (_, i) => ({
      id: ulid(Date.now() + 10000 + i),
      eventId: i === 20 ? removed.id : kept.id,
      startAt: new Date(),
      title: { 'zh-CN': '测试时段 ' + i },
    }));
    await db.client.eventScheduleItem.createMany({ data: entries });
    await db.client.event.update({ where: { id: removed.id }, data: { deletedAt: new Date() } });
    const first = (await get('assistance/schedule').expect(200)).body.data;
    const second = (await get('assistance/schedule?page=2').expect(200)).body.data;
    expect(first.more).toBe(true);
    expect(first.items.length).toBe(20);
    const found = [...first.items, ...second.items].map((r) => r.id);
    expect(found.slice(0, 24)).toEqual(
      entries
        .filter((e) => e.eventId === kept.id)
        .map((e) => e.id)
        .reverse(),
    );
    expect(found).not.toContain(entries[20].id);
  });
});
