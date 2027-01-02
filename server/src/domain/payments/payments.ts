import { requireStudentName } from '../auth/account-state';
import { PlatformFinance } from '../../infra/platform-finance';
import { funding } from '../../infra/platform-finance-types';
import { MarketOrders } from '../ecosystem/market-orders';
import { Settlements } from '../ecosystem/settlements';
import { DriveOrders } from '../drive/orders';
import { LearningOrders } from '../courses/learning-orders';
import { OrgBilling } from '../ecosystem/org-billing';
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
import type { IncomingHttpHeaders } from 'node:http';
import { RedisStore } from '../../infra/redis';
import { PaymentChannels } from './channels';
import type { Checkout, Movement, PaymentGateway } from './gateway-types';
import { blocksOffline } from './online-boundary';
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
    private readonly drive: DriveOrders,
    private readonly learning: LearningOrders,
    private readonly orgBilling: OrgBilling,
    private readonly settlements: Settlements,
    private readonly market: MarketOrders,
    private readonly platformFinance: PlatformFinance,
    private readonly orderTransitions: OrderTransitions,
    private readonly registrations: Registrations,
    private readonly registrationTransitions: RegistrationTransitions,
    private readonly mock: MockPayments,
    readonly channels: PaymentChannels,
    private readonly redis: RedisStore,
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
    await this.jobs.schedule('payments.reconcile', '15 11 * * *');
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
    if (type === 'MARKET_ORDER') {
      const row = await this.market.locked(tx, id, actor);
      return {
        type,
        row,
        amount: row.amount,
        currency: row.currency,
        amountBase: row.amount,
      } as const;
    }
    if (type === 'MATCHING_DEAL') {
      const row = await this.settlements.locked(tx, id, actor);
      return {
        type,
        row,
        amount: row.amount,
        currency: row.currency,
        amountBase: row.amount,
      } as const;
    }
    if (type === 'ORG_SUBSCRIPTION') {
      const row = await this.orgBilling.locked(tx, id, actor);
      return {
        type,
        row,
        amount: row.payAmount,
        currency: row.currency,
        amountBase: row.amountBase,
      } as const;
    }
    if (type === 'DRIVE_ORDER') {
      const row = await this.drive.locked(
        tx,
        id,
        actor,
        req?.get('user-agent') ?? (req ? '' : undefined),
      );
      return { type, row, amount: row.amount, currency: 'CNY', amountBase: row.amount } as const;
    }
    if (type === 'LEARN_ORDER') {
      const row = await this.learning.locked(
        tx,
        id,
        actor,
        req?.get('user-agent') ?? (req ? '' : undefined),
      );
      return {
        type,
        row,
        amount: row.amount,
        currency: row.currency,
        amountBase: row.amountBase,
      } as const;
    }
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
    if (type === 'MARKET_ORDER')
      return this.db.client.$transaction((tx) => this.market.resolve(tx, no, userId));
    if (type === 'MATCHING_DEAL')
      return this.db.client.$transaction((tx) => this.settlements.resolve(tx, no, userId));
    const row =
      type === 'ORG_SUBSCRIPTION'
        ? await this.db.client.orgSubscription.findFirst({ where: { id: no, userId } })
        : type === 'DRIVE_ORDER'
          ? await this.db.client.driveOrder.findFirst({ where: { id: no, userId } })
          : type === 'LEARN_ORDER'
            ? await this.db.client.learnOrder.findFirst({ where: { id: no, userId } })
            : type === 'ORDER'
              ? await this.db.client.order.findFirst({
                  where: { ...(byId ? { id: no } : { orderNo: no }), userId },
                })
              : await this.db.client.registration.findFirst({
                  where: { ...(byId ? { id: no } : { no }), userId, targetType: 'EVENT' },
                });
    if (!row) throw new BizException('NOT_FOUND');
    return row.id;
  }
  view(row: Payment, checkout: Checkout | null = null) {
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
      checkout,
      channelMode: row.channelMode,
      transactionId: row.transactionId,
      exception: row.exception,
    };
  }
  async pay(type: PaymentBusinessType, no: string, input: PayDto, req: HttpRequest) {
    const options = await this.channels.options(type);
    if (!options.methods.includes(input.method)) throw new BizException('FEATURE_DISABLED');
    const gateway = options.mode === 'MOCK' ? null : this.channels.forMethod(input.method);
    const session =
      gateway && input.method === 'JSAPI'
        ? await this.db.client.userSession.findFirst({
            where: { id: req.principal!.sessionId, userId: req.principal!.id, revokedAt: null },
            select: { wxIdentityId: true },
          })
        : null;
    const openId = session?.wxIdentityId
      ? (
          await this.db.client.userIdentity.findFirst({
            where: {
              id: session.wxIdentityId,
              userId: req.principal!.id,
              provider: 'WECHAT_MP',
              verifiedAppId: gateway!.merchantKey.split(':')[0],
            },
          })
        )?.openId
      : undefined;
    if (gateway && input.method === 'JSAPI' && !openId)
      throw new BizException('INVALID_STATE_TRANSITION', 422, {
        reason: 'WECHAT_IDENTITY_REQUIRED',
      });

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
        if (b.type === 'ORDER' && b.row.paymentRoute && b.row.paymentRoute !== 'ONLINE_PAYMENT')
          throw new BizException('INVALID_STATE_TRANSITION', 422, {
            reason: 'ORDER_PAYMENT_ROUTE_UNAVAILABLE',
          });
        requireStudentName(
          await tx.user.findUniqueOrThrow({
            where: { id: req.principal!.id },
            select: { username: true, realName: true },
          }),
        );
        if ((await this.consents.pending(req.principal!.id, lang, tx)).length)
          throw new BizException('CONSENT_REQUIRED');
        if (
          b.row.status !== 'AWAITING_PAYMENT' ||
          !b.row.paymentDeadlineAt ||
          b.row.paymentDeadlineAt <= new Date()
        )
          throw new BizException('INVALID_STATE_TRANSITION');
        if (
          gateway &&
          (b.amountBase < 1 ||
            (b.currency !== 'CNY' && input.expectedAmountBase === undefined) ||
            (input.expectedAmountBase !== undefined && input.expectedAmountBase !== b.amountBase))
        )
          throw new BizException('VALIDATION_FAILED', 400, {
            reason: 'CONFIRM_CNY_AMOUNT',
            amountBase: b.amountBase,
          });
        const activeKey = type + ':' + id,
          existing = await tx.payment.findUnique({ where: { activeKey } });
        if (existing && existing.expiresAt > new Date()) {
          if (
            existing.method !== input.method ||
            existing.payerIdentityId !== (session?.wxIdentityId ?? null) ||
            existing.channelMode !== (gateway?.mode ?? 'MOCK') ||
            existing.merchantKey !== (gateway?.merchantKey ?? null)
          )
            throw new BizException('INVALID_STATE_TRANSITION');
          if (
            gateway &&
            ['MATCHING_DEAL', 'MARKET_ORDER'].includes(existing.businessType) &&
            !funding(existing)
          )
            throw new BizException('INVALID_STATE_TRANSITION', 409, {
              reason: 'PLATFORM_PAYMENT_SNAPSHOT_REQUIRED',
            });
          return existing;
        }
        if (existing && existing.channelMode !== 'MOCK')
          throw new BizException('INVALID_STATE_TRANSITION', 422, {
            reason: 'CLOSE_PREVIOUS_PAYMENT',
          });
        if (existing)
          await tx.payment.update({
            where: { id: existing.id },
            data: { status: 'CLOSED', activeKey: null },
          });
        const platformFunding =
          gateway && (b.type === 'MATCHING_DEAL' || b.type === 'MARKET_ORDER')
            ? await this.platformFinance.snapshot(
                tx,
                b.type === 'MATCHING_DEAL' ? 'ORG' : 'CREATOR',
                b.type === 'MATCHING_DEAL' ? b.row.providerId : b.row.creatorId,
                provider,
              )
            : undefined;
        if (platformFunding) {
          const commission =
            b.type === 'MATCHING_DEAL'
              ? b.row.commissionAmount
              : b.type === 'MARKET_ORDER'
                ? b.amount - Math.floor((b.amount * b.row.creatorRateBps + 5000) / 10000)
                : 0;
          if (commission * 10000 > b.amount * platformFunding.maxCommissionBps)
            throw new BizException('INVALID_STATE_TRANSITION', 409, {
              reason: 'COMMISSION_EXCEEDS_APPROVED_LIMIT',
            });
        }
        return tx.payment.create({
          data: {
            id: ulid(),
            businessType: type,
            businessId: id,
            userId: b.row.userId,
            provider,
            method: input.method,
            channelMode: gateway?.mode ?? 'MOCK',
            merchantKey: gateway?.merchantKey ?? null,
            payerIdentityId: session?.wxIdentityId ?? null,
            ...(platformFunding ? { funding: platformFunding } : {}),
            amount: gateway ? b.amountBase : b.amount,
            amountBase: b.amountBase,
            currency: gateway ? 'CNY' : b.currency,
            status: 'CREATED',
            activeKey,
            returnUrl,
            expiresAt: new Date(Math.min(+b.row.paymentDeadlineAt, Date.now() + 1800000)),
          },
        });
      },
      { isolationLevel: 'ReadCommitted' },
    );
    if (!gateway) return this.view(row);
    const cached = row.checkout as { until: number; action: Checkout; payer?: string } | null;
    if ((row.payerIdentityId ?? null) !== (session?.wxIdentityId ?? null))
      throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'CLOSE_PREVIOUS_PAYMENT' });
    if (cached && cached.until > Date.now()) return this.view(row, cached.action);
    const operation = await this.lockGateway(row.id, ['CREATED']);
    try {
      if (row.expiresAt <= new Date()) throw new BizException('INVALID_STATE_TRANSITION');
      const action = await gateway.start(row, req.ip || '', openId);
      const saved = await this.db.client.payment.updateMany({
        where: { id: row.id, status: 'CREATED' },
        data: {
          checkout: {
            until: Math.min(+row.expiresAt, Date.now() + 240000),
            action,
            payer: session?.wxIdentityId ?? null,
          } as unknown as Prisma.InputJsonValue,
        },
      });
      if (!saved.count)
        return this.view(await this.db.client.payment.findUniqueOrThrow({ where: { id: row.id } }));
      return this.view(row, action);
    } finally {
      await this.unlockGateway(row.id, operation);
    }
  }
  async status(type: PaymentBusinessType, no: string, userId?: string, byId = false) {
    const id = await this.resolve(type, no, userId, byId),
      row = await this.db.client.payment.findFirst({
        where: { businessType: type, businessId: id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
    if (!row) return null;
    if (
      row.channelMode !== 'MOCK' &&
      ['CREATED', 'REFUNDING'].includes(row.status) &&
      (await this.redis.client.set('payment:query:' + row.id, '1', 'EX', 4, 'NX'))
    ) {
      await this.synchronize(row);
      return this.view(await this.db.client.payment.findUniqueOrThrow({ where: { id: row.id } }));
    }
    return this.view(row);
  }
  private async changed(b: Business) {
    if (b.type === 'ORG_SUBSCRIPTION') await this.jobs.revalidate(['orgs', 'org:' + b.row.orgId]);
    if (b.type === 'ORDER') await this.orders.changed(b.row.id);
    else if (b.type === 'REGISTRATION') await this.registrations.changed(b.row.targetId);
  }
  async callback(provider: string, input: PaymentCallbackDto, raw: string, signature: string) {
    this.mock.verifyCallback(input, raw, signature);
    return this.applyMovement(provider, input, null);
  }
  async notifyAli(form: Record<string, string>) {
    const g = this.channels.ali;
    if (!g.ready()) throw new BizException('FEATURE_DISABLED');
    const event = g.notification(form);
    if (event) {
      const row = await this.db.client.payment.findUnique({ where: { id: event.paymentId } });
      const verified = row?.funding ? await g.query(row) : event;
      if (verified) await this.applyMovement(g.provider, verified, g);
    }
  }
  async notifyWx(headers: IncomingHttpHeaders, raw: string) {
    const g = this.channels.wx;
    if (!g.ready()) throw new BizException('FEATURE_DISABLED');
    try {
      const event = g.notification(headers, raw);
      if (event) await this.applyMovement(g.provider, event, g);
    } catch (error) {
      if (error instanceof BizException) {
        const d = error.details as
          { reason?: string; paymentId?: string; requestNo?: string } | undefined;
        if (
          d?.paymentId &&
          d.requestNo &&
          ['WECHAT_REFUND_ABNORMAL', 'WECHAT_REFUND_CLOSED'].includes(d.reason ?? '')
        ) {
          const row = await this.db.client.payment.findUnique({ where: { id: d.paymentId } });
          if (
            !row ||
            row.provider !== g.provider ||
            row.merchantKey !== g.merchantKey ||
            row.channelMode !== g.mode
          )
            throw new BizException('NOT_FOUND');
          if (d.requestNo === (row.refundRequestNo ?? row.id))
            await this.refundProblem(row, d.reason!);
          return;
        }
      }
      throw error;
    }
  }
  private async synchronize(row: Payment) {
    const g = this.channels.stored(row);
    let event: Movement | null;
    if (row.status === 'REFUNDING') event = await this.refundResult(row, g, false);
    else event = await g.query(row);
    if (event) await this.applyMovement(g.provider, event, g);
    return event;
  }
  private async refundResult(row: Payment, g: PaymentGateway, submit: boolean) {
    if (submit && row.exception?.startsWith('REFUND_')) return null;
    try {
      return (await g.queryRefund(row)) ?? (submit ? await g.refund(row) : null);
    } catch (error) {
      if (error instanceof BizException) {
        const reason = (error.details as { reason?: string } | undefined)?.reason;
        if (reason === 'WECHAT_REFUND_ABNORMAL' || reason === 'WECHAT_REFUND_CLOSED') {
          await this.refundProblem(row, reason);
          return null;
        }
      }
      throw error;
    }
  }
  private async refundProblem(row: Payment, reason: string) {
    const exception =
      (row.exception === 'LATE_RECEIPT' || row.exception?.startsWith('REFUND_LATE_')
        ? 'REFUND_LATE_'
        : 'REFUND_') + reason.replace('WECHAT_REFUND_', '');
    await this.db.client.payment.updateMany({
      where: { id: row.id, status: 'REFUNDING', refundRequestNo: row.refundRequestNo },
      data: { exception },
    });
  }
  async close(type: PaymentBusinessType, no: string, userId: string) {
    const id = await this.resolve(type, no, userId);
    const row = await this.db.client.payment.findFirst({
      where: { businessType: type, businessId: id, status: 'CREATED' },
      orderBy: { createdAt: 'desc' },
    });
    if (row) await this.closeAttempt(row);
    return this.status(type, no, userId);
  }
  private async lockGateway(id: string, statuses: ('CREATED' | 'CLOSED')[]) {
    const key = ulid();
    const r = await this.db.client.payment.updateMany({
      where: {
        id,
        status: { in: statuses },
        OR: [{ operationUntil: null }, { operationUntil: { lte: new Date() } }],
      },
      data: { operationKey: key, operationUntil: new Date(Date.now() + 45000) },
    });
    if (!r.count)
      throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'PAYMENT_IN_PROGRESS' });
    return key;
  }
  private unlockGateway(id: string, key: string) {
    return this.db.client.payment.updateMany({
      where: { id, operationKey: key },
      data: { operationKey: null, operationUntil: null },
    });
  }
  async refresh(type: PaymentBusinessType, id: string, paymentId: string) {
    const row = await this.db.client.payment.findFirst({
      where: { id: paymentId, businessId: id, businessType: type },
    });
    if (!row) throw new BizException('NOT_FOUND');
    if (row.channelMode !== 'MOCK' && ['CREATED', 'REFUNDING', 'CLOSED'].includes(row.status))
      await this.synchronize(row);
    return this.view(await this.db.client.payment.findUniqueOrThrow({ where: { id: row.id } }));
  }
  async history(type: PaymentBusinessType, id: string) {
    const rows = await this.db.client.payment.findMany({
      where: { businessType: type, businessId: id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map((r) => ({
      ...this.view(r),
      blocksOffline: blocksOffline(r),
      refundRemark: r.refundRemark,
      refundRequestNo: r.refundRequestNo,
      restock: r.restock,
    }));
  }
  private async closeAttempt(row: Payment) {
    const key = await this.lockGateway(row.id, ['CREATED', 'CLOSED']);
    try {
      if (row.channelMode !== 'MOCK') {
        if (await this.synchronize(row)) return;
        const confirmed = await this.channels.stored(row).close(row);
        if (!confirmed && Date.now() < +row.expiresAt + 60000)
          throw new BizException('INVALID_STATE_TRANSITION', 409, {
            reason: 'CASHIER_NOT_YET_CLOSED',
            until: row.expiresAt,
          });
      }
      await this.db.client.payment.updateMany({
        where: { id: row.id, status: { in: ['CLOSED', 'CREATED'] }, transactionId: null },
        data: { status: 'CLOSED', gatewayClosedAt: new Date(), activeKey: null },
      });
    } finally {
      await this.unlockGateway(row.id, key);
    }
  }
  private async applyMovement(provider: string, input: Movement, gateway: PaymentGateway | null) {
    const initial = await this.db.client.payment.findUnique({ where: { id: input.paymentId } });
    if (
      !initial ||
      initial.provider !== provider ||
      initial.channelMode !== (gateway?.mode ?? 'MOCK') ||
      initial.merchantKey !== (gateway?.merchantKey ?? null)
    )
      throw new BizException('NOT_FOUND');
    const f = funding(initial);
    if (
      (f?.merchantId ?? undefined) !== input.fundingMerchantId ||
      (gateway && ['MARKET_ORDER', 'MATCHING_DEAL'].includes(initial.businessType) && !f)
    )
      throw new BizException('UNAUTHENTICATED');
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
        if (
          refund &&
          input.refundRequestNo &&
          input.refundRequestNo !== (p.refundRequestNo ?? p.id)
        )
          throw new BizException('INVALID_STATE_TRANSITION');
        if (
          refund &&
          input.originalTransactionId &&
          p.transactionId !== input.originalTransactionId
        )
          throw new BizException('INVALID_STATE_TRANSITION');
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
        let exception = p.exception;
        const paidAt = input.occurredAt ?? new Date();
        if (input.status === 'PAID') {
          const authorized =
            b.row.status !== 'AWAITING_PAYMENT' ||
            (b.type === 'MARKET_ORDER'
              ? await this.market.authorizeReceipt(tx, b.row, p)
              : b.type === 'MATCHING_DEAL'
                ? await this.settlements.authorizeReceipt(tx, b.row, p)
                : b.type === 'ORG_SUBSCRIPTION'
                  ? await this.orgBilling.authorizeReceipt(tx, b.row)
                  : b.type === 'DRIVE_ORDER'
                    ? await this.drive.authorizeReceipt(tx, b.row)
                    : b.type === 'LEARN_ORDER'
                      ? await this.learning.authorizeReceipt(tx, b.row)
                      : true);
          const late =
            !authorized ||
            p.status !== 'CREATED' ||
            b.row.status !== 'AWAITING_PAYMENT' ||
            p.expiresAt < paidAt ||
            !b.row.paymentDeadlineAt ||
            b.row.paymentDeadlineAt < paidAt;
          if (late && !gateway && authorized) throw new BizException('INVALID_STATE_TRANSITION');
          if (late) exception = 'LATE_RECEIPT';
          else {
            const payment = {
              amount: p.amount,
              currency: p.currency,
              amountBase: p.amountBase,
              method: p.provider as RegistrationPaymentMethod,
              paidAt: paidAt.toISOString(),
              remark: (gateway?.provider ?? 'MOCK') + ' ' + input.transactionId,
            };
            if (b.type === 'MARKET_ORDER') {
              await this.market.paid(tx, b.row.id, p.id, p.amount, p.currency);
            } else if (b.type === 'MATCHING_DEAL') {
              await this.settlements.paid(tx, b.row.id, p.id, p.amount, p.currency, paidAt);
            } else if (b.type === 'ORG_SUBSCRIPTION') {
              if (
                p.amount !== (gateway ? b.row.amountBase : b.row.payAmount) ||
                p.currency !== (gateway ? 'CNY' : b.row.currency)
              )
                throw new BizException('VALIDATION_FAILED');
              await this.orgBilling.paid(tx, b.row.id, p.id, {
                ...payment,
                amount: b.row.payAmount,
                currency: b.row.currency,
                reference: payment.remark,
                settlement: { amount: p.amount, currency: p.currency },
              });
            } else if (b.type === 'DRIVE_ORDER') {
              await this.drive.paid(tx, b.row, p, paidAt);
            } else if (b.type === 'LEARN_ORDER') {
              // Gateways settle in CNY; preserve both the purchase quote and verified receipt.
              if (
                p.amount !== (gateway ? b.row.amountBase : b.row.amount) ||
                p.currency !== (gateway ? 'CNY' : b.row.currency)
              )
                throw new BizException('VALIDATION_FAILED');
              await this.learning.paid(
                tx,
                b.row,
                {
                  ...payment,
                  amount: b.row.amount,
                  currency: b.row.currency,
                  reference: payment.remark,
                  settlement: { amount: p.amount, currency: p.currency },
                },
                p.id,
              );
            } else if (b.type === 'ORDER') await this.orderTransitions.received(tx, b.row, payment);
            else
              await this.registrationTransitions.apply(
                tx,
                b.row,
                { action: 'CONFIRM_PAYMENT', payment },
                actor,
                true,
              );
          }
        } else if (refund) {
          if (p.status !== 'REFUNDING') throw new BizException('INVALID_STATE_TRANSITION');
          if (exception === 'LATE_RECEIPT' || exception?.startsWith('REFUND_LATE_'))
            exception = 'LATE_RECEIPT_REFUNDED';
          else {
            exception = null;
            const value = { amount: p.refundAmount!, remark: p.refundRemark!, restock: p.restock };
            if (b.type === 'MARKET_ORDER') {
              if (p.refundAmount !== p.amount) throw new BizException('VALIDATION_FAILED');
              await this.market.refunded(tx, b.row.id, p.refundAmount);
            } else if (b.type === 'MATCHING_DEAL') {
              if (p.refundAmount !== p.amount) throw new BizException('VALIDATION_FAILED');
              await this.settlements.refunded(tx, b.row.id, p.refundAmount);
            } else if (b.type === 'ORG_SUBSCRIPTION') {
              if (p.refundAmount !== p.amount) throw new BizException('VALIDATION_FAILED');
              await this.orgBilling.refunded(tx, b.row.id, b.row.payAmount, input.occurredAt);
            } else if (b.type === 'DRIVE_ORDER') {
              await this.drive.refunded(tx, b.row, p, input.occurredAt);
            } else if (b.type === 'LEARN_ORDER') {
              if (p.refundAmount !== p.amount) throw new BizException('VALIDATION_FAILED');
              await this.learning.refunded(
                tx,
                b.row,
                { ...value, amount: b.row.amount },
                input.occurredAt,
              );
            } else if (b.type === 'ORDER')
              await this.orderTransitions.refunded(tx, b.row, value, input.occurredAt);
            else
              await this.registrationTransitions.apply(
                tx,
                b.row,
                { action: 'REFUND', refund: value },
                actor,
                true,
                input.occurredAt,
              );
          }
        } else if (p.status !== 'CREATED' && p.status !== 'CLOSED')
          throw new BizException('INVALID_STATE_TRANSITION');
        await tx.payment.update({
          where: { id: p.id },
          data: {
            status: input.status,
            activeKey: null,
            exception,
            checkout: Prisma.DbNull,
            callback: {
              status: input.status,
              amount: input.amount,
              currency: input.currency,
              transactionId: input.transactionId,
            },
            ...(refund
              ? {
                  refundTransactionId: input.transactionId,
                  refundedAt: input.occurredAt ?? new Date(),
                }
              : { transactionId: input.transactionId }),
            ...(input.status === 'PAID' ? { paidAt } : {}),
          },
        });
        await this.audit.write(
          {
            adminId: null,
            ip: '',
            ua: (gateway?.provider ?? 'MOCK') + ' payment',
            action: 'payment.' + input.status.toLowerCase(),
            resourceType: 'payments',
            resourceId: p.id,
            after: { ...input, occurredAt: input.occurredAt?.toISOString(), exception },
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
    const row = await this.db.client.$transaction(
      async (tx) => {
        const b = await this.lockBusiness(tx, type, id),
          candidates = await tx.payment.findMany({
            where: {
              businessType: type,
              businessId: id,
              ...(input.paymentId
                ? { id: input.paymentId }
                : { status: { in: ['PAID', 'REFUNDING'] } }),
            },
            take: 2,
          });
        if (candidates.length > 1)
          throw new BizException('INVALID_STATE_TRANSITION', 409, {
            reason: 'SELECT_PAYMENT_RECEIPT',
          });
        const p = candidates[0];
        if (
          p?.status === 'REFUNDED' &&
          p.channelMode !== 'MOCK' &&
          p.refundAmount === input.amount &&
          p.refundRemark === input.remark &&
          p.restock === (input.restock ?? false)
        )
          return p;
        if (p && !['PAID', 'REFUNDING'].includes(p.status))
          throw new BizException('INVALID_STATE_TRANSITION');
        if (
          !p ||
          (!p.exception?.includes('LATE') &&
            !(
              type === 'MARKET_ORDER'
                ? ['PAID']
                : type === 'MATCHING_DEAL'
                  ? ['REFUNDING']
                  : type === 'ORG_SUBSCRIPTION'
                    ? ['ACTIVE', 'GRACE', 'EXPIRED']
                    : type === 'ORDER'
                      ? ['PAID', 'SHIPPED', 'COMPLETED']
                      : type === 'LEARN_ORDER' || type === 'DRIVE_ORDER'
                        ? ['PAID']
                        : ['CONFIRMED']
            ).includes(b.row.status))
        )
          throw new BizException('INVALID_STATE_TRANSITION');
        if (p.channelMode === 'MOCK') this.mock.enabled();
        else this.channels.stored(p);
        if (
          (p.exception === 'LATE_RECEIPT' || p.exception?.startsWith('REFUND_LATE_')) &&
          (input.amount !== p.amount || input.restock)
        )
          throw new BizException('VALIDATION_FAILED');
        if (
          ([
            'MARKET_ORDER',
            'LEARN_ORDER',
            'DRIVE_ORDER',
            'ORG_SUBSCRIPTION',
            'MATCHING_DEAL',
          ].includes(type) &&
            (input.amount !== p.amount || input.restock)) ||
          input.amount > p.amount ||
          (type === 'REGISTRATION' && input.restock)
        )
          throw new BizException('VALIDATION_FAILED');
        if (b.type === 'MARKET_ORDER' && !p.exception?.includes('LATE'))
          await this.market.refundAllowed(tx, b.row);
        if (p.status === 'REFUNDING') {
          if (
            p.refundAmount !== input.amount ||
            p.restock !== (input.restock ?? false) ||
            p.refundRemark !== input.remark
          )
            throw new BizException('INVALID_STATE_TRANSITION');
          if (input.retryClosed) {
            if (
              !input.paymentId ||
              input.expectedRefundRequestNo !== (p.refundRequestNo ?? p.id) ||
              p.provider !== 'WECHAT_PAY' ||
              !['REFUND_CLOSED', 'REFUND_LATE_CLOSED'].includes(p.exception ?? '')
            )
              throw new BizException('INVALID_STATE_TRANSITION');
            const next = await tx.payment.update({
              where: { id: p.id },
              data: {
                refundRequestNo: ulid(),
                exception: p.exception === 'REFUND_LATE_CLOSED' ? 'LATE_RECEIPT' : null,
                retryAfter: null,
              },
            });
            await this.audit.write(
              {
                ...actor,
                action: 'payment.retry_closed_refund',
                resourceType: 'payments',
                resourceId: p.id,
                after: { refundRequestNo: next.refundRequestNo },
              },
              tx,
            );
            return next;
          }
          return p;
        }
        if (input.retryClosed) throw new BizException('INVALID_STATE_TRANSITION');
        const saved = await tx.payment.update({
          where: { id: p.id },
          data: {
            status: 'REFUNDING',
            refundRequestNo: p.id,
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
    if (row.status === 'REFUNDED') return this.view(row);
    if (row.channelMode !== 'MOCK') {
      const g = this.channels.stored(row);
      const event = await this.refundResult(row, g, true);
      if (event) await this.applyMovement(g.provider, event, g);
      return this.view(await this.db.client.payment.findUniqueOrThrow({ where: { id: row.id } }));
    }
    return this.view(row);
  }
  async complete(id: string, ticket: string, decision: string) {
    const action = this.mock.checkout(id, ticket),
      row = await this.db.client.payment.findUnique({ where: { id } });
    if (!row || row.channelMode !== 'MOCK') throw new BizException('NOT_FOUND');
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
  private async defer(id: string) {
    await this.db.client.payment.updateMany({
      where: { id },
      data: { retryAfter: new Date(Date.now() + 30 * 60000) },
    });
  }
  async expire() {
    const expired = await this.db.client.payment.findMany({
      where: {
        AND: [
          { OR: [{ retryAfter: null }, { retryAfter: { lte: new Date() } }] },
          {
            OR: [
              { status: 'CREATED', expiresAt: { lte: new Date() } },
              {
                status: 'CLOSED',
                channelMode: { not: 'MOCK' },
                gatewayClosedAt: null,
                transactionId: null,
              },
            ],
          },
        ],
      },
      orderBy: { updatedAt: 'asc' },
      take: 100,
    });
    let closed = 0;
    for (const row of expired) {
      try {
        await this.closeAttempt(row);
        closed++;
      } catch {
        await this.defer(row.id);
        logger.warn({ paymentId: row.id }, 'Provider close pending');
      }
    }
    const refunds = await this.db.client.payment.findMany({
      where: {
        channelMode: { not: 'MOCK' },
        status: 'REFUNDING',
        AND: [
          { OR: [{ retryAfter: null }, { retryAfter: { lte: new Date() } }] },
          { OR: [{ exception: null }, { exception: 'LATE_RECEIPT' }] },
        ],
      },
      take: 100,
      orderBy: { updatedAt: 'asc' },
    });
    for (const row of refunds) {
      try {
        const g = this.channels.stored(row);
        const event = await this.refundResult(row, g, true);
        if (event) await this.applyMovement(g.provider, event, g);
        else await this.defer(row.id);
      } catch {
        await this.defer(row.id);
        logger.warn({ paymentId: row.id }, 'Provider refund pending');
      }
    }
    return { closed };
  }
  async reconcile(date = businessDate(new Date(Date.now() - 86400000)), alert = false) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      throw new BizException('VALIDATION_FAILED');
    const range = businessRange({ from: date, to: date }),
      [payments, ledger] = await Promise.all([
        this.db.client.payment.findMany({
          where: { channelMode: 'MOCK', OR: [{ createdAt: range }, { updatedAt: range }] },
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
    const live = await this.db.client.payment.findMany({
      where: {
        channelMode: { not: 'MOCK' },
        OR: [{ paidAt: range }, { refundedAt: range }, { updatedAt: range }],
      },
    });
    const checked = new Set(ids);
    for (const g of this.channels.gateways) {
      const own = live.filter((p) => p.provider === g.provider);
      if (!g.ready() && !own.length) continue;
      try {
        const subMerchants =
          g.provider === 'ALIPAY'
            ? [...new Set(own.flatMap((p) => funding(p)?.merchantId ?? []))]
            : [];
        // Direct and secondary-merchant receipts have separate Alipay statement scopes.
        const entries = [] as Awaited<ReturnType<typeof g.bill>>;
        if (g.provider !== 'ALIPAY' || !own.length || own.some((p) => !funding(p)))
          entries.push(...(await g.bill(date)));
        for (const merchantId of subMerchants) {
          if (!this.channels.ali.platformReady()) throw new BizException('FEATURE_DISABLED');
          entries.push(...(await g.bill(date, merchantId)));
        }
        const expected = new Map<string, { amount: number; id: string | null }>();
        const falls = (d: Date | null) =>
          !!d && (!range.gte || d >= range.gte) && (!range.lt || d < range.lt);
        for (const p of own) {
          checked.add(p.id);
          if (p.merchantKey !== g.merchantKey || p.channelMode !== g.mode) {
            differences.push({ paymentId: p.id, reason: 'MERCHANT_MISMATCH' });
            continue;
          }
          if (p.exception && p.exception !== 'LATE_RECEIPT_REFUNDED')
            differences.push({ paymentId: p.id, reason: p.exception });
          if (falls(p.paidAt))
            expected.set(p.id + ':pay', { amount: p.amount, id: p.transactionId });
          if (falls(p.refundedAt))
            expected.set(p.id + ':refund', { amount: p.refundAmount!, id: p.refundTransactionId });
        }
        for (const e of entries) {
          checked.add(e.paymentId);
          const key = e.paymentId + (e.refund ? ':refund' : ':pay'),
            p = expected.get(key);
          if (
            !p ||
            p.amount !== e.amount ||
            e.currency !== 'CNY' ||
            (e.transactionId && p.id !== e.transactionId)
          )
            differences.push({
              paymentId: e.paymentId,
              reason: p ? 'AMOUNT_OR_TRANSACTION_MISMATCH' : 'MISSING_LOCAL_RECEIPT',
            });
          expected.delete(key);
        }
        for (const key of expected.keys())
          differences.push({ paymentId: key.split(':')[0], reason: 'MISSING_PLATFORM_RECEIPT' });
      } catch {
        differences.push({ paymentId: g.provider, reason: 'BILL_UNAVAILABLE' });
      }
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
    return { date, checked: checked.size, differences };
  }
}
