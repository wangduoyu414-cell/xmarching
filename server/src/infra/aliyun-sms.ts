import Client, {
  SendMessageToGlobeRequest,
  SendMessageWithTemplateRequest,
} from '@alicloud/dysmsapi20180501';
import { $OpenApiUtil } from '@alicloud/openapi-core';
import { RetryOptions, RuntimeOptions } from '@darabonba/typescript';
import type { Env } from '../config/env';
import type { SmsProvider } from './providers';
import { DeliveryError } from './delivery-error';

export class AliyunSms implements SmsProvider {
  private readonly client: Client;
  constructor(private readonly env: Env) {
    this.client = new Client(
      new $OpenApiUtil.Config({
        accessKeyId: env.get('SMS_ACCESS_KEY_ID'),
        accessKeySecret: env.get('SMS_ACCESS_KEY_SECRET'),
        endpoint: 'dysmsapi.ap-southeast-1.aliyuncs.com',
        regionId: 'ap-southeast-1',
        protocol: 'HTTPS',
        retryOptions: new RetryOptions({ retryable: false }),
      }),
    );
  }
  async send(p: Parameters<SmsProvider['send']>[0]) {
    if (!/^\+[1-9]\d{6,14}$/.test(p.phoneE164)) throw new DeliveryError('SMS_INVALID_NUMBER');
    const china = p.phoneE164.startsWith('+86');
    if (china && !/^SMS_[A-Za-z0-9_]{1,64}$/.test(p.templateKey))
      throw new DeliveryError('SMS_TEMPLATE_REQUIRED');
    if (!china && !p.text?.trim()) throw new DeliveryError('SMS_TEXT_REQUIRED');
    const runtime = new RuntimeOptions({ connectTimeout: 3000, readTimeout: 7000 });
    let body;
    try {
      body = china
        ? (
            await this.client.sendMessageWithTemplateWithOptions(
              new SendMessageWithTemplateRequest({
                to: p.phoneE164.slice(1),
                from: this.env.get('SMS_SIGN_NAME_CN'),
                templateCode: p.templateKey,
                templateParam: JSON.stringify(p.params),
              }),
              runtime,
            )
          ).body
        : (
            await this.client.sendMessageToGlobeWithOptions(
              new SendMessageToGlobeRequest({
                to: p.phoneE164.slice(1),
                from: this.env.get('SMS_SIGN_NAME_INTL'),
                message: p.text,
                type: p.businessKey === 'AUTH_CODE' ? 'OTP' : 'NOTIFY',
                taskId: p.deliveryId,
                ...(p.businessKey === 'AUTH_CODE'
                  ? { validityPeriod: p.validitySeconds ?? 300 }
                  : {}),
              }),
              runtime,
            )
          ).body;
    } catch (error) {
      const code = String((error as { code?: string })?.code ?? '');
      if (/^Throttling(?:\.|$)/.test(code)) throw new DeliveryError('SMS_RATE_LIMIT', true);
      if (/InvalidAccessKeyId|SignatureDoesNotMatch|Forbidden|InvalidSecurityToken/.test(code))
        throw new DeliveryError('SMS_AUTH');
      // No documented idempotency guarantee: a timeout may follow an accepted send.
      throw new DeliveryError('DELIVERY_UNCERTAIN');
    }
    if (!body?.responseCode) throw new DeliveryError('DELIVERY_UNCERTAIN');
    if (body.responseCode !== 'OK') {
      if (/^Throttling(?:\.|$)/.test(body.responseCode))
        throw new DeliveryError('SMS_RATE_LIMIT', true);
      throw new DeliveryError('SMS_REJECTED');
    }
    if (!body.messageId) throw new DeliveryError('DELIVERY_UNCERTAIN');
    return { messageId: body.messageId };
  }
}
