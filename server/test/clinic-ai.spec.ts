import 'reflect-metadata';
import Client, { GetPlayInfoResponse } from '@alicloud/vod20170321';
import { createHash } from 'node:crypto';
import { Env } from '../src/config/env';
import { validateClinicAi } from '../src/config/clinic-ai';
import { AliyunVod } from '../src/infra/aliyun-vod';
import { DashscopeClinic } from '../src/infra/dashscope-clinic';

test('clinic AI is independently off in production and accepts only an explicit domestic model endpoint', () => {
  const env: Record<string, string> = { NODE_ENV: 'production' },
    errors: string[] = [];
  validateClinicAi(env, errors);
  expect(env.CLINIC_AI_MODE).toBe('OFF');
  expect(errors).toEqual([]);
  const live = {
    ...env,
    CLINIC_AI_MODE: 'DASHSCOPE',
    VOD_PROVIDER: 'ALIYUN',
    CLINIC_AI_API_KEY: 'fixture',
    CLINIC_AI_MODEL: 'qwen-vl-max',
    CLINIC_AI_BASE_URL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  };
  validateClinicAi(live, errors);
  expect(errors).toEqual([]);
  validateClinicAi(
    { ...live, CLINIC_AI_BASE_URL: 'https://foreign.test/compatible-mode/v1' },
    errors,
  );
  expect(errors).toHaveLength(1);
  validateClinicAi({ ...live, CLINIC_AI_MODEL: 'qwen-omni-turbo' }, errors);
  expect(errors).toHaveLength(2);
});

test('a bounded signed MP4 is sent once with visual-only JSON and invalid/unknown results are not retried', async () => {
  const send = jest.fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>();
  const adapter = new DashscopeClinic(
    {
      apiKey: 'fixture',
      model: 'qwen-vl-max',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    },
    send,
  );
  const input = {
    requestId: 'request',
    workId: 'work',
    questions: '看站位',
    anchors: [{ startMs: 1000 }],
    video: { url: 'https://vod.example.test/clip.mp4?auth_key=test', durationSec: 12 },
  };
  const response = (startMs: number) =>
    new Response(
      JSON.stringify({
        choices: [
          {
            finish_reason: 'stop',
            message: {
              content: JSON.stringify({
                points: [
                  {
                    anchor: { startMs, endMs: 4000 },
                    body: '左侧两人的间距似有差别，请专家核对。',
                  },
                ],
              }),
            },
          },
        ],
      }),
    );
  send.mockResolvedValueOnce(response(1000));
  const result = await adapter.draft(input);
  expect(result.provider).toBe('DASHSCOPE');
  expect(result.points[0]).toMatchObject({ anchor: { startMs: 1000, endMs: 4000 } });
  expect(result.points[0].body).toContain('须专家核验（未分析音频）');
  const body = JSON.parse(String(send.mock.calls[0][1]?.body));
  expect(send.mock.calls[0][0]).toBe(
    'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
  );
  expect(body.messages[1].content[0]).toEqual({
    type: 'video_url',
    video_url: { url: input.video.url, fps: 0.5 },
  });
  expect(body.messages[0].content).toContain('不分析音频');
  send.mockResolvedValueOnce(response(13000));
  await expect(adapter.draft(input)).rejects.toMatchObject({ uncertain: true });
  send.mockRejectedValueOnce(Error('lost response'));
  await expect(adapter.draft(input)).rejects.toMatchObject({ uncertain: true });
  expect(send).toHaveBeenCalledTimes(3);
  send.mockResolvedValueOnce(new Response('', { status: 401 }));
  await expect(adapter.draft(input)).rejects.toMatchObject({ uncertain: false });
  await expect(
    adapter.draft({ ...input, video: { ...input.video, durationSec: 601 } }),
  ).rejects.toMatchObject({ uncertain: false });
  expect(send).toHaveBeenCalledTimes(4);
});

test('VOD analysis uses only an existing bounded unencrypted MP4 with current Type-A authentication', async () => {
  const values: Record<string, string> = {
    VOD_ACCESS_KEY_ID: 'fixture',
    VOD_ACCESS_KEY_SECRET: 'fixture',
    VOD_PLAY_DOMAIN: 'https://vod.example.test',
    VOD_PLAY_AUTH_KEY: 'fixtureKey',
    VOD_URL_AUTH_VALIDITY_SECONDS: '1800',
  };
  const adapter = new AliyunVod({ get: (key: string) => values[key] ?? '' } as Env);
  const videoId = 'a'.repeat(32),
    path = '/video/clip.mp4',
    time = Math.floor(Date.now() / 1000);
  const signature = createHash('md5').update(`${path}-${time}-0-0-fixtureKey`).digest('hex');
  const stream = {
    format: 'mp4',
    status: 'Normal',
    encrypt: 0,
    size: 100000,
    duration: '12',
    playURL: `https://vod.example.test${path}?auth_key=${time}-0-0-${signature}`,
  };
  const play = jest.spyOn(Client.prototype, 'getPlayInfoWithOptions');
  const reply = (patch = {}) =>
    new GetPlayInfoResponse({
      body: {
        videoBase: { videoId, status: 'Normal' },
        playInfoList: { playInfo: [{ ...stream, ...patch }] },
      },
    });
  try {
    play.mockResolvedValueOnce(reply());
    const result = await adapter.signAnalysisUrl(videoId);
    expect(play.mock.calls[0][0]).toMatchObject({
      videoId,
      formats: 'mp4',
      outputType: 'cdn',
      authTimeout: 300,
    });
    expect(result.durationSec).toBe(12);
    expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now() + 298000);
    expect(result.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 300000);
    expect(new URL(result.url).origin).toBe('https://vod.example.test');
    for (const patch of [
      { encrypt: 1 },
      { size: 101 * 1024 * 1024 },
      { duration: '601' },
      { playURL: 'https://vod.example.test/clip.mp4' },
    ]) {
      play.mockResolvedValueOnce(reply(patch));
      await expect(adapter.signAnalysisUrl(videoId)).rejects.toMatchObject({
        code: 'UPSTREAM_UNAVAILABLE',
      });
    }
  } finally {
    play.mockRestore();
  }
});
