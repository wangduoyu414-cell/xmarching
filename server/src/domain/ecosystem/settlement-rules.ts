import Decimal from 'decimal.js';
import { BizException } from '../../common/errors/biz.exception';
export function settlementAmounts(gross: number, rate: number) {
  if (
    !Number.isSafeInteger(gross) ||
    gross < 1 ||
    gross > 2147483647 ||
    !Number.isFinite(rate) ||
    rate < 0 ||
    rate > 100
  )
    throw new BizException('VALIDATION_FAILED');
  const commission = new Decimal(gross)
    .mul(rate)
    .div(100)
    .toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
    .toNumber();
  return { grossAmount: gross, commission, netAmount: gross - commission };
}
