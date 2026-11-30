import { Env } from '../src/config/env';
import { validateOpsDigest } from '../src/config/ops-digest';
import { OpsDigestAdapter } from '../src/infra/ops-digest';
import { Db } from '../src/infra/prisma';
import { Providers, type EmailProvider } from '../src/infra/providers';

const webhook =
  'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=00000000-0000-0000-0000-000000000000';
const input = {
  idempotencyKey: '01M8NREYE6ZYT1XA62M7ZRKAXZ',
  channel: 'EMAIL' as const,
  recipientAdminId: 'operator-secret-id',
  day: '2026-11-30',
  summary: { open: 3, overdue: 1, sources: [{ source: 'CONTENT', open: 3, overdue: 1 }] },
};
const env = (patch: Record<string, string> = {}) =>
  ({
    get: (key: string) =>
      (
        ({
          OPS_DIGEST_MODE: 'LIVE',
          EMAIL_PROVIDER: 'SMTP',
          ADMIN_ORIGIN: 'https://admin.example.test',
          OPS_DIGEST_WECOM_WEBHOOK: webhook,
          ...patch,
        }) as Record<string, string>
      )[key] ?? '',
  }) as unknown as Env;
afterEach(() => jest.restoreAllMocks());
test('digest opt-in defaults OFF in production and refuses unsafe robot destinations', () => {
  const defaults: Record<string, string> = { NODE_ENV: 'production' };
  const errors: string[] = [];
  validateOpsDigest(defaults, errors);
  expect(defaults.OPS_DIGEST_MODE).toBe('OFF');
  expect(errors).toEqual([]);
  for (const url of [
    webhook.replace('https:', 'http:'),
    webhook.replace('qyapi.weixin.qq.com', 'localhost'),
    webhook + '&x=1',
  ]) {
    const invalid: string[] = [];
    validateOpsDigest({ OPS_DIGEST_MODE: 'LIVE', OPS_DIGEST_WECOM_WEBHOOK: url }, invalid);
    expect(invalid).not.toHaveLength(0);
  }
});
test('SMTP uses the operator email, a stable tracing ID and aggregate-only content', async () => {
  const email = jest.fn(async (_input: Parameters<EmailProvider['send']>[0]) => ({
    messageId: 'smtp-id',
  }));
  const db = {
    client: { admin: { findFirst: jest.fn(async () => ({ email: 'ops@example.test' })) } },
  } as unknown as Db;
  const adapter = new OpsDigestAdapter(env(), db, {
    email: { send: email },
  } as unknown as Providers);
  expect(await adapter.send(input)).toEqual({
    provider: 'SMTP',
    messageId: 'smtp-id',
    simulated: false,
  });
  expect(email).toHaveBeenCalledWith(
    expect.objectContaining({
      to: 'ops@example.test',
      messageId: `<ops-${input.idempotencyKey}@admin.example.test>`,
      text: expect.stringContaining('待办 3 项'),
    }),
  );
  expect(email.mock.calls[0][0].text).not.toContain(input.recipientAdminId);
  await expect(
    new OpsDigestAdapter(env({ OPS_DIGEST_MODE: 'OFF' }), db, {} as Providers).send(input),
  ).rejects.toMatchObject({ message: 'DIGEST_DISABLED' });
});
test('WeCom accepts only an explicit receipt, invents no message ID and never retries uncertain writes', async () => {
  const send = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(Response.json({ errcode: 0, errmsg: 'ok' }));
  const adapter = new OpsDigestAdapter(env(), {} as Db, {} as Providers);
  expect(() =>
    adapter.validateSettings({
      enabled: true,
      channels: ['WECOM'],
      recipientAdminIds: ['one', 'two'],
    }),
  ).toThrow();
  expect(await adapter.send({ ...input, channel: 'WECOM' })).toEqual({
    provider: 'WECOM',
    messageId: null,
    simulated: false,
  });
  expect(send).toHaveBeenCalledWith(
    webhook,
    expect.objectContaining({ redirect: 'error', method: 'POST' }),
  );
  send.mockResolvedValueOnce(Response.json({ errcode: 45009 }));
  await expect(adapter.send({ ...input, channel: 'WECOM' })).rejects.toMatchObject({
    message: 'DIGEST_WECOM_REJECTED',
  });
  send.mockRejectedValueOnce(new Error('private network details'));
  await expect(adapter.send({ ...input, channel: 'WECOM' })).rejects.toMatchObject({
    message: 'DELIVERY_UNCERTAIN',
  });
  expect(send).toHaveBeenCalledTimes(3);
});
