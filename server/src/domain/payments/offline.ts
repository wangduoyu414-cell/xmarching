import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { Prices } from '../site/prices';
import type { OfflinePaymentDto, OfflineRefundDto } from '../registrations/registration.dto';
import { checkedAmount } from '../registrations/quotes';
@Injectable()
export class OfflinePayments {
  constructor(private readonly prices: Prices) {}
  async record(input: OfflinePaymentDto, tx: Prisma.TransactionClient) {
    const paidAt = new Date(input.paidAt);
    if (!Number.isFinite(paidAt.getTime()) || paidAt > new Date())
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'payment.paidAt', message: 'Payment cannot be in the future' },
      ]);
    const currency = await tx.currency.findFirst({
      where: { code: input.currency, enabled: true },
    });
    if (!currency) throw new BizException('CURRENCY_NOT_SUPPORTED');
    let base = input.amount;
    if (input.currency !== 'CNY') {
      if (input.amountBase !== undefined) base = input.amountBase;
      else {
        const { snapshot } = await this.prices.snapshot(tx),
          rate = (snapshot.rates as Record<string, string>)[input.currency];
        if (!rate) throw new BizException('UPSTREAM_UNAVAILABLE');
        base = checkedAmount(
          new Decimal(input.amount)
            .div(new Decimal(10).pow(currency.exponent))
            .div(rate)
            .mul(100)
            .toDecimalPlaces(0, Decimal.ROUND_HALF_UP),
        );
      }
    }
    return {
      paidAmount: input.amount,
      paidCurrency: input.currency,
      paidAmountBase: base,
      paymentMethod: input.method,
      paidAt,
      paymentRemark: input.remark ?? null,
    };
  }
  refund(
    input: OfflineRefundDto | undefined,
    paid: { paidAmount: number | null; paidCurrency: string | null; paidAmountBase: number | null },
    refundedAt = new Date(),
  ) {
    if (!input || paid.paidAmount === null || !paid.paidCurrency || paid.paidAmountBase === null)
      throw new BizException('VALIDATION_FAILED');
    if (input.amount > paid.paidAmount)
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'refund.amount', message: 'Refund cannot exceed the payment' },
      ]);
    const base =
      paid.paidCurrency === 'CNY'
        ? input.amount
        : (input.amountBase ??
          (paid.paidAmount === 0
            ? 0
            : checkedAmount(
                new Decimal(paid.paidAmountBase)
                  .mul(input.amount)
                  .div(paid.paidAmount)
                  .toDecimalPlaces(0, Decimal.ROUND_HALF_UP),
              )));
    return {
      refundAmount: input.amount,
      refundAmountBase: base,
      refundRemark: input.remark,
      refundedAt,
    };
  }
}
