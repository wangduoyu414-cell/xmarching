import { PaymentBusinessType } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';

export function orderIntakeClosed(closed: string, business: PaymentBusinessType) {
  return closed.split(',').some((value) => value.trim() === business);
}

/** Only call at creation boundaries. Existing payments, refunds and rights stay usable. */
export function requireOrderIntake(closed: string, business: PaymentBusinessType) {
  if (orderIntakeClosed(closed, business))
    throw new BizException('FEATURE_DISABLED', 503, {
      reason: 'ORDER_INTAKE_CLOSED',
      businessType: business,
    });
}
