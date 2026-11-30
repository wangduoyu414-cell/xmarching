import Client, {
  UploadMediaByURLResponse,
  GetURLUploadInfosResponse,
  CreateUploadVideoResponse,
  RefreshUploadVideoResponse,
  GetVideoInfoResponse,
  GetPlayInfoResponse,
  DeleteVideoResponse,
} from '@alicloud/vod20170321';
import { createHash } from 'node:crypto';
import { AliyunVod } from '../src/infra/aliyun-vod';
import { Env, validateEnv } from '../src/config/env';
import { testEnv } from './env';
const id = 'a'.repeat(32);
const settings = () => ({
  ...testEnv(),
  VOD_PROVIDER: 'ALIYUN',
  VOD_ACCESS_KEY_ID: 'fixture-id',
  VOD_ACCESS_KEY_SECRET: 'fixture-secret',
  VOD_REGION: 'ap-southeast-1',
  APP_BASE_URL: 'https://www.example.test',
  VOD_PLAY_DOMAIN: 'https://vod.example.test',
  VOD_PLAY_AUTH_KEY: 'PlaybackFixtureKey123',
  VOD_CALLBACK_SECRET: 'CallbackFixtureKey123',
  VOD_TRANSCODE_TEMPLATE_GROUP_ID: 'b'.repeat(32),
  VOD_URL_AUTH_VALIDITY_SECONDS: '1800',
});
const make = () => {
  const values = validateEnv(settings());
  return new AliyunVod({ get: (key: string) => values[key] ?? '' } as Env);
};
const encoded = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64');
const upload = () => ({
  videoId: id,
  uploadAuth: encoded({
    AccessKeyId: 'temporary-id',
    AccessKeySecret: 'temporary-secret',
    SecurityToken: 'fixture-token',
    Expiration: new Date(Date.now() + 3000000).toISOString(),
  }),
  uploadAddress: encoded({
    Endpoint: 'http://oss-ap-southeast-1.aliyuncs.com',
    Bucket: 'vod-fixture',
    FileName: 'video/file.mp4',
  }),
});
describe('Alibaba VOD adapter', () => {
  it('imports a private storage URL once and maps the returned job to its media ID', async () => {
    const importCall = jest
      .spyOn(Client.prototype, 'uploadMediaByURLWithOptions')
      .mockResolvedValue(
        new UploadMediaByURLResponse({ body: { uploadJobs: [{ jobId: 'job-1' }] } }),
      );
    const poll = jest.spyOn(Client.prototype, 'getURLUploadInfosWithOptions').mockResolvedValue(
      new GetURLUploadInfosResponse({
        body: { URLUploadInfoList: [{ jobId: 'job-1', status: 'SUCCESS', mediaId: id }] },
      }),
    );
    const vod = make(),
      sourceUrl = 'https://storage.example.test/private.mp4?signature=fixture';
    expect(
      await vod.importMedia({
        sourceUrl,
        title: 'Homework',
        requestId: 'submission-1',
        templateGroupId: 'c'.repeat(32),
      }),
    ).toBe('job-1');
    expect(importCall).toHaveBeenCalledTimes(1);
    expect(importCall.mock.calls[0][0]).toMatchObject({
      uploadURLs: encodeURIComponent(sourceUrl),
      sessionId: 'submission-1',
      templateGroupId: 'c'.repeat(32),
    });
    expect(await vod.importedMedia({ jobId: 'job-1' })).toEqual({
      status: 'READY',
      videoId: id,
      jobId: 'job-1',
    });
    poll.mockResolvedValueOnce(
      new GetURLUploadInfosResponse({
        body: { URLUploadInfoList: [{ jobId: 'job-1', status: 'FAIL' }] },
      }),
    );
    expect(await vod.importedMedia({ jobId: 'job-1' })).toEqual({
      status: 'FAILED',
      videoId: undefined,
      jobId: 'job-1',
    });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });
  it('validates region, HTTPS origins and the actual signing/transcode configuration', () => {
    expect(() => validateEnv(settings())).not.toThrow();
    for (const patch of [
      { VOD_REGION: 'cn-shanghai' },
      { VOD_PLAY_DOMAIN: 'http://vod.example.test' },
      { VOD_PLAY_DOMAIN: 'https://vod.example.test/path' },
      { VOD_CALLBACK_SECRET: 'fixture' },
      { VOD_TRANSCODE_TEMPLATE_GROUP_ID: '' },
      { VOD_URL_AUTH_VALIDITY_SECONDS: '0' },
    ])
      expect(() => validateEnv({ ...settings(), ...patch })).toThrow('VOD_');
  });
  it('creates and renews credentials for the same asset, upgrades upload TLS and never retries secretly', async () => {
    const create = jest
      .spyOn(Client.prototype, 'createUploadVideoWithOptions')
      .mockResolvedValue(new CreateUploadVideoResponse({ body: upload() }));
    const renew = jest
      .spyOn(Client.prototype, 'refreshUploadVideoWithOptions')
      .mockResolvedValue(new RefreshUploadVideoResponse({ body: upload() }));
    const vod = make(),
      input = { title: 'work', fileName: 'video.mp4', size: 1234 };
    const result = await vod.createUploadAuth(input);
    expect(JSON.parse(Buffer.from(result.uploadAddress, 'base64').toString()).Endpoint).toBe(
      'https://oss-ap-southeast-1.aliyuncs.com',
    );
    expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(create.mock.calls[0][0]).toMatchObject({
      title: input.title,
      fileName: input.fileName,
      fileSize: 1234,
      templateGroupId: 'b'.repeat(32),
      enableFirstFrameCover: true,
    });
    expect(await vod.refreshUploadAuth(id)).toMatchObject({ videoId: id });
    const client = create.mock.contexts[0] as unknown as Client;
    expect(client._endpoint).toBe('vod.ap-southeast-1.aliyuncs.com');
    expect(client._protocol).toBe('HTTPS');
    expect(client._retryOptions.retryable).toBe(false);
    renew.mockResolvedValueOnce(
      new RefreshUploadVideoResponse({ body: { ...upload(), videoId: 'c'.repeat(32) } }),
    );
    await expect(vod.refreshUploadAuth(id)).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
    create.mockRejectedValueOnce({
      code: 'InvalidAccessKeyId.NotFound',
      message: 'secret upstream details',
    });
    await expect(vod.createUploadAuth(input)).rejects.toMatchObject({
      details: { reason: 'ALIYUN_VOD_AUTH' },
    });
    expect(create).toHaveBeenCalledTimes(2);
  });
  it('maps authoritative video state and retains only an approved screenshot origin', async () => {
    const query = jest.spyOn(Client.prototype, 'getVideoInfoWithOptions'),
      vod = make();
    for (const [upstream, expected] of [
      ['Uploading', 'UPLOADING'],
      ['UploadSucc', 'TRANSCODING'],
      ['Normal', 'READY'],
      ['Blocked', 'FAILED'],
      ['TranscodeFail', 'FAILED'],
    ]) {
      query.mockResolvedValueOnce(
        new GetVideoInfoResponse({
          body: {
            video: {
              videoId: id,
              status: upstream,
              duration: 4,
              storageLocation: 'vod-fixture.oss-ap-southeast-1.aliyuncs.com',
              coverURL: 'http://vod-fixture.oss-ap-southeast-1.aliyuncs.com/cover.jpg?old=expired',
            },
          },
        }),
      );
      expect(await vod.getVideoInfo(id)).toEqual({
        status: expected,
        durationSec: 4,
        snapshotUrl: 'https://vod.example.test/cover.jpg',
      });
    }
    query.mockResolvedValueOnce(
      new GetVideoInfoResponse({
        body: {
          video: { videoId: id, status: 'Normal', coverURL: 'https://foreign.test/cover.jpg' },
        },
      }),
    );
    expect((await vod.getVideoInfo(id)).snapshotUrl).toBeUndefined();
  });
  it('requires signed HLS on the configured domain and gives playback/screenshots an exact TTL', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-02T12:00:00Z'));
    const time = Math.floor(Date.now() / 1000),
      path = '/video/index.m3u8';
    const hash = createHash('md5')
      .update(`${path}-${time}-0-0-${settings().VOD_PLAY_AUTH_KEY}`)
      .digest('hex');
    const body = {
      videoBase: { videoId: id, status: 'Normal' },
      playInfoList: {
        playInfo: [
          {
            format: 'm3u8',
            status: 'Normal',
            encrypt: 0,
            playURL: `http://vod.example.test${path}?auth_key=${time}-0-0-${hash}`,
          },
        ],
      },
    };
    const play = jest
      .spyOn(Client.prototype, 'getPlayInfoWithOptions')
      .mockResolvedValue(new GetPlayInfoResponse({ body }));
    const vod = make(),
      result = await vod.signPlayUrl(id, 7200);
    const signed = new URL(result.hlsUrl),
      [timestamp, rand, uid, actual] = signed.searchParams.get('auth_key')!.split('-');
    expect(signed.origin).toBe('https://vod.example.test');
    expect(Number(timestamp) + 1800).toBe(time + 7200);
    expect(result.expiresAt.getTime()).toBe((time + 7200) * 1000);
    expect(actual).toBe(
      createHash('md5')
        .update(`${path}-${timestamp}-${rand}-${uid}-${settings().VOD_PLAY_AUTH_KEY}`)
        .digest('hex'),
    );
    expect(
      new URL(vod.signSnapshotUrl('https://vod.example.test/cover.jpg', 7200)).searchParams.has(
        'auth_key',
      ),
    ).toBe(true);
    play.mockResolvedValueOnce(
      new GetPlayInfoResponse({
        body: {
          ...body,
          playInfoList: {
            playInfo: [
              { ...body.playInfoList.playInfo[0], playURL: 'https://vod.example.test/video.m3u8' },
            ],
          },
        },
      }),
    );
    await expect(vod.signPlayUrl(id, 7200)).rejects.toMatchObject({
      details: { reason: 'ALIYUN_VOD_PLAY_AUTH' },
    });
  });
  it('verifies the native callback URL/time signature and does not clear forbidden deletes', async () => {
    const vod = make(),
      time = String(Math.floor(Date.now() / 1000)),
      callbackUrl = settings().APP_BASE_URL + '/api/internal/vod/aliyun/callback';
    const headers = {
      'x-vod-timestamp': time,
      'x-vod-signature': createHash('md5')
        .update(`${callbackUrl}|${time}|${settings().VOD_CALLBACK_SECRET}`)
        .digest('hex'),
    };
    expect(vod.verifyCallback(headers, 'body is not signed by the provider')).toBe(true);
    expect(
      vod.verifyCallback({ ...headers, 'x-vod-timestamp': String(Number(time) - 301) }, ''),
    ).toBe(false);
    expect(vod.verifyCallback({ ...headers, 'x-vod-signature': '0'.repeat(32) }, '')).toBe(false);
    const remove = jest
      .spyOn(Client.prototype, 'deleteVideoWithOptions')
      .mockResolvedValue(new DeleteVideoResponse({ body: { nonExistVideoIds: [id] } }));
    await expect(vod.deleteVideo(id)).resolves.toBeUndefined();
    remove.mockResolvedValueOnce(new DeleteVideoResponse({ body: { forbiddenVideoIds: [id] } }));
    await expect(vod.deleteVideo(id)).rejects.toMatchObject({
      details: { reason: 'ALIYUN_VOD_DELETE_DENIED' },
    });
  });
});
