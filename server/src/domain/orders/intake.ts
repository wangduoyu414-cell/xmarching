import { PaymentBusinessType } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';

/** Only call at creation boundaries. Existing payments, refunds and rights stay usable. */
export function requireOrderIntake(closed: string, business: PaymentBusinessType) {
  if (
    closed
      .split(',')
      .map((value) => value.trim())
      .includes(business)
  )
    throw new BizException('FEATURE_DISABLED', 503, {
      reason: 'ORDER_INTAKE_CLOSED',
      businessType: business,
    });
}
