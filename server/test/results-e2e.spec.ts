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
  const revision = async (id: string) =>
    (
      await api
        .get('/api/admin/v1/events/' + id + '/results/workspace')
        .set('Cookie', admin)
        .expect(200)
    ).body.data.revision as string;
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
    const latest = (await api.get(url + '&lang=en').expect(200)).body.data.entries;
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
    expect((await api.get(url).expect(200)).body.data.entries[0].team.id).toBe(teams[1]);
    await publish(events[2], [
      item(teams[0], 90.333),
      item(teams[1], 85, null, 2),
      item(teams[2], 91.123, 'OPEN'),
    ]);
    const grouped = (await api.get(url + '&division=OPEN&lang=en').expect(200)).body.data;
    expect(grouped.division).toEqual({ code: 'OPEN', name: 'Open' });
    expect(grouped.entries).toHaveLength(1);
    const likes = (await api.get(`/api/v1/rankings?type=LIKES&seasonId=${seasonId}`).expect(200))
      .body.data.entries;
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
    const bytes = Buffer.from(await book.xlsx.writeBuffer()),
      id = ulid(),
      key = 'test/results/' + run + '.xlsx';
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
    const expectedRevision = await revision(events[0]);
    const result = (
      await api
        .post(`/api/admin/v1/events/${events[0]}/results/import`)
        .set(back)
        .set('Cookie', admin)
        .send({ fileId: id, expectedRevision })
        .expect(200)
    ).body.data;
    expect(result.imported).toBe(1);
    expect(result.errors.map((e: { row: number }) => e.row)).toEqual([3, 4, 5, 6, 7]);
    expect(result.errors.every((e: { message: string }) => e.message.length > 0)).toBe(true);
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
  test('revisions preserve public standings, require a current draft and keep the first release clock', async () => {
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
});
