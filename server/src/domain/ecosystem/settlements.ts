import { PlatformFinance } from '../../infra/platform-finance';
import { funding, PlatformPending } from '../../infra/platform-finance-types';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { ulid } from 'ulid';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { resolveText } from '../../common/i18n';
import { Env } from '../../config/env';
import {
  Payment,
  MatchingDeal,
  MatchingPayoutAccount,
  MatchingSettlement,
} from '../../generated/prisma/client';
import { SettlementProviders } from '../../infra/settlement-provider';
import { Jobs } from '../../jobs/jobs';
import { Principal } from '../auth/sessions';
import { lockAccount } from '../auth/account-state';
import { OrderActor } from '../orders/orders';
import { closePendingPayments } from '../payments/online-boundary';
import { lockConfiguration } from '../site/configuration';
import { GraphTx } from './graph-access';
import { MatchingAccess } from './matching-access';
import { Matching } from './matching';
import { EcosystemOperations } from './operations';
import { communityText } from './community-rules';
import { recordActivity } from './activity-facts';
import { PlanListQueryDto } from './shared.dto';
import { DealDecisionInputDto } from './matching.dto';
import { PayoutAccountActionDto } from './settlements.dto';

const settlementView = (r: MatchingSettlement, feeAmount: number | null = null) => ({
  id: r.id,
  dealId: r.dealId,
  providerId: r.providerId,
  provider: r.provider,
  grossAmount: r.grossAmount,
  commission: r.commission,
  netAmount: feeAmount === null ? r.netAmount : r.grossAmount - r.commission - feeAmount,
  feePending: r.provider !== 'MOCK' && feeAmount === null,
  ...(feeAmount !== null ? { feeAmount } : {}),
  currency: r.currency,
  splitRequestNo: r.splitRequestNo,
  status: r.status,
  version: r.version,
  ...(r.reference ? { reference: r.reference } : {}),
  ...(r.failure ? { failure: r.failure } : {}),
  ...(r.settledAt ? { settledAt: r.settledAt.toISOString() } : {}),
});
const accountView = (r: MatchingPayoutAccount, name: string) => ({
  id: r.orgId,
  orgId: r.orgId,
  orgName: name,
  provider: r.provider,
  status: r.status,
  hasAccount: !!r.accountRef,
  version: r.version,
  ...(r.reason ? { reason: r.reason } : {}),
});
@Injectable()
export class Settlements implements OnModuleInit {
  constructor(
    readonly access: MatchingAccess,
    private readonly matching: Matching,
    private readonly ops: EcosystemOperations,
    private readonly provider: SettlementProviders,
    private readonly platform: PlatformFinance,
    private readonly env: Env,
    private readonly jobs: Jobs,
    private readonly audit: Audit,
  ) {}
  onModuleInit() {
    this.ops.register('DEAL', 'MATCHING_DISPUTE', {
      permission: 'ecosystem_matching:write',
      actions: ['DONE'],
      apply: async (tx, task, input, actor) => {
        const dispute = await tx.matchingDispute.findUniqueOrThrow({ where: { id: task.refId } }),
          deal = await tx.matchingDeal.findUniqueOrThrow({ where: { id: dispute.dealId } });
        if (!['APPROVE', 'REJECT'].includes(input.decision ?? ''))
          throw new BizException('VALIDATION_FAILED');
        await this.resolveTx(
          tx,
          deal,
          {
            decision: input.decision === 'APPROVE' ? 'CONFIRM' : 'REFUND',
            reason: input.reason ?? '',
            version: deal.version,
          },
          actor,
          false,
        );
      },
    });
    this.ops.register('DEAL', 'MATCHING_SETTLEMENT', {
      permission: 'ecosystem_matching:write',
      actions: ['DONE'],
      apply: async (tx, task) => {
        if (
          !(await tx.matchingSettlement.count({ where: { id: task.refId, status: 'SUCCEEDED' } }))
        )
          throw new BizException('INVALID_STATE_TRANSITION');
      },
    });
  }
  run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.access.run(p, write, fn);
  }
  private async name(tx: GraphTx, orgId: string) {
    const org = await tx.organization.findUnique({ where: { id: orgId } });
    return org ? resolveText(org.name, 'zh-CN', await tx.locale.findMany()).value : orgId;
  }
  async accountReady(tx: GraphTx, orgId: string) {
    const org = await tx.organization.findFirst({
        where: {
          id: orgId,
          status: 'PUBLISHED',
          claimStatus: 'CLAIMED',
          deletedAt: null,
          mergedIntoId: null,
        },
      }),
      account = await tx.matchingPayoutAccount.findUnique({ where: { orgId } });
    if (
      !org ||
      !account ||
      account.status !== 'READY' ||
      !account.accountRef ||
      account.provider !== this.provider.adapter.name
    )
      throw new BizException('INVALID_STATE_TRANSITION', 409, {
        reason: 'PAYOUT_ACCOUNT_NOT_READY',
      });
    return account;
  }
  async terms(
    tx: GraphTx,
    category: string,
    providerType: string,
    providerId: string,
    receipt?: Payment,
  ) {
    if (providerType !== 'ORG')
      throw new BizException('POLICY_DENIED', 403, { reason: 'ORGANIZATION_PAYOUT_REQUIRED' });
    if (
      (receipt?.channelMode ?? this.env.get('PAYMENT_MODE')) !== 'MOCK' &&
      !(receipt
        ? await this.platform.validReceiptAccount(tx, receipt, 'ORG', providerId)
        : await this.platform.anyAccount(tx, 'ORG', providerId))
    )
      throw new BizException('FEATURE_DISABLED', 503, { reason: 'SPLIT_PROVIDER_NOT_CONFIGURED' });
    const scopes = [
      { scopeType: 'CATEGORY' as const, scopeId: category },
      { scopeType: 'ORG' as const, scopeId: providerId },
    ];
    if (
      (await this.access.policies.forScopes(tx, 'matching.dealMode', scopes)).value.choice !==
      'PLATFORM_PAY'
    )
      throw new BizException('POLICY_DENIED', 403, { key: 'matching.dealMode' });
    if ((receipt?.channelMode ?? this.env.get('PAYMENT_MODE')) === 'MOCK')
      await this.accountReady(tx, providerId);
    const rate =
      (await this.access.policies.forScopes(tx, 'matching.commissionRate', scopes)).value.number ??
      0;
    const autoConfirmDays =
      (await this.access.policies.forScope(tx, 'matching.autoConfirmDays', scopes[0])).value
        .number ?? 7;
    const paymentHours = Number(
      (await this.access.policies.forScope(tx, 'matching.payments', scopes[0])).value.fields?.find(
        (f) => f.key === 'paymentHours',
      )?.value ?? 48,
    );
    return {
      commissionRate: rate,
      autoConfirmDays,
      paymentDeadlineAt: new Date(Date.now() + paymentHours * 3600000),
    };
  }
  async resolve(tx: GraphTx, id: string, userId?: string) {
    const d = await tx.matchingDeal.findUnique({ where: { id } });
    if (!d || d.mode !== 'PLATFORM_PAY') throw new BizException('NOT_FOUND');
    if (userId) {
      await lockAccount(tx, userId, { active: true });
      await this.access.graph.feature(tx, 'matching');
      await this.access.buyer(tx, { typ: 'user', id: userId } as Principal, d.buyerType, d.buyerId);
      if (d.payerUserId && d.payerUserId !== userId) throw new BizException('FORBIDDEN');
    }
    return d.id;
  }
  async locked(tx: GraphTx, id: string, actor: OrderActor) {
    await lockConfiguration(tx);
    const first = await tx.matchingDeal.findUnique({ where: { id } });
    if (!first || first.mode !== 'PLATFORM_PAY') throw new BizException('NOT_FOUND');
    if (actor.type === 'USER') {
      await lockAccount(tx, actor.id!, { active: true, sessionId: actor.sessionId });
      await this.resolve(tx, id, actor.id!);
      if (first.payerUserId && first.payerUserId !== actor.id)
        throw new BizException('FORBIDDEN', 403, { reason: 'PAYMENT_BELONGS_TO_ORIGINAL_PAYER' });
      const request = await tx.matchingRequest.findUniqueOrThrow({
        where: { id: first.requestId },
      });
      await this.terms(tx, request.categoryCode, first.providerType, first.providerId);
    }
    await tx.$queryRaw`SELECT id FROM matching_deals WHERE id=${id} FOR UPDATE`;
    const row =
      actor.type === 'USER' && !first.payerUserId
        ? await tx.matchingDeal.update({ where: { id }, data: { payerUserId: actor.id! } })
        : await tx.matchingDeal.findUniqueOrThrow({ where: { id } });
    return { ...row, userId: row.payerUserId ?? '' };
  }
  async authorizeReceipt(tx: GraphTx, row: MatchingDeal, receipt?: Payment) {
    try {
      if (!row.payerUserId) throw new BizException('FORBIDDEN');
      await this.resolve(tx, row.id, row.payerUserId);
      const request = await tx.matchingRequest.findUniqueOrThrow({ where: { id: row.requestId } });
      await this.terms(tx, request.categoryCode, row.providerType, row.providerId, receipt);
      return true;
    } catch (e) {
      if (
        !(e instanceof BizException) ||
        ![
          'FORBIDDEN',
          'NOT_FOUND',
          'FEATURE_DISABLED',
          'POLICY_DENIED',
          'INVALID_STATE_TRANSITION',
        ].includes(e.code)
      )
        throw e;
      const changed = await tx.matchingDeal.updateMany({
        where: { id: row.id, status: 'AWAITING_PAYMENT' },
        data: {
          status: 'CANCELLED',
          cancelReason: 'Payment eligibility changed',
          version: { increment: 1 },
        },
      });
      if (changed.count)
        await tx.matchingRequest.update({
          where: { id: row.requestId },
          data: {
            status: 'CANCELLED',
            closeReason: 'Payment eligibility changed',
            version: { increment: 1 },
          },
        });
      return false;
    }
  }
  async paid(
    tx: GraphTx,
    id: string,
    paymentId: string,
    amount: number,
    currency: string,
    at: Date,
  ) {
    const d = await tx.matchingDeal.findUniqueOrThrow({ where: { id } });
    if (d.status !== 'AWAITING_PAYMENT' || d.amount !== amount || d.currency !== currency)
      throw new BizException('VALIDATION_FAILED');
    await tx.matchingDeal.update({
      where: { id },
      data: { status: 'PAID_HELD', paymentId, paidAt: at, version: { increment: 1 } },
    });
    await this.matching.notifyParty(
      tx,
      d.providerType,
      d.providerId,
      'deal_payment',
      '已付款，待交付',
      '款项按付款渠道冻结，确认交付后进入分账。',
      '/learn/deals/' + id,
    );
  }
  async refunded(tx: GraphTx, id: string, amount: number) {
    const d = await tx.matchingDeal.findUniqueOrThrow({ where: { id } });
    if (d.status !== 'REFUNDING' || d.amount !== amount)
      throw new BizException('INVALID_STATE_TRANSITION');
    await tx.matchingDeal.update({
      where: { id },
      data: { status: 'REFUNDED', version: { increment: 1 } },
    });
    await tx.matchingRequest.update({
      where: { id: d.requestId },
      data: { status: 'CANCELLED', closeReason: 'Dispute refunded', version: { increment: 1 } },
    });
    await this.matching.notifyParty(
      tx,
      d.buyerType,
      d.buyerId,
      'deal_payment',
      '退款已完成',
      '争议款项已按原付款渠道全额退回。',
      '/learn/deals/' + id,
    );
  }
  async confirmTx(tx: GraphTx, d: MatchingDeal) {
    if (!['DELIVERED', 'DISPUTED'].includes(d.status) || d.mode !== 'PLATFORM_PAY' || !d.paymentId)
      throw new BizException('INVALID_STATE_TRANSITION');
    const payment = await tx.payment.findUnique({ where: { id: d.paymentId } });
    if (
      !payment ||
      payment.status !== 'PAID' ||
      payment.exception ||
      payment.amount !== d.amount ||
      payment.currency !== d.currency
    )
      throw new BizException('INVALID_STATE_TRANSITION');
    const settlement = await tx.matchingSettlement.upsert({
      where: { dealId: d.id },
      update: {},
      create: {
        id: ulid(),
        dealId: d.id,
        providerId: d.providerId,
        provider:
          payment.channelMode === 'MOCK' ? 'MOCK' : (funding(payment)?.product ?? 'UNAVAILABLE'),
        grossAmount: d.amount,
        commission: d.commissionAmount,
        netAmount: d.amount - d.commissionAmount,
        currency: d.currency,
        splitRequestNo: ulid(),
      },
    });
    return tx.matchingDeal.update({
      where: { id: d.id },
      data: {
        status: 'CONFIRMED',
        settlementId: settlement.id,
        confirmedAt: new Date(),
        buyerConfirmedAt: new Date(),
        version: { increment: 1 },
      },
    });
  }
  async cancelUnpaidTx(tx: GraphTx, d: MatchingDeal, reason: string) {
    if (d.status !== 'AWAITING_PAYMENT') throw new BizException('INVALID_STATE_TRANSITION');
    await closePendingPayments(tx, 'MATCHING_DEAL', d.id);
    const row = await tx.matchingDeal.update({
      where: { id: d.id },
      data: {
        status: 'CANCELLED',
        cancelReason: communityText(reason, 2000),
        version: { increment: 1 },
      },
    });
    await tx.matchingRequest.update({
      where: { id: d.requestId },
      data: { status: 'CANCELLED', closeReason: row.cancelReason, version: { increment: 1 } },
    });
    return row;
  }
  accounts(p: Principal, q: PlanListQueryDto, orgId?: string) {
    return this.run(p, false, async (tx) => {
      if (orgId) {
        if (p.typ !== 'admin' && !(await this.access.owns(tx, p, 'ORG', orgId)))
          throw new BizException('NOT_FOUND');
        const row = await tx.matchingPayoutAccount.findUnique({ where: { orgId } });
        if (!row) throw new BizException('NOT_FOUND');
        return accountView(row, await this.name(tx, orgId));
      }
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const where = q.status ? { status: q.status } : {},
        rows = await tx.matchingPayoutAccount.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        });
      return pageResult(
        await Promise.all(rows.map(async (r) => accountView(r, await this.name(tx, r.orgId)))),
        await tx.matchingPayoutAccount.count({ where }),
        q,
      );
    });
  }
  applyAccount(p: Principal, orgId: string, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'admin' && !(await this.access.owns(tx, p, 'ORG', orgId)))
        throw new BizException('FORBIDDEN');
      if (
        !(await tx.organization.count({
          where: {
            id: orgId,
            status: 'PUBLISHED',
            claimStatus: 'CLAIMED',
            deletedAt: null,
            mergedIntoId: null,
          },
        }))
      )
        throw new BizException('NOT_FOUND');
      const row = await tx.matchingPayoutAccount.upsert({
        where: { orgId },
        update: {},
        create: { orgId },
      });
      await this.access.graph.log(tx, p, actor, 'payout.apply', 'PAYOUT_ACCOUNT', orgId, null, {
        status: row.status,
      });
      return accountView(row, await this.name(tx, orgId));
    });
  }
  async accountAction(
    p: Principal,
    orgId: string,
    input: PayoutAccountActionDto,
    actor: AuditActor,
  ) {
    await this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = await tx.matchingPayoutAccount.findUnique({ where: { orgId } });
      if (!old) throw new BizException('NOT_FOUND');
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
    });
    if (input.action === 'ACTIVATE' && this.env.get('PAYMENT_MODE') !== 'MOCK')
      throw new BizException('INVALID_STATE_TRANSITION', 409, {
        reason: 'USE_VERIFIED_PLATFORM_ACCOUNT',
      });
    const opened = input.action === 'ACTIVATE' ? await this.provider.adapter.open(orgId) : null;
    return this.run(p, true, async (tx) => {
      const old = await tx.matchingPayoutAccount.findUniqueOrThrow({ where: { orgId } });
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      const row = await tx.matchingPayoutAccount.update({
        where: { orgId },
        data: {
          status: opened ? 'READY' : 'SUSPENDED',
          ...(opened ? { accountRef: opened.accountRef } : {}),
          reason: communityText(input.reason, 500),
          version: { increment: 1 },
        },
      });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'payout.' + input.action.toLowerCase(),
        'PAYOUT_ACCOUNT',
        orgId,
        { status: old.status },
        { status: row.status },
        input.reason,
      );
      return accountView(row, await this.name(tx, orgId));
    });
  }
  dispute(p: Principal, id: string, version: number, reason: string, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const { d, buyer, provider } = await this.access.deal(tx, p, id);
      if (p.typ !== 'user' || !buyer || provider) throw new BizException('FORBIDDEN');
      if (d.version !== version) throw new BizException('VERSION_CONFLICT');
      if (d.mode !== 'PLATFORM_PAY' || !['PAID_HELD', 'DELIVERED'].includes(d.status))
        throw new BizException('INVALID_STATE_TRANSITION');
      const dispute = await tx.matchingDispute.create({
        data: {
          id: ulid(),
          dealId: id,
          openedBy: p.id,
          reason: communityText(reason, 20000),
          previousStatus: d.status,
        },
      });
      const row = await tx.matchingDeal.update({
        where: { id },
        data: { status: 'DISPUTED', disputeCaseId: dispute.id, version: { increment: 1 } },
      });
      await this.ops.enqueue(tx, {
        source: 'DEAL',
        refType: 'MATCHING_DISPUTE',
        refId: dispute.id,
        title: '平台成交争议',
        priority: 3,
      });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'deal.dispute',
        'MATCHING_DISPUTE',
        dispute.id,
        null,
        { dealId: id },
      );
      return row;
    });
  }
  disputeDetail(p: Principal, id: string) {
    return this.run(p, false, async (tx) => {
      const { d } = await this.access.deal(tx, p, id);
      const row = await tx.matchingDispute.findUnique({ where: { dealId: d.id } });
      if (!row) throw new BizException('NOT_FOUND');
      return {
        id: row.id,
        dealId: row.dealId,
        reason: row.reason,
        previousStatus: row.previousStatus,
        ...(row.decision ? { decision: row.decision } : {}),
        ...(row.resolutionReason ? { resolutionReason: row.resolutionReason } : {}),
        createdAt: row.createdAt.toISOString(),
        ...(row.resolvedAt ? { resolvedAt: row.resolvedAt.toISOString() } : {}),
        version: row.version,
      };
    });
  }
  async resolveTx(
    tx: GraphTx,
    d: MatchingDeal,
    input: DealDecisionInputDto,
    actor: AuditActor,
    complete = true,
  ) {
    if (d.version !== input.version) throw new BizException('VERSION_CONFLICT');
    if (d.mode !== 'PLATFORM_PAY' || d.status !== 'DISPUTED')
      throw new BizException('INVALID_STATE_TRANSITION');
    if (input.amount !== undefined && input.amount !== d.amount)
      throw new BizException('VALIDATION_FAILED', 400, { reason: 'FULL_REFUND_ONLY' });
    const dispute = await tx.matchingDispute.findUniqueOrThrow({ where: { dealId: d.id } }),
      reason = communityText(input.reason, 20000);
    const row =
      input.decision === 'CONFIRM'
        ? await this.confirmTx(tx, d)
        : await tx.matchingDeal.update({
            where: { id: d.id },
            data: { status: 'REFUNDING', version: { increment: 1 } },
          });
    await tx.matchingDispute.update({
      where: { id: dispute.id },
      data: {
        decision: input.decision,
        resolutionReason: reason,
        resolvedBy: actor.adminId,
        resolvedAt: new Date(),
        version: { increment: 1 },
      },
    });
    if (complete)
      await this.ops.completeFromDomain(tx, 'DEAL', 'MATCHING_DISPUTE', dispute.id, actor, reason);
    return row;
  }
  resolution(p: Principal, id: string, input: DealDecisionInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const { d } = await this.access.deal(tx, p, id);
      const row = await this.resolveTx(tx, d, input, actor);
      await this.access.graph.log(
        tx,
        p,
        actor,
        'deal.resolve',
        'MATCHING_DISPUTE',
        d.disputeCaseId!,
        { status: d.status },
        { status: row.status },
        input.reason,
      );
      return row;
    });
  }
  list(p: Principal, q: PlanListQueryDto, id?: string, dealId?: string) {
    return this.run(p, false, async (tx) => {
      if (dealId) await this.access.deal(tx, p, dealId);
      else if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const where = {
          ...(id ? { id } : {}),
          ...(dealId ? { dealId } : {}),
          ...(q.status ? { status: q.status } : {}),
        },
        rows = await tx.matchingSettlement.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: id || dealId ? 0 : (q.page - 1) * q.pageSize,
          take: id || dealId ? 1 : q.pageSize,
        });
      const payments = await tx.payment.findMany({
        where: {
          businessType: 'MATCHING_DEAL',
          businessId: { in: rows.map((r) => r.dealId) },
          status: 'PAID',
        },
        select: { id: true, businessId: true },
      });
      const native = await tx.platformSettlement.findMany({
        where: { paymentId: { in: payments.map((v) => v.id) } },
        select: { paymentId: true, feeAmount: true },
      });
      const fees = new Map(
        payments.map((v) => [
          v.businessId,
          native.find((r) => r.paymentId === v.id)?.feeAmount ?? null,
        ]),
      );
      if (id || dealId) {
        if (!rows[0]) throw new BizException('NOT_FOUND');
        return settlementView(rows[0], fees.get(rows[0].dealId) ?? null);
      }
      return pageResult(
        rows.map((r) => settlementView(r, fees.get(r.dealId) ?? null)),
        await tx.matchingSettlement.count({ where }),
        q,
      );
    });
  }
  async process(id: string) {
    const db = this.access.graph.db.client;
    const prepared = await db.$transaction(
      async (tx) => {
        await lockConfiguration(tx);
        const s = await tx.matchingSettlement.findUniqueOrThrow({ where: { id } });
        if (
          s.status === 'SUCCEEDED' ||
          (s.status === 'PROCESSING' && s.leaseUntil && s.leaseUntil > new Date())
        )
          return null;
        const d = await tx.matchingDeal.findUniqueOrThrow({ where: { id: s.dealId } }),
          payment = d.paymentId
            ? await tx.payment.findUnique({ where: { id: d.paymentId } })
            : null;
        if (
          d.status !== 'CONFIRMED' ||
          !payment ||
          payment.status !== 'PAID' ||
          payment.exception ||
          (payment.channelMode !== 'MOCK' && !funding(payment)) ||
          s.grossAmount !== d.amount ||
          s.commission !== d.commissionAmount ||
          (payment.channelMode === 'MOCK' && s.netAmount + s.commission !== s.grossAmount)
        )
          throw new BizException('INVALID_STATE_TRANSITION');
        const account = await tx.matchingPayoutAccount.findUnique({
          where: { orgId: s.providerId },
        });
        await tx.matchingSettlement.update({
          where: { id },
          data: {
            status: 'PROCESSING',
            failure: null,
            leaseUntil: new Date(Date.now() + 300000),
            version: { increment: 1 },
          },
        });
        return { s, d, account, payment };
      },
      { timeout: 30000 },
    );
    if (!prepared) return;
    try {
      if (
        prepared.payment.channelMode === 'MOCK' &&
        (prepared.account?.status !== 'READY' || !prepared.account.accountRef)
      )
        throw new BizException('INVALID_STATE_TRANSITION', 409, {
          reason: 'PAYOUT_ACCOUNT_NOT_READY',
        });
      let result: { requestNo: string; reference: string; netAmount: number; currency: string };
      if (prepared.payment.channelMode !== 'MOCK') {
        const fee = await this.platform.fee(prepared.payment);
        const actual = await this.platform.settle(prepared.payment.id, prepared.s.commission, fee);
        prepared.s.netAmount = actual.netAmount;
        await db.matchingSettlement.update({
          where: { id },
          data: { netAmount: actual.netAmount },
        });
        if (actual.status !== 'SUCCEEDED') {
          await db.matchingSettlement.update({
            where: { id },
            data: {
              status: actual.status,
              reference: actual.reference,
              failure: actual.failure,
              leaseUntil: new Date(Date.now() + 60000),
            },
          });
          return;
        }
        result = {
          requestNo: prepared.s.splitRequestNo,
          reference: actual.reference!,
          netAmount: actual.netAmount,
          currency: prepared.s.currency,
        };
      } else
        result = await this.provider.adapter.split({
          requestNo: prepared.s.splitRequestNo,
          paymentId: prepared.payment.id,
          accountRef: prepared.account!.accountRef!,
          grossAmount: prepared.s.grossAmount,
          commission: prepared.s.commission,
          netAmount: prepared.s.netAmount,
          currency: prepared.s.currency,
        });
      if (
        result.requestNo !== prepared.s.splitRequestNo ||
        result.netAmount !== prepared.s.netAmount ||
        result.currency !== prepared.s.currency
      )
        throw new BizException('VALIDATION_FAILED');
      await db.$transaction(
        async (tx) => {
          await lockConfiguration(tx);
          const s = await tx.matchingSettlement.findUniqueOrThrow({ where: { id } });
          if (s.status === 'SUCCEEDED') return;
          if (s.status !== 'PROCESSING') throw new BizException('INVALID_STATE_TRANSITION');
          await tx.matchingSettlement.update({
            where: { id },
            data: {
              status: 'SUCCEEDED',
              reference: result.reference,
              settledAt: new Date(),
              leaseUntil: null,
              version: { increment: 1 },
            },
          });
          await tx.matchingDeal.update({
            where: { id: s.dealId },
            data: { status: 'SETTLED', version: { increment: 1 } },
          });
          await this.audit.write(
            {
              adminId: null,
              ip: '',
              ua: 'Settlement worker',
              action: 'settlement.succeeded',
              resourceType: 'MATCHING_SETTLEMENT',
              resourceId: id,
              after: {
                dealId: s.dealId,
                requestNo: s.splitRequestNo,
                reference: result.reference,
                grossAmount: s.grossAmount,
                commission: s.commission,
                netAmount: s.netAmount,
                currency: s.currency,
              },
            },
            tx,
          );
          await tx.matchingRequest.update({
            where: { id: prepared.d.requestId },
            data: { status: 'COMPLETED', version: { increment: 1 } },
          });
          await recordActivity(tx, {
            type: 'deal_completed',
            targetType: 'DEAL',
            targetId: s.dealId,
            ...(prepared.d.buyerType === 'TEAM' ? { teamId: prepared.d.buyerId } : {}),
            dedupeKey: s.dealId,
          });
          await tx.opsTask.updateMany({
            where: { source: 'DEAL', refType: 'MATCHING_SETTLEMENT', refId: id },
            data: { status: 'DONE', closedAt: new Date(), version: { increment: 1 } },
          });
          await this.matching.notifyParty(
            tx,
            'ORG',
            s.providerId,
            'deal_payment',
            '分账已完成',
            '合作已结算，可查看金额与佣金明细。',
            '/learn/deals/' + s.dealId,
          );
        },
        { timeout: 30000 },
      );
      await this.jobs.revalidate(['orgs', 'org:' + prepared.s.providerId]);
    } catch (e) {
      await db.$transaction(async (tx) => {
        await lockConfiguration(tx);
        const current = await tx.matchingSettlement.findUniqueOrThrow({ where: { id } });
        if (current.status === 'SUCCEEDED') return;
        await tx.matchingSettlement.update({
          where: { id },
          data: {
            status:
              prepared.payment.channelMode === 'MOCK'
                ? 'FAILED'
                : e instanceof PlatformPending
                  ? 'PENDING'
                  : 'UNCERTAIN',
            failure:
              e instanceof PlatformPending
                ? e.reason
                : e instanceof BizException
                  ? e.code
                  : 'PROVIDER_UNAVAILABLE',
            leaseUntil: null,
            version: { increment: 1 },
          },
        });
        await this.ops.enqueue(tx, {
          source: 'DEAL',
          refType: 'MATCHING_SETTLEMENT',
          refId: id,
          title: '分账失败待处理',
          priority: 3,
        });
      });
    }
  }
  async retry(p: Principal, id: string, reason: string, actor: AuditActor) {
    await this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const row = await tx.matchingSettlement.findUnique({ where: { id } });
      if (!row) throw new BizException('NOT_FOUND');
      if (!['PENDING', 'FAILED', 'UNCERTAIN', 'PROCESSING'].includes(row.status))
        throw new BizException('INVALID_STATE_TRANSITION');
      await this.access.graph.log(
        tx,
        p,
        actor,
        'settlement.retry',
        'MATCHING_SETTLEMENT',
        id,
        null,
        { requestNo: row.splitRequestNo },
        communityText(reason, 2000),
      );
    });
    await this.process(id);
    return this.list(p, new PlanListQueryDto(), id);
  }
  authorizeRefund(p: Principal, id: string, paymentId?: string) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const { d } = await this.access.deal(tx, p, id);
      const payment = await tx.payment.findFirst({
        where: {
          businessType: 'MATCHING_DEAL',
          businessId: id,
          ...(paymentId ? { id: paymentId } : { status: { in: ['PAID', 'REFUNDING'] } }),
        },
        orderBy: { createdAt: 'desc' },
      });
      if (!payment) throw new BizException('NOT_FOUND');
      const dispute = await tx.matchingDispute.findUnique({ where: { dealId: id } });
      if (
        !payment.exception?.includes('LATE') &&
        (d.status !== 'REFUNDING' || dispute?.decision !== 'REFUND')
      )
        throw new BizException('INVALID_STATE_TRANSITION', 409, {
          reason: 'REFUND_DECISION_REQUIRED',
        });
    });
  }
}
