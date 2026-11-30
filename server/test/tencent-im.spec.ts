import { inflateSync } from 'node:zlib';
import { Env } from '../src/config/env';
import { validateIm } from '../src/config/im';
import { TencentIm } from '../src/infra/tencent-im';
const config = {
  IM_PROVIDER: 'TENCENT_IM',
  IM_SDK_APP_ID: '1400000001',
  IM_ADMIN_ID: 'backend',
  IM_USER_SIG_KEY: 'a'.repeat(64),
  IM_CALLBACK_TOKEN: 'xxxxyyyy',
};
const env = { get: (key: string) => config[key as keyof typeof config] ?? '' } as Env;
const user = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
test('production stays off and native callbacks bind the app, timestamp and official signature vector', () => {
  const values: Record<string, string> = { NODE_ENV: 'production' },
    errors: string[] = [];
  validateIm(values, errors);
  expect(values.IM_PROVIDER).toBe('OFF');
  expect(errors).toEqual([]);
  validateIm({ ...config, NODE_ENV: 'production' }, errors);
  expect(errors.some((e) => e.startsWith('IM_CALLBACK_GUARDS_CONFIRMED'))).toBe(true);
  const provider = new TencentIm(env),
    now = jest.spyOn(Date, 'now').mockReturnValue(1669872112000);
  const sign = '17773bc39a671d7b9aa835458704d2a6db81360a5940292b587d6d760d484061';
  try {
    expect(provider.verifyNative(config.IM_SDK_APP_ID, '1669872112', sign)).toBe(true);
    expect(provider.verifyNative('1400000002', '1669872112', sign)).toBe(false);
    now.mockReturnValue(1669872173000);
    expect(provider.verifyNative(config.IM_SDK_APP_ID, '1669872112', sign)).toBe(false);
  } finally {
    now.mockRestore();
  }
});
test('short-lived identity and opaque notifications never send message text or original file references', async () => {
  const requests: { url: URL; body: Record<string, unknown> }[] = [];
  const send = jest.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    requests.push({ url, body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify({ ActionStatus: 'OK', ErrorCode: 0, MsgKey: '1_2_3' }));
  });
  const provider = new TencentIm(env, send);
  const ticket = await provider.credentials(user);
  const decoded = JSON.parse(
    inflateSync(
      Buffer.from(
        ticket.userSig.replace(/\*/g, '+').replace(/-/g, '/').replace(/_/g, '='),
        'base64',
      ),
    ).toString(),
  );
  expect(decoded).toMatchObject({
    'TLS.identifier': user,
    'TLS.expire': 300,
    'TLS.sdkappid': 1400000001,
  });
  await provider.deliver({
    messageId: user,
    senderId: user,
    receiverId: user,
    silent: false,
    kind: 'FILE',
    text: 'secret content',
    fileId: 'private-file',
    payloadHash: 'abc',
  });
  expect(
    requests.every(
      (r) =>
        r.url.origin === 'https://console.tim.qq.com' &&
        r.url.searchParams.get('identifier') === 'backend',
    ),
  ).toBe(true);
  const body = requests.at(-1)!.body;
  expect(body).toMatchObject({
    OfflinePushInfo: { PushFlag: 1 },
    ForbidCallbackControl: ['ForbidBeforeSendMsgCallback'],
  });
  expect(JSON.stringify(body)).not.toMatch(/secret content|private-file/);
  expect(JSON.parse(String(body.CloudCustomData))).toEqual({
    type: 'xmarching.message',
    id: user,
    hash: 'abc',
  });
  send.mockRejectedValueOnce(new Error('timeout'));
  const before = send.mock.calls.length;
  await expect(provider.credentials(user)).rejects.toMatchObject({ vendorCode: 'UNCERTAIN' });
  expect(send.mock.calls.length).toBe(before + 1);
});
test('group withdrawal checks per-message results and repeated C2C withdrawal is idempotent', async () => {
  const send = jest
    .fn<ReturnType<typeof fetch>, Parameters<typeof fetch>>()
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ActionStatus: 'OK',
          ErrorCode: 0,
          RecallRetList: [{ MsgSeq: 42, RetCode: 10031 }],
        }),
      ),
    )
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ActionStatus: 'OK',
          ErrorCode: 0,
          RecallRetList: [{ MsgSeq: 42, RetCode: 10030 }],
        }),
      ),
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ ActionStatus: 'FAIL', ErrorCode: 20023 })),
    );
  const provider = new TencentIm(env, send);
  await expect(
    provider.recall('42', { groupId: 'xm_group', senderId: user }),
  ).rejects.toMatchObject({ vendorCode: 10031 });
  await provider.recall('42', { groupId: 'xm_group', senderId: user });
  await provider.recall('1_2_3', { senderId: user, receiverId: user });
});
