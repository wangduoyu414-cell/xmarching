import { Injectable } from '@nestjs/common';
import { Env } from '../../config/env';
import { BizException } from '../../common/errors/biz.exception';
import { Payment, PaymentBusinessType, Prisma } from '../../generated/prisma/client';
import type { OrderSettingDto } from '../site/settings.dto';
import { Settings } from '../site/settings';
import { WechatPayGateway } from './wechat-pay';
import { AlipayGateway } from './alipay';
import { ONLINE_METHODS } from './payment.dto';
import type { PaymentGateway } from './gateway-types';

@Injectable()
export class PaymentChannels {
  constructor(
    private readonly env: Env,
    private readonly settings: Settings,
    readonly ali: AlipayGateway,
    readonly wx: WechatPayGateway,
  ) {}
  get mode() {
    return this.env.get('PAYMENT_MODE');
  }
  /** Whether payments are wired (MOCK or GATEWAY, not OFF). */
  get connected() {
    return this.mode === 'MOCK' || this.mode === 'GATEWAY';
  }
  get gateways(): PaymentGateway[] {
    return [this.ali, this.wx];
  }
  private list(key: string) {
    return this.env
      .get(key)
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
  }
  private prefix(g: PaymentGateway) {
    return g.provider === 'ALIPAY' ? 'ALIPAY' : 'WX_PAY';
  }
  describe() {
    return this.gateways.map((g) => ({
      provider: g.provider,
      payee: this.env.get(this.prefix(g) + '_PAYEE_NAME') || null,
      settlementCurrency: this.env.get(this.prefix(g) + '_SETTLEMENT_CURRENCY') || null,
      environment: g.ready() ? g.mode : 'OFF',
      configured: g.ready(),
      methods: this.list(this.prefix(g) + '_METHODS'),
      businesses: this.list(this.prefix(g) + '_BUSINESSES'),
    }));
  }
  async options(type: PaymentBusinessType, tx?: Prisma.TransactionClient) {
    const enabled = (await this.settings.get<{ onlinePayment: boolean }>('features', tx))
      .onlinePayment;
    if (!enabled || this.mode === 'OFF') return { mode: 'OFF', methods: [] };
    const order =
      type === 'ORDER' ? await this.settings.get<OrderSettingDto>('order.config', tx) : null;
    if (order && order.mode !== 'ONLINE_PAYMENT') return { mode: 'OFF', methods: [] };
    const methods =
      this.mode === 'MOCK'
        ? [...ONLINE_METHODS]
        : this.describe()
            .filter(
              (c) =>
                (!['MARKET_ORDER', 'MATCHING_DEAL'].includes(type) ||
                  (c.provider === 'WECHAT_PAY'
                    ? this.wx.platformReady()
                    : this.ali.platformReady())) &&
                c.configured &&
                c.businesses.includes(type) &&
                this.env.get('APP_BASE_URL').startsWith('https://'),
            )
            .flatMap((c) => c.methods);
    return {
      mode: this.ali.mode === 'SANDBOX' ? 'SANDBOX' : this.mode,
      methods: !order
        ? methods
        : methods.filter((m) =>
            ['PC', 'WAP'].includes(m)
              ? order.alipayEnabled !== false
              : m === 'PAYPAL' || order.wechatPayEnabled !== false,
          ),
    };
  }
  forMethod(method: string) {
    return ['PC', 'WAP'].includes(method) ? this.ali : this.wx;
  }
  stored(row: Payment) {
    const g = this.gateways.find((v) => v.provider === row.provider);
    if (!g || !g.ready() || g.mode !== row.channelMode || g.merchantKey !== row.merchantKey)
      throw new BizException('FEATURE_DISABLED', 503, { reason: 'PAYMENT_MERCHANT_UNAVAILABLE' });
    return g;
  }
}
