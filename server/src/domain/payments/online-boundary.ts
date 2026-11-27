import { Payment, Prisma, PaymentBusinessType } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
const separateReceipts = [
  'LATE_RECEIPT',
  'LATE_RECEIPT_REFUNDED',
  'REFUND_LATE_ABNORMAL',
  'REFUND_LATE_CLOSED',
];
const onlineStates = ['CREATED', 'PAID', 'REFUNDING', 'REFUNDED'] as const;
export function blocksOffline(row: Payment) {
  return (
    (onlineStates.some((s) => s === row.status) &&
      !separateReceipts.includes(row.exception ?? '')) ||
    (row.status === 'CLOSED' && row.channelMode !== 'MOCK' && !row.gatewayClosedAt)
  );
}
export async function requireOffline(
  tx: Prisma.TransactionClient,
  type: PaymentBusinessType,
  id: string,
  input: { action: string; payment?: { method: string } },
  online: boolean,
) {
  if (online || !['MARK_PAID', 'CONFIRM_PAYMENT', 'REFUND'].includes(input.action)) return;
  if (input.payment && ['WECHAT_PAY', 'ALIPAY', 'PAYPAL'].includes(input.payment.method))
    throw new BizException('VALIDATION_FAILED', 400, [
      {
        field: 'payment.method',
        message: 'Online receipts must come from a verified payment callback',
      },
    ]);
  if (
    await tx.payment.count({
      where: {
        businessType: type,
        businessId: id,
        OR: [
          {
            status: { in: [...onlineStates] },
            OR: [{ exception: null }, { exception: { notIn: separateReceipts } }],
          },
          { status: 'CLOSED', channelMode: { not: 'MOCK' }, gatewayClosedAt: null },
        ],
      },
    })
  )
    throw new BizException('INVALID_STATE_TRANSITION', 422, { reason: 'USE_ONLINE_PAYMENT_FLOW' });
}
export async function closePendingPayments(
  tx: Prisma.TransactionClient,
  type: PaymentBusinessType,
  id: string,
) {
  await tx.payment.updateMany({
    where: { businessType: type, businessId: id, status: 'CREATED' },
    data: { status: 'CLOSED', activeKey: null },
  });
}
