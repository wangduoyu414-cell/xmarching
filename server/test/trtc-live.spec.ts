import { inflateSync } from 'node:zlib';
import { TrtcApi, trtcAuthorization } from '../src/infra/trtc-api';
import { Env } from '../src/config/env';
import { validateRtc } from '../src/config/rtc';
import { LiveProviders } from '../src/infra/live-provider';
import { TrtcLive } from '../src/infra/trtc-live';
import { TrtcRecording } from '../src/infra/trtc-recording';
const config: Record<string, string> = {
  NODE_ENV: 'test',
  RTC_PROVIDER: 'TRTC',
  TRTC_SDK_APP_ID: '1400000001',
  TRTC_USER_SIG_KEY: 'a'.repeat(64),
  TRTC_ADVANCED_PERMISSION_ENABLED: 'true',
  TRTC_SECRET_ID: 'A'.repeat(32),
  TRTC_SECRET_KEY: 'b'.repeat(32),
  TRTC_CALLBACK_KEY: 'c'.repeat(32),
};
const env = (values: Record<string, string>) =>
  ({ get: (key: string) => values[key] ?? '' }) as unknown as Env;
function decode(token: string) {
  return JSON.parse(
    inflateSync(
      Buffer.from(token.replace(/\*/g, '+').replace(/-/g, '/').replace(/_/g, '='), 'base64'),
    ).toString(),
  ) as Record<string, string | number>;
}
test('production defaults off and real credentials require explicit advanced room permission configuration', async () => {
  const production: Record<string, string> = { NODE_ENV: 'production' },
    errors: string[] = [];
  validateRtc(production, errors);
  expect(errors).toEqual([]);
  expect(production.RTC_PROVIDER).toBe('OFF');
  const provider = new LiveProviders(env(production)).rtc;
  await expect(
    provider.credentials({ sessionId: 'room', userId: 'user', role: 'HOST', ttlSeconds: 300 }),
  ).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
  expect(await provider.recording({ sessionId: 'room', hostsOnly: true })).toEqual({
    provider: 'OFF',
    status: 'FAILED',
  });
  validateRtc({ ...config, TRTC_ADVANCED_PERMISSION_ENABLED: '' }, errors);
  expect(errors).toHaveLength(1);
  expect(errors[0]).toContain('TRTC_ADVANCED_PERMISSION_ENABLED');
});
test('room tickets bind user, string room, expiry and distinct viewer/guest/staff permissions', async () => {
  const provider = new TrtcLive(env(config));
  for (const [role, bits] of [
    ['VIEWER', 170],
    ['GUEST', 190],
    ['HOST', 255],
    ['ASSISTANT', 255],
  ] as const) {
    const result = await provider.credentials({
      sessionId: 'room_1',
      userId: 'user_1',
      role,
      ttlSeconds: 3600,
    });
    expect(result.provider).toBe('TRTC');
    const sig = decode(result.userSig),
      ticket = decode(result.privateMapKey);
    expect(sig).toMatchObject({
      'TLS.identifier': 'user_1',
      'TLS.sdkappid': 1400000001,
      'TLS.expire': 300,
    });
    expect(sig['TLS.userbuf']).toBeUndefined();
    const data = Buffer.from(ticket['TLS.userbuf'] as string, 'base64');
    expect(data[0]).toBe(1);
    const userLength = data.readUInt16BE(1),
      base = 3 + userLength;
    expect(data.subarray(3, base).toString()).toBe('user_1');
    expect(data.readUInt32BE(base)).toBe(1400000001);
    expect(data.readUInt32BE(base + 4)).toBe(0);
    expect(data.readUInt32BE(base + 12)).toBe(bits);
    expect(data.subarray(base + 22).toString()).toBe('room_1');
    expect(data.readUInt32BE(base + 8)).toBe(Number(ticket['TLS.time']) + 300);
    expect(Date.parse(result.expiresAt)).toBe((Number(ticket['TLS.time']) + 300) * 1000);
  }
  await expect(
    provider.credentials({ sessionId: '房间', userId: 'user', role: 'HOST', ttlSeconds: 1 }),
  ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  const short = decode(
    (
      await provider.credentials({
        sessionId: 'room',
        userId: 'user',
        role: 'VIEWER',
        ttlSeconds: 1,
      })
    ).privateMapKey,
  );
  expect(short['TLS.expire']).toBe(1);
});
test('unconnected recording never invents a VOD identifier or falls back to mock', async () => {
  expect(await new TrtcLive(env(config)).recording()).toEqual({
    provider: 'TRTC',
    status: 'FAILED',
  });
});
test('recording uses explicit staff whitelists, string rooms and signed private storage', async () => {
  const send = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(new Response(JSON.stringify({ Response: { TaskId: 'task+1.' } })));
  try {
    const rtc = new TrtcRecording(
      env({
        ...config,
        TRTC_COS_BUCKET: 'private-1234567890',
        TRTC_COS_REGION: 'ap-beijing',
        TRTC_COS_SECRET_ID: 'A'.repeat(32),
        TRTC_COS_SECRET_KEY: 'b'.repeat(32),
      }),
    );
    const room = '01M8NSYQPZXZTM950069XT3AZQ',
      teacher = '01M8NSYQPZXZTM950069XT3AZR';
    expect(await rtc.start(room, [teacher])).toBe('task+1.');
    expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toMatchObject({
      RoomId: room,
      RoomIdType: 0,
      UserId: 'rec_' + room,
      RecordParams: {
        RecordMode: 2,
        OutputFormat: 3,
        SubscribeStreamUserIds: {
          SubscribeAudioUserIds: [teacher],
          SubscribeVideoUserIds: [teacher],
        },
      },
      StorageParams: { CloudStorage: { Vendor: 0, FileNamePrefix: ['live', room] } },
    });
    const url = new URL(rtc.sourceUrl(`live/${room}/task+1./mixed.mp4`));
    expect(url.protocol).toBe('https:');
    expect(url.hostname).toBe('private-1234567890.cos.ap-beijing.myqcloud.com');
    expect(url.searchParams.get('q-signature')).toBeTruthy();
    await expect(rtc.start(room, [])).rejects.toMatchObject({ code: 'INVALID_RECORDING_HOSTS' });
    expect(send).toHaveBeenCalledTimes(1);
  } finally {
    send.mockRestore();
  }
});
test('native controls use signed string-room APIs and fail visibly without retry', async () => {
  const send = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(JSON.stringify({ Response: { RequestId: 'test' } })));
  try {
    const rtc = new TrtcLive(env({ ...config, TRTC_REGION: 'ap-beijing' }));
    for (const mode of ['LISTEN', 'PUBLISH', 'REMOVE', 'END'] as const) {
      send.mockResolvedValueOnce(new Response(JSON.stringify({ Response: { RequestId: 'test' } })));
      await rtc.control({ sessionId: 'room', userId: 'user', mode });
    }
    expect(
      send.mock.calls.map(([, request]) => [
        (request?.headers as Record<string, string>)['X-TC-Action'],
        JSON.parse(String(request?.body)),
      ]),
    ).toEqual([
      [
        'SetUserBlockedByStrRoomId',
        { SdkAppId: 1400000001, StrRoomId: 'room', UserId: 'user', IsMute: 1 },
      ],
      [
        'SetUserBlockedByStrRoomId',
        { SdkAppId: 1400000001, StrRoomId: 'room', UserId: 'user', IsMute: 0 },
      ],
      ['RemoveUserByStrRoomId', { SdkAppId: 1400000001, RoomId: 'room', UserIds: ['user'] }],
      ['DismissRoomByStrRoomId', { SdkAppId: 1400000001, RoomId: 'room' }],
    ]);
    const [url, request] = send.mock.calls[0];
    expect(url).toBe('https://trtc.tencentcloudapi.com/');
    const headers = request?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(
      trtcAuthorization(
        config.TRTC_SECRET_ID,
        config.TRTC_SECRET_KEY,
        headers['X-TC-Action'],
        String(request?.body),
        Number(headers['X-TC-Timestamp']),
      ),
    );
    send.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ Response: { Error: { Code: 'FailedOperation.RoomNotExist' } } }),
      ),
    );
    await rtc.control({ sessionId: 'room', mode: 'END' });
    send.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ Response: { Error: { Code: 'AuthFailure.SignatureFailure' } } }),
      ),
    );
    await expect(rtc.control({ sessionId: 'room', mode: 'END' })).rejects.toMatchObject({
      code: 'UPSTREAM_UNAVAILABLE',
    });
    expect(send).toHaveBeenCalledTimes(6);
  } finally {
    send.mockRestore();
  }
});
test('TC3 date and service signing and bounded HTTP failures', async () => {
  // Fixed TC3 vector independently calculated with Python's hashlib/hmac.
  const sig = 'aad13d48ddf237a249c87998b508d586a468424347efb667dee44e33ad5b8f56';
  expect(trtcAuthorization('id', 'secret', 'RemoveUserByStrRoomId', '{}', 1700000000)).toBe(
    `TC3-HMAC-SHA256 Credential=id/2023-11-14/trtc/tc3_request, SignedHeaders=content-type;host;x-tc-action, Signature=${sig}`,
  );
  const send = jest
    .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
    .mockResolvedValue(new Response('x'.repeat(65537)));
  await expect(
    new TrtcApi(env(config), send).call('DismissRoomByStrRoomId', {}),
  ).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
  expect(send).toHaveBeenCalledTimes(1);
});
