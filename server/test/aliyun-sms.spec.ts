import Client, {
  SendMessageToGlobeResponse,
  SendMessageWithTemplateResponse,
} from '@alicloud/dysmsapi20180501';
import { AliyunSms } from '../src/infra/aliyun-sms';
import { Env, validateEnv } from '../src/config/env';
import { testEnv } from './env';

const settings = () => ({
  ...testEnv(),
  SMS_PROVIDER: 'ALIYUN',
  SMS_ACCESS_KEY_ID: 'fixture-id',
  SMS_ACCESS_KEY_SECRET: 'fixture-secret',
  SMS_SIGN_NAME_CN: '测试签名',
  SMS_SIGN_NAME_INTL: 'Marching',
});
const make = () => {
  const values = validateEnv(settings());
  return new AliyunSms({ get: (key: string) => values[key] ?? '' } as Env);
};
const input = {
  phoneE164: '+8613900000000',
  templateKey: 'SMS_123',
  locale: 'zh-CN',
  params: { code: '123456' },
  text: 'Your code is 123456',
  businessKey: 'AUTH_CODE',
  deliveryId: 'delivery-fixture',
  validitySeconds: 120,
};
describe('Alibaba Cloud international SMS', () => {
  afterEach(() => jest.restoreAllMocks());
  it('requires dedicated keys and approved sender configuration', () => {
    expect(() => validateEnv(settings())).not.toThrow();
    for (const patch of [
      { SMS_ACCESS_KEY_SECRET: '' },
      { SMS_SIGN_NAME_CN: '' },
      { SMS_SIGN_NAME_INTL: 'bad-sender-id' },
    ])
      expect(() => validateEnv({ ...settings(), ...patch })).toThrow('SMS_');
  });
  it('routes mainland templates and international rendered text through the fixed HTTPS endpoint', async () => {
    const cn = jest.spyOn(Client.prototype, 'sendMessageWithTemplateWithOptions').mockResolvedValue(
      new SendMessageWithTemplateResponse({
        body: { responseCode: 'OK', messageId: 'cn-message' },
      }),
    );
    const intl = jest
      .spyOn(Client.prototype, 'sendMessageToGlobeWithOptions')
      .mockResolvedValue(
        new SendMessageToGlobeResponse({ body: { responseCode: 'OK', messageId: 'intl-message' } }),
      );
    const sms = make();
    expect(await sms.send(input)).toEqual({ messageId: 'cn-message' });
    expect(cn.mock.calls[0][0]).toMatchObject({
      to: '8613900000000',
      from: '测试签名',
      templateCode: 'SMS_123',
      templateParam: '{"code":"123456"}',
    });
    await sms.send({ ...input, phoneE164: '+85212345678' });
    expect(intl.mock.calls[0][0]).toMatchObject({
      to: '85212345678',
      from: 'Marching',
      message: input.text,
      type: 'OTP',
      taskId: input.deliveryId,
      validityPeriod: 120,
    });
    await sms.send({ ...input, phoneE164: '+12025550123', businessKey: 'MEMBERSHIP_APPROVED' });
    expect(intl.mock.calls[1][0].type).toBe('NOTIFY');
    const client = intl.mock.contexts[0] as unknown as Client;
    expect(client._endpoint).toBe('dysmsapi.ap-southeast-1.aliyuncs.com');
    expect(client._protocol).toBe('HTTPS');
    expect(client._retryOptions.retryable).toBe(false);
    await expect(sms.send({ ...input, templateKey: 'AUTH_CODE' })).rejects.toThrow(
      'SMS_TEMPLATE_REQUIRED',
    );
    await expect(
      sms.send({ ...input, phoneE164: '+12025550123', text: undefined }),
    ).rejects.toThrow('SMS_TEXT_REQUIRED');
    expect(cn).toHaveBeenCalledTimes(1);
  });
  it('does not expose upstream details or retry unknown outcomes and permanent rejection', async () => {
    const sdk = jest.spyOn(Client.prototype, 'sendMessageWithTemplateWithOptions');
    const sms = make();
    for (const [code, message, retryable] of [
      ['ETIMEDOUT', 'DELIVERY_UNCERTAIN', false],
      ['InvalidAccessKeyId.NotFound', 'SMS_AUTH', false],
      ['Throttling.User', 'SMS_RATE_LIMIT', true],
    ] as const) {
      sdk.mockRejectedValueOnce({ code, message: 'contains private upstream payload' });
      await expect(sms.send(input)).rejects.toMatchObject({ message, retryable });
    }
    sdk.mockResolvedValueOnce(
      new SendMessageWithTemplateResponse({ body: { responseCode: 'isv.SMS_TEMPLATE_ILLEGAL' } }),
    );
    await expect(sms.send(input)).rejects.toMatchObject({
      message: 'SMS_REJECTED',
      retryable: false,
    });
    sdk.mockResolvedValueOnce(
      new SendMessageWithTemplateResponse({ body: { responseCode: 'OK' } }),
    );
    await expect(sms.send(input)).rejects.toMatchObject({
      message: 'DELIVERY_UNCERTAIN',
      retryable: false,
    });
  });
});
