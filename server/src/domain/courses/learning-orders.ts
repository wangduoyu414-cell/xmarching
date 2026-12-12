import { Env } from '../../config/env';
import { requireOrderIntake } from '../orders/intake';
import { LearnOfflineRefundDto } from './learning-commerce.dto';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import Decimal from 'decimal.js';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult, PaginationDto } from '../../common/pagination';
import { LearnOrder, Prisma } from '../../generated/prisma/client';
import { Jobs } from '../../jobs/jobs';
import { Principal } from '../auth/sessions';
import { lockAccount } from '../auth/account-state';
import { GraphAccess, GraphTx } from '../ecosystem/graph-access';
import { activeRoles } from '../ecosystem/identity';
import { EcosystemPolicies, policyMinor } from '../ecosystem/policies';
import { ConfirmOfflineInputDto } from '../ecosystem/shared.dto';
import { LearnOrderInputDto } from '../ecosystem/learning.dto';
import { schoolNotice } from '../ecosystem/school-access';
import { OrderActor } from '../orders/orders';
import { Prices } from '../site/prices';
import { lockConfiguration } from '../site/configuration';
import { checkedAmount } from '../registrations/quotes';
import { requireOffline, closePendingPayments } from '../payments/online-boundary';
import {
  addLearningMonths,
  effectiveLearning,
  grantLearning,
  iosWechat,
  packageSnapshot,
  PackageSnapshot,
  syncGroup,
} from './learning-grants';
export type PurchaseConsent = {
  packageId: string;
  packageVersion: number;
  packageName: string;
  months: number;
  amount: number;
  currency: string;
};
export const entitlementView = (e: {
  id: string;
  packageId: string;
  resourceType: string;
  resourceId: string;
  source: string;
  sourceId: string;
  validFrom: Date;
  validTo: Date;
}) => ({
  id: e.id,
  packageId: e.packageId,
  resourceType: e.resourceType,
  resourceId: e.resourceId,
  source: e.source,
  sourceId: e.sourceId,
  validFrom: e.validFrom.toISOString(),
  validTo: e.validTo.toISOString(),
});
@Injectable()
export class LearningOrders implements OnApplicationBootstrap {
  constructor(
    private readonly env: Env,
    readonly access: GraphAccess,
    private readonly policies: EcosystemPolicies,
    private readonly prices: Prices,
    private readonly jobs: Jobs,
  ) {
    jobs.register('learning.orders.expire', () => this.expire());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('learning.orders.expire', 600000);
  }
  run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.access.run(p, fn, 'ecosystem_learning', write, 'learning');
  }
  async config(tx: GraphTx) {
    const p = await this.policies.forScope(tx, 'learning.commerce', {
      scopeType: 'PLATFORM',
      scopeId: 'PLATFORM',
    });
    return Object.fromEntries(p.value.fields!.map((f) => [f.key, Number(f.value)])) as {
      maxMonths: number;
      redeemMonths: number;
      paymentMinutes: number;
      maxBatchCodes: number;
      maxGroupSeats: number;
    };
  }
  async hidden(tx: GraphTx, ua: string) {
    return (
      iosWechat(ua) &&
      (
        await this.policies.forScope(tx, 'pay.iosWechatHidePrice', {
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
        })
      ).value.boolean === true
    );
  }
  async bundle(tx: GraphTx, id: string) {
    const p = await tx.learnPackage.findUnique({ where: { id } });
    if (!p?.enabled) throw new BizException('NOT_FOUND');
    const ids = p.resourceIds as string[];
    const courseIds =
      p.resourceType === 'COURSE'
        ? ids
        : (
            await tx.courseStage.findMany({
              where: { id: { in: ids } },
              select: { courseId: true },
            })
          ).map((s) => s.courseId);
    const active = await tx.course.count({
      where: {
        id: { in: [...new Set(courseIds)] },
        status: 'PUBLISHED',
        deletedAt: null,
        publishedAt: { lte: new Date() },
      },
    });
    if (
      !ids.length ||
      !courseIds.length ||
      active !== new Set(courseIds).size ||
      (p.resourceType === 'STAGE' && courseIds.length !== ids.length)
    )
      throw new BizException('INVALID_STATE_TRANSITION', 422, {
        reason: 'PACKAGE_CONTENT_UNAVAILABLE',
      });
    return p;
  }
  async quote(tx: GraphTx, packageId: string, months: number, expectedAmount?: number, seats = 1) {
    const config = await this.config(tx);
    if (!Number.isInteger(months) || months < 1 || months > config.maxMonths)
      throw new BizException('VALIDATION_FAILED', 400, {
        reason: 'QUARTER_LIMIT',
        maxMonths: config.maxMonths,
      });
    const p = await this.bundle(tx, packageId),
      amount = checkedAmount(p.monthlyPrice * months * seats);
    if (expectedAmount !== undefined && amount !== expectedAmount)
      throw new BizException('VALIDATION_FAILED', 409, {
        reason: 'PRICE_CHANGED',
        amount,
        currency: p.currency,
      });
    const currency = await tx.currency.findFirst({ where: { code: p.currency, enabled: true } });
    if (!currency) throw new BizException('CURRENCY_NOT_SUPPORTED');
    let amountBase = amount;
    if (p.currency !== 'CNY') {
      const { snapshot } = await this.prices.snapshot(tx),
        rate = (snapshot.rates as Record<string, string>)[p.currency];
      if (!rate) throw new BizException('UPSTREAM_UNAVAILABLE');
      amountBase = checkedAmount(
        new Decimal(amount)
          .div(new Decimal(10).pow(currency.exponent))
          .div(rate)
          .mul(100)
          .toDecimalPlaces(0, Decimal.ROUND_HALF_UP),
      );
    }
    return { p, snapshot: packageSnapshot(p), amount, amountBase, currency: p.currency, config };
  }
  async purchaseContext(
    tx: GraphTx,
    input: { packageId: string; months: number; expectedAmount: number },
  ): Promise<PurchaseConsent> {
    const q = await this.quote(tx, input.packageId, input.months, input.expectedAmount);
    return {
      packageId: q.p.id,
      packageVersion: q.p.version,
      packageName: q.p.name,
      months: input.months,
      amount: q.amount,
      currency: q.currency,
    };
  }
  private async purchaseAllowed(
    tx: GraphTx,
    userId: string,
    ua: string,
    context: PurchaseConsent,
    guardianConsentId?: string | null,
    orderId?: string,
  ) {
    if (await this.hidden(tx, ua))
      throw new BizException('POLICY_DENIED', 403, { key: 'pay.iosWechatHidePrice' });
    const policy = (await this.policies.forDomain(tx, 'purchase.virtual', userId)).value.choice;
    if (policy === 'OFF') throw new BizException('POLICY_DENIED', 403, { key: 'purchase.virtual' });
    if (policy !== 'GUARDIAN') return;
    const request = guardianConsentId
      ? await tx.guardianRequest.findUnique({ where: { id: guardianConsentId } })
      : null;
    if (
      !request ||
      request.childUserId !== userId ||
      request.kind !== 'PURCHASE' ||
      request.status !== 'APPROVED' ||
      request.expiresAt <= new Date()
    )
      throw new BizException('FORBIDDEN', 403, { reason: 'GUARDIAN_PURCHASE_REQUIRED' });
    const approved = request.purchase as unknown as PurchaseConsent | null;
    if (
      !approved ||
      ['packageId', 'packageVersion', 'months', 'amount', 'currency'].some(
        (k) => approved[k as keyof PurchaseConsent] !== context[k as keyof PurchaseConsent],
      )
    )
      throw new BizException('FORBIDDEN', 403, { reason: 'GUARDIAN_PURCHASE_MISMATCH' });
    if (
      !(await tx.guardianBinding.count({
        where: {
          id: request.bindingId,
          childUserId: userId,
          guardianUserId: request.guardianUserId,
          status: 'APPROVED',
        },
      })) ||
      !(await tx.user.count({ where: { id: request.guardianUserId, status: 'ACTIVE' } }))
    )
      throw new BizException('FORBIDDEN');
    const guardian = await tx.user.findUnique({ where: { id: request.guardianUserId } });
    if (!guardian || policyMinor(guardian)) throw new BizException('FORBIDDEN');
    if (
      await tx.learnOrder.count({
        where: { guardianConsentId: request.id, ...(orderId ? { id: { not: orderId } } : {}) },
      })
    )
      throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'CONSENT_ALREADY_USED' });
  }
  private context(row: LearnOrder): PurchaseConsent {
    const snapshot = row.snapshot as unknown as PackageSnapshot;
    return {
      packageId: row.packageId,
      packageVersion: snapshot.version,
      packageName: snapshot.name,
      months: row.months,
      amount: row.amount,
      currency: row.currency,
    };
  }
  async create(p: Principal, input: LearnOrderInputDto, ua: string, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const q = await this.quote(tx, input.packageId, input.months, input.expectedAmount);
      const existing = await tx.learnOrder.findFirst({
        where: {
          userId: p.id,
          packageId: input.packageId,
          groupActivationId: null,
          status: 'AWAITING_PAYMENT',
          paymentDeadlineAt: { gt: new Date() },
        },
      });
      if (existing) {
        if (existing.months !== input.months || existing.amount !== q.amount)
          throw new BizException('INVALID_STATE_TRANSITION', 409, {
            reason: 'PENDING_ORDER_EXISTS',
          });
        return this.view(tx, existing, ua);
      }
      if ((await effectiveLearning(tx, p.id)).some((e) => e.packageId === input.packageId))
        throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'ALREADY_ENTITLED' });
      await this.purchaseAllowed(
        tx,
        p.id,
        ua,
        await this.purchaseContext(tx, input),
        input.guardianConsentId,
      );
      let row = await this.createTx(tx, p.id, q, input.months, undefined, input.guardianConsentId);
      if (!q.amount)
        row = await this.paid(tx, row, {
          amount: 0,
          currency: q.currency,
          amountBase: 0,
          paidAt: new Date().toISOString(),
          reference: 'FREE',
        });
      await this.access.log(tx, p, actor, 'learn_order.create', 'learn_orders', row.id, null, {
        id: row.id,
        amount: row.amount,
        currency: row.currency,
      });
      return this.view(tx, row, ua);
    });
  }
  async createTx(
    tx: GraphTx,
    userId: string,
    q: Awaited<ReturnType<LearningOrders['quote']>>,
    months: number,
    groupActivationId?: string,
    guardianConsentId?: string,
  ) {
    if (q.amount > 0) requireOrderIntake(this.env.get('ORDER_INTAKE_CLOSED'), 'LEARN_ORDER');
    return tx.learnOrder.create({
      data: {
        id: ulid(),
        userId,
        packageId: q.p.id,
        snapshot: q.snapshot as unknown as Prisma.InputJsonValue,
        months,
        amount: q.amount,
        amountBase: q.amountBase,
        currency: q.currency,
        groupActivationId,
        guardianConsentId,
        paymentDeadlineAt: new Date(Date.now() + q.config.paymentMinutes * 60000),
      },
    });
  }
  async groupAllowed(tx: GraphTx, p: Principal, type: string, id: string) {
    if (type === 'TEAM') {
      if (!(await this.access.teamAllowed(tx, p, id))) throw new BizException('FORBIDDEN');
      return;
    }
    if (!(await tx.school.count({ where: { id, status: 'ACTIVE' } })))
      throw new BizException('NOT_FOUND');
    if (
      p.typ !== 'admin' &&
      !(await tx.scopeRole.count({
        where: {
          userId: p.id,
          role: 'SCHOOL_ADMIN',
          scopeType: 'SCHOOL',
          scopeId: id,
          ...activeRoles(),
        },
      }))
    )
      throw new BizException('FORBIDDEN');
  }
  async groupPurchaseAllowed(
    tx: GraphTx,
    p: Principal,
    group: { buyerType: string; buyerId: string },
    ua: string,
  ) {
    await this.groupAllowed(tx, p, group.buyerType, group.buyerId);
    const user = await tx.user.findUniqueOrThrow({ where: { id: p.id } });
    if (policyMinor(user))
      throw new BizException('POLICY_DENIED', 403, { reason: 'GROUP_PURCHASE_ADULT_REQUIRED' });
    if ((await this.policies.forDomain(tx, 'purchase.virtual', p.id)).value.choice !== 'ON')
      throw new BizException('POLICY_DENIED', 403, { key: 'purchase.virtual' });
    if (await this.hidden(tx, ua))
      throw new BizException('POLICY_DENIED', 403, { key: 'pay.iosWechatHidePrice' });
  }
  async locked(tx: GraphTx, id: string, actor: OrderActor, ua?: string) {
    await lockConfiguration(tx);
    const first = await tx.learnOrder.findUnique({ where: { id } });
    if (!first || (actor.type === 'USER' && first.userId !== actor.id))
      throw new BizException('NOT_FOUND');
    await tx.$queryRaw`SELECT id FROM users WHERE id=${first.userId} FOR UPDATE`;
    if (actor.type === 'USER') {
      await lockAccount(tx, first.userId, { active: true, sessionId: actor.sessionId });
      await this.access.feature(tx, 'learning');
    }
    await tx.$queryRaw`SELECT id FROM learn_orders WHERE id=${id} FOR UPDATE`;
    const row = await tx.learnOrder.findUniqueOrThrow({ where: { id } });
    if (actor.type === 'USER' && ua !== undefined && row.status === 'AWAITING_PAYMENT') {
      if (row.groupActivationId) {
        const group = await tx.groupActivation.findUniqueOrThrow({
          where: { id: row.groupActivationId },
        });
        await this.groupPurchaseAllowed(
          tx,
          { typ: 'user', id: row.userId, sessionId: actor.sessionId ?? '', permissions: [] },
          group,
          ua,
        );
      } else
        await this.purchaseAllowed(
          tx,
          row.userId,
          ua,
          this.context(row),
          row.guardianConsentId,
          row.id,
        );
    }
    return row;
  }
  async authorizeReceipt(tx: GraphTx, row: LearnOrder) {
    try {
      if (!(await tx.user.count({ where: { id: row.userId, status: 'ACTIVE' } })))
        throw new BizException('FORBIDDEN');
      await this.access.feature(tx, 'learning');
      if (row.groupActivationId) {
        const group = await tx.groupActivation.findUniqueOrThrow({
          where: { id: row.groupActivationId },
        });
        await this.groupPurchaseAllowed(
          tx,
          { typ: 'user', id: row.userId, sessionId: '', permissions: [] },
          group,
          '',
        );
      } else
        await this.purchaseAllowed(
          tx,
          row.userId,
          '',
          this.context(row),
          row.guardianConsentId,
          row.id,
        );
      return true;
    } catch (error) {
      if (
        !(error instanceof BizException) ||
        !['FORBIDDEN', 'POLICY_DENIED', 'FEATURE_DISABLED', 'NOT_FOUND'].includes(error.code)
      )
        throw error;
      // An already charged receipt is retained by Payments as LATE_RECEIPT for a separate refund.
      await this.cancelTx(tx, row);
      return false;
    }
  }
  async paid(
    tx: GraphTx,
    row: LearnOrder,
    receipt: {
      amount: number;
      currency: string;
      amountBase: number;
      paidAt: string;
      reference?: string;
      settlement?: { amount: number; currency: string };
    },
    paymentId?: string,
  ) {
    if (row.status !== 'AWAITING_PAYMENT') throw new BizException('INVALID_STATE_TRANSITION');
    if (
      receipt.amount !== row.amount ||
      receipt.currency !== row.currency ||
      receipt.amountBase !== row.amountBase
    )
      throw new BizException('VALIDATION_FAILED');
    const paidAt = new Date(receipt.paidAt);
    const updated = await tx.learnOrder.update({
      where: { id: row.id },
      data: {
        status: 'PAID',
        paidAt,
        paymentId,
        receipt: receipt as Prisma.InputJsonValue,
        version: { increment: 1 },
      },
    });
    if (row.groupActivationId) {
      await tx.groupActivation.update({
        where: { id: row.groupActivationId },
        data: { status: 'ACTIVE', paymentId, version: { increment: 1 } },
      });
      await syncGroup(tx, row.groupActivationId);
    } else
      await grantLearning(
        tx,
        row.userId,
        row.snapshot as unknown as PackageSnapshot,
        'PURCHASE',
        row.id,
        paidAt,
        addLearningMonths(paidAt, row.months),
      );
    await tx.statusLog.create({
      data: {
        id: ulid(),
        entityType: 'LEARN_ORDER',
        entityId: row.id,
        fromStatus: row.status,
        toStatus: 'PAID',
        action: 'MARK_PAID',
        actorType: 'SYSTEM',
        remark: paymentId ? 'Verified payment receipt' : 'Offline or free grant',
      },
    });
    await schoolNotice(
      tx,
      row.userId,
      'learning_entitlement',
      '学习权益已开通',
      '可在学堂查看开通范围和有效期。',
      '/learn/me/entitlements',
    );
    return updated;
  }
  async refunded(
    tx: GraphTx,
    row: LearnOrder,
    refund: { amount: number; remark: string },
    at = new Date(),
  ) {
    if (row.status !== 'PAID' || refund.amount !== row.amount)
      throw new BizException('INVALID_STATE_TRANSITION');
    const updated = await tx.learnOrder.update({
      where: { id: row.id },
      data: { status: 'REFUNDED', refundedAt: at, version: { increment: 1 } },
    });
    await tx.entitlement.updateMany({
      where: { source: 'PURCHASE', sourceId: row.id },
      data: { status: 'REVOKED' },
    });
    if (row.groupActivationId) {
      await tx.groupActivation.update({
        where: { id: row.groupActivationId },
        data: { status: 'CANCELLED', version: { increment: 1 } },
      });
      await syncGroup(tx, row.groupActivationId);
    }
    await tx.statusLog.create({
      data: {
        id: ulid(),
        entityType: 'LEARN_ORDER',
        entityId: row.id,
        fromStatus: 'PAID',
        toStatus: 'REFUNDED',
        action: 'REFUND',
        actorType: 'SYSTEM',
        remark: refund.remark,
      },
    });
    return updated;
  }
  async view(tx: GraphTx, row: LearnOrder, ua = '') {
    const priceHidden = await this.hidden(tx, ua),
      snapshot = row.snapshot as unknown as PackageSnapshot;
    const ents = await tx.entitlement.findMany({
      where: {
        source: row.groupActivationId ? 'GROUP' : 'PURCHASE',
        sourceId: row.groupActivationId ?? row.id,
        userId: row.groupActivationId ? row.userId : undefined,
        status: 'ACTIVE',
      },
    });
    return {
      id: row.id,
      version: row.version,
      userId: row.userId,
      packageId: row.packageId,
      packageName: snapshot.name,
      months: row.months,
      priceHidden,
      ...(!priceHidden
        ? { amount: row.amount, amountBase: row.amountBase, currency: row.currency }
        : {}),
      status: row.status === 'AWAITING_PAYMENT' ? 'PENDING_PAYMENT' : row.status,
      ...(row.paymentId ? { paymentId: row.paymentId } : {}),
      ...(row.groupActivationId ? { groupActivationId: row.groupActivationId } : {}),
      paymentDeadlineAt: row.paymentDeadlineAt.toISOString(),
      entitlements: ents.map(entitlementView),
    };
  }
  list(p: Principal, q: PaginationDto, ua = '') {
    return this.run(p, false, async (tx) => {
      const where = p.typ === 'user' ? { userId: p.id } : {};
      const [rows, total] = await Promise.all([
        tx.learnOrder.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.learnOrder.count({ where }),
      ]);
      return pageResult(await Promise.all(rows.map((r) => this.view(tx, r, ua))), total, q);
    });
  }
  get(p: Principal, id: string, ua = '') {
    return this.run(p, false, async (tx) => {
      const row = await tx.learnOrder.findFirst({
        where: { id, ...(p.typ === 'user' ? { userId: p.id } : {}) },
      });
      if (!row) throw new BizException('NOT_FOUND');
      return this.view(tx, row, ua);
    });
  }
  offline(p: Principal, id: string, input: ConfirmOfflineInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const row = await this.locked(tx, id, { type: 'ADMIN', id: p.id });
      if (row.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (
        !input.reference.trim() ||
        !input.reason.trim() ||
        new Date(input.paidAt) > new Date() ||
        row.paymentDeadlineAt <= new Date()
      )
        throw new BizException('VALIDATION_FAILED');
      await requireOffline(
        tx,
        'LEARN_ORDER',
        id,
        { action: 'MARK_PAID', payment: { method: 'BANK_TRANSFER' } },
        false,
      );
      if (row.groupActivationId) {
        const group = await tx.groupActivation.findUniqueOrThrow({
          where: { id: row.groupActivationId },
        });
        await this.groupPurchaseAllowed(
          tx,
          { typ: 'user', id: row.userId, sessionId: '', permissions: [] },
          group,
          '',
        );
      } else
        await this.purchaseAllowed(
          tx,
          row.userId,
          '',
          this.context(row),
          row.guardianConsentId,
          row.id,
        );
      const result = await this.paid(tx, row, {
        amount: input.amount,
        currency: input.currency,
        amountBase: row.amountBase,
        paidAt: input.paidAt,
        reference: input.reference,
      });
      await this.access.log(
        tx,
        p,
        actor,
        'learn_order.offline',
        'learn_orders',
        id,
        { status: row.status },
        { status: result.status, reference: input.reference },
        input.reason,
      );
      return this.view(tx, result);
    });
  }
  offlineRefund(p: Principal, id: string, input: LearnOfflineRefundDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const row = await this.locked(tx, id, { type: 'ADMIN', id: p.id });
      if (row.version !== input.version) throw new BizException('VERSION_CONFLICT');
      const at = new Date(input.refundedAt);
      if (
        !input.reference.trim() ||
        !input.reason.trim() ||
        input.currency !== row.currency ||
        at > new Date() ||
        !row.paidAt ||
        at < row.paidAt
      )
        throw new BizException('VALIDATION_FAILED');
      await requireOffline(tx, 'LEARN_ORDER', id, { action: 'REFUND' }, false);
      const updated = await this.refunded(
        tx,
        row,
        { amount: input.amount, remark: input.reference },
        at,
      );
      await this.access.log(
        tx,
        p,
        actor,
        'learn_order.offline_refund',
        'learn_orders',
        id,
        { status: row.status },
        { status: updated.status, reference: input.reference },
        input.reason,
      );
      return this.view(tx, updated);
    });
  }
  cancel(p: Principal, id: string, version: number, actor: AuditActor, ua = '') {
    return this.run(p, true, async (tx) => {
      const row = await this.locked(tx, id, {
        type: p.typ === 'admin' ? 'ADMIN' : 'USER',
        id: p.id,
        sessionId: p.sessionId,
      });
      if (row.version !== version) throw new BizException('VERSION_CONFLICT');
      if (row.status !== 'AWAITING_PAYMENT') throw new BizException('INVALID_STATE_TRANSITION');
      await requireOffline(tx, 'LEARN_ORDER', id, { action: 'REFUND' }, false);
      const result = await this.cancelTx(tx, row);
      await this.access.log(tx, p, actor, 'learn_order.cancel', 'learn_orders', id, null, {
        status: result.status,
      });
      return this.view(tx, result, ua);
    });
  }
  private async cancelTx(tx: GraphTx, row: LearnOrder) {
    await closePendingPayments(tx, 'LEARN_ORDER', row.id);
    if (row.groupActivationId)
      await tx.groupActivation.update({
        where: { id: row.groupActivationId },
        data: { status: 'CANCELLED', version: { increment: 1 } },
      });
    return tx.learnOrder.update({
      where: { id: row.id },
      data: { status: 'CANCELLED', version: { increment: 1 } },
    });
  }
  async expire() {
    const db = this.access.db.client;
    const rows = await db.learnOrder.findMany({
      where: { status: 'AWAITING_PAYMENT', paymentDeadlineAt: { lte: new Date() } },
      take: 100,
      orderBy: { paymentDeadlineAt: 'asc' },
    });
    for (const r of rows)
      await db.$transaction(async (tx) => {
        const row = await this.locked(tx, r.id, { type: 'SYSTEM', id: null });
        if (row.status === 'AWAITING_PAYMENT' && row.paymentDeadlineAt <= new Date())
          await this.cancelTx(tx, row);
      });
  }
}
