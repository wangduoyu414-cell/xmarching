import { VoteModeration } from '../src/domain/voting/vote-moderation';
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { once } from 'node:events';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Sessions } from '../src/domain/auth/sessions';
import { sha256 } from '../src/common/crypto';
import { Prisma } from '../src/generated/prisma/client';
import { VoteRulesDto } from '../src/domain/voting/vote.dto';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('P3 voting campaigns and atomic daily quotas', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    admin: string[],
    seasonId: string,
    callback: Server;
  const callbackEnv = {
      url: process.env.REVALIDATE_URL,
      secret: process.env.REVALIDATE_SECRET,
    },
    callbackTags: string[][] = [];
  const run = ulid(),
    users: string[] = [],
    cookies: string[][] = [],
    campaigns: string[] = [],
    works: string[] = [],
    front = { Origin: 'http://localhost:3001', 'X-Requested-With': 'xmarching-web' },
    back = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const defaults: VoteRulesDto = {
    votesPerUserPerDay: 3,
    maxVotesPerItemPerUserPerDay: 3,
    requirePhoneVerified: true,
    captchaAfterVotes: null,
    resultVisibility: 'ALWAYS',
  };
  const adminPost = (path: string) =>
    api
      .post('/api/admin/v1/' + path)
      .set(back)
      .set('Cookie', admin);
  const cast = (id: string, itemId: string, i = 0, extra: object = {}) =>
    api
      .post(`/api/v1/vote-campaigns/${id}/votes`)
      .set(front)
      .set('Cookie', cookies[i])
      .set('X-Device-Id', 'device-' + i)
      .send({ itemId, ...extra });
  async function campaign(rules: Partial<VoteRulesDto> = {}, times: object = {}) {
    const c = (
      await adminPost('vote-campaigns')
        .send({
          title: { 'zh-CN': '最喜爱节目', en: 'Favorite program' },
          description: { 'zh-CN': '<p>投票规则</p>' },
          seasonId,
          startAt: new Date(Date.now() - 3600000).toISOString(),
          endAt: new Date(Date.now() + 3600000).toISOString(),
          rules: { ...defaults, ...rules },
          ...times,
        })
        .expect(201)
    ).body.data;
    campaigns.push(c.id);
    const item = (
      await adminPost(`vote-campaigns/${c.id}/items`)
        .send({ workId: works[0], sort: 1 })
        .expect(201)
    ).body.data;
    const second = (
      await adminPost(`vote-campaigns/${c.id}/items`)
        .send({ workId: works[1], sort: 0 })
        .expect(201)
    ).body.data;
    const published = (await adminPost(`vote-campaigns/${c.id}/publish`).expect(200)).body.data;
    return { c: published, item, second };
  }
  beforeAll(async () => {
    // Backend integration tests must not depend on, or invalidate, the developer's frontend.
    process.env.REVALIDATE_SECRET = randomUUID() + randomUUID();
    callback = createServer(async (req, res) => {
      if (req.headers['x-revalidate-secret'] !== process.env.REVALIDATE_SECRET) {
        res.writeHead(401).end();
        return;
      }
      let raw = '';
      for await (const chunk of req) raw += chunk;
      callbackTags.push(JSON.parse(raw).tags);
      res.end('ok');
    }).listen(0, '127.0.0.1');
    await once(callback, 'listening');
    process.env.REVALIDATE_URL = `http://127.0.0.1:${(callback.address() as AddressInfo).port}/api/revalidate`;
    process.env.ADMIN_BOOTSTRAP_USERNAME = 'votes_' + run.slice(-12);
    process.env.ADMIN_BOOTSTRAP_PASSWORD = 'VotingTestPassword123';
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
    admin = [];
    await app
      .get(Sessions)
      .issue(
        'admin',
        a.id,
        { cookie: (n: string, v: string) => admin.push(`${n}=${v}`) } as unknown as Response,
        '127.0.0.1',
        'P3 vote',
      );
    const used = (await db.client.season.findMany()).map((s) => s.year);
    seasonId = ulid();
    await db.client.season.create({
      data: {
        id: seasonId,
        year: [...Array(200)].map((_, i) => 2000 + i).find((y) => !used.includes(y))!,
        name: { 'zh-CN': '投票赛季' },
        isCurrent: false,
        notice: {},
        scheduleNote: {},
        status: 'PUBLISHED',
      },
    });
    for (let i = 0; i < 2; i++) {
      const id = ulid();
      works.push(id);
      await db.client.work.create({
        data: {
          id,
          seasonId,
          title: { 'zh-CN': '候选' + i, en: 'Candidate ' + i },
          video: {
            provider: 'MOCK',
            videoId: ulid(),
            status: 'READY',
            uploadStartedAt: new Date().toISOString(),
          },
          featured: true,
          status: 'PUBLISHED',
          publishedAt: new Date(),
        },
      });
    }
    for (let i = 0; i < 3; i++) {
      const id = ulid();
      users.push(id);
      await db.client.user.create({
        data: {
          id,
          nickname: 'Voter',
          locale: 'en',
          status: 'ACTIVE',
          isMinor: false,
          registerChannel: 'SMS',
          registeredIp: '127.0.0.1',
          phoneCountryCode: '+86',
          phone: '1380000000' + i,
          phoneVerifiedAt: i === 2 ? null : new Date(),
        },
      });
      const c: string[] = [];
      await app
        .get(Sessions)
        .issue(
          'user',
          id,
          { cookie: (n: string, v: string) => c.push(`${n}=${v}`) } as unknown as Response,
          '127.0.0.1',
          'P3 voter',
        );
      cookies.push(c);
      await db.client.consent.createMany({
        data: (['USER_AGREEMENT', 'PRIVACY_POLICY'] as const).map((docKey) => ({
          id: ulid(),
          userId: id,
          docKey,
          version: 1,
          locale: 'en',
          acceptedAt: new Date(),
          ip: '127.0.0.1',
          ua: 'P3 voter',
        })),
      });
    }
  });
  beforeEach(async () => {
    await app
      .get(RedisStore)
      .client.del(
        ...users.map((id) => 'limit:' + sha256('vote:user:' + id)),
        ...['::ffff:127.0.0.1', '::1', '127.0.0.1'].map((ip) => 'limit:' + sha256('vote:ip:' + ip)),
      );
  });
  afterAll(async () => {
    if (db) {
      await db.client.voteRecord.deleteMany({ where: { campaignId: { in: campaigns } } });
      await db.client.voteDailyCounter.deleteMany({ where: { campaignId: { in: campaigns } } });
      await db.client.voteItem.deleteMany({ where: { campaignId: { in: campaigns } } });
      await db.client.voteCampaign.deleteMany({ where: { id: { in: campaigns } } });
      await db.client.work.deleteMany({ where: { id: { in: works } } });
      await db.client.season.deleteMany({ where: { id: seasonId } });
      await db.client.consent.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
    }
    await app?.close();
    if (callback)
      await new Promise<void>((resolve, reject) =>
        callback.close((e) => (e ? reject(e) : resolve())),
      );
    for (const [key, value] of [
      ['REVALIDATE_URL', callbackEnv.url],
      ['REVALIDATE_SECRET', callbackEnv.secret],
    ] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  test('A3-4 non-active campaigns, phone verification, daily and per-item limits return the specified errors', async () => {
    const future = await campaign(
      {},
      {
        startAt: new Date(Date.now() + 3600000).toISOString(),
        endAt: new Date(Date.now() + 7200000).toISOString(),
      },
    );
    expect((await cast(future.c.id, future.item.id).expect(422)).body.error.code).toBe(
      'VOTE_NOT_ACTIVE',
    );
    const ended = await campaign(
      {},
      {
        startAt: new Date(Date.now() - 7200000).toISOString(),
        endAt: new Date(Date.now() - 3600000).toISOString(),
      },
    );
    expect((await cast(ended.c.id, ended.item.id).expect(422)).body.error.code).toBe(
      'VOTE_NOT_ACTIVE',
    );
    const { c, item, second } = await campaign({
      votesPerUserPerDay: 2,
      maxVotesPerItemPerUserPerDay: 1,
    });
    expect((await cast(c.id, item.id, 2).expect(422)).body.error.code).toBe('CONTACT_NOT_VERIFIED');
    await cast(c.id, item.id).expect(200);
    expect((await cast(c.id, item.id).expect(409)).body.error.code).toBe('ALREADY_VOTED');
    await cast(c.id, second.id).expect(200);
    expect((await cast(c.id, second.id).expect(422)).body.error.code).toBe('VOTE_LIMIT_REACHED');
  });
  test('A3-5 twenty concurrent requests consume exactly the daily quota and keep records, daily counter and candidate count equal', async () => {
    const { c, item } = await campaign();
    const responses = await Promise.all(Array.from({ length: 20 }, () => cast(c.id, item.id)));
    expect(responses.filter((r) => r.status === 200)).toHaveLength(3);
    expect(
      responses.filter((r) => r.status === 422 && r.body.error.code === 'VOTE_LIMIT_REACHED'),
    ).toHaveLength(17);
    expect(await db.client.voteRecord.count({ where: { campaignId: c.id } })).toBe(3);
    expect((await db.client.voteItem.findUniqueOrThrow({ where: { id: item.id } })).voteCount).toBe(
      3,
    );
    expect(
      (
        await db.client.voteDailyCounter.findFirstOrThrow({
          where: { campaignId: c.id, userId: users[0] },
        })
      ).total,
    ).toBe(3);
    const stats = (
      await api.get(`/api/admin/v1/vote-campaigns/${c.id}/stats`).set('Cookie', admin).expect(200)
    ).body.data;
    expect(stats.totalValid).toBe(3);
    expect(stats.uniqueVoters).toBe(1);
  });
  test('A3-6 CAPTCHA becomes required after threshold; successful optional idempotency replay does not consume another vote', async () => {
    const { c, item } = await campaign({ captchaAfterVotes: 1 });
    const key = randomUUID();
    await cast(c.id, item.id).set('Idempotency-Key', key).expect(200);
    expect(
      (await cast(c.id, item.id).set('Idempotency-Key', key).expect(200)).body.data.myVotesToday,
    ).toBe(1);
    expect((await cast(c.id, item.id).expect(400)).body.error.code).toBe('CAPTCHA_REQUIRED');
    expect(
      (await cast(c.id, item.id, 0, { captchaTicket: 'bad' }).expect(400)).body.error.code,
    ).toBe('CAPTCHA_FAILED');
    expect(
      (await cast(c.id, item.id, 0, { captchaTicket: 'dev-pass' }).expect(200)).body.data
        .myVotesToday,
    ).toBe(2);
    const view = (
      await api
        .get('/api/v1/vote-campaigns/' + c.id)
        .set('Cookie', cookies[0])
        .expect(200)
    ).body.data;
    expect(view.my.captchaRequired).toBe(true);
    expect(view.my.remainingToday).toBe(1);
  });
  test('A3-8 hidden results never leak through campaign, vote result or work detail; started rules freeze and end can only extend', async () => {
    const { c, item } = await campaign({ resultVisibility: 'AFTER_END' });
    expect((await cast(c.id, item.id).expect(200)).body.data.voteCount).toBeNull();
    const view = (await api.get('/api/v1/vote-campaigns/' + c.id).expect(200)).body.data;
    expect(view.my).toBeNull();
    expect(
      view.items.every(
        (i: { rank: unknown; voteCount: unknown }) => i.rank === null && i.voteCount === null,
      ),
    ).toBe(true);
    expect(
      (await api.get('/api/v1/works/' + works[0]).expect(200)).body.data.votes.find(
        (v: { campaignId: string }) => v.campaignId === c.id,
      ).voteCount,
    ).toBeNull();
    await api
      .patch('/api/admin/v1/vote-campaigns/' + c.id)
      .set(back)
      .set('Cookie', admin)
      .send({ version: c.version, rules: { ...defaults, resultVisibility: 'ALWAYS' } })
      .expect(422);
    await api
      .patch('/api/admin/v1/vote-campaigns/' + c.id)
      .set(back)
      .set('Cookie', admin)
      .send({ version: c.version, endAt: new Date(Date.now() + 1800000).toISOString() })
      .expect(422);
    await api
      .patch('/api/admin/v1/vote-campaigns/' + c.id)
      .set(back)
      .set('Cookie', admin)
      .send({ version: c.version, endAt: new Date(Date.now() + 7200000).toISOString() })
      .expect(200);
    await api
      .delete(`/api/admin/v1/vote-campaigns/${c.id}/items/${item.id}`)
      .set(back)
      .set('Cookie', admin)
      .expect(422);
    await db.client.voteCampaign.update({
      where: { id: c.id },
      data: { endAt: new Date(Date.now() - 1000) },
    });
    const ended = (await api.get('/api/v1/vote-campaigns/' + c.id).expect(200)).body.data;
    expect(ended.items[0]).toMatchObject({ voteCount: 1, rank: 1 });
    await db.client.voteCampaign.update({
      where: { id: c.id },
      data: {
        rules: { ...defaults, resultVisibility: 'HIDDEN' } as unknown as Prisma.InputJsonValue,
      },
    });
    expect(
      (await api.get('/api/v1/vote-campaigns/' + c.id).expect(200)).body.data.items.every(
        (i: { voteCount: unknown }) => i.voteCount === null,
      ),
    ).toBe(true);
    await api.get('/api/admin/v1/vote-campaigns?deleted=false').set('Cookie', admin).expect(200);
    await api.get('/api/v1/vote-campaigns?phase=ENDED').expect(200);
    await api.get('/api/v1/vote-campaigns/current').expect(200);
    const records = (
      await api
        .get(`/api/admin/v1/vote-campaigns/${c.id}/records?status=VALID`)
        .set('Cookie', admin)
        .expect(200)
    ).body.data;
    expect(records.total).toBe(1);
    expect(records.items[0].deviceId).toBe('device-0');
  });
  test('A3-7/A3-11 anomaly detection flags multi-account IP votes, review updates boards and homepage without restoring daily quota', async () => {
    const old = await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'vote.config' } });
    try {
      await db.client.siteSetting.update({
        where: { key: 'vote.config' },
        data: {
          value: {
            anomaly: {
              ipDailyVotes: 50,
              ipDistinctUsers: 1,
              deviceDistinctUsers: 5,
              newAccountHours: 0,
            },
          },
        },
      });
      const { c, item } = await campaign(
        {},
        { startAt: new Date(Date.now() - 10000).toISOString() },
      );
      const unranked = (await api.get('/api/v1/vote-campaigns/' + c.id).expect(200)).body.data
        .items;
      expect(unranked.find((i: { itemId: string }) => i.itemId === item.id)).toMatchObject({
        voteCount: 0,
        rank: null,
      });
      expect(
        (await api.get('/api/v1/rankings?type=POPULAR&campaignId=' + c.id).expect(200)).body.data
          .entries,
      ).toEqual([]);
      await cast(c.id, item.id, 0).expect(200);
      await cast(c.id, item.id, 1).expect(200);
      const path = '/api/v1/rankings?type=POPULAR&campaignId=' + c.id;
      expect((await api.get(path).expect(200)).body.data.entries[0].voteCount).toBe(2);
      const home = (await api.get('/api/v1/home').expect(200)).body.data;
      expect(home.featuredWorks.length).toBeGreaterThan(0);
      expect(home.currentVote.id).toBe(c.id);
      expect(home.topRanking[0].voteCount).toBe(2);
      expect((await app.get(VoteModeration).detect()).affected).toBeGreaterThanOrEqual(2);
      const records = await db.client.voteRecord.findMany({
        where: { campaignId: c.id },
        orderBy: { createdAt: 'asc' },
      });
      expect(
        records.every((r) => r.status === 'FLAGGED' && r.flagReason === 'IP_MULTI_ACCOUNT'),
      ).toBe(true);
      const checkPending = async (pending: number, valid: number) => {
        const stats = (
          await api
            .get(`/api/admin/v1/vote-campaigns/${c.id}/stats`)
            .set('Cookie', admin)
            .expect(200)
        ).body.data;
        expect(stats.totalFlagged).toBe(pending);
        expect(stats.totalValid).toBe(valid);
        expect(stats.items.find((i: { itemId: string }) => i.itemId === item.id).flaggedCount).toBe(
          pending,
        );
        expect(
          await db.client.voteRecord.count({ where: { campaignId: c.id, status: 'FLAGGED' } }),
        ).toBe(pending);
      };
      await checkPending(2, 0);
      expect(
        (await api.get(path).expect(200)).body.data.entries.every(
          (e: { voteCount: number }) => e.voteCount === 0,
        ),
      ).toBe(true);
      callbackTags.length = 0;
      const duplicateInvalidations = await Promise.all(
        [0, 1].map(() =>
          adminPost('vote-records/invalidate')
            .send({ ids: [records[0].id] })
            .expect(200),
        ),
      );
      expect(duplicateInvalidations.reduce((sum, r) => sum + r.body.data.affected, 0)).toBe(1);
      await checkPending(1, 0);
      const callbackDeadline = Date.now() + 5000;
      while (
        !callbackTags.some((tags) =>
          ['votes', 'rankings', 'works', 'home'].every((tag) => tags.includes(tag)),
        )
      ) {
        if (Date.now() >= callbackDeadline)
          throw new Error('Vote review frontend revalidation callback missing');
        await new Promise((resolve) => setTimeout(resolve, 30));
      }
      expect(
        (await db.client.voteItem.findUniqueOrThrow({ where: { id: item.id } })).voteCount,
      ).toBe(0);
      await adminPost('vote-records/restore')
        .send({ ids: records.map((r) => r.id) })
        .expect(200);
      await checkPending(0, 2);
      expect((await api.get(path).expect(200)).body.data.entries[0].voteCount).toBe(2);
      expect(
        (
          await adminPost('vote-records/restore')
            .send({ ids: records.map((r) => r.id) })
            .expect(200)
        ).body.data.affected,
      ).toBe(0);
      await checkPending(0, 2);
      expect((await app.get(VoteModeration).detect()).affected).toBe(0);
      expect(
        (
          await db.client.voteDailyCounter.findFirstOrThrow({
            where: { campaignId: c.id, userId: users[0] },
          })
        ).total,
      ).toBe(1);
      await adminPost('vote-records/flag')
        .send({ ids: [records[0].id], reason: 'Manual check' })
        .expect(200);
      await checkPending(1, 1);
      expect(
        (await db.client.voteItem.findUniqueOrThrow({ where: { id: item.id } })).voteCount,
      ).toBe(1);
      expect(
        (await api.get('/api/admin/v1/dashboard').set('Cookie', admin).expect(200)).body.data.votes
          .flaggedPending,
      ).toBeGreaterThanOrEqual(1);
      await adminPost('vote-records/restore')
        .send({ ids: [records[0].id] })
        .expect(200);
      await checkPending(0, 2);
    } finally {
      await db.client.siteSetting.update({
        where: { key: 'vote.config' },
        data: { value: old.value as Prisma.InputJsonValue },
      });
    }
  });
  test('pending-count migration reconciles legacy totals including empty candidates without changing valid votes or daily quotas', async () => {
    const { c, item, second } = await campaign();
    await cast(c.id, item.id, 0).expect(200);
    await cast(c.id, item.id, 1).expect(200);
    const records = await db.client.voteRecord.findMany({ where: { campaignId: c.id } });
    await adminPost('vote-records/flag')
      .send({ ids: [records[0].id], reason: 'Review' })
      .expect(200);
    const sql = readFileSync(
      join(__dirname, '../prisma/migrations/20261101001100_pending_vote_counts/migration.sql'),
      'utf8',
    );
    const rollback = new Error('Rollback legacy counter fixtures');
    await expect(
      db.client.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM vote_campaigns WHERE id=${c.id} FOR UPDATE`;
        await tx.voteItem.updateMany({ where: { campaignId: c.id }, data: { flaggedCount: 99 } });
        const beforeQuotas = await tx.voteDailyCounter.findMany({
          where: { campaignId: c.id },
          orderBy: { userId: 'asc' },
        });
        await tx.$executeRawUnsafe(sql);
        expect(await tx.voteItem.findUniqueOrThrow({ where: { id: item.id } })).toMatchObject({
          flaggedCount: 1,
          voteCount: 1,
        });
        expect(await tx.voteItem.findUniqueOrThrow({ where: { id: second.id } })).toMatchObject({
          flaggedCount: 0,
          voteCount: 0,
        });
        expect(
          await tx.voteRecord.findMany({ where: { campaignId: c.id, status: 'FLAGGED' } }),
        ).toHaveLength(1);
        expect(
          await tx.voteDailyCounter.findMany({
            where: { campaignId: c.id },
            orderBy: { userId: 'asc' },
          }),
        ).toEqual(beforeQuotas);
        expect(await tx.$executeRawUnsafe(sql)).toBe(0);
        throw rollback;
      }),
    ).rejects.toBe(rollback);
  });
});
