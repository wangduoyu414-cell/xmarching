import { Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ulid } from 'ulid';
import { Env } from '../../config/env';
import { Db } from '../../infra/prisma';
import { Payment } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { PaymentCallbackDto } from './payment.dto';
@Injectable()
export class MockPayments {
  constructor(
    private readonly db: Db,
    private readonly env: Env,
  ) {}
  enabled() {
    if (
      this.env.get('PAYMENT_MODE') !== 'MOCK' ||
      !['development', 'test'].includes(this.env.get('NODE_ENV'))
    )
      throw new BizException('FEATURE_DISABLED');
  }
  signature(raw: string) {
    return createHmac(
      'sha256',
      this.env.get('PAYMENT_CALLBACK_SECRET') || this.env.get('PREVIEW_SECRET'),
    )
      .update('payment:v1:' + raw)
      .digest('hex');
  }
  valid(raw: string, supplied: string) {
    return (
      /^[a-f0-9]{64}$/.test(supplied) &&
      timingSafeEqual(Buffer.from(supplied, 'hex'), Buffer.from(this.signature(raw), 'hex'))
    );
  }
  verifyCallback(input: PaymentCallbackDto, raw: string, signature: string) {
    this.enabled();
    if (!this.valid(raw, signature) || Math.abs(Date.now() / 1000 - input.timestamp) > 300)
      throw new BizException('UNAUTHENTICATED');
  }
  url(row: Payment) {
    if (
      this.env.get('PAYMENT_MODE') !== 'MOCK' ||
      row.channelMode !== 'MOCK' ||
      !['CREATED', 'REFUNDING'].includes(row.status)
    )
      return null;
    const action = row.status === 'REFUNDING' ? 'REFUND' : 'PAY',
      expires = Math.floor(
        Math.min(Date.now() + 600000, action === 'PAY' ? +row.expiresAt : Infinity) / 1000,
      ),
      claim = `${action}:${expires}`,
      ticket = claim + ':' + this.signature(`checkout:${row.id}:${claim}`),
      url = new URL(
        '/api/internal/mock-payments/' + row.id,
        this.env.get(row.businessType === 'DRIVE_ORDER' ? 'WEB_ORIGIN' : 'APP_BASE_URL'),
      );
    url.searchParams.set('ticket', ticket);
    return url.href;
  }
  checkout(id: string, ticket: string) {
    this.enabled();
    if (!/^(PAY|REFUND):\d{1,12}:[a-f0-9]{64}$/.test(ticket))
      throw new BizException('UNAUTHENTICATED');
    const [action, expires, signature] = ticket.split(':');
    if (
      !['PAY', 'REFUND'].includes(action) ||
      !/^\d+$/.test(expires ?? '') ||
      +expires <= Date.now() / 1000 ||
      +expires > Date.now() / 1000 + 605 ||
      !this.valid(`checkout:${id}:${action}:${expires}`, signature ?? '')
    )
      throw new BizException('UNAUTHENTICATED');
    return action as 'PAY' | 'REFUND';
  }
  async settle(row: Payment, status: 'PAID' | 'FAILED' | 'REFUNDED'): Promise<PaymentCallbackDto> {
    this.enabled();
    const ledger = await this.db.client.$transaction(
      async (tx) => {
        const key = 'mock-pay:' + row.id;
        await tx.$executeRaw`INSERT INTO sequences (name,value,created_at,updated_at) VALUES (${key},0,NOW(3),NOW(3)) ON DUPLICATE KEY UPDATE value=value`;
        let current = await tx.mockPaymentLedger.findUnique({ where: { paymentId: row.id } });
        if (status === 'REFUNDED') {
          if (
            !current ||
            !['PAID', 'REFUNDED'].includes(current.status) ||
            row.refundAmount === null
          )
            throw new BizException('INVALID_STATE_TRANSITION');
          if (current.status === 'PAID')
            current = await tx.mockPaymentLedger.update({
              where: { paymentId: row.id },
              data: {
                status,
                refundAmount: row.refundAmount,
                refundTransactionId: 'mock-refund:' + ulid(),
              },
            });
        } else if (!current) {
          if (row.status !== 'CREATED' || row.expiresAt <= new Date())
            throw new BizException('INVALID_STATE_TRANSITION');
          current = await tx.mockPaymentLedger.create({
            data: {
              paymentId: row.id,
              provider: row.provider,
              transactionId: 'mock-pay:' + ulid(),
              amount: row.amount,
              currency: row.currency,
              status,
            },
          });
        } else if (current.status !== status) throw new BizException('INVALID_STATE_TRANSITION');
        return current;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return {
      paymentId: row.id,
      transactionId: status === 'REFUNDED' ? ledger.refundTransactionId! : ledger.transactionId,
      status,
      amount: status === 'REFUNDED' ? ledger.refundAmount! : ledger.amount,
      currency: ledger.currency,
      timestamp: Math.floor(Date.now() / 1000),
    };
  }
}
