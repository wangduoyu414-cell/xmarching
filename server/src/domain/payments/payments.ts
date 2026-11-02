import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import {
  Payment,
  PaymentBusinessType,
  Prisma,
  RegistrationPaymentMethod,
} from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { HttpRequest } from '../../common/http';
import { Audit, AuditActor } from '../../common/audit';
import { logger } from '../../common/logging';
import { RateLimit } from '../../common/redis-tools';
import { Settings, businessDate } from '../site/settings';
import { businessRange } from '../../common/date-range';
import { Consents } from '../auth/consents';
import { OAuth } from '../auth/oauth';
import { Orders } from '../orders/orders';
import { OrderTransitions } from '../orders/transitions';
import { RegistrationTransitions } from '../registrations/transitions';
import { Registrations } from '../registrations/registrations';
import { RegistrationQuoteDto } from '../registrations/registration.dto';
import { Jobs } from '../../jobs/jobs';
import { MockPayments } from './mock-payments';
import { OnlineRefundDto, PayDto, PaymentCallbackDto } from './payment.dto';
type Business = Awaited<ReturnType<Payments['lockBusiness']>>;
@Injectable()
export class Payments implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    private readonly settings: Settings,
    private readonly consents: Consents,
    private readonly orders: Orders,
    private readonly orderTransitions: OrderTransitions,
    private readonly registrations: Registrations,
    private readonly registrationTransitions: RegistrationTransitions,
    private readonly mock: MockPayments,
    private readonly oauth: OAuth,
    private readonly rate: RateLimit,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
  ) {
    jobs.register('payments.reconcile', () => this.reconcile(undefined, true));
    jobs.register('payments.expire', () => this.expire());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT === 'true') return;
    await this.jobs.schedule('payments.reconcile', '30 3 * * *');
    await this.jobs.schedule('payments.expire', 600000);
  }
  async lockBusiness(
    tx: Prisma.TransactionClient,
    type: PaymentBusinessType,
    id: string,
    req?: HttpRequest,
  ) {
    const actor = req
      ? { type: 'USER' as const, id: req.principal!.id, sessionId: req.principal!.sessionId }
      : { type: 'SYSTEM' as const, id: null };
    if (type === 'ORDER') {
      const row = await this.orders.locked(tx, id, actor);
      return {
        type,
        row,
        amount: row.displayTotal,
        currency: row.displayCurrency,
        amountBase: row.totalBase,
      } as const;
    }
    const row = await this.registrationTransitions.locked(tx, id, actor),
      q = row.quote as unknown as RegistrationQuoteDto;
    return {
      type,
      row,
      amount: q.display.amount,
      currency: q.display.currency,
      amountBase: q.finalBase,
    } as const;
  }
  private async resolve(type: PaymentBusinessType, no: string, userId?: string, byId = false) {
    const row =
      type === 'ORDER'
        ? await this.db.client.order.findFirst({
            where: { ...(byId ? { id: no } : { orderNo: no }), userId },
          })
        : await this.db.client.registration.findFirst({
            where: { ...(byId ? { id: no } : { no }), userId, targetType: 'EVENT' },
          });
    if (!row) throw new BizException('NOT_FOUND');
    return row.id;
  }
  view(row: Payment) {
    return {
      id: row.id,
      businessType: row.businessType,
      businessId: row.businessId,
      provider: row.provider,
      method: row.method,
      status: row.status,
      amount: row.amount,
      amountBase: row.amountBase,
      currency: row.currency,
      expiresAt: row.expiresAt,
      paidAt: row.paidAt,
      refundAmount: row.refundAmount,
      mockUrl: this.mock.url(row),
    };
  }
  async pay(type: PaymentBusinessType, no: string, input: PayDto, req: HttpRequest) {
    this.mock.enabled();
    if (!(await this.settings.get<{ onlinePayment: boolean }>('features')).onlinePayment)
      throw new BizException('FEATURE_DISABLED');
    await this.rate.check('payment:create:' + req.principal!.id, 30, 60000);
    const id = await this.resolve(type, no, req.principal!.id),
      returnUrl = this.oauth.safeUrl(input.returnUrl).href,
      lang = await this.settings.language(req),
      provider = ['JSAPI', 'H5', 'NATIVE'].includes(input.method)
        ? 'WECHAT_PAY'
        : input.method === 'PAYPAL'
          ? 'PAYPAL'
          : 'ALIPAY';
    const row = await this.db.client.$transaction(
      async (tx) => {
        const b = await this.lockBusiness(tx, type, id, req);
        if ((await this.consents.pending(req.principal!.id, lang, tx)).length)
          throw new BizException('CONSENT_REQUIRED');
        if (
          b.row.status !== 'AWAITING_PAYMENT' ||
          !b.row.paymentDeadlineAt ||
          b.row.paymentDeadlineAt <= new Date()
        )
          throw new BizException('INVALID_STATE_TRANSITION');
        const activeKey = type + ':' + id,
          existing = await tx.payment.findUnique({ where: { activeKey } });
        if (existing && existing.expiresAt > new Date()) {
          if (existing.method !== input.method) throw new BizException('INVALID_STATE_TRANSITION');
          return existing;
        }
        if (existing)
          await tx.payment.update({
            where: { id: existing.id },
            data: { status: 'CLOSED', activeKey: null },
          });
        return tx.payment.create({
          data: {
            id: ulid(),
            businessType: type,
            businessId: id,
            userId: b.row.userId,
            provider,
            method: input.method,
            amount: b.amount,
            amountBase: b.amountBase,
            currency: b.currency,
            status: 'CREATED',
            activeKey,
            returnUrl,
            expiresAt: new Date(Math.min(+b.row.paymentDeadlineAt, Date.now() + 1800000)),
          },
        });
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return this.view(row);
  }
  async status(type: PaymentBusinessType, no: string, userId?: string, byId = false) {
    const id = await this.resolve(type, no, userId, byId),
      row = await this.db.client.payment.findFirst({
        where: { businessType: type, businessId: id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
    return row ? this.view(row) : null;
  }
  private async changed(b: Business) {
    if (b.type === 'ORDER') await this.orders.changed(b.row.id);
    else await this.registrations.changed(b.row.targetId);
  }
  async callback(provider: string, input: PaymentCallbackDto, raw: string, signature: string) {
    this.mock.verifyCallback(input, raw, signature);
    const initial = await this.db.client.payment.findUnique({ where: { id: input.paymentId } });
    if (!initial || initial.provider !== provider) throw new BizException('NOT_FOUND');
    const result = await this.db.client.$transaction(
      async (tx) => {
        const b = await this.lockBusiness(tx, initial.businessType, initial.businessId);
        await tx.$queryRaw`SELECT id FROM payments WHERE id=${initial.id} FOR UPDATE`;
        const p = await tx.payment.findUniqueOrThrow({ where: { id: initial.id } }),
          refund = input.status === 'REFUNDED';
        if (input.currency !== p.currency || input.amount !== (refund ? p.refundAmount : p.amount))
          throw new BizException('VALIDATION_FAILED', 400, [
            { field: 'amount', message: 'Callback amount or currency does not match payment' },
          ]);
        const previousId = refund ? p.refundTransactionId : p.transactionId;
        if (previousId) {
          if (
            previousId !== input.transactionId ||
            (refund
              ? p.status !== 'REFUNDED'
              : !(
                  [
                    input.status,
                    ...(input.status === 'PAID' ? ['REFUNDING', 'REFUNDED'] : []),
                  ] as string[]
                ).includes(p.status))
          )
            throw new BizException('INVALID_STATE_TRANSITION');
          return { b, changed: false };
        }
        const duplicate = await tx.payment.findFirst({
          where: {
            provider,
            OR: [
              { transactionId: input.transactionId },
              { refundTransactionId: input.transactionId },
            ],
          },
        });
        if (duplicate) throw new BizException('INVALID_STATE_TRANSITION');
        const actor = { type: 'SYSTEM' as const, id: null };
        if (input.status === 'PAID') {
          if (
            p.status !== 'CREATED' ||
            b.row.status !== 'AWAITING_PAYMENT' ||
            p.expiresAt <= new Date() ||
            !b.row.paymentDeadlineAt ||
            b.row.paymentDeadlineAt <= new Date()
          )
            throw new BizException('INVALID_STATE_TRANSITION');
          const payment = {
            amount: p.amount,
            currency: p.currency,
            amountBase: p.amountBase,
            method: p.provider as RegistrationPaymentMethod,
            paidAt: new Date().toISOString(),
            remark: 'MOCK ' + input.transactionId,
          };
          if (b.type === 'ORDER')
            await this.orderTransitions.apply(
              tx,
              b.row,
              { action: 'MARK_PAID', payment },
              actor,
              true,
            );
          else
            await this.registrationTransitions.apply(
              tx,
              b.row,
              { action: 'CONFIRM_PAYMENT', payment },
              actor,
              true,
            );
        } else if (refund) {
          if (p.status !== 'REFUNDING') throw new BizException('INVALID_STATE_TRANSITION');
          const value = { amount: p.refundAmount!, remark: p.refundRemark!, restock: p.restock };
          if (b.type === 'ORDER')
            await this.orderTransitions.apply(
              tx,
              b.row,
              { action: 'REFUND', refund: value },
              actor,
              true,
            );
          else
            await this.registrationTransitions.apply(
              tx,
              b.row,
              { action: 'REFUND', refund: value },
              actor,
              true,
            );
        } else if (p.status !== 'CREATED' && p.status !== 'CLOSED')
          throw new BizException('INVALID_STATE_TRANSITION');
        await tx.payment.update({
          where: { id: p.id },
          data: {
            status: input.status,
            activeKey: null,
            callback: JSON.parse(raw) as Prisma.InputJsonValue,
            ...(refund
              ? { refundTransactionId: input.transactionId }
              : { transactionId: input.transactionId }),
            ...(input.status === 'PAID' ? { paidAt: new Date() } : {}),
          },
        });
        await this.audit.write(
          {
            adminId: null,
            ip: '',
            ua: 'MOCK payment callback',
            action: 'payment.' + input.status.toLowerCase(),
            resourceType: 'payments',
            resourceId: p.id,
            after: input,
          },
          tx,
        );
        return { b, changed: true };
      },
      { isolationLevel: 'ReadCommitted', timeout: 20000 },
    );
    if (result.changed) await this.changed(result.b);
    return { ok: true };
  }
  async refund(type: PaymentBusinessType, id: string, input: OnlineRefundDto, actor: AuditActor) {
    this.mock.enabled();
    const row = await this.db.client.$transaction(
      async (tx) => {
        const b = await this.lockBusiness(tx, type, id),
          p = await tx.payment.findFirst({
            where: { businessType: type, businessId: id, status: { in: ['PAID', 'REFUNDING'] } },
            orderBy: { createdAt: 'desc' },
          });
        if (
          !p ||
          !(type === 'ORDER' ? ['PAID', 'SHIPPED', 'COMPLETED'] : ['CONFIRMED']).includes(
            b.row.status,
          )
        )
          throw new BizException('INVALID_STATE_TRANSITION');
        if (input.amount > p.amount || (type === 'REGISTRATION' && input.restock))
          throw new BizException('VALIDATION_FAILED');
        if (p.status === 'REFUNDING') {
          if (
            p.refundAmount !== input.amount ||
            p.restock !== (input.restock ?? false) ||
            p.refundRemark !== input.remark
          )
            throw new BizException('INVALID_STATE_TRANSITION');
          return p;
        }
        const saved = await tx.payment.update({
          where: { id: p.id },
          data: {
            status: 'REFUNDING',
            refundAmount: input.amount,
            refundRemark: input.remark,
            restock: input.restock ?? false,
          },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'payment.refund_request',
            resourceType: 'payments',
            resourceId: p.id,
            after: input,
          },
          tx,
        );
        return saved;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return this.view(row);
  }
  async complete(id: string, ticket: string, decision: string) {
    const action = this.mock.checkout(id, ticket),
      row = await this.db.client.payment.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    if (
      !['PAID', 'FAILED', 'REFUNDED'].includes(decision) ||
      (action === 'REFUND') !== (decision === 'REFUNDED')
    )
      throw new BizException('VALIDATION_FAILED');
    const input = await this.mock.settle(row, decision as 'PAID' | 'FAILED' | 'REFUNDED'),
      raw = JSON.stringify(input);
    await this.callback(row.provider, input, raw, this.mock.signature(raw));
    return this.oauth.safeUrl(row.returnUrl).href;
  }
  async expire() {
    const expired = await this.db.client.payment.findMany({
      where: { status: 'CREATED', expiresAt: { lte: new Date() } },
      take: 500,
    });
    let count = 0;
    for (const row of expired)
      count += await this.db.client.$transaction(
        async (tx) => {
          await this.lockBusiness(tx, row.businessType, row.businessId);
          return (
            await tx.payment.updateMany({
              where: { id: row.id, status: 'CREATED', expiresAt: { lte: new Date() } },
              data: { status: 'CLOSED', activeKey: null },
            })
          ).count;
        },
        { isolationLevel: 'ReadCommitted' },
      );
    return { closed: count };
  }
  async reconcile(date = businessDate(new Date(Date.now() - 86400000)), alert = false) {
    this.mock.enabled();
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      throw new BizException('VALIDATION_FAILED');
    const range = businessRange({ from: date, to: date }),
      [payments, ledger] = await Promise.all([
        this.db.client.payment.findMany({
          where: { OR: [{ createdAt: range }, { updatedAt: range }] },
        }),
        this.db.client.mockPaymentLedger.findMany({ where: { updatedAt: range } }),
      ]);
    const ids = [...new Set([...payments.map((p) => p.id), ...ledger.map((p) => p.paymentId)])],
      differences: { paymentId: string; reason: string }[] = [];
    for (const id of ids) {
      const p =
          payments.find((x) => x.id === id) ??
          (await this.db.client.payment.findUnique({ where: { id } })),
        l =
          ledger.find((x) => x.paymentId === id) ??
          (await this.db.client.mockPaymentLedger.findUnique({ where: { paymentId: id } }));
      let reason: string | undefined;
      if (!p) reason = 'MISSING_LOCAL_PAYMENT';
      else if (!l && ['PAID', 'REFUNDING', 'REFUNDED'].includes(p.status))
        reason = 'MISSING_PLATFORM_RECEIPT';
      else if (
        l &&
        (l.amount !== p.amount || l.currency !== p.currency || l.provider !== p.provider)
      )
        reason = 'AMOUNT_OR_CURRENCY_MISMATCH';
      else if (
        l &&
        (l.status !== (p.status === 'REFUNDING' ? 'PAID' : p.status) ||
          l.transactionId !== p.transactionId ||
          (l.status === 'REFUNDED' &&
            (l.refundAmount !== p.refundAmount || l.refundTransactionId !== p.refundTransactionId)))
      )
        reason = 'STATUS_OR_TRANSACTION_MISMATCH';
      if (reason) differences.push({ paymentId: id, reason });
    }
    if (alert && differences.length) {
      logger.error({ date, differences }, 'Payment reconciliation mismatch');
      await this.audit.write({
        adminId: null,
        ip: '',
        ua: 'payments.reconcile',
        action: 'payment.reconciliation_mismatch',
        resourceType: 'payments',
        after: { date, differences },
      });
    }
    return { date, checked: ids.length, differences };
  }
}
