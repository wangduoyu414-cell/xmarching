import { inflateSync } from 'node:zlib';
import { Env } from '../src/config/env';
import { validateRtc } from '../src/config/rtc';
import { LiveProviders } from '../src/infra/live-provider';
import { TrtcLive } from '../src/infra/trtc-live';
const config: Record<string, string> = {
  NODE_ENV: 'test',
  RTC_PROVIDER: 'TRTC',
  TRTC_SDK_APP_ID: '1400000001',
  TRTC_USER_SIG_KEY: 'a'.repeat(64),
  TRTC_ADVANCED_PERMISSION_ENABLED: 'true',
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
