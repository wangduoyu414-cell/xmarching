import { funding } from '../../infra/platform-finance-types';
import { Injectable } from '@nestjs/common';
import {
  createDecipheriv,
  createHash,
  createPrivateKey,
  createPublicKey,
  randomBytes,
  sign,
  verify,
} from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { isIP } from 'node:net';
import { BizException } from '../../common/errors/biz.exception';
import { Env } from '../../config/env';
import type { Payment } from '../../generated/prisma/client';
import { Checkout, PaymentGateway, channelError, movement, unauthorized } from './gateway-types';
import { downloadStatement, parseStatement } from './statements';
const origin = 'https://api.mch.weixin.qq.com';
type WxData = {
  [key: string]: unknown;
  sp_appid?: string;
  sp_mchid?: string;
  sub_mchid?: string;
  appid?: string;
  mchid?: string;
  out_trade_no?: string;
  transaction_id?: string;
  trade_state?: string;
  success_time?: string;
  out_refund_no?: string;
  refund_id?: string;
  status?: string;
  refund_status?: string;
  amount?: { total: number; currency?: string; refund?: number };
  prepay_id?: string;
  h5_url?: string;
  code_url?: string;
  download_url?: string;
  hash_type?: string;
  hash_value?: string;
  code?: string;
};
type Envelope = {
  event_type: string;
  resource: { algorithm: string; nonce: string; associated_data?: string; ciphertext: string };
};
@Injectable()
export class WechatPayGateway implements PaymentGateway {
  readonly provider = 'WECHAT_PAY' as const;
  readonly mode = 'LIVE';
  constructor(private readonly env: Env) {}
  private get app() {
    return this.env.get('WX_PAY_APP_ID');
  }
  private get mch() {
    return this.env.get('WX_PAY_MCH_ID');
  }
  get merchantKey() {
    return this.app + ':' + this.mch;
  }
  private key(name: string) {
    return this.env.get(name).replace(/\\n/g, '\n');
  }
  ready() {
    try {
      return (
        /^wx[a-f0-9]{16}$/i.test(this.app) &&
        /^\d{8,15}$/.test(this.mch) &&
        /^[0-9a-f]+$/i.test(this.env.get('WX_PAY_SERIAL')) &&
        /^PUB_KEY_ID_[\da-z]+$/i.test(this.env.get('WX_PAY_PUBLIC_KEY_ID')) &&
        Buffer.byteLength(this.env.get('WX_PAY_API_V3_KEY')) === 32 &&
        createPrivateKey(this.key('WX_PAY_PRIVATE_KEY')).asymmetricKeyType === 'rsa' &&
        createPublicKey(this.key('WX_PAY_PUBLIC_KEY')).asymmetricKeyType === 'rsa'
      );
    } catch {
      return false;
    }
  }
  platformReady() {
    return (
      this.env.get('PAYMENT_MODE') === 'GATEWAY' &&
      this.ready() &&
      this.env.get('WX_PLATFORM_MODE') === 'LIVE' &&
      this.env.get('WX_PLATFORM_PRODUCT_APPROVED') === 'true' &&
      this.env.get('WX_PLATFORM_RECEIVER_REGISTERED') === 'true' &&
      /^\d{8,32}$/.test(this.env.get('WX_PLATFORM_RECEIVER_ID')) &&
      /^\d{1,5}$/.test(this.env.get('WX_PLATFORM_MAX_COMMISSION_BPS')) &&
      Number(this.env.get('WX_PLATFORM_MAX_COMMISSION_BPS')) <= 10000
    );
  }
  async platformCall(method: 'GET' | 'POST', path: string, body?: unknown, absent = false) {
    if (!this.platformReady() || !path.startsWith('/v3/ecommerce/'))
      throw channelError('WX_PLATFORM_NOT_CONFIGURED');
    return this.call(method, path, body, absent);
  }
  private sign(text: string) {
    return sign('RSA-SHA256', Buffer.from(text), this.key('WX_PAY_PRIVATE_KEY')).toString('base64');
  }
  private headers(method: string, path: string, body: string) {
    const timestamp = String(Math.floor(Date.now() / 1000)),
      nonce = randomBytes(16).toString('hex'),
      sig = this.sign([method, path, timestamp, nonce, body, ''].join('\n'));
    return {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': 'Xm marching website/1.0',
      Authorization: `WECHATPAY2-SHA256-RSA2048 mchid="${this.mch}",nonce_str="${nonce}",timestamp="${timestamp}",serial_no="${this.env.get('WX_PAY_SERIAL')}",signature="${sig}"`,
    };
  }
  private verify(headers: Headers, body: string) {
    const time = headers.get('wechatpay-timestamp') || '',
      nonce = headers.get('wechatpay-nonce'),
      sig = headers.get('wechatpay-signature');
    if (
      headers.get('wechatpay-serial') !== this.env.get('WX_PAY_PUBLIC_KEY_ID') ||
      !/^\d+$/.test(time) ||
      Math.abs(Date.now() / 1000 - Number(time)) > 300 ||
      !nonce ||
      !sig ||
      !verify(
        'RSA-SHA256',
        Buffer.from([time, nonce, body, ''].join('\n')),
        this.key('WX_PAY_PUBLIC_KEY'),
        Buffer.from(sig, 'base64'),
      )
    )
      throw unauthorized();
  }
  private async call(
    method: 'GET' | 'POST',
    path: string,
    input?: unknown,
    allowAbsent = false,
  ): Promise<WxData | null> {
    const body = input === undefined ? '' : JSON.stringify(input);
    const res = await fetch(origin + path, {
      method,
      headers: this.headers(method, path, body),
      body: input === undefined ? undefined : body,
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    const raw = await res.text();
    this.verify(res.headers, raw);
    const data: WxData = raw ? JSON.parse(raw) : {};
    if (res.ok) return data;
    if (
      allowAbsent &&
      ['ORDER_NOT_EXIST', 'RESOURCE_NOT_EXISTS', 'ORDER_CLOSED'].includes(data.code || '')
    )
      return null;
    throw channelError('WECHAT_' + String(data.code || res.status).slice(0, 70));
  }
  async start(row: Payment, ip: string, openId?: string): Promise<Checkout> {
    const method = row.method.toLowerCase(),
      callback = new URL('/api/v1/payments/notify/wechat', this.env.get('APP_BASE_URL')).href;
    const f = funding(row);
    if (
      (['MATCHING_DEAL', 'MARKET_ORDER'].includes(row.businessType) && !f) ||
      (f && (!this.platformReady() || f.merchantKey !== this.merchantKey))
    )
      throw channelError('WX_PLATFORM_NOT_CONFIGURED');
    const biz = {
      ...(f
        ? {
            sp_appid: this.app,
            sp_mchid: this.mch,
            sub_mchid: f.merchantId,
            settle_info: { profit_sharing: true },
          }
        : { appid: this.app, mchid: this.mch }),
      description: row.businessType === 'ORDER' ? 'Xmarching 周边订单' : 'Xmarching 赛事报名',
      out_trade_no: row.id,
      time_expire: row.expiresAt.toISOString().replace(/\.\d{3}Z$/, '+00:00'),
      notify_url: callback,
      amount: { total: row.amount, currency: 'CNY' },
    };
    if (method === 'jsapi' && !openId) throw channelError('WECHAT_IDENTITY_REQUIRED');
    if (method === 'h5' && !isIP(ip)) throw channelError('PAYER_IP_REQUIRED');
    const r = await this.call(
      'POST',
      (f ? '/v3/pay/partner/transactions/' : '/v3/pay/transactions/') + method,
      {
        ...biz,
        ...(method === 'jsapi' ? { payer: f ? { sp_openid: openId } : { openid: openId } } : {}),
        ...(method === 'h5'
          ? { scene_info: { payer_client_ip: ip, h5_info: { type: 'Wap' } } }
          : {}),
      },
    );
    if (method === 'native' && r?.code_url?.startsWith('weixin://wxpay/'))
      return { kind: 'qr', url: r.code_url };
    if (
      method === 'h5' &&
      r?.h5_url &&
      new URL(r.h5_url).protocol === 'https:' &&
      (new URL(r.h5_url).hostname === 'wx.tenpay.com' ||
        new URL(r.h5_url).hostname.endsWith('.wechatpay.cn'))
    )
      return {
        kind: 'redirect',
        url: r.h5_url + '&redirect_url=' + encodeURIComponent(row.returnUrl),
      };
    if (method === 'jsapi' && r?.prepay_id) {
      const timeStamp = String(Math.floor(Date.now() / 1000)),
        nonceStr = randomBytes(16).toString('hex'),
        pkg = 'prepay_id=' + r.prepay_id;
      return {
        kind: 'jsapi',
        parameters: {
          appId: this.app,
          timeStamp,
          nonceStr,
          package: pkg,
          signType: 'RSA',
          paySign: this.sign([this.app, timeStamp, nonceStr, pkg, ''].join('\n')),
        },
      };
    }
    throw channelError('INVALID_WECHAT_CHECKOUT');
  }
  private paid(r: WxData) {
    if (
      r.sub_mchid
        ? !this.platformReady() || r.sp_mchid !== this.mch || r.sp_appid !== this.app
        : r.mchid !== this.mch || r.appid !== this.app
    )
      throw unauthorized();
    if (r.trade_state !== 'SUCCESS') return null;
    return {
      ...movement(
        r.out_trade_no || '',
        r.transaction_id || '',
        r.amount?.total ?? NaN,
        r.amount?.currency || '',
        'PAID',
        r.success_time,
      ),
      ...(r.sub_mchid ? { fundingMerchantId: r.sub_mchid } : {}),
    };
  }
  private refunded(r: WxData) {
    if (
      !r.out_refund_no ||
      (r.mchid && r.mchid !== this.mch) ||
      (r.sp_mchid && r.sp_mchid !== this.mch) ||
      (r.sub_mchid && !this.platformReady())
    )
      throw unauthorized();
    const state = r.refund_status || r.status;
    if (state === 'ABNORMAL' || state === 'CLOSED')
      throw new BizException('UPSTREAM_UNAVAILABLE', 503, {
        reason: 'WECHAT_REFUND_' + state,
        paymentId: r.out_trade_no,
        requestNo: r.out_refund_no,
      });
    if (state !== 'SUCCESS') return null;
    return {
      ...movement(
        r.out_trade_no || '',
        r.refund_id || '',
        r.amount?.refund ?? NaN,
        r.amount?.currency || 'CNY',
        'REFUNDED',
        r.success_time,
      ),
      ...(r.sub_mchid ? { fundingMerchantId: r.sub_mchid } : {}),
      originalTransactionId: r.transaction_id,
      refundRequestNo: r.out_refund_no,
    };
  }
  notification(headers: IncomingHttpHeaders, raw: string) {
    const normalized = new Headers();
    for (const [k, v] of Object.entries(headers)) if (typeof v === 'string') normalized.set(k, v);
    this.verify(normalized, raw);
    const env: Envelope = JSON.parse(raw),
      r = env.resource;
    if (r?.algorithm !== 'AEAD_AES_256_GCM') throw unauthorized();
    const bytes = Buffer.from(r.ciphertext, 'base64'),
      decipher = createDecipheriv(
        'aes-256-gcm',
        Buffer.from(this.env.get('WX_PAY_API_V3_KEY')),
        Buffer.from(r.nonce),
      );
    decipher.setAuthTag(bytes.subarray(-16));
    decipher.setAAD(Buffer.from(r.associated_data || ''));
    const data: WxData = JSON.parse(
      Buffer.concat([decipher.update(bytes.subarray(0, -16)), decipher.final()]).toString(),
    );
    if (
      data.sub_mchid ? !this.platformReady() || data.sp_mchid !== this.mch : data.mchid !== this.mch
    )
      throw unauthorized();
    if (env.event_type === 'TRANSACTION.SUCCESS') return this.paid(data);
    if (env.event_type.startsWith('REFUND.')) return this.refunded(data);
    return null;
  }
  async query(row: Payment) {
    const f = funding(row);
    if (
      (['MATCHING_DEAL', 'MARKET_ORDER'].includes(row.businessType) && !f) ||
      (f && (!this.platformReady() || f.merchantKey !== this.merchantKey))
    )
      throw channelError('WX_PLATFORM_NOT_CONFIGURED');
    const d = await this.call(
      'GET',
      f
        ? '/v3/pay/partner/transactions/out-trade-no/' +
            row.id +
            '?sp_mchid=' +
            this.mch +
            '&sub_mchid=' +
            f.merchantId
        : '/v3/pay/transactions/out-trade-no/' + row.id + '?mchid=' + this.mch,
      undefined,
      true,
    );
    if (!d) return null;
    if (d.out_trade_no !== row.id || (f && d.sub_mchid !== f.merchantId)) throw unauthorized();
    return this.paid(d);
  }
  async close(row: Payment) {
    const f = funding(row);
    if (
      (['MATCHING_DEAL', 'MARKET_ORDER'].includes(row.businessType) && !f) ||
      (f && (!this.platformReady() || f.merchantKey !== this.merchantKey))
    )
      throw channelError('WX_PLATFORM_NOT_CONFIGURED');
    return !!(await this.call(
      'POST',
      (f ? '/v3/pay/partner/transactions/out-trade-no/' : '/v3/pay/transactions/out-trade-no/') +
        row.id +
        '/close',
      f ? { sp_mchid: this.mch, sub_mchid: f.merchantId } : { mchid: this.mch },
      true,
    ));
  }
  async refund(row: Payment) {
    const f = funding(row);
    if (
      (['MATCHING_DEAL', 'MARKET_ORDER'].includes(row.businessType) && !f) ||
      (f && (!this.platformReady() || f.merchantKey !== this.merchantKey))
    )
      throw channelError('WX_PLATFORM_NOT_CONFIGURED');
    await this.call('POST', f ? '/v3/ecommerce/refunds/apply' : '/v3/refund/domestic/refunds', {
      ...(f
        ? {
            sub_mchid: f.merchantId,
            sp_appid: this.app,
            transaction_id: row.transactionId,
            refund_account: 'REFUND_SOURCE_SUB_MERCHANT',
          }
        : {}),
      out_trade_no: row.id,
      out_refund_no: row.refundRequestNo ?? row.id,
      notify_url: new URL('/api/v1/payments/notify/wechat', this.env.get('APP_BASE_URL')).href,
      amount: { refund: row.refundAmount, total: row.amount, currency: 'CNY' },
    });
    return this.queryRefund(row);
  }
  async queryRefund(row: Payment) {
    const f = funding(row);
    if (
      (['MATCHING_DEAL', 'MARKET_ORDER'].includes(row.businessType) && !f) ||
      (f && (!this.platformReady() || f.merchantKey !== this.merchantKey))
    )
      throw channelError('WX_PLATFORM_NOT_CONFIGURED');
    const d = await this.call(
      'GET',
      (f ? '/v3/ecommerce/refunds/out-refund-no/' : '/v3/refund/domestic/refunds/') +
        (row.refundRequestNo ?? row.id) +
        (f ? '?sub_mchid=' + f.merchantId : ''),
      undefined,
      true,
    );
    if (!d) return null;
    if (
      d.out_trade_no !== row.id ||
      d.out_refund_no !== (row.refundRequestNo ?? row.id) ||
      d.transaction_id !== row.transactionId ||
      (f && d.sub_mchid !== f.merchantId)
    )
      throw unauthorized();
    return this.refunded(d);
  }
  async bill(date: string) {
    const r = await this.call('GET', '/v3/bill/tradebill?bill_date=' + date + '&bill_type=ALL');
    if (!r?.download_url || !r.hash_value || !['SHA1', 'SHA256'].includes(r.hash_type || ''))
      throw channelError('BILL_UNAVAILABLE');
    const u = new URL(r.download_url);
    const bytes = await downloadStatement(
      u.href,
      ['api.mch.weixin.qq.com'],
      this.headers('GET', u.pathname + u.search, ''),
    );
    if (
      createHash(r.hash_type!.toLowerCase()).update(bytes).digest('hex') !==
      r.hash_value.toLowerCase()
    )
      throw channelError('STATEMENT_HASH_MISMATCH');
    return parseStatement(bytes.toString('utf8'), true);
  }
}
