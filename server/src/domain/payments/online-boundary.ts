import { Prisma, PaymentBusinessType } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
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
        status: { in: ['CREATED', 'PAID', 'REFUNDING', 'REFUNDED'] },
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
