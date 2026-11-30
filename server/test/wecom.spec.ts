import 'reflect-metadata';
import { decryptWechat, wechatXml } from '../src/infra/wechat-crypto';
import { parseServiceScene } from '../src/domain/content/customer-service-links';
import { nativeWechatEvent } from './support/wechat-event';
import { validateWecom } from '../src/config/wecom';
import { WecomKf } from '../src/infra/wecom-kf';
import { Env } from '../src/config/env';
test('safe-mode envelopes bind receiver/signature/time and reject entities and malformed XML', () => {
  const aesKey = Buffer.alloc(32, 3).toString('base64').slice(0, -1),
    token = 'testToken',
    receiver = 'wwtestcorp';
  const event = nativeWechatEvent(
    '<xml><Event>kf_msg_or_event</Event></xml>',
    receiver,
    aesKey,
    token,
  );
  const input = {
    aesKey,
    token,
    receiver,
    encrypted: event.encrypted,
    timestamp: event.query.timestamp,
    nonce: event.query.nonce,
    signature: event.query.msg_signature,
  };
  expect(wechatXml(decryptWechat(input)).Event).toBe('kf_msg_or_event');
  expect(() => decryptWechat({ ...input, receiver: 'another-corp' })).toThrow();
  expect(() => decryptWechat({ ...input, signature: '0'.repeat(40) })).toThrow();
  const old = nativeWechatEvent('expired', receiver, aesKey, token, Date.now() - 301000);
  expect(() =>
    decryptWechat({
      ...input,
      encrypted: old.encrypted,
      signature: old.query.msg_signature,
      timestamp: old.query.timestamp,
    }),
  ).toThrow();
  expect(() =>
    wechatXml('<!DOCTYPE xml [<!ENTITY x SYSTEM "file:///etc/passwd">]><xml>&x;</xml>'),
  ).toThrow();
  expect(() => wechatXml('<xml><Event>broken</xml>')).toThrow();
  const env: Record<string, string> = {},
    errors: string[] = [];
  validateWecom(env, errors);
  expect(env.WECOM_CS_MODE).toBe('OFF');
  expect(errors).toEqual([]);
});
test('scene decoding follows the configured template without trusting arbitrary identifiers', () => {
  expect(
    parseServiceScene('{scene}:{targetId}:{lang}', 'COURSE%3A01ARZ3NDEKTSV4RRFFQ69G5FAV%3Azh-CN'),
  ).toEqual({ scene: 'COURSE', targetId: '01ARZ3NDEKTSV4RRFFQ69G5FAV', lang: 'zh-CN' });
  expect(() => parseServiceScene('{scene}:{targetId}', 'SECRET:private')).toThrow();
});
test('WeCom request stays at the official host, caches access tokens and never retries uncertain sends', async () => {
  const values: Record<string, string> = {
    WECOM_CS_MODE: 'LIVE',
    WECOM_CORP_ID: 'wwtestcorp',
    WECOM_KF_SECRET: 'test'.repeat(8),
  };
  const provider = new WecomKf({ get: (key: string) => values[key] || '' } as Env);
  const send = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ errcode: 0, access_token: 'test-token', expires_in: 7200 })),
    )
    .mockResolvedValueOnce(new Response(JSON.stringify({ errcode: 0, msgid: 'test' })))
    .mockRejectedValueOnce(new Error('lost response'));
  try {
    await provider.request('kf/send_msg_on_event', { code: 'test', msgid: 'test' });
    await expect(provider.request('kf/send_msg_on_event', { code: 'test2' })).rejects.toMatchObject(
      { vendorCode: 'UNCERTAIN' },
    );
    expect(send).toHaveBeenCalledTimes(3);
    expect(
      send.mock.calls.every(
        (call) => new URL(String(call[0])).origin === 'https://qyapi.weixin.qq.com',
      ),
    ).toBe(true);
  } finally {
    send.mockRestore();
  }
});
