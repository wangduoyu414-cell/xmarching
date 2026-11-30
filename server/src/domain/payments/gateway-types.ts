import { Payment } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { PaymentCallbackDto } from './payment.dto';

export type Method = 'PC' | 'WAP' | 'NATIVE' | 'H5' | 'JSAPI';
export type Checkout = {
  kind: 'redirect' | 'qr' | 'jsapi';
  url?: string;
  parameters?: Record<string, string>;
};
export type Movement = PaymentCallbackDto & {
  occurredAt?: Date;
  fundingMerchantId?: string;
  originalTransactionId?: string;
  refundRequestNo?: string;
};
export type BillEntry = {
  paymentId: string;
  refund: boolean;
  amount: number;
  currency: string;
  transactionId?: string;
  feeAmount?: number;
  sellerMerchantId?: string;
};
export interface PaymentGateway {
  provider: 'ALIPAY' | 'WECHAT_PAY';
  mode: string;
  merchantKey: string;
  ready(): boolean;
  start(row: Payment, ip: string, openId?: string): Promise<Checkout>;
  query(row: Payment): Promise<Movement | null>;
  close(row: Payment): Promise<boolean>;
  refund(row: Payment): Promise<Movement | null>;
  queryRefund(row: Payment): Promise<Movement | null>;
  bill(date: string, merchantId?: string): Promise<BillEntry[]>;
}
export function channelError(reason: string) {
  return new BizException('UPSTREAM_UNAVAILABLE', 503, { reason });
}
export function unauthorized() {
  return new BizException('UNAUTHENTICATED');
}
export function cents(value: string | number): number {
  const text = String(value);
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(text)) throw channelError('INVALID_GATEWAY_AMOUNT');
  const [units, fraction = ''] = text.replace('-', '').split('.');
  const n = Number(units) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(n)) throw channelError('INVALID_GATEWAY_AMOUNT');
  return text.startsWith('-') ? -n : n;
}
export function movement(
  paymentId: string,
  transactionId: string,
  amount: number,
  currency: string,
  status: 'PAID' | 'REFUNDED',
  date?: string,
): Movement {
  if (
    !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(paymentId) ||
    !transactionId ||
    transactionId.length > 100 ||
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    currency !== 'CNY'
  )
    throw unauthorized();
  const occurredAt = date
    ? new Date(date.includes('T') ? date : date.replace(' ', 'T') + '+08:00')
    : undefined;
  if (occurredAt && !Number.isFinite(+occurredAt)) throw unauthorized();
  return {
    paymentId,
    transactionId,
    amount,
    currency,
    status,
    timestamp: Math.floor(Date.now() / 1000),
    occurredAt,
  };
}
