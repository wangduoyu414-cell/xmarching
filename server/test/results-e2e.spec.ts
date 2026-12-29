import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { Workbook } from 'exceljs';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Providers } from '../src/infra/providers';
import { Env } from '../src/config/env';
import { Sessions } from '../src/domain/auth/sessions';
import { Results } from '../src/domain/results/results';
import { Maintenance } from '../src/jobs/maintenance';
import { Jobs } from '../src/jobs/jobs';
import { Prisma } from '../src/generated/prisma/client';
import { XLSX_MIME } from '../src/common/exports';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('P3 result entry, Excel import and rankings', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    admin: string[],
    adminId: string,
    seasonId: string,
    config: Prisma.JsonValue;
  const run = ulid(),
    events: string[] = [],
    teams: string[] = [],
    works: string[] = [],
    campaigns: string[] = [],
    files: string[] = [],
    back = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const item = (
    teamId: string,
    totalScore: number,
    divisionCode: string | null = null,
    place = 1,
  ) => ({
    teamId,
    totalScore,
    divisionCode,
    place,
    captions: [{ code: 'MUSIC', name: { 'zh-CN': '音乐', en: 'Music' }, score: totalScore }],
  });
  const put = (eventId: string, items: object[], published = true) =>
    api
      .put(`/api/admin/v1/events/${eventId}/results`)
      .set(back)
      .set('Cookie', admin)
      .send({ items, published });
  const workspace = async (id: string, cookies = admin) =>
    (
      await api
        .get('/api/admin/v1/events/' + id + '/results/workspace')
        .set('Cookie', cookies)
        .expect(200)
    ).body.data;
  const revision = async (id: string) => (await workspace(id)).revision as string;
  const importFile = (id: string, fileId: string, expectedRevision: string, cookies = admin) =>
    api
      .post('/api/admin/v1/events/' + id + '/results/import')
      .set(back)
      .set('Cookie', cookies)
      .send({ fileId, expectedRevision });
  async function createEvent(i: number) {
    const event = ulid();
    events.push(event);
    await db.client.event.create({
      data: {
        id: event,
        seasonId,
        slug: 'result-event-' + run.toLowerCase() + '-' + i,
        name: { 'zh-CN': '赛事' + i, en: 'Event ' + i },
        summary: {},
        description: {},
        startAt: new Date(`${2010 + i}-01-01T00:00:00Z`),
        endAt: new Date(`${2010 + i}-01-02T00:00:00Z`),
        timezone: 'Asia/Shanghai',
        country: 'CN',
        city: {},
        venue: { name: {}, address: {}, lat: null, lng: null },
        divisions: [{ code: 'OPEN', name: { 'zh-CN': '公开组', en: 'Open' } }],
        priceOverrides: {},
        allowInvitationLetter: false,
        notes: {},
        featured: false,
        status: 'ARCHIVED',
        seo: {},
      },
    });
    return event;
  }
  async function privateWorkbook(book: Workbook) {
    const bytes = Buffer.from(await book.xlsx.writeBuffer()),
      id = ulid(),
      key = 'test/results/' + run + '/' + id + '.xlsx';
    files.push(id);
    await app.get(Providers).s3.send(
      new PutObjectCommand({
        Bucket: app.get(Env).get('STORAGE_PRIVATE_BUCKET'),
        Key: key,
        Body: bytes,
        ContentType: XLSX_MIME,
      }),
    );
    await db.client.file.create({
      data: {
        id,
        bucket: 'PRIVATE',
        objectKey: key,
        purpose: 'RESULT_IMPORT',
        originalName: 'results.xlsx',
        mime: XLSX_MIME,
        size: bytes.length,
        ownerType: 'ADMIN',
        ownerId: adminId,
        status: 'READY',
        readyAt: new Date(),
        alt: {},
      },
    });
    return id;
  }
  async function publish(id: string, items: object[]) {
    const expectedRevision = await revision(id);
    return api
      .put('/api/admin/v1/events/' + id + '/results')
      .set(back)
      .set('Cookie', admin)
      .send({
        published: true,
        items,
        expectedRevision,
        correctionReason: 'Updated standings after checking original results',
      })
      .expect(200);
  }
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = 'results_' + run.slice(-12);
    process.env.ADMIN_BOOTSTRAP_PASSWORD = 'ResultsTestPassword123';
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
    adminId = a.id;
    admin = [];
    await app
      .get(Sessions)
      .issue(
        'admin',
        adminId,
        { cookie: (n: string, v: string) => admin.push(`${n}=${v}`) } as unknown as Response,
        '127.0.0.1',
        'P3 result',
      );
    config = (await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'ranking.config' } }))
      .value;
    await db.client.siteSetting.update({
      where: { key: 'ranking.config' },
      data: { value: { officialSortBy: 'LATEST' } },
    });
    const used = (await db.client.season.findMany()).map((s) => s.year);
    seasonId = ulid();
    await db.client.season.create({
      data: {
        id: seasonId,
        year: [...Array(200)].map((_, i) => 2000 + i).find((y) => !used.includes(y))!,
        name: { 'zh-CN': '成绩赛季', en: 'Results season' },
        isCurrent: false,
        notice: {},
        scheduleNote: {},
        status: 'PUBLISHED',
      },
    });
    for (let i = 0; i < 3; i++) {
      const team = ulid();
      teams.push(team);
      await db.client.team.create({
        data: {
          id: team,
          slug: 'result-team-' + run.toLowerCase() + '-' + i,
          name: { 'zh-CN': '乐团' + i, en: 'Team ' + i },
          country: 'CN',
          city: {},
          type: 'COMMUNITY',
          socials: [],
          status: 'PUBLISHED',
        },
      });
      const event = await createEvent(i);
      const work = ulid();
      works.push(work);
      await db.client.work.create({
        data: {
          id: work,
          seasonId,
          teamId: team,
          eventId: event,
          title: { 'zh-CN': '节目' + i },
          video: {
            provider: 'MOCK',
            videoId: ulid(),
            status: 'READY',
            uploadStartedAt: new Date().toISOString(),
          },
          featured: false,
          status: 'PUBLISHED',
          publishedAt: new Date(),
          likeCount: i < 2 ? 5 : 2,
        },
      });
    }
  });
  afterAll(async () => {
    if (db) {
      await db.client.siteSetting.update({
        where: { key: 'ranking.config' },
        data: { value: config as Prisma.InputJsonValue },
      });
      await db.client.voteRecord.deleteMany({ where: { campaignId: { in: campaigns } } });
      await db.client.voteItem.deleteMany({ where: { campaignId: { in: campaigns } } });
      await db.client.voteCampaign.deleteMany({ where: { id: { in: campaigns } } });
      await db.client.resultDraft.deleteMany({ where: { eventId: { in: events } } });
      await db.client.resultCorrection.deleteMany({ where: { eventId: { in: events } } });
      await db.client.eventResult.deleteMany({ where: { eventId: { in: events } } });
      await db.client.work.deleteMany({ where: { id: { in: works } } });
      await db.client.team.deleteMany({ where: { id: { in: teams } } });
      await db.client.event.deleteMany({ where: { id: { in: events } } });
      await db.client.season.deleteMany({ where: { id: seasonId } });
      for (const f of await db.client.file.findMany({ where: { id: { in: files } } }))
        await app.get(Providers).storage.deleteObject(f.bucket, f.objectKey);
      await db.client.file.deleteMany({ where: { id: { in: files } } });
    }
    await app?.close();
  });
  test('results normalize ungrouped identity, validate duplicates and expose only published rows with translated captions', async () => {
    await put(events[0], [item(teams[0], 88.125)], false).expect(200);
    const row = await db.client.eventResult.findFirstOrThrow({ where: { eventId: events[0] } });
    expect(row.divisionCode).toBe('');
    const slug = (await db.client.event.findUniqueOrThrow({ where: { id: events[0] } })).slug;
    expect(
      (await api.get(`/api/v1/events/${slug}/results`).expect(200)).body.data.divisions,
    ).toEqual([]);
    await put(events[0], [item(teams[0], 88.125), item(teams[0], 90, '')]).expect(400);
    await put(events[0], [item(teams[0], 88.125, 'MISSING')]).expect(400);
    await put(events[0], [item(teams[0], 1000)]).expect(400);
    const saved = (await put(events[0], [item(teams[0], 88.125)], true).expect(200)).body.data;
    expect(saved[0].divisionCode).toBeNull();
    const result = (await api.get(`/api/v1/events/${slug}/results?lang=en`).expect(200)).body.data;
    expect(result.divisions[0]).toMatchObject({ code: null, name: 'Overall' });
    expect(result.divisions[0].entries[0].captions[0].name).toBe('Music');
    expect(result.divisions[0].entries[0].team.publicProfile).toBe(true);
    expect(
      (await api.get('/api/v1/teams/result-team-' + run.toLowerCase() + '-0').expect(200)).body.data
        .results[0].totalScore,
    ).toBe(88.125);
    expect((await api.get('/api/v1/events/' + slug).expect(200)).body.data.works[0].id).toBe(
      works[0],
    );
  });
  test('A3-9 popularity and like ties use competition ranks; official latest and last-three mean follow configured ordering', async () => {
    const scoresA = [70.111, 80.222, 90.333],
      scoresB = [90, 90, 85];
    for (let i = 0; i < 3; i++)
      await publish(events[i], [item(teams[0], scoresA[i]), item(teams[1], scoresB[i], null, 2)]);
    const url = `/api/v1/rankings?type=OFFICIAL&seasonId=${seasonId}`;
    const board = (await api.get(url + '&lang=en').expect(200)).body.data;
    expect(board.officialSortBy).toBe('LATEST');
    const latest = board.entries;
    expect(latest[0]).toMatchObject({
      rank: 1,
      latestScore: 90.333,
      avgLast3: 80.222,
      eventsCount: 3,
    });
    expect(latest[1].avgLast3).toBe(88.333);
    const setting = (
      await api.get('/api/admin/v1/settings/ranking.config').set('Cookie', admin).expect(200)
    ).body.data;
    await api
      .put('/api/admin/v1/settings/ranking.config')
      .set(back)
      .set('Cookie', admin)
      .send({ version: setting.version, value: { officialSortBy: 'AVG_LAST_3' } })
      .expect(200);
    const average = (await api.get(url).expect(200)).body.data;
    expect(average.officialSortBy).toBe('AVG_LAST_3');
    expect(average.entries[0]).toMatchObject({
      team: { id: teams[1] },
      avgLast3: 88.333,
      latestScore: 85,
    });
    await publish(events[2], [
      item(teams[0], 90.333),
      item(teams[1], 85, null, 2),
      item(teams[2], 91.123, 'OPEN'),
    ]);
    const grouped = (await api.get(url + '&division=OPEN&lang=en').expect(200)).body.data;
    expect(grouped.division).toEqual({ code: 'OPEN', name: 'Open' });
    expect(grouped.officialSortBy).toBe('AVG_LAST_3');
    expect(grouped.entries).toHaveLength(1);
    const likesBoard = (
      await api.get(`/api/v1/rankings?type=LIKES&seasonId=${seasonId}`).expect(200)
    ).body.data;
    expect(likesBoard).not.toHaveProperty('officialSortBy');
    const likes = likesBoard.entries;
    expect(likes.map((e: { rank: number }) => e.rank)).toEqual([1, 1, 3]);
    const id = ulid();
    campaigns.push(id);
    await db.client.voteCampaign.create({
      data: {
        id,
        title: { 'zh-CN': '榜单投票' },
        startAt: new Date(Date.now() - 10000),
        endAt: new Date(Date.now() + 60000),
        rules: {
          resultVisibility: 'ALWAYS',
          votesPerUserPerDay: 10,
          maxVotesPerItemPerUserPerDay: 1,
          requirePhoneVerified: true,
          captchaAfterVotes: 5,
        },
        status: 'PUBLISHED',
      },
    });
    for (let i = 0; i < 3; i++)
      await db.client.voteItem.create({
        data: { id: ulid(), campaignId: id, workId: works[i], sort: i, voteCount: i < 2 ? 4 : 1 },
      });
    const popular = (await api.get('/api/v1/rankings?type=POPULAR&campaignId=' + id).expect(200))
      .body.data.entries;
    expect(popular.map((e: { rank: number }) => e.rank)).toEqual([1, 1, 3]);
    await db.client.voteCampaign.update({
      where: { id },
      data: { rules: { resultVisibility: 'AFTER_END' }, version: { increment: 1 } },
    });
    expect(
      (await api.get('/api/v1/rankings?type=POPULAR&campaignId=' + id).expect(200)).body.data
        .entries,
    ).toEqual([]);
  });
  test('A3-10 Excel imports valid rows as drafts and reports invalid or repeated rows without deleting other results', async () => {
    const template = await app.get(Results).template(),
      book = new Workbook();
    await book.xlsx.load(template as never);
    const sheet = book.worksheets[0];
    expect(sheet.getRow(1).values).toEqual([
      undefined,
      'divisionCode',
      'teamId',
      'place',
      'totalScore',
      'captionsJson',
      'award',
      'awardLabel',
    ]);
    sheet.addRow(['', teams[2], 3, 90.125, '[]']);
    sheet.addRow(['', ulid(), 4, 80, '[]']);
    sheet.addRow(['', teams[1], 4, 'bad', '[]']);
    sheet.addRow(['', teams[1], 4, 80, '{']);
    sheet.addRow(['', teams[2], 5, 82, '[]']);
    sheet.addRow(['', teams[1], 4, ' ', '[]']);
    const id = await privateWorkbook(book);
    const expectedRevision = await revision(events[0]);
    const official = (await workspace(events[0])).official;
    const result = (await importFile(events[0], id, expectedRevision).expect(200)).body.data;
    expect(result.imported).toBe(1);
    expect(result.errors.map((e: { row: number }) => e.row)).toEqual([3, 4, 5, 6, 7]);
    expect(result.errors.every((e: { message: string }) => e.message.length > 0)).toBe(true);
    expect(result.errors.map((e: { code: string }) => e.code)).toEqual([
      'TEAM_MISSING',
      'SCORE',
      'CAPTIONS',
      'DUPLICATE',
      'SCORE',
    ]);
    const reloaded = await workspace(events[0]);
    expect(reloaded.lastImport).toEqual({ ...result, createdAt: expect.any(String) });
    expect(reloaded.official).toEqual(official);
    expect(await workspace(events[1])).not.toHaveProperty('lastImport');
    const publicView = (
      await api.get('/api/v1/events/result-event-' + run.toLowerCase() + '-0/results').expect(200)
    ).body.data;
    expect(publicView).not.toHaveProperty('lastImport');
    expect(publicView.divisions.flatMap((d: { entries: unknown[] }) => d.entries)).toHaveLength(
      official.length,
    );
    const rows = (
      await api.get(`/api/admin/v1/events/${events[0]}/results`).set('Cookie', admin).expect(200)
    ).body.data;
    expect(rows).toHaveLength(3);
    expect(await db.client.resultDraft.count({ where: { eventId: events[0] } })).toBe(1);
    expect(
      await db.client.eventResult.count({ where: { eventId: events[0], published: true } }),
    ).toBeGreaterThan(0);
    expect(
      await db.client.eventResult.count({ where: { eventId: events[0], published: false } }),
    ).toBe(0);
    expect(rows.find((r: { teamId: string }) => r.teamId === teams[2])).toMatchObject({
      published: false,
      totalScore: 90.125,
      divisionCode: null,
    });
  });
  test('A3-10 a first import retains a private receipt, rejects stale invalid-only files and safely retries corrected rows', async () => {
    const eventId = await createEvent(3);
    const template = await app.get(Results).template();
    const fileWith = async (rows: unknown[][]) => {
      const book = new Workbook();
      await book.xlsx.load(template as never);
      book.worksheets[0].addRows(rows);
      return privateWorkbook(book);
    };
    const initial = await revision(eventId);
    const fileId = await fileWith([
      ['OPEN', teams[0], 1, 86.25, '[]'],
      ['OPEN', ulid(), 2, 84, '[]'],
      ['open', teams[0], 1, 92, '[]'],
      ['OPEN', teams[1], 2, 'private-cell-text', '[]'],
      ['OPEN', teams[2], 3, 81, '[]', 'GOLD', '{"unsupported":"private-label"}'],
    ]);
    const first = (await importFile(eventId, fileId, initial).expect(200)).body.data;
    expect(first).toMatchObject({
      imported: 1,
      errors: [
        { row: 3, code: 'TEAM_MISSING' },
        { row: 4, code: 'DUPLICATE' },
        { row: 5, code: 'SCORE' },
        { row: 6, code: 'LOCALE' },
      ],
    });
    const loaded = await workspace(eventId);
    expect(loaded.revision).not.toBe(initial);
    expect(loaded.official).toEqual([]);
    expect(loaded.working).toMatchObject([
      { teamId: teams[0], totalScore: 86.25, published: false },
    ]);
    expect(loaded.lastImport).toEqual({ ...first, createdAt: expect.any(String) });
    const audit = await db.client.auditLog.findFirstOrThrow({
      where: { resourceId: eventId, action: 'event_results.import' },
    });
    expect(JSON.stringify(audit.after)).not.toContain('private-');
    expect(JSON.stringify(audit.after)).not.toContain(teams[0]);
    expect(JSON.stringify(loaded.lastImport)).not.toContain('private-');
    expect(JSON.stringify(loaded.lastImport)).not.toContain(fileId);
    const english = await api
      .get('/api/admin/v1/events/' + eventId + '/results/workspace')
      .set('Cookie', admin)
      .set('Accept-Language', 'en')
      .expect(200);
    expect(english.body.data.publication).toMatchObject([{ teamId: teams[0], name: 'Team 0' }]);
    expect(english.body.data.lastImport).toEqual(loaded.lastImport);

    const readerId = ulid(),
      roleId = ulid();
    const reader: string[] = [];
    try {
      await db.client.admin.create({
        data: {
          id: readerId,
          username: 'reader_' + readerId,
          displayName: 'Result reader',
          passwordHash: 'unused',
          status: 'ACTIVE',
          mustChangePassword: false,
          totpEnabled: false,
          roles: {
            create: {
              role: {
                create: {
                  id: roleId,
                  code: 'read_' + roleId,
                  name: 'Read events',
                  builtIn: false,
                  permissions: ['event:read'],
                },
              },
            },
          },
        },
      });
      await app
        .get(Sessions)
        .issue(
          'admin',
          readerId,
          { cookie: (n: string, v: string) => reader.push(n + '=' + v) } as unknown as Response,
          '127.0.0.1',
          'Read events',
        );
      expect(await workspace(eventId, reader)).not.toHaveProperty('lastImport');
      await importFile(eventId, fileId, loaded.revision, reader).expect(403);
    } finally {
      await db.client.adminSession.deleteMany({ where: { adminId: readerId } });
      await db.client.adminRole.deleteMany({ where: { adminId: readerId } });
      await db.client.role.deleteMany({ where: { id: roleId } });
      await db.client.admin.deleteMany({ where: { id: readerId } });
    }
    const bad = await fileWith([['OPEN', teams[1], 2, 'bad', '[]']]);
    await importFile(eventId, bad, initial).expect(409);
    expect((await workspace(eventId)).lastImport).toEqual(loaded.lastImport);
    const readEvent = () => db.client.event.findUniqueOrThrow({ where: { id: eventId } });
    const version = (await readEvent()).version;
    const rejected = (await importFile(eventId, bad, loaded.revision).expect(200)).body.data;
    expect(rejected).toMatchObject({ imported: 0, errors: [{ row: 2, code: 'SCORE' }] });
    const unchanged = await workspace(eventId);
    expect(unchanged.lastImport).toEqual({ ...rejected, createdAt: expect.any(String) });
    expect(unchanged.revision).toBe(loaded.revision);
    expect(unchanged.working).toEqual(loaded.working);
    expect((await readEvent()).version).toBe(version);
    const fixed = await fileWith([['OPEN', teams[1], 2, 84.125, '[]', 'SILVER', '银奖']]);
    await importFile(eventId, fixed, loaded.revision).expect(200);
    const final = await workspace(eventId);
    expect(final.lastImport).toEqual({ imported: 1, errors: [], createdAt: expect.any(String) });
    expect(final.working).toMatchObject([
      { teamId: teams[0], totalScore: 86.25 },
      { teamId: teams[1], totalScore: 84.125, award: 'SILVER' },
    ]);
    expect(final.official).toEqual([]);
    await put(eventId, [item(teams[0], 88, 'OPEN')], false).expect(200);
    expect(await workspace(eventId)).not.toHaveProperty('lastImport');
  });
  test('revisions preserve public standings, require a current revision and keep the first release clock', async () => {
    const event = events[0];
    const url = '/api/admin/v1/events/' + event + '/results';
    const get = async () =>
      (
        await api
          .get(url + '/workspace')
          .set('Cookie', admin)
          .expect(200)
      ).body.data;
    const record = await db.client.event.findUniqueOrThrow({ where: { id: event } });
    const live = async () =>
      (await api.get('/api/v1/events/' + record.slug + '/results').expect(200)).body.data;
    const original = await live();
    const update = (
      items: object[],
      published: boolean,
      expectedRevision: string,
      correctionReason?: string,
    ) =>
      api
        .put(url)
        .set(back)
        .set('Cookie', admin)
        .send({ items, published, expectedRevision, correctionReason });
    const items = [item(teams[0], 89.7)];
    const current = await get();
    const first = current.revision as string;
    await update(items, false, first).expect(200);
    const draft = await get();
    expect(draft).not.toHaveProperty('lastImport');
    expect(draft.hasDraft).toBe(true);
    expect(draft.working[0].totalScore).toBe(89.7);
    expect(draft.official[0].totalScore).not.toBe(89.7);
    expect(await live()).toEqual(original);
    await put(event, items, true).expect(409);
    await update(items, true, first, 'stale').expect(409);
    await update(items, true, draft.revision, '   ').expect(400);
    await api
      .post(url + '/discard')
      .set(back)
      .set('Cookie', admin)
      .send({ expectedRevision: draft.revision })
      .expect(200);
    expect((await get()).hasDraft).toBe(false);
    expect(await live()).toEqual(original);
    await update(items, false, (await get()).revision).expect(200);
    const reason = 'Corrected transcription of the total';
    await update(items, true, (await get()).revision, reason).expect(200);
    const final = await live();
    expect(final.divisions[0].entries[0].totalScore).toBe(89.7);
    expect(final.corrections).toHaveLength(original.corrections.length + 1);
    expect(Object.keys(final.corrections[0]).sort()).toEqual(['publishedAt', 'reason']);
    expect(final.corrections[0].reason).toBe(reason);
    expect((await get()).hasDraft).toBe(false);
    expect((await get()).official[0].id).toBe(
      current.official.find((r: { teamId: string }) => r.teamId === teams[0]).id,
    );
    expect(
      (await db.client.event.findUniqueOrThrow({ where: { id: event } })).resultsPublishedAt,
    ).toEqual(record.resultsPublishedAt);
    const clean = await get();
    const direct = [item(teams[0], 89.8)];
    await update(direct, true, clean.revision, 'Additional score correction').expect(200);
    await update(items, true, clean.revision, 'Stale edit').expect(409);
    const corrected = await get();
    expect(corrected.hasDraft).toBe(false);
    expect(corrected.official[0]).toMatchObject({ id: clean.official[0].id, totalScore: 89.8 });
    expect((await live()).divisions[0].entries[0].totalScore).toBe(89.8);
  });
  test('vote privacy retention clears network identifiers only after campaign end plus configured retention', async () => {
    const ids: string[] = [];
    for (const old of [true, false]) {
      const id = ulid();
      campaigns.push(id);
      await db.client.voteCampaign.create({
        data: {
          id,
          title: {},
          startAt: new Date('2000-01-01'),
          endAt: old ? new Date('2000-01-02') : new Date(Date.now() + 86400000),
          rules: {},
          status: 'CANCELLED',
        },
      });
      const itemId = ulid();
      await db.client.voteItem.create({ data: { id: itemId, campaignId: id, workId: works[0] } });
      const record = ulid();
      ids.push(record);
      await db.client.voteRecord.create({
        data: {
          id: record,
          campaignId: id,
          itemId,
          userId: ulid(),
          voteDate: new Date('2000-01-01'),
          ip: '127.0.0.1',
          deviceId: 'retention-device',
          ua: 'retention-agent',
          status: 'INVALIDATED',
        },
      });
    }
    await app.get(Maintenance).cleanup();
    expect(await db.client.voteRecord.findUniqueOrThrow({ where: { id: ids[0] } })).toMatchObject({
      ip: null,
      deviceId: null,
      ua: null,
      status: 'INVALIDATED',
    });
    expect((await db.client.voteRecord.findUniqueOrThrow({ where: { id: ids[1] } })).ip).toBe(
      '127.0.0.1',
    );
    await app.get(Jobs).revalidate(['rankings']);
  });
  test('publication roster distinguishes name-only, private, awaiting-payment and confirmed teams without requiring site registration for external teams', async () => {
    const eventId = ulid(),
      fixtureTeams = [ulid(), ulid(), ulid(), ulid()],
      userId = ulid();
    events.push(eventId);
    teams.push(...fixtureTeams);
    await db.client.event.create({
      data: {
        id: eventId,
        seasonId,
        slug: 'permission-' + eventId.toLowerCase(),
        name: { en: 'Permission fixture' },
        summary: {},
        description: {},
        startAt: new Date('2014-01-01'),
        endAt: new Date('2014-01-02'),
        timezone: 'Asia/Shanghai',
        country: 'CN',
        city: {},
        venue: {},
        divisions: [],
        priceOverrides: {},
        allowInvitationLetter: false,
        notes: {},
        featured: false,
        status: 'ARCHIVED',
        seo: {},
      },
    });
    for (const [i, id] of fixtureTeams.entries())
      await db.client.team.create({
        data: {
          id,
          slug: 'permission-team-' + id.toLowerCase(),
          name: { en: 'Permission team ' + i },
          country: 'CN',
          city: {},
          type: 'OTHER',
          socials: [],
          status: i === 0 ? 'DRAFT' : 'PUBLISHED',
        },
      });
    await db.client.user.create({
      data: {
        id: userId,
        nickname: 'Permission fixture',
        status: 'ACTIVE',
        isMinor: false,
        locale: 'en',
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
      },
    });
    try {
      for (const [i, teamId] of fixtureTeams.slice(0, 3).entries())
        await db.client.registration.create({
          data: {
            id: ulid(),
            no: 'R' + ulid().slice(-18),
            targetType: 'EVENT',
            targetId: eventId,
            userId,
            teamId,
            teamName: 'Permission team ' + i,
            teamNameKey: 'permission team ' + i,
            country: 'CN',
            city: 'City',
            leaderName: 'Leader',
            leaderPhoneCountryCode: '+86',
            leaderPhone: '13800000000',
            leaderEmail: 'leader@example.test',
            memberCount: 12,
            needInvitationLetter: false,
            attachments: [],
            quote: {},
            locale: 'en',
            submittedAt: new Date(),
            status: i === 1 ? 'AWAITING_PAYMENT' : 'CONFIRMED',
            publication: {
              mode: i === 2 ? 'NONE' : 'NAME',
              reference: 'Written permission',
              decidedAt: new Date().toISOString(),
            },
          },
        });
      const all = fixtureTeams.map((id, i) => item(id, 90 - i, null, i + 1));
      await put(eventId, all, false).expect(200);
      const workspace = (
        await api
          .get('/api/admin/v1/events/' + eventId + '/results/workspace')
          .set('Cookie', admin)
          .expect(200)
      ).body.data;
      expect(workspace.publication).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            teamId: fixtureTeams[0],
            mode: 'NAME',
            visible: true,
            photoVisible: false,
            registrationStatus: 'CONFIRMED',
          }),
          expect.objectContaining({
            teamId: fixtureTeams[1],
            visible: true,
            registrationStatus: 'AWAITING_PAYMENT',
          }),
          expect.objectContaining({ teamId: fixtureTeams[2], mode: 'NONE', visible: false }),
          expect.objectContaining({
            teamId: fixtureTeams[3],
            registrationStatus: null,
            visible: true,
          }),
        ]),
      );
      await put(eventId, all).expect(400);
      await put(
        eventId,
        all.filter((r) => r.teamId !== fixtureTeams[2]),
      ).expect(200);
      const publicResult = (
        await api.get('/api/v1/events/permission-' + eventId.toLowerCase() + '/results').expect(200)
      ).body.data;
      const nameOnly = (index: number) => ({
        name: 'Permission team ' + index,
        publicProfile: false,
        logo: null,
      });
      expect(publicResult.divisions[0].entries.map((r: { team: object }) => r.team)).toEqual([
        nameOnly(0),
        nameOnly(1),
        expect.objectContaining({ id: fixtureTeams[3], publicProfile: true }),
      ]);
      const board = (
        await api.get(`/api/v1/rankings?type=OFFICIAL&seasonId=${seasonId}`).expect(200)
      ).body.data;
      const ranked = board.entries.map((r: { team: object }) => r.team);
      expect(ranked).toEqual(expect.arrayContaining([nameOnly(0), nameOnly(1)]));
      expect(ranked).not.toContainEqual(expect.objectContaining({ name: 'Permission team 2' }));

      // Put NAME and NONE ahead of independent works in both orders. Neither may consume a slot.
      const ordered = [fixtureTeams[1], fixtureTeams[2], fixtureTeams[3], null].map(
        (teamId, i) => ({
          id: ulid(),
          eventId,
          seasonId,
          teamId,
          title: { en: 'Performance ' + i },
          video: { provider: 'MOCK', videoId: ulid(), status: 'READY' },
          featured: false,
          status: 'PUBLISHED' as const,
          publishedAt: new Date(Date.UTC(2014, 0, 10 - i)),
          likeCount: 10 - i,
        }),
      );
      works.push(...ordered.map((w) => w.id));
      await db.client.work.createMany({ data: ordered });
      for (const sort of ['latest', 'hot']) {
        const path = `/api/v1/works?eventId=${eventId}&sort=${sort}&pageSize=1`;
        for (const page of [1, 2]) {
          const list = (await api.get(path + '&page=' + page).expect(200)).body.data;
          expect(list).toMatchObject({ page, total: 2, items: [{ id: ordered[page + 1].id }] });
        }
        const filtered = await api.get(path + '&teamId=' + fixtureTeams[1]).expect(200);
        expect(filtered.body.data).toMatchObject({ total: 0, items: [] });
      }
      const standalone = await api.get('/api/v1/works?teamId=' + fixtureTeams[1]).expect(200);
      expect(standalone.body.data).toMatchObject({
        total: 1,
        items: [{ id: ordered[0].id, event: null, team: { id: fixtureTeams[1] } }],
      });
    } finally {
      await db.client.registration.deleteMany({ where: { targetId: eventId } });
      await db.client.user.delete({ where: { id: userId } });
    }
  });
});
