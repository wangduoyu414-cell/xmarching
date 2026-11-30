import { Payment } from '../generated/prisma/client';
import { BizException } from '../common/errors/biz.exception';
export type PlatformFunding = {
  mode: 'LIVE';
  provider: 'WECHAT_PAY' | 'ALIPAY';
  product: 'WECHAT_ECOMMERCE' | 'ALIPAY_ZFT';
  accountId: string;
  merchantId: string;
  merchantKey: string;
  receiverId: string;
  receiverOpenId?: string;
  feeBearer: 'SELLER';
  maxCommissionBps: number;
  freezeDays: number;
};
export function funding(
  row: Pick<Payment, 'funding' | 'provider' | 'merchantKey' | 'channelMode'>,
): PlatformFunding | null {
  if (!row.funding) return null;
  const value = row.funding as unknown as PlatformFunding;
  if (
    !['WECHAT_PAY', 'ALIPAY'].includes(row.provider) ||
    !value ||
    value.mode !== 'LIVE' ||
    value.provider !== row.provider ||
    row.channelMode !== 'LIVE' ||
    value.product !== (row.provider === 'WECHAT_PAY' ? 'WECHAT_ECOMMERCE' : 'ALIPAY_ZFT') ||
    !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(value.accountId) ||
    !/^\d{8,64}$/.test(value.merchantId) ||
    !/^\d{8,32}$/.test(value.receiverId) ||
    (value.receiverOpenId !== undefined &&
      (row.provider !== 'ALIPAY' || !/^[A-Za-z0-9_-]{1,128}$/.test(value.receiverOpenId))) ||
    value.merchantKey !== row.merchantKey ||
    value.feeBearer !== 'SELLER' ||
    !Number.isInteger(value.maxCommissionBps) ||
    value.maxCommissionBps < 0 ||
    value.maxCommissionBps > 10000 ||
    !Number.isInteger(value.freezeDays) ||
    (row.provider === 'WECHAT_PAY'
      ? value.freezeDays !== 180
      : value.freezeDays < 1 || value.freezeDays > 365)
  )
    throw new BizException('INVALID_STATE_TRANSITION', 409, {
      reason: 'INVALID_PLATFORM_PAYMENT_SNAPSHOT',
    });
  return value;
}
export class PlatformPending extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}
export type PlatformOutcome = {
  status: 'PROCESSING' | 'SUCCEEDED' | 'FAILED';
  reference: string;
  failure?: string;
};
