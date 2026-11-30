import 'reflect-metadata';
import { validateWechatNotify } from '../src/config/wechat-notify';
import { wechatFields } from '../src/domain/notifications/wechat-rules';
import { WechatNotify } from '../src/infra/wechat-notify';
import { Env } from '../src/config/env';
test('notification mode defaults off and static fields reject private interpolation and invalid formats', () => {
  const env: Record<string, string> = {},
    errors: string[] = [];
  validateWechatNotify(env, errors);
  expect(env.WECHAT_NOTIFY_MODE).toBe('OFF');
  expect(errors).toEqual([]);
  expect(
    wechatFields('{"thing1":"学习提醒","date2":"{{date}}"}', new Date('2026-11-30T00:00:00Z')),
  ).toEqual({ thing1: { value: '学习提醒' }, date2: { value: '2026-11-30 08:00' } });
  for (const input of [
    '{}',
    '{"thing1":"{{body}}","date2":"{{date}}"}',
    '{"thing1":"学习提醒","phrase2":"Review"}',
  ])
    expect(() => wechatFields(input)).toThrow();
  env.WECHAT_NOTIFY_MODE = 'LIVE';
  validateWechatNotify(env, errors);
  expect(errors).toHaveLength(5);
});
test('native subscription sends use stable credentials and never repeat an uncertain submission', async () => {
  const env = {
    get: (k: string) =>
      ({
        WECHAT_NOTIFY_MODE: 'LIVE',
        OAUTH_WECHAT_MP_CLIENT_ID: 'wx0000000000000001',
        OAUTH_WECHAT_MP_CLIENT_SECRET: 'test-secret',
      })[k] ?? '',
  } as Env;
  const calls: { url: URL; body: Record<string, unknown> }[] = [];
  const mock = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const u = new URL(String(url)),
      body = JSON.parse(String(init?.body));
    calls.push({ url: u, body });
    if (u.pathname.endsWith('stable_token'))
      return new Response(JSON.stringify({ access_token: 'test-token', expires_in: 7200 }));
    throw new Error('uncertain response');
  });
  try {
    const provider = new WechatNotify(env),
      token = await provider.accessToken();
    expect(await provider.accessToken()).toBe(token);
    await expect(
      provider.send(
        {
          touser: 'o-test',
          template_id: 'template',
          client_msg_id: 'request',
          data: { thing1: { value: 'test' } },
        },
        token,
      ),
    ).rejects.toMatchObject({ code: 'UNCERTAIN' });
    expect(calls).toHaveLength(2);
    expect(calls.every((c) => c.url.origin === 'https://api.weixin.qq.com')).toBe(true);
    expect(calls[0].body.force_refresh).toBe(false);
    expect(calls[1].url.pathname).toBe('/cgi-bin/message/subscribe/bizsend');
    expect(calls[1].body.client_msg_id).toBe('request');
  } finally {
    mock.mockRestore();
  }
});
