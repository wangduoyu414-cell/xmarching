import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Env } from '../config/env';
import { Db } from './prisma';
import { Audit, AuditActor } from '../common/audit';
import { BizException } from '../common/errors/biz.exception';
import { pageResult, PaginationDto } from '../common/pagination';
import { Payment, Prisma } from '../generated/prisma/client';
import { WechatPayGateway } from '../domain/payments/wechat-pay';
import { AlipayGateway } from '../domain/payments/alipay';
import { BillEntry, cents, channelError } from '../domain/payments/gateway-types';
import { businessDate } from '../domain/site/settings';
import {
  funding,
  PlatformFunding,
  PlatformOutcome,
  PlatformPending,
} from './platform-finance-types';

@Injectable()
export class PlatformFinance {
  private billCache?: { key: string; expiresAt: number; entries: BillEntry[] };
  constructor(
    private readonly db: Db,
    private readonly env: Env,
    private readonly wx: WechatPayGateway,
    private readonly ali: AlipayGateway,
    private readonly audit: Audit,
  ) {}
  ready(provider: string) {
    return provider === 'WECHAT_PAY'
      ? this.wx.platformReady()
      : provider === 'ALIPAY' && this.ali.platformReady();
  }
  private prefix(provider: string) {
    return provider === 'WECHAT_PAY' ? 'WX_PLATFORM' : 'ALIPAY_PLATFORM';
  }
  async anyAccount(tx: Prisma.TransactionClient, ownerType: string, ownerId: string) {
    const accounts = await tx.platformPayoutAccount.findMany({
      where: { ownerType, ownerId, status: 'READY', merchantId: { not: null } },
    });
    return accounts.some(
      (a) => this.ready(a.provider) && a.checkedAt && +a.checkedAt >= Date.now() - 86400000,
    );
  }
  async snapshot(
    tx: Prisma.TransactionClient,
    ownerType: string,
    ownerId: string,
    provider: string,
  ): Promise<PlatformFunding> {
    const account = await tx.platformPayoutAccount.findUnique({
      where: { ownerType_ownerId_provider: { ownerType, ownerId, provider } },
    });
    if (
      !this.ready(provider) ||
      account?.status !== 'READY' ||
      !account.merchantId ||
      !account.checkedAt ||
      +account.checkedAt < Date.now() - 86400000
    )
      throw new BizException('INVALID_STATE_TRANSITION', 409, {
        reason: 'PLATFORM_ACCOUNT_RECHECK_REQUIRED',
      });
    const prefix = this.prefix(provider);
    return {
      mode: 'LIVE',
      provider: provider as 'WECHAT_PAY' | 'ALIPAY',
      product: provider === 'WECHAT_PAY' ? 'WECHAT_ECOMMERCE' : 'ALIPAY_ZFT',
      accountId: account.id,
      merchantId: account.merchantId,
      merchantKey: provider === 'WECHAT_PAY' ? this.wx.merchantKey : this.ali.merchantKey,
      receiverId: this.env.get(prefix + '_RECEIVER_ID'),
      ...(provider === 'ALIPAY' && this.env.get('ALIPAY_PLATFORM_RECEIVER_OPEN_ID')
        ? { receiverOpenId: this.env.get('ALIPAY_PLATFORM_RECEIVER_OPEN_ID') }
        : {}),
      feeBearer: 'SELLER',
      maxCommissionBps: Number(this.env.get(prefix + '_MAX_COMMISSION_BPS')),
      freezeDays:
        provider === 'WECHAT_PAY' ? 180 : Number(this.env.get('ALIPAY_PLATFORM_FREEZE_DAYS')),
    };
  }
  async validReceiptAccount(
    tx: Prisma.TransactionClient,
    payment: Payment,
    ownerType: string,
    ownerId: string,
  ) {
    const f = funding(payment);
    if (!f) return false;
    const account = await tx.platformPayoutAccount.findUnique({ where: { id: f.accountId } });
    return (
      account?.status === 'READY' &&
      account.provider === f.provider &&
      account.merchantId === f.merchantId &&
      account.ownerType === ownerType &&
      account.ownerId === ownerId
    );
  }
  async accounts(q: PaginationDto) {
    const [rows, count] = await Promise.all([
      this.db.client.platformPayoutAccount.findMany({
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.platformPayoutAccount.count(),
    ]);
    return pageResult(rows, count, q);
  }
  async transactions(q: PaginationDto) {
    const [rows, count] = await Promise.all([
      this.db.client.platformSettlement.findMany({
        orderBy: { updatedAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.platformSettlement.count(),
    ]);
    return pageResult(
      rows.map((r) => ({ ...r, id: r.paymentId })),
      count,
      q,
    );
  }
  async saveAccount(
    input: { ownerType: string; ownerId: string; provider: string; applicationNo: string },
    actor: AuditActor,
  ) {
    return this.db.client.$transaction(async (tx) => {
      const exists =
        input.ownerType === 'ORG'
          ? await tx.organization.count({ where: { id: input.ownerId, deletedAt: null } })
          : await tx.creatorProfile.count({ where: { id: input.ownerId } });
      if (!exists) throw new BizException('NOT_FOUND');
      const where = {
        ownerType_ownerId_provider: {
          ownerType: input.ownerType,
          ownerId: input.ownerId,
          provider: input.provider,
        },
      };
      const old = await tx.platformPayoutAccount.findUnique({ where });
      if (old && old.applicationNo !== input.applicationNo)
        throw new BizException('INVALID_STATE_TRANSITION', 409, {
          reason: 'ACCOUNT_APPLICATION_IMMUTABLE',
        });
      const row =
        old ?? (await tx.platformPayoutAccount.create({ data: { id: ulid(), ...input } }));
      await this.audit.write(
        {
          ...actor,
          action: 'platform.account.register',
          resourceType: 'platform_payout_accounts',
          resourceId: row.id,
          after: input,
        },
        tx,
      );
      return row;
    });
  }
  async checkAccount(id: string, version: number, suspend: boolean, actor: AuditActor) {
    const old = await this.db.client.platformPayoutAccount.findUnique({ where: { id } });
    if (!old) throw new BizException('NOT_FOUND');
    if (old.version !== version) throw new BizException('VERSION_CONFLICT');
    let merchantId: string | null = old.merchantId,
      providerStatus = 'SUSPENDED',
      status = 'SUSPENDED';
    if (!suspend) {
      if (old.provider === 'WECHAT_PAY') {
        const r = await this.wx.platformCall(
          'GET',
          '/v3/ecommerce/applyments/out-request-no/' + encodeURIComponent(old.applicationNo),
        );
        if (!r || r.out_request_no !== old.applicationNo || typeof r.applyment_state !== 'string')
          throw channelError('INVALID_ONBOARDING_RESPONSE');
        providerStatus = r.applyment_state;
        merchantId =
          typeof r.sub_mchid === 'string' && /^\d{8,64}$/.test(r.sub_mchid) ? r.sub_mchid : null;
        status = providerStatus === 'FINISH' && merchantId ? 'READY' : 'PENDING';
      } else {
        const r = await this.ali.platformCall('ant.merchant.expand.indirect.zftorder.query', {
          external_id: old.applicationNo,
        });
        const orders = r?.orders as Record<string, unknown>[] | undefined;
        const match = orders?.filter((v) => v.external_id === old.applicationNo);
        if (!match || match.length !== 1 || typeof match[0].status !== 'string')
          throw channelError('INVALID_ONBOARDING_RESPONSE');
        providerStatus = match[0].status;
        merchantId =
          typeof match[0].smid === 'string' && /^\d{8,64}$/.test(match[0].smid)
            ? match[0].smid
            : null;
        status = providerStatus === '99' && merchantId ? 'READY' : 'PENDING';
      }
    }
    if (old.merchantId && merchantId && old.merchantId !== merchantId)
      throw channelError('PAYOUT_MERCHANT_CHANGED');
    return this.db.client.$transaction(async (tx) => {
      const changed = await tx.platformPayoutAccount.updateMany({
        where: { id, version },
        data: {
          status,
          merchantId,
          providerStatus,
          checkedAt: new Date(),
          version: { increment: 1 },
        },
      });
      if (!changed.count) throw new BizException('VERSION_CONFLICT');
      const row = await tx.platformPayoutAccount.findUniqueOrThrow({ where: { id } });
      await this.audit.write(
        {
          ...actor,
          action: 'platform.account.' + (suspend ? 'suspend' : 'check'),
          resourceType: 'platform_payout_accounts',
          resourceId: id,
          before: { status: old.status },
          after: { status, merchantId, providerStatus },
        },
        tx,
      );
      return row;
    });
  }
  private requireProvider(payment: Payment) {
    const f = funding(payment),
      key = payment.provider === 'WECHAT_PAY' ? this.wx.merchantKey : this.ali.merchantKey;
    if (
      !f ||
      f.merchantKey !== key ||
      f.receiverId !== this.env.get(this.prefix(payment.provider) + '_RECEIVER_ID')
    )
      throw new PlatformPending('PLATFORM_CREDENTIALS_CHANGED');
    if (!this.ready(payment.provider)) throw new PlatformPending('PLATFORM_PROVIDER_DISABLED');
    return f;
  }
  async fee(payment: Payment) {
    const f = funding(payment);
    if (!f || !payment.paidAt || !payment.transactionId || payment.status !== 'PAID')
      throw new PlatformPending('PAYMENT_NOT_RECONCILABLE');
    if (payment.channelFeeAmount !== null) return payment.channelFeeAmount;
    this.requireProvider(payment);
    const day = businessDate(payment.paidAt);
    if (day >= businessDate()) throw new PlatformPending('WAITING_FOR_CHANNEL_BILL');
    const key =
      payment.provider +
      ':' +
      payment.merchantKey +
      ':' +
      (payment.provider === 'ALIPAY' ? f.merchantId : '') +
      ':' +
      day;
    let entries =
      this.billCache?.key === key && this.billCache.expiresAt > Date.now()
        ? this.billCache.entries
        : undefined;
    if (!entries) {
      entries =
        payment.provider === 'WECHAT_PAY'
          ? await this.wx.bill(day)
          : await this.ali.bill(day, f.merchantId);
      this.billCache = { key, entries, expiresAt: Date.now() + 60000 };
    }
    const matched = entries.filter(
      (v) =>
        !v.refund &&
        v.paymentId === payment.id &&
        v.transactionId === payment.transactionId &&
        v.amount === payment.amount &&
        v.currency === payment.currency,
    );
    if (
      matched.length !== 1 ||
      matched[0].feeAmount === undefined ||
      matched[0].feeAmount < 0 ||
      matched[0].feeAmount > payment.amount ||
      (payment.provider === 'WECHAT_PAY' && matched[0].sellerMerchantId !== f.merchantId)
    )
      throw new PlatformPending('ACTUAL_FEE_NOT_RECONCILED');
    const fee = matched[0].feeAmount;
    await this.db.client.payment.updateMany({
      where: {
        id: payment.id,
        transactionId: payment.transactionId,
        status: 'PAID',
        channelFeeAmount: null,
      },
      data: { channelFeeAmount: fee },
    });
    return fee;
  }
  async settle(paymentId: string, commission: number, feeAmount: number) {
    const db = this.db.client;
    const prepared = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM payments WHERE id=${paymentId} FOR UPDATE`;
      const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } }),
        f = funding(p);
      if (
        !f ||
        p.status !== 'PAID' ||
        p.exception ||
        !p.transactionId ||
        !p.paidAt ||
        p.channelFeeAmount !== feeAmount
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      this.requireProvider(p);
      const account = await tx.platformPayoutAccount.findUnique({ where: { id: f.accountId } });
      if (account?.status !== 'READY' || account.merchantId !== f.merchantId)
        throw new PlatformPending('PAYOUT_ACCOUNT_NOT_READY');
      if (+p.paidAt + (f.freezeDays - 1) * 86400000 <= Date.now())
        throw new PlatformPending('FREEZE_WINDOW_REQUIRES_RECONCILIATION');
      if (
        !Number.isSafeInteger(commission) ||
        commission < 0 ||
        commission > p.amount - feeAmount ||
        commission * 10000 > p.amount * f.maxCommissionBps
      )
        throw new BizException('VALIDATION_FAILED', 400, {
          reason: 'COMMISSION_EXCEEDS_APPROVED_LIMIT',
        });
      const netAmount = p.amount - feeAmount - commission;
      let s = await tx.platformSettlement.findUnique({ where: { paymentId } });
      if (
        s &&
        (s.commission !== commission || s.feeAmount !== feeAmount || s.netAmount !== netAmount)
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      if (!s)
        s = await tx.platformSettlement.create({
          data: { paymentId, requestNo: ulid(), commission, feeAmount, netAmount },
        });
      if (
        s.status === 'SUCCEEDED' ||
        s.status === 'FAILED' ||
        (s.leaseUntil && s.leaseUntil > new Date())
      )
        return { p, f, s, run: false };
      await tx.platformSettlement.update({
        where: { paymentId },
        data: { status: 'PROCESSING', leaseUntil: new Date(Date.now() + 60000) },
      });
      return { p, f, s, run: true };
    });
    if (!prepared.run) return prepared.s;
    const { p, f, s } = prepared;
    let outcome: PlatformOutcome;
    try {
      outcome =
        p.provider === 'WECHAT_PAY'
          ? await this.wxSettle(p, f, s.requestNo, commission, s.netAmount)
          : await this.aliSettle(p, f, s.requestNo, commission);
    } catch (error) {
      await db.platformSettlement.update({
        where: { paymentId },
        data: {
          status: error instanceof PlatformPending ? 'PENDING' : 'UNCERTAIN',
          failure: error instanceof PlatformPending ? error.reason : 'PROVIDER_RESULT_UNKNOWN',
          leaseUntil: null,
        },
      });
      throw error;
    }
    return db.platformSettlement.update({
      where: { paymentId },
      data: {
        status: outcome.status,
        reference: outcome.reference,
        failure: outcome.failure ?? null,
        leaseUntil: null,
      },
    });
  }
  private async wxSettle(
    p: Payment,
    f: PlatformFunding,
    requestNo: string,
    commission: number,
    net: number,
  ): Promise<PlatformOutcome> {
    const query = new URLSearchParams({
      sub_mchid: f.merchantId,
      transaction_id: p.transactionId!,
      out_order_no: requestNo,
    });
    let r = await this.wx.platformCall(
      'GET',
      '/v3/ecommerce/profitsharing/orders?' + query,
      undefined,
      true,
    );
    if (!r) {
      const remaining = await this.wx.platformCall(
        'GET',
        '/v3/ecommerce/profitsharing/orders/' + encodeURIComponent(p.transactionId!) + '/amounts',
      );
      if (
        remaining?.transaction_id !== p.transactionId ||
        remaining.unsplit_amount !== net + commission
      )
        throw new PlatformPending('FROZEN_BALANCE_MISMATCH');
      if (commission)
        await this.wx.platformCall('POST', '/v3/ecommerce/profitsharing/orders', {
          appid: this.env.get('WX_PAY_APP_ID'),
          sub_mchid: f.merchantId,
          transaction_id: p.transactionId,
          out_order_no: requestNo,
          receivers: [
            {
              type: 'MERCHANT_ID',
              receiver_account: f.receiverId,
              amount: commission,
              description: '平台服务佣金',
            },
          ],
          finish: true,
        });
      else
        await this.wx.platformCall('POST', '/v3/ecommerce/profitsharing/finish-order', {
          sub_mchid: f.merchantId,
          transaction_id: p.transactionId,
          out_order_no: requestNo,
          description: '合作完成，解冻卖方余款',
        });
      r = await this.wx.platformCall('GET', '/v3/ecommerce/profitsharing/orders?' + query);
    }
    if (
      !r ||
      r.sub_mchid !== f.merchantId ||
      r.transaction_id !== p.transactionId ||
      r.out_order_no !== requestNo ||
      typeof r.order_id !== 'string'
    )
      throw channelError('SPLIT_IDENTITY_MISMATCH');
    if (r.status === 'PROCESSING') return { status: 'PROCESSING', reference: r.order_id };
    if (r.status !== 'FINISHED') throw channelError('UNKNOWN_SPLIT_STATE');
    if (commission) {
      const receivers = r.receivers as Record<string, unknown>[] | undefined;
      if (
        !Array.isArray(receivers) ||
        receivers.length !== 1 ||
        receivers[0].receiver_account !== f.receiverId ||
        receivers[0].type !== 'MERCHANT_ID' ||
        receivers[0].amount !== commission
      )
        throw channelError('SPLIT_AMOUNT_MISMATCH');
      if (receivers[0].result === 'CLOSED')
        return { status: 'FAILED', reference: r.order_id, failure: 'COMMISSION_RECEIVER_REJECTED' };
      if (receivers[0].result !== 'SUCCESS') throw channelError('UNKNOWN_SPLIT_RESULT');
    } else if (r.finish_amount !== net) throw channelError('UNFREEZE_AMOUNT_MISMATCH');
    const remaining = await this.wx.platformCall(
      'GET',
      '/v3/ecommerce/profitsharing/orders/' + encodeURIComponent(p.transactionId!) + '/amounts',
    );
    if (remaining?.transaction_id !== p.transactionId || remaining.unsplit_amount !== 0)
      throw new PlatformPending('SELLER_FUNDS_NOT_RELEASED');
    return { status: 'SUCCEEDED', reference: r.order_id };
  }
  private async aliSettle(
    p: Payment,
    f: PlatformFunding,
    requestNo: string,
    commission: number,
  ): Promise<PlatformOutcome> {
    const params = { trade_no: p.transactionId, out_request_no: requestNo };
    let r = commission
      ? await this.ali.platformCall('alipay.trade.order.settle.query', params, true)
      : null;
    if (r && r.out_request_no !== requestNo) throw channelError('SPLIT_IDENTITY_MISMATCH');
    if (r && Array.isArray(r.royalty_detail_list) && !r.royalty_detail_list.length) r = null;
    if (!r) {
      const trade = await this.ali.platformTrade(p);
      if (
        !trade ||
        !['TRADE_SUCCESS', 'TRADE_FINISHED'].includes(String(trade.trade_status)) ||
        cents(String(trade.total_amount)) !== p.amount ||
        trade.trade_no !== p.transactionId
      )
        throw new PlatformPending('PAYMENT_NOT_RECONCILED');
      const info = trade.trade_settle_info as
        | { trade_unsettled_amount?: string; trade_settle_detail_list?: Record<string, unknown>[] }
        | undefined;
      if (info?.trade_unsettled_amount === undefined)
        throw new PlatformPending('WAITING_FOR_CHANNEL_SETTLEMENT_BALANCE');
      const remaining = cents(info.trade_unsettled_amount);
      const confirmed = info.trade_settle_detail_list?.filter(
        (v) =>
          v.operation_type === 'settle' &&
          v.operation_serial_no === requestNo + 'C' &&
          cents(String(v.amount)) === p.amount,
      );
      if (remaining === p.amount) {
        const confirm = await this.ali.platformCall('alipay.trade.settle.confirm', {
          trade_no: p.transactionId,
          out_request_no: requestNo + 'C',
          settle_info: {
            settle_detail_infos: [
              {
                trans_in_type: 'defaultSettle',
                settle_entity_type: 'SecondMerchant',
                settle_entity_id: f.merchantId,
                amount: (p.amount / 100).toFixed(2),
              },
            ],
          },
          extend_params: { royalty_freeze: commission ? 'true' : 'false' },
        });
        if (
          !confirm ||
          confirm.trade_no !== p.transactionId ||
          confirm.out_request_no !== requestNo + 'C' ||
          cents(confirm.settle_amount) !== p.amount
        )
          throw channelError('SETTLEMENT_CONFIRM_MISMATCH');
      } else if (remaining !== 0 || confirmed?.length !== 1)
        throw new PlatformPending('SETTLEMENT_CONFIRM_REQUIRES_RECONCILIATION');
      if (!commission) return { status: 'SUCCEEDED', reference: requestNo + 'C' };
      r = await this.ali.platformCall('alipay.trade.order.settle.query', params, true);
      if (!r) {
        const ratio = await this.ali.platformCall('alipay.trade.royalty.rate.query', {
          out_request_no: requestNo,
        });
        const percent = ratio?.max_ratio;
        const bps = Number(percent) * 100;
        if (
          percent === undefined ||
          !/^\d{1,3}$/.test(String(percent)) ||
          Number(percent) > 100 ||
          commission * 10000 > p.amount * bps
        )
          throw new PlatformPending('COMMISSION_EXCEEDS_VENDOR_LIMIT');
        await this.ali.platformCall('alipay.trade.order.settle', {
          ...params,
          royalty_mode: 'sync',
          royalty_parameters: [
            {
              trans_in_type: 'userId',
              trans_in: f.receiverId,
              amount: (commission / 100).toFixed(2),
              desc: '平台服务佣金',
              royalty_scene: '平台服务费',
            },
          ],
          extend_params: { royalty_finish: 'true' },
        });
        r = await this.ali.platformCall('alipay.trade.order.settle.query', params);
      }
    }
    const entries = r?.royalty_detail_list as Record<string, unknown>[] | undefined;
    if (!r || r.out_request_no !== requestNo || !Array.isArray(entries) || entries.length !== 1)
      throw channelError('SPLIT_IDENTITY_MISMATCH');
    const item = entries[0];
    if (item.trans_in_open_id && (!f.receiverOpenId || item.trans_in_open_id !== f.receiverOpenId))
      throw new PlatformPending('RECEIVER_OPENID_REQUIRES_VERIFIED_BINDING');
    if (
      item.operation_type !== 'transfer' ||
      (!item.trans_in_open_id && item.trans_in !== f.receiverId) ||
      item.trans_in_type !== 'userId' ||
      cents(String(item.amount)) !== commission ||
      typeof item.detail_id !== 'string'
    )
      throw channelError('SPLIT_AMOUNT_MISMATCH');
    if (item.state === 'FAIL')
      return {
        status: 'FAILED',
        reference: item.detail_id,
        failure: String(item.error_code ?? 'VENDOR_FAILED').slice(0, 80),
      };
    if (!['SUCCESS', 'PROCESSING'].includes(String(item.state)))
      throw channelError('UNKNOWN_SPLIT_RESULT');
    return {
      status: item.state === 'SUCCESS' ? 'SUCCEEDED' : 'PROCESSING',
      reference: item.detail_id,
    };
  }
}
