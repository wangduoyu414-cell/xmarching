import { funding } from '../../infra/platform-finance-types';
import { Injectable } from '@nestjs/common';
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { AlipaySdk } from 'alipay-sdk';
import { Env } from '../../config/env';
import { Payment } from '../../generated/prisma/client';
import {
  Checkout,
  PaymentGateway,
  cents,
  channelError,
  movement,
  unauthorized,
} from './gateway-types';
import { alipayStatement, downloadStatement } from './statements';
function cnTime(date: Date) {
  return new Date(+date + 8 * 3600000).toISOString().slice(0, 19).replace('T', ' ');
}
export const pem = (s: string) => s.replace(/\\n/g, '\n');
@Injectable()
export class AlipayGateway implements PaymentGateway {
  readonly provider = 'ALIPAY' as const;
  private sdk?: AlipaySdk;
  constructor(private readonly env: Env) {}
  get mode() {
    return this.env.get('ALIPAY_ENV');
  }
  get merchantKey() {
    return this.env.get('ALIPAY_APP_ID') + ':' + this.env.get('ALIPAY_SELLER_ID');
  }
  private client() {
    if (!this.sdk) {
      if (
        !['SANDBOX', 'LIVE'].includes(this.mode) ||
        (this.mode === 'SANDBOX' && this.env.isProduction) ||
        !/^\d{16}$/.test(this.env.get('ALIPAY_APP_ID')) ||
        !/^\d{16}$/.test(this.env.get('ALIPAY_SELLER_ID'))
      )
        throw channelError('ALIPAY_NOT_CONFIGURED');
      const privateKey = createPrivateKey(pem(this.env.get('ALIPAY_PRIVATE_KEY')));
      const publicKey = createPublicKey(pem(this.env.get('ALIPAY_PUBLIC_KEY')));
      if (privateKey.asymmetricKeyType !== 'rsa' || publicKey.asymmetricKeyType !== 'rsa')
        throw channelError('INVALID_ALIPAY_KEY');
      this.sdk = new AlipaySdk({
        appId: this.env.get('ALIPAY_APP_ID'),
        privateKey: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
        keyType: 'PKCS8',
        alipayPublicKey: publicKey.export({ format: 'pem', type: 'spki' }).toString(),
        camelcase: false,
        signType: 'RSA2',
        timeout: 10000,
        gateway:
          this.mode === 'SANDBOX'
            ? 'https://openapi-sandbox.dl.alipaydev.com/gateway.do'
            : 'https://openapi.alipay.com/gateway.do',
      });
    }
    return this.sdk;
  }
  ready() {
    try {
      this.client();
      return true;
    } catch {
      return false;
    }
  }
  platformReady() {
    return (
      this.env.get('PAYMENT_MODE') === 'GATEWAY' &&
      this.ready() &&
      this.mode === 'LIVE' &&
      this.env.get('ALIPAY_PLATFORM_MODE') === 'LIVE' &&
      this.env.get('ALIPAY_PLATFORM_PRODUCT_APPROVED') === 'true' &&
      this.env.get('ALIPAY_PLATFORM_RECEIVER_REGISTERED') === 'true' &&
      /^\d{8,32}$/.test(this.env.get('ALIPAY_PLATFORM_RECEIVER_ID')) &&
      /^\d{1,5}$/.test(this.env.get('ALIPAY_PLATFORM_MAX_COMMISSION_BPS')) &&
      Number(this.env.get('ALIPAY_PLATFORM_MAX_COMMISSION_BPS')) <= 10000 &&
      /^\d{1,3}$/.test(this.env.get('ALIPAY_PLATFORM_FREEZE_DAYS')) &&
      Number(this.env.get('ALIPAY_PLATFORM_FREEZE_DAYS')) >= 1 &&
      Number(this.env.get('ALIPAY_PLATFORM_FREEZE_DAYS')) <= 365
    );
  }
  async platformCall(method: string, biz: Record<string, unknown>, absent = false) {
    if (
      !this.platformReady() ||
      ![
        'ant.merchant.expand.indirect.zftorder.query',
        'alipay.trade.settle.confirm',
        'alipay.trade.order.settle',
        'alipay.trade.order.settle.query',
        'alipay.trade.royalty.rate.query',
      ].includes(method)
    )
      throw channelError('ALIPAY_PLATFORM_NOT_CONFIGURED');
    return this.call(method, biz, absent);
  }
  async start(row: Payment): Promise<Checkout> {
    const pc = row.method === 'PC',
      f = funding(row);
    if (
      (['MATCHING_DEAL', 'MARKET_ORDER'].includes(row.businessType) && !f) ||
      (f && (!this.platformReady() || f.merchantKey !== this.merchantKey))
    )
      throw channelError('ALIPAY_PLATFORM_NOT_CONFIGURED');
    const url = this.client().pageExec(
      pc ? 'alipay.trade.page.pay' : 'alipay.trade.wap.pay',
      'GET',
      {
        returnUrl: row.returnUrl,
        notifyUrl: new URL('/api/v1/payments/notify/alipay', this.env.get('APP_BASE_URL')).href,
        bizContent: {
          out_trade_no: row.id,
          seller_id: this.env.get('ALIPAY_SELLER_ID'),
          ...(f
            ? {
                sub_merchant: { merchant_id: f.merchantId, merchant_type: 'alipay' },
                settle_info: {
                  settle_period_time: f.freezeDays + 'd',
                  settle_detail_infos: [
                    {
                      trans_in_type: 'defaultSettle',
                      settle_entity_type: 'SecondMerchant',
                      settle_entity_id: f.merchantId,
                      amount: (row.amount / 100).toFixed(2),
                    },
                  ],
                },
              }
            : {}),
          product_code: pc ? 'FAST_INSTANT_TRADE_PAY' : 'QUICK_WAP_WAY',
          subject: row.businessType === 'ORDER' ? 'Xmarching 周边订单' : 'Xmarching 赛事报名',
          total_amount: (row.amount / 100).toFixed(2),
          time_expire: cnTime(row.expiresAt),
        },
      },
    );
    return { kind: 'redirect', url };
  }
  private async call(method: string, biz: Record<string, unknown>, allowAbsent = false) {
    const r = await this.client().exec(method, { bizContent: biz }, { validateSign: true });
    if (r.code === '10000') return r;
    if (
      allowAbsent &&
      [
        'ACQ.TRADE_NOT_EXIST',
        'ACQ.REFUND_NOT_EXIST',
        'isp.bill_not_exist',
        'BILL_NOT_EXIST',
      ].includes(String(r.sub_code))
    )
      return null;
    throw channelError(
      'ALIPAY_' +
        String(r.sub_code || r.code)
          .replace(/[^A-Za-z0-9._-]/g, '')
          .slice(0, 80),
    );
  }
  private paid(data: Record<string, unknown>) {
    if (!['TRADE_SUCCESS', 'TRADE_FINISHED'].includes(String(data.trade_status))) return null;
    return {
      ...movement(
        String(data.out_trade_no),
        String(data.trade_no ?? ''),
        cents(String(data.total_amount)),
        'CNY',
        'PAID',
        String(data.gmt_payment || data.send_pay_date || '') || undefined,
      ),
      ...(data.alipay_sub_merchant_id
        ? { fundingMerchantId: String(data.alipay_sub_merchant_id) }
        : {}),
    };
  }
  notification(form: Record<string, string>) {
    if (
      form.sign_type !== 'RSA2' ||
      form.app_id !== this.env.get('ALIPAY_APP_ID') ||
      form.seller_id !== this.env.get('ALIPAY_SELLER_ID') ||
      !this.client().checkNotifySignV2(form)
    )
      throw unauthorized();
    return this.paid(form);
  }
  private async trade(row: Payment) {
    const f = funding(row);
    if (
      (['MATCHING_DEAL', 'MARKET_ORDER'].includes(row.businessType) && !f) ||
      (f && (!this.platformReady() || f.merchantKey !== this.merchantKey))
    )
      throw channelError('ALIPAY_PLATFORM_NOT_CONFIGURED');
    const r = await this.call(
      'alipay.trade.query',
      { out_trade_no: row.id, ...(f ? { query_options: ['trade_settle_info'] } : {}) },
      true,
    );
    if (!r) return null;
    if (
      r.out_trade_no !== row.id ||
      (f && r.alipay_sub_merchant_id !== f.merchantId) ||
      (r.seller_id && r.seller_id !== this.env.get('ALIPAY_SELLER_ID'))
    )
      throw unauthorized();
    return r;
  }
  async platformTrade(row: Payment) {
    if (!funding(row)) throw channelError('PLATFORM_PAYMENT_SNAPSHOT_REQUIRED');
    return this.trade(row);
  }
  async query(row: Payment) {
    const trade = await this.trade(row);
    return trade ? this.paid(trade) : null;
  }
  async close(row: Payment) {
    if (['MATCHING_DEAL', 'MARKET_ORDER'].includes(row.businessType) && !funding(row))
      throw channelError('PLATFORM_PAYMENT_SNAPSHOT_REQUIRED');
    if (funding(row) && !(await this.trade(row))) throw channelError('PLATFORM_TRADE_NOT_FOUND');
    try {
      return !!(await this.call('alipay.trade.close', { out_trade_no: row.id }, true));
    } catch (error) {
      // A previous close may have succeeded even if its response was lost.
      if ((await this.trade(row))?.trade_status === 'TRADE_CLOSED') return true;
      throw error;
    }
  }
  async refund(row: Payment) {
    if (['MATCHING_DEAL', 'MARKET_ORDER'].includes(row.businessType) && !funding(row))
      throw channelError('PLATFORM_PAYMENT_SNAPSHOT_REQUIRED');
    if (funding(row) && !(await this.trade(row))) throw channelError('PLATFORM_TRADE_NOT_FOUND');
    await this.call('alipay.trade.refund', {
      out_trade_no: row.id,
      out_request_no: row.id,
      refund_amount: (row.refundAmount! / 100).toFixed(2),
      query_options: ['gmt_refund_pay'],
    });
    return this.queryRefund(row);
  }
  async queryRefund(row: Payment) {
    if (['MATCHING_DEAL', 'MARKET_ORDER'].includes(row.businessType) && !funding(row))
      throw channelError('PLATFORM_PAYMENT_SNAPSHOT_REQUIRED');
    const f = funding(row);
    if (f && !(await this.trade(row))) throw channelError('PLATFORM_TRADE_NOT_FOUND');
    const r = await this.call(
      'alipay.trade.fastpay.refund.query',
      { out_trade_no: row.id, out_request_no: row.id, query_options: ['gmt_refund_pay'] },
      true,
    );
    if (!r || r.refund_status !== 'REFUND_SUCCESS') return null;
    if (
      r.out_trade_no !== row.id ||
      r.out_request_no !== row.id ||
      r.trade_no !== row.transactionId
    )
      throw unauthorized();
    return {
      ...movement(
        row.id,
        row.id,
        cents(String(r.refund_amount)),
        'CNY',
        'REFUNDED',
        r.gmt_refund_pay,
      ),
      ...(f ? { fundingMerchantId: f.merchantId } : {}),
    };
  }
  async bill(date: string, merchantId?: string) {
    const r = await this.call(
      'alipay.data.dataservice.bill.downloadurl.query',
      {
        bill_type: merchantId ? 'trade_zft_merchant' : 'trade',
        bill_date: date,
        secure: 'true',
        ...(merchantId ? { smid: merchantId } : {}),
      },
      true,
    );
    if (!r) throw channelError('BILL_UNAVAILABLE');
    return alipayStatement(
      await downloadStatement(r.bill_download_url, [
        'alipay.com',
        'alipayobjects.com',
        'alipaydev.com',
      ]),
    );
  }
}
