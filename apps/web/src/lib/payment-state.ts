import type { components } from '@xmarching/api-types';

type Payment = components['schemas']['PaymentViewDto'];
export type Method = Payment['method'];
type Receipt = Pick<Payment, 'status' | 'exception'>;

/** A captured payment may arrive after the business closed. Never infer a booking from a receipt. */
export function receiptMessage(payment: Receipt | null | undefined) {
  if (!payment) return null;
  if (payment.status === 'REFUNDED') return 'refunded';
  if (payment.status === 'REFUNDING') return 'refunding';
  if (payment.exception === 'LATE_RECEIPT' || payment.exception?.startsWith('REFUND_LATE_'))
    return 'lateReceipt';
  if (payment.status === 'PAID') return 'received';
  return null;
}

export function supportedMethods(
  configured: string[],
  userAgent: string,
  current?: Method,
): Method[] {
  const wechat = /MicroMessenger/i.test(userAgent);
  const mobile = wechat || /Android|iPhone|iPad|Mobile/i.test(userAgent);
  const supported: Method[] = mobile ? ['WAP', wechat ? 'JSAPI' : 'H5'] : ['PC', 'NATIVE'];
  return configured.filter((method): method is Method =>
    supported.some((allowed) => allowed === method && (!current || current === allowed)),
  );
}
