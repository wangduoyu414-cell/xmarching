import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { createHash, createHmac } from 'node:crypto';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Providers } from '../src/infra/providers';
import { Env } from '../src/config/env';
import { Sessions } from '../src/domain/auth/sessions';
import { Videos } from '../src/domain/review/videos';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
import { AliyunVod } from '../src/infra/aliyun-vod';
import AliyunClient, {
  CreateUploadVideoResponse,
  RefreshUploadVideoResponse,
  GetVideoInfoResponse,
  GetPlayInfoResponse,
} from '@alicloud/vod20170321';
describe('P3 teams, works and local video lifecycle', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    admin: string[],
    seasonId: string;
  const run = ulid(),
    ids: string[] = [],
    headers = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const post = (path: string) =>
    api
      .post('/api/admin/v1/' + path)
      .set(headers)
      .set('Cookie', admin);
  const createWork = async () => {
    const row = (
      await post('works')
        .send({ title: { 'zh-CN': '完整节目', en: 'Complete program' }, seasonId, featured: true })
        .expect(201)
    ).body.data;
    ids.push(row.id);
    return row;
  };
  const upload = async (id: string) =>
    (
      await post(`works/${id}/video/upload-auth`)
        .send({ fileName: 'program.mp4', size: 10000 })
        .expect(200)
    ).body.data;
  test('two editors cannot replace a video with the same expected revision', async () => {
    const work = await createWork();
    const request = () =>
      post(`works/${work.id}/video/upload-auth`).send({
        fileName: 'rehearsal.mp4',
        size: 10000,
        version: work.version,
      });
    expect(work.version).toBe(0);
    const replies = await Promise.all([request(), request()]);
    expect(replies.map((r) => r.status).sort()).toEqual([200, 409]);
    const accepted = replies.find((r) => r.status === 200)!.body.data;
    await request().expect(409);
    const renewed = await post(`works/${work.id}/video/renew-upload-auth`).expect(200);
    expect(renewed.body.data.videoId).toBe(accepted.videoId);
  });
  const callback = (videoId: string, status: string, valid = true) => {
    const body = JSON.stringify({ videoId, status });
    return api
      .post('/api/internal/vod/callback')
      .set('Content-Type', 'application/json')
      .set(
        'x-signature',
        valid
          ? createHmac('sha256', process.env.VOD_CALLBACK_SECRET!).update(body).digest('hex')
          : 'invalid',
      )
      .send(body);
  };
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = 'review_' + run.slice(-12);
    process.env.ADMIN_BOOTSTRAP_PASSWORD = 'ReviewTestPassword123';
    process.env.VOD_CALLBACK_SECRET = 'P3-callback-test-secret-not-for-deployment';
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
    admin = [];
    await app
      .get(Sessions)
      .issue(
        'admin',
        a.id,
        { cookie: (n: string, v: string) => admin.push(`${n}=${v}`) } as unknown as Response,
        '127.0.0.1',
        'P3 test',
      );
    seasonId = ulid();
    const used = (await db.client.season.findMany()).map((s) => s.year);
    await db.client.season.create({
      data: {
        id: seasonId,
        year: [...Array(200)].map((_, i) => 2000 + i).find((y) => !used.includes(y))!,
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
      await db.client.work.deleteMany({ where: { id: { in: ids } } });
      await db.client.team.deleteMany({ where: { id: { in: ids } } });
      await db.client.season.deleteMany({ where: { id: seasonId } });
    }
    await app?.close();
  });
  test('native VOD renews the current upload, re-reads callback state and rejects mixed provider assets', async () => {
    const env = app.get(Env),
      providers = app.get(Providers),
      old = providers.vod;
    const originalGet = env.get.bind(env),
      videoId = 'd'.repeat(32);
    const values: Record<string, string> = {
      VOD_PROVIDER: 'ALIYUN',
      VOD_ACCESS_KEY_ID: 'fixture',
      VOD_ACCESS_KEY_SECRET: 'fixture',
      VOD_REGION: 'ap-southeast-1',
      APP_BASE_URL: 'https://www.example.test',
      VOD_PLAY_DOMAIN: 'https://vod.example.test',
      VOD_PLAY_AUTH_KEY: 'PlaybackFixtureKey123',
      VOD_CALLBACK_SECRET: 'CallbackFixtureKey123',
      VOD_TRANSCODE_TEMPLATE_GROUP_ID: 'b'.repeat(32),
      VOD_URL_AUTH_VALIDITY_SECONDS: '1800',
    };
    const get = jest.spyOn(env, 'get').mockImplementation((key) => values[key] ?? originalGet(key));
    const encoded = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64');
    const credentials = {
      videoId,
      uploadAuth: encoded({
        AccessKeyId: 'temporary',
        AccessKeySecret: 'temporary',
        SecurityToken: 'fixture',
        Expiration: new Date(Date.now() + 3000000).toISOString(),
      }),
      uploadAddress: encoded({
        Endpoint: 'https://oss-ap-southeast-1.aliyuncs.com',
        Bucket: 'vod-fixture',
        FileName: 'fixture/video.mp4',
      }),
    };
    const create = jest
      .spyOn(AliyunClient.prototype, 'createUploadVideoWithOptions')
      .mockResolvedValue(new CreateUploadVideoResponse({ body: credentials }));
    const renew = jest
      .spyOn(AliyunClient.prototype, 'refreshUploadVideoWithOptions')
      .mockResolvedValue(new RefreshUploadVideoResponse({ body: credentials }));
    const info = jest
      .spyOn(AliyunClient.prototype, 'getVideoInfoWithOptions')
      .mockResolvedValue(
        new GetVideoInfoResponse({ body: { video: { videoId, status: 'Transcoding' } } }),
      );
    const time = String(Math.floor(Date.now() / 1000)),
      url = values.APP_BASE_URL + '/api/internal/vod/aliyun/callback';
    const signature = createHash('md5')
      .update(`${url}|${time}|${values.VOD_CALLBACK_SECRET}`)
      .digest('hex');
    const native = (sig = signature) =>
      api
        .post('/api/internal/vod/aliyun/callback')
        .set('x-vod-timestamp', time)
        .set('x-vod-signature', sig)
        .send({
          VideoId: videoId,
          EventType: 'TranscodeComplete',
          Status: 'success',
          Duration: 99999,
          AdditionalProviderField: 'ignored',
        });
    const path = '/fixture/video.m3u8',
      hash = createHash('md5')
        .update(`${path}-${time}-0-0-${values.VOD_PLAY_AUTH_KEY}`)
        .digest('hex');
    const play = jest.spyOn(AliyunClient.prototype, 'getPlayInfoWithOptions').mockResolvedValue(
      new GetPlayInfoResponse({
        body: {
          videoBase: { videoId, status: 'Normal' },
          playInfoList: {
            playInfo: [
              {
                format: 'm3u8',
                status: 'Normal',
                encrypt: 0,
                playURL: `${values.VOD_PLAY_DOMAIN}${path}?auth_key=${time}-0-0-${hash}`,
              },
            ],
          },
        },
      }),
    );
    Reflect.set(providers, 'vod', new AliyunVod(env));
    try {
      const work = await createWork();
      const uploaded = await upload(work.id);
      expect(uploaded.provider).toBe('ALIYUN');
      const refreshed = await post(`works/${work.id}/video/renew-upload-auth`).expect(200);
      expect(refreshed.body.data.videoId).toBe(videoId);
      expect(create).toHaveBeenCalledTimes(1);
      expect(renew).toHaveBeenCalledTimes(1);
      await native('0'.repeat(32)).expect(401);
      expect(info).not.toHaveBeenCalled();
      await native()
        .expect(200)
        .expect((r) => expect(r.body.data.accepted).toBe(true));
      expect(
        (await db.client.work.findUniqueOrThrow({ where: { id: work.id } })).video,
      ).toMatchObject({ status: 'TRANSCODING' });
      info.mockResolvedValue(
        new GetVideoInfoResponse({
          body: {
            video: {
              videoId,
              status: 'Normal',
              duration: 4,
              coverURL: values.VOD_PLAY_DOMAIN + '/cover.jpg',
            },
          },
        }),
      );
      await native().expect(200);
      await native().expect(200);
      expect(
        (await db.client.work.findUniqueOrThrow({ where: { id: work.id } })).video,
      ).toMatchObject({ status: 'READY', durationSec: 4 });
      await post(`works/${work.id}/video/renew-upload-auth`).expect(422);
      await post(`works/${work.id}/publish`).expect(200);
      const view = await api.get('/api/v1/works/' + work.id).expect(200);
      expect(view.body.data.play.hlsUrl).toContain('auth_key=');
      expect(view.body.data.cover.url).toContain('auth_key=');
      const foreign = await createWork();
      await db.client.work.update({
        where: { id: foreign.id },
        data: {
          video: {
            provider: 'MOCK',
            videoId: ulid(),
            status: 'UPLOADING',
            uploadStartedAt: new Date().toISOString(),
          },
        },
      });
      await post(`works/${foreign.id}/video/upload-auth`)
        .send({ fileName: 'test.mp4', size: 10 })
        .expect(422);
      expect(create).toHaveBeenCalledTimes(1);
      // A provider moderation/block decision is authoritative even after a previous READY.
      info.mockResolvedValue(
        new GetVideoInfoResponse({ body: { video: { videoId, status: 'Blocked' } } }),
      );
      await native().expect(200);
      expect(
        (await db.client.work.findUniqueOrThrow({ where: { id: work.id } })).video,
      ).toMatchObject({ status: 'FAILED' });
    } finally {
      Reflect.set(providers, 'vod', old);
      for (const spy of [get, create, renew, info, play]) spy.mockRestore();
    }
  });
  test('lost upload commit acknowledgement preserves the asset, and a completed upload cannot be renewed', async () => {
    const providers = app.get(Providers),
      work = await createWork();
    const transaction = db.client.$transaction.bind(db.client);
    const failure = jest
      .spyOn(db.client, '$transaction')
      .mockImplementationOnce(async (...args) => {
        await Reflect.apply(transaction, db.client, args);
        throw new Error('Simulated lost video commit acknowledgement');
      });
    const remove = jest.spyOn(providers.vod, 'deleteVideo');
    let videoId: string;
    try {
      videoId = (await upload(work.id)).videoId;
      expect(remove).not.toHaveBeenCalled();
      expect(
        (await db.client.work.findUniqueOrThrow({ where: { id: work.id } })).video,
      ).toMatchObject({ videoId });
    } finally {
      failure.mockRestore();
      remove.mockRestore();
    }
    const renew = jest
      .spyOn(providers.vod, 'refreshUploadAuth')
      .mockImplementationOnce(async (id) => {
        const row = await db.client.work.findUniqueOrThrow({ where: { id: work.id } });
        await db.client.work.update({
          where: { id: work.id },
          data: {
            video: {
              ...(row.video as Record<string, string>),
              status: 'READY',
            },
          },
        });
        return {
          videoId: id,
          uploadAddress: 'fixture',
          uploadAuth: 'must-not-be-returned',
          expiresAt: new Date(Date.now() + 60000),
        };
      });
    try {
      const response = await post(`works/${work.id}/video/renew-upload-auth`).expect(422);
      expect(JSON.stringify(response.body)).not.toContain('must-not-be-returned');
    } finally {
      renew.mockRestore();
    }
  });
  test('team CRUD preserves localization, drafts, versions and soft-delete identity; work references are validated', async () => {
    const team = (
      await post('teams')
        .send({
          slug: 'review-' + run.toLowerCase(),
          name: { 'zh-CN': '行进乐团' },
          country: 'CN',
          city: { 'zh-CN': '上海' },
          type: 'COMMUNITY',
          socials: [{ platform: 'website', url: 'https://example.test' }],
          intro: { 'zh-CN': '<p>简介<script>bad()</script></p>' },
        })
        .expect(201)
    ).body.data;
    ids.push(team.id);
    expect(team.intro['zh-CN']).not.toContain('script');
    await api.get('/api/v1/teams/' + team.slug).expect(404);
    const preview = (await post('preview-tokens').send({ type: 'team', id: team.id }).expect(200))
      .body.data;
    const shown = await api.get('/api/v1' + preview.previewPath + '&lang=ja').expect(200);
    expect(shown.headers['cache-control']).toContain('no-store');
    expect(shown.body.data.isFallback).toBe(true);
    const published = (await post(`teams/${team.id}/publish`).expect(200)).body.data;
    await api
      .patch('/api/admin/v1/teams/' + team.id)
      .set(headers)
      .set('Cookie', admin)
      .send({ version: 0, name: { en: 'Stale' } })
      .expect(409);
    const edited = (
      await api
        .patch('/api/admin/v1/teams/' + team.id)
        .set(headers)
        .set('Cookie', admin)
        .send({ version: published.version, name: { en: 'Marching team' } })
        .expect(200)
    ).body.data;
    expect(edited.name['zh-CN']).toBe('行进乐团');
    expect(
      (await api.get('/api/v1/teams/' + team.slug + '?lang=en').expect(200)).body.data.name,
    ).toBe('Marching team');
    await api.get('/api/admin/v1/teams?deleted=false').set('Cookie', admin).expect(200);
    await post('works')
      .send({ title: { 'zh-CN': 'Invalid ref' }, seasonId, teamId: ulid() })
      .expect(400);
    const work = await createWork();
    await api
      .patch('/api/admin/v1/works/' + work.id)
      .set(headers)
      .set('Cookie', admin)
      .send({ version: work.version, teamId: team.id })
      .expect(200);
    await api
      .delete('/api/admin/v1/teams/' + team.id)
      .set(headers)
      .set('Cookie', admin)
      .expect(204);
    await api.get('/api/v1/teams/' + team.slug).expect(404);
    await post(`teams/${team.id}/restore`).expect(200);
  });
  test('A3-1/A3-2 signed callbacks and polling make video READY; publishing requires readiness; HLS expires after two hours', async () => {
    const work = await createWork();
    await post(`works/${work.id}/publish`).expect(400);
    const auth = await upload(work.id);
    await callback(auth.videoId, 'READY', false).expect(401);
    expect(
      (await db.client.work.findUniqueOrThrow({ where: { id: work.id } })).video,
    ).toMatchObject({ status: 'UPLOADING' });
    await callback(auth.videoId, 'TRANSCODING').expect(204);
    await callback(auth.videoId, 'READY').expect(204);
    const ready = await db.client.work.findUniqueOrThrow({ where: { id: work.id } });
    expect(ready.video).toMatchObject({ status: 'READY', durationSec: 4 });
    await callback(auth.videoId, 'READY').expect(204);
    await callback(auth.videoId, 'TRANSCODING').expect(204);
    expect((await db.client.work.findUniqueOrThrow({ where: { id: work.id } })).version).toBe(
      ready.version,
    );
    await post(`works/${work.id}/publish`).expect(200);
    const detail = (await api.get('/api/v1/works/' + work.id + '?lang=en').expect(200)).body.data;
    expect(detail.liked).toBe(false);
    expect(detail.publishedAt).toBeTruthy();
    expect(Date.parse(detail.play.expiresAt) - Date.now()).toBeGreaterThan(7195000);
    const url = new URL(detail.play.hlsUrl),
      raw = request(app.getHttpServer());
    const manifest = await raw.get(url.pathname + url.search).expect(200);
    expect(manifest.text).toContain('#EXTM3U');
    const segment = manifest.text.split('\n').find((s: string) => s.startsWith('segment-'))!;
    await raw.get(url.pathname.replace('index.m3u8', segment)).expect(200);
    const expired = new URL(url);
    expired.searchParams.set('expires', '1');
    await raw.get(expired.pathname + expired.search).expect(401);
    const freshProviders = new Providers(app.get(Env));
    expect((await freshProviders.vod.getVideoInfo(auth.videoId)).status).toBe('READY');
    expect((await freshProviders.vod.signPlayUrl(auth.videoId, 7200)).hlsUrl).toContain(
      auth.videoId,
    );
    freshProviders.s3.destroy();
    await api.get(`/api/v1/works?seasonId=${seasonId}&sort=hot&featured=true`).expect(200);
    await api
      .get(`/api/admin/v1/works?videoStatus=READY&deleted=false`)
      .set('Cookie', admin)
      .expect(200);
    const other = await createWork(),
      pending = await upload(other.id);
    await db.client.work.update({
      where: { id: other.id },
      data: {
        video: {
          provider: 'MOCK',
          videoId: pending.videoId,
          status: 'UPLOADING',
          uploadStartedAt: new Date(Date.now() - 660000).toISOString(),
        },
      },
    });
    expect((await app.get(Videos).poll()).refreshed).toBeGreaterThanOrEqual(1);
    expect(
      (await db.client.work.findUniqueOrThrow({ where: { id: other.id } })).video,
    ).toMatchObject({ status: 'READY' });
  });
  test('replacement callbacks cannot target an old video; deletion waits until replacement is READY and trash retention expires', async () => {
    const work = await createWork(),
      first = await upload(work.id);
    await callback(first.videoId, 'READY').expect(204);
    const deletion = jest.spyOn(app.get(Providers).vod, 'deleteVideo');
    const second = await upload(work.id);
    expect(deletion).not.toHaveBeenCalled();
    await callback(first.videoId, 'FAILED').expect(204);
    expect(
      (await db.client.work.findUniqueOrThrow({ where: { id: work.id } })).video,
    ).toMatchObject({ videoId: second.videoId, status: 'UPLOADING' });
    await callback(second.videoId, 'READY').expect(204);
    expect(deletion).toHaveBeenCalledWith(first.videoId);
    await callback(second.videoId, 'READY').expect(204);
    expect(deletion).toHaveBeenCalledTimes(1);
    await api
      .delete('/api/admin/v1/works/' + work.id)
      .set(headers)
      .set('Cookie', admin)
      .expect(204);
    expect(await app.get(Videos).cleanup()).toBe(0);
    await db.client.work.update({
      where: { id: work.id },
      data: { deletedAt: new Date(Date.now() - 31 * 86400000) },
    });
    expect(await app.get(Videos).cleanup()).toBe(1);
    expect(deletion).toHaveBeenCalledWith(second.videoId);
    expect(await app.get(Videos).cleanup()).toBe(0);
    deletion.mockRestore();
    await post(`works/${work.id}/restore`).expect(200);
    await post(`works/${work.id}/publish`).expect(400);
    const row = await db.client.work.findUniqueOrThrow({ where: { id: work.id } });
    expect(row.status).toBe('OFFLINE');
    expect(row.video).toEqual({});
  });
  test('work preview uses nullable publication date and typed responses; readonly users cannot upload or publish', async () => {
    const work = await createWork(),
      preview = (await post('preview-tokens').send({ type: 'work', id: work.id }).expect(200)).body
        .data;
    expect(
      (await api.get('/api/v1' + preview.previewPath).expect(200)).body.data.publishedAt,
    ).toBeNull();
    await api.get('/api/v1/works/' + work.id).expect(404);
    await api
      .post(`/api/admin/v1/works/${work.id}/video/upload-auth`)
      .set(headers)
      .send({ fileName: 'program.mp4', size: 1 })
      .expect(401);
    const role = await db.client.role.findUniqueOrThrow({ where: { code: 'VIEWER' } }),
      id = ulid();
    await db.client.admin.create({
      data: {
        id,
        username: 'viewer_' + run,
        passwordHash: 'unused',
        displayName: 'Viewer',
        totpEnabled: false,
        mustChangePassword: false,
        status: 'ACTIVE',
      },
    });
    await db.client.adminRole.create({ data: { adminId: id, roleId: role.id } });
    const cookies: string[] = [];
    await app
      .get(Sessions)
      .issue(
        'admin',
        id,
        { cookie: (n: string, v: string) => cookies.push(`${n}=${v}`) } as unknown as Response,
        '127.0.0.1',
        'P3 viewer',
      );
    await api
      .post(`/api/admin/v1/works/${work.id}/publish`)
      .set(headers)
      .set('Cookie', cookies)
      .expect(403);
    await db.client.adminRole.deleteMany({ where: { adminId: id } });
    await db.client.adminSession.deleteMany({ where: { adminId: id } });
    await db.client.admin.delete({ where: { id } });
  });
});
