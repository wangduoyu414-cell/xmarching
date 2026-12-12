import { requireOrderIntake } from '../orders/intake';
import { PlatformFinance } from '../../infra/platform-finance';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Env } from '../../config/env';
import {
  MarketLicense,
  MarketPurchaseConsent,
  Payment,
  Prisma,
} from '../../generated/prisma/client';
import { Jobs } from '../../jobs/jobs';
import { lockAccount } from '../auth/account-state';
import { Principal } from '../auth/sessions';
import { OrderActor } from '../orders/orders';
import { closePendingPayments } from '../payments/online-boundary';
import { lockConfiguration } from '../site/configuration';
import { GraphTx } from './graph-access';
import { Market } from './market';
import { MarketAccess } from './market-access';
import { MarketConsentInputDto, MarketPurchaseInputDto } from './market.dto';
import { policyMinor } from './policies';
import { schoolNotice } from './school-access';
import { PlanDecisionDto, PlanListQueryDto } from './shared.dto';
export function marketShares(amount: number, feeBps: number, rateBps: number) {
  const fees = Math.floor((amount * feeBps + 5000) / 10000),
    net = amount - fees;
  return { fees, creatorAmount: Math.floor((net * rateBps + 5000) / 10000) };
}
export const marketLicenseView = (r: MarketLicense) => ({
  id: r.id,
  itemId: r.itemId,
  buyerUserId: r.buyerUserId,
  teamId: r.teamId,
  seasonId: r.seasonId,
  orderId: r.id,
  watermarkCode: r.watermarkCode,
  title: r.title,
  amount: r.amount,
  currency: r.currency,
  version: r.version,
  status:
    r.status === 'PAID'
      ? 'ACTIVE'
      : r.status === 'AWAITING_PAYMENT'
        ? 'PENDING_PAYMENT'
        : 'REVOKED',
  ...(r.paymentDeadlineAt ? { paymentDeadlineAt: r.paymentDeadlineAt.toISOString() } : {}),
});
@Injectable()
export class MarketOrders implements OnApplicationBootstrap {
  constructor(
    readonly access: MarketAccess,
    private readonly market: Market,
    private readonly env: Env,
    private readonly jobs: Jobs,
    private readonly platform: PlatformFinance,
  ) {
    jobs.register('market.orders.expire', () => this.expire());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('market.orders.expire', 600000);
  }
  private control<T>(p: Principal, fn: (tx: GraphTx) => Promise<T>) {
    if (p.typ === 'admin') return this.access.run(p, false, fn);
    return this.access.graph.db.client.$transaction(
      async (tx) => {
        await lockConfiguration(tx);
        await lockAccount(tx, p.id, { active: true, sessionId: p.sessionId });
        return fn(tx);
      },
      { isolationLevel: 'ReadCommitted', timeout: 30000 },
    );
  }
  async rate(tx: GraphTx, itemId: string, creatorId: string) {
    const creator = await this.access.profile(tx, creatorId),
      rules = await tx.revenueShareRule.findMany({
        where: {
          OR: [
            { level: 'PLATFORM', refId: 'PLATFORM' },
            { level: 'CREATOR_TYPE', refId: creator.ownerType },
            ...(creator.contractRef ? [{ level: 'CONTRACT', refId: creator.contractRef }] : []),
            { level: 'ITEM', refId: itemId },
          ],
        },
      });
    return (
      rules.sort(
        (a, b) =>
          ['PLATFORM', 'CREATOR_TYPE', 'CONTRACT', 'ITEM'].indexOf(b.level) -
          ['PLATFORM', 'CREATOR_TYPE', 'CONTRACT', 'ITEM'].indexOf(a.level),
      )[0]?.creatorRateBps ?? 7000
    );
  }
  async quote(
    tx: GraphTx,
    userId: string,
    id: string,
    input: MarketPurchaseInputDto,
    receipt?: Payment,
  ) {
    const item = await this.market.publicItem(tx, id);
    if (item.version !== input.itemVersion || item.price !== input.expectedAmount)
      throw new BizException('VERSION_CONFLICT');
    const buyer = await this.access.buyer(tx, userId, input.teamId, input.seasonId);
    await this.market.files(tx, item.fileIds as string[]);
    const creator = await this.access.profile(tx, item.creatorId, undefined, true);
    if (creator.ownerType === 'PERSON') {
      const person = await tx.person.findUniqueOrThrow({ where: { id: creator.ownerId } });
      // Serialize incoming revenue with the creator's account-deletion balance check.
      await tx.$queryRaw`SELECT id FROM users WHERE id=${person.userId} FOR UPDATE`;
      await this.access.profile(tx, creator.id, undefined, true);
    }
    if (
      item.price > 0 &&
      ((receipt?.channelMode ?? this.env.get('PAYMENT_MODE')) === 'MOCK'
        ? !creator.payoutRefCipher
        : !(receipt
            ? await this.platform.validReceiptAccount(tx, receipt, 'CREATOR', creator.id)
            : await this.platform.anyAccount(tx, 'CREATOR', creator.id)))
    )
      throw new BizException('INVALID_STATE_TRANSITION', 409, {
        reason: 'CREATOR_PAYOUT_NOT_READY',
      });
    return { item, buyer };
  }
  async consentValid(
    tx: GraphTx,
    userId: string,
    id: string | undefined,
    expected: {
      itemId: string;
      itemVersion: number;
      teamId: string;
      seasonId: string;
      amount: number;
      currency: string;
    },
    checkExpiry = true,
  ) {
    if (!id) return false;
    const consent = await tx.marketPurchaseConsent.findFirst({
      where: {
        id,
        childUserId: userId,
        status: 'APPROVED',
        ...(checkExpiry ? { expiresAt: { gt: new Date() } } : {}),
        ...expected,
      },
    });
    if (!consent) return false;
    const binding = await tx.guardianBinding.findFirst({
        where: {
          id: consent.bindingId,
          status: 'APPROVED',
          childUserId: userId,
          guardianUserId: consent.guardianUserId,
        },
      }),
      guardian = await tx.user.findUnique({ where: { id: consent.guardianUserId } });
    return !!binding && !!guardian && guardian.status === 'ACTIVE' && !policyMinor(guardian);
  }
  purchase(p: Principal, id: string, input: MarketPurchaseInputDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      if (this.env.get('PAYMENT_MODE') === 'OFF')
        throw new BizException('FEATURE_DISABLED', 503, {
          reason: 'MARKET_PAYMENT_PROVIDER_NOT_CONFIGURED',
        });
      const { item, buyer } = await this.quote(tx, p.id, id, input),
        expected = {
          itemId: id,
          itemVersion: item.version,
          teamId: input.teamId,
          seasonId: input.seasonId,
          amount: item.price,
          currency: item.currency,
        };
      if (
        buyer.guardianRequired &&
        !(await this.consentValid(tx, p.id, input.guardianConsentId, expected))
      )
        throw new BizException('POLICY_DENIED', 403, { reason: 'GUARDIAN_CONSENT_REQUIRED' });
      const existing = await tx.marketLicense.findFirst({
        where: {
          itemId: id,
          teamId: input.teamId,
          seasonId: input.seasonId,
          status: { in: ['AWAITING_PAYMENT', 'PAID', 'REFUNDING'] },
        },
      });
      if (existing) {
        if (existing.buyerUserId !== p.id)
          throw new BizException('INVALID_STATE_TRANSITION', 409, {
            reason: 'TEAM_LICENSE_ALREADY_EXISTS',
          });
        return marketLicenseView(existing);
      }
      requireOrderIntake(this.env.get('ORDER_INTAKE_CLOSED'), 'MARKET_ORDER');
      const policy = await this.access.policies.forScope(tx, 'market.commerce', {
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
        }),
        config = Object.fromEntries(policy.value.fields!.map((f) => [f.key, Number(f.value)])),
        creatorRateBps = await this.rate(tx, id, item.creatorId),
        row = await tx.marketLicense.create({
          data: {
            id: ulid(),
            ...expected,
            creatorId: item.creatorId,
            buyerUserId: p.id,
            title: item.title,
            fileIds: item.fileIds as Prisma.InputJsonValue,
            watermarkCode: 'XM-' + ulid(),
            creatorRateBps,
            feeRateBps: config.paymentFeeBps,
            guardianConsentId: buyer.guardianRequired ? input.guardianConsentId : null,
            status: item.price === 0 ? 'PAID' : 'AWAITING_PAYMENT',
            paidAt: item.price === 0 ? new Date() : null,
            paymentDeadlineAt:
              item.price === 0 ? null : new Date(Date.now() + config.paymentHours * 3600000),
          },
        });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'market.purchase',
        'market_licenses',
        row.id,
        null,
        { itemId: id, teamId: row.teamId, seasonId: row.seasonId, amount: row.amount },
      );
      return marketLicenseView(row);
    });
  }
  async resolve(tx: GraphTx, id: string, userId?: string) {
    const row = await tx.marketLicense.findFirst({
      where: { id, ...(userId ? { buyerUserId: userId } : {}) },
    });
    if (!row) throw new BizException('NOT_FOUND');
    return row.id;
  }
  async locked(tx: GraphTx, id: string, actor: OrderActor) {
    await lockConfiguration(tx);
    const first = await tx.marketLicense.findUnique({ where: { id } });
    if (!first) throw new BizException('NOT_FOUND');
    if (actor.type === 'USER') {
      if (first.buyerUserId !== actor.id) throw new BizException('NOT_FOUND');
      await lockAccount(tx, actor.id!, { active: true, sessionId: actor.sessionId });
      if (first.status === 'AWAITING_PAYMENT') await this.eligible(tx, first);
    }
    await tx.$queryRaw`SELECT id FROM market_licenses WHERE id=${id} FOR UPDATE`;
    const row = await tx.marketLicense.findUniqueOrThrow({ where: { id } });
    return { ...row, userId: row.buyerUserId };
  }
  async eligible(tx: GraphTx, r: MarketLicense, receipt?: Payment) {
    if (this.env.get('PAYMENT_MODE') === 'OFF') throw new BizException('FEATURE_DISABLED');
    const { buyer } = await this.quote(
      tx,
      r.buyerUserId,
      r.itemId,
      {
        itemVersion: r.itemVersion,
        expectedAmount: r.amount,
        teamId: r.teamId,
        seasonId: r.seasonId,
      },
      receipt,
    );
    if (
      buyer.guardianRequired &&
      !(await this.consentValid(tx, r.buyerUserId, r.guardianConsentId ?? undefined, {
        itemId: r.itemId,
        itemVersion: r.itemVersion,
        teamId: r.teamId,
        seasonId: r.seasonId,
        amount: r.amount,
        currency: r.currency,
      }))
    )
      throw new BizException('POLICY_DENIED', 403, { reason: 'GUARDIAN_CONSENT_REQUIRED' });
  }
  async authorizeReceipt(tx: GraphTx, r: MarketLicense, receipt?: Payment) {
    try {
      await this.eligible(tx, r, receipt);
      return true;
    } catch (e) {
      if (
        !(e instanceof BizException) ||
        ![
          'FORBIDDEN',
          'NOT_FOUND',
          'FEATURE_DISABLED',
          'POLICY_DENIED',
          'VERSION_CONFLICT',
          'INVALID_STATE_TRANSITION',
          'FILE_NOT_READY',
        ].includes(e.code)
      )
        throw e;
      await tx.marketLicense.updateMany({
        where: { id: r.id, status: 'AWAITING_PAYMENT' },
        data: { status: 'CANCELLED', version: { increment: 1 } },
      });
      return false;
    }
  }
  async paid(tx: GraphTx, id: string, paymentId: string, amount: number, currency: string) {
    const r = await tx.marketLicense.findUniqueOrThrow({ where: { id } });
    if (r.status !== 'AWAITING_PAYMENT' || r.amount !== amount || r.currency !== currency)
      throw new BizException('VALIDATION_FAILED');
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    await tx.marketLicense.update({
      where: { id },
      data: {
        status: 'PAID',
        paymentId,
        paidAt: new Date(),
        ...(payment.channelMode === 'MOCK'
          ? marketShares(amount, r.feeRateBps, r.creatorRateBps)
          : { fees: 0, creatorAmount: 0 }),
        version: { increment: 1 },
      },
    });
    await schoolNotice(
      tx,
      r.buyerUserId,
      'market_purchase',
      '授权已开通',
      '作品授权仅适用于所选乐团和赛季，可领取带授权水印的文件。',
      '/learn/market',
    );
  }
  async refundAllowed(tx: GraphTx, r: MarketLicense) {
    if (r.settlementId) {
      const settlement = await tx.creatorSettlement.findUnique({ where: { id: r.settlementId } });
      if (settlement?.status !== 'DRAFT')
        throw new BizException('INVALID_STATE_TRANSITION', 409, {
          reason: 'SETTLEMENT_ALREADY_APPROVED',
        });
    }
  }
  async refunded(tx: GraphTx, id: string, amount: number) {
    const r = await tx.marketLicense.findUniqueOrThrow({ where: { id } });
    if (r.status !== 'PAID' || r.amount !== amount)
      throw new BizException('INVALID_STATE_TRANSITION');
    await this.refundAllowed(tx, r);
    if (r.settlementId)
      await tx.creatorSettlement.update({
        where: { id: r.settlementId },
        data: {
          refunds: { increment: r.amount },
          fees: { decrement: r.fees },
          net: { decrement: r.amount - r.fees },
          creatorAmount: { decrement: r.creatorAmount },
          version: { increment: 1 },
        },
      });
    await tx.marketLicense.update({
      where: { id },
      data: {
        status: 'REFUNDED',
        fees: 0,
        creatorAmount: 0,
        refundedAt: new Date(),
        version: { increment: 1 },
      },
    });
  }
  list(p: Principal, q: PlanListQueryDto, studio = false) {
    return this.control(p, async (tx) => {
      const creators = studio
          ? (
              await tx.creatorProfile.findMany({
                where: await this.access.mine(tx, p),
                select: { id: true },
              })
            ).map((r) => r.id)
          : [],
        where: Prisma.MarketLicenseWhereInput = {
          ...(studio
            ? { creatorId: { in: creators }, paidAt: { not: null } }
            : p.typ === 'user'
              ? { buyerUserId: p.id }
              : {}),
          ...(q.status ? { status: q.status } : {}),
        },
        rows = await tx.marketLicense.findMany({
          where,
          orderBy: { id: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        });
      return pageResult(
        rows.map((r) =>
          studio
            ? {
                id: r.id,
                itemId: r.itemId,
                title: r.title,
                amount: r.amount,
                currency: r.currency,
                licenseId: r.id,
                soldAt: r.paidAt!.toISOString(),
              }
            : marketLicenseView(r),
        ),
        await tx.marketLicense.count({ where }),
        q,
      );
    });
  }
  get(p: Principal, id: string) {
    return this.control(p, async (tx) => {
      const row = await tx.marketLicense.findFirst({
        where: { id, ...(p.typ === 'user' ? { buyerUserId: p.id } : {}) },
      });
      if (!row) throw new BizException('NOT_FOUND');
      return marketLicenseView(row);
    });
  }
  async downloadable(tx: GraphTx, p: Principal, id: string) {
    if (p.typ !== 'user') throw new BizException('FORBIDDEN');
    const r = await tx.marketLicense.findFirst({
      where: { id, buyerUserId: p.id, status: 'PAID' },
    });
    if (!r) throw new BizException('NOT_FOUND');
    await this.access.buyer(tx, p.id, r.teamId, r.seasonId);
    const creator = await this.access.profile(tx, r.creatorId);
    if (creator.status !== 'ACTIVE') throw new BizException('FORBIDDEN');
    if (
      r.guardianConsentId &&
      !(await this.consentValid(
        tx,
        p.id,
        r.guardianConsentId,
        {
          itemId: r.itemId,
          itemVersion: r.itemVersion,
          teamId: r.teamId,
          seasonId: r.seasonId,
          amount: r.amount,
          currency: r.currency,
        },
        false,
      ))
    )
      throw new BizException('POLICY_DENIED', 403, { reason: 'GUARDIAN_CONSENT_REQUIRED' });
    if (
      r.paymentId &&
      !(await tx.payment.count({ where: { id: r.paymentId, status: 'PAID', exception: null } }))
    )
      throw new BizException('FORBIDDEN');
    return r;
  }
  private async consentView(tx: GraphTx, r: MarketPurchaseConsent) {
    const item = await tx.marketItem.findUnique({ where: { id: r.itemId } });
    return {
      id: r.id,
      childUserId: r.childUserId,
      guardianUserId: r.guardianUserId,
      itemId: r.itemId,
      itemVersion: r.itemVersion,
      title: item?.title ?? '已撤下的作品',
      teamId: r.teamId,
      seasonId: r.seasonId,
      amount: r.amount,
      currency: r.currency,
      status: r.status,
      expiresAt: r.expiresAt.toISOString(),
      version: r.version,
      createdAt: r.createdAt.toISOString(),
      updatedAt: (r.decidedAt ?? r.createdAt).toISOString(),
    };
  }
  requestConsent(p: Principal, id: string, input: MarketConsentInputDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const { item, buyer } = await this.quote(tx, p.id, id, input);
      if (!policyMinor(buyer.user)) throw new BizException('VALIDATION_FAILED');
      const binding = await tx.guardianBinding.findFirst({
        where: { childUserId: p.id, guardianUserId: input.guardianUserId, status: 'APPROVED' },
      });
      if (!binding) throw new BizException('FORBIDDEN');
      await this.access.adult(tx, binding.guardianUserId);
      const where = {
          childUserId: p.id,
          guardianUserId: input.guardianUserId,
          bindingId: binding.id,
          itemId: id,
          itemVersion: item.version,
          teamId: input.teamId,
          seasonId: input.seasonId,
          amount: item.price,
          currency: item.currency,
        },
        old = await tx.marketPurchaseConsent.findFirst({
          where: { ...where, status: 'PENDING', expiresAt: { gt: new Date() } },
        });
      if (old) return this.consentView(tx, old);
      const policy = await this.access.policies.forScope(tx, 'guardian.requests', {
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
        }),
        hours = Number(policy.value.fields!.find((f) => f.key === 'requestHours')!.value),
        row = await tx.marketPurchaseConsent.create({
          data: { id: ulid(), ...where, expiresAt: new Date(Date.now() + hours * 3600000) },
        });
      await schoolNotice(
        tx,
        row.guardianUserId,
        'guardian_consent',
        '创作者市场购买确认',
        `确认授权「${item.title.slice(0, 60)}」，金额 CNY ${(item.price / 100).toFixed(2)}。`,
        '/learn/children',
      );
      await this.access.graph.log(
        tx,
        p,
        actor,
        'market.consent.request',
        'market_purchase_consents',
        row.id,
        null,
        { itemId: id, amount: row.amount },
      );
      return this.consentView(tx, row);
    });
  }
  consents(p: Principal, q: PlanListQueryDto) {
    return this.control(p, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const where = { OR: [{ childUserId: p.id }, { guardianUserId: p.id }] },
        rows = await tx.marketPurchaseConsent.findMany({
          where,
          orderBy: { id: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        });
      return pageResult(
        await Promise.all(rows.map((r) => this.consentView(tx, r))),
        await tx.marketPurchaseConsent.count({ where }),
        q,
      );
    });
  }
  decideConsent(p: Principal, id: string, input: PlanDecisionDto, actor: AuditActor) {
    return this.control(p, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const r = await tx.marketPurchaseConsent.findFirst({ where: { id, guardianUserId: p.id } });
      if (!r) throw new BizException('NOT_FOUND');
      await this.access.adult(tx, p.id);
      if (r.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (!['PENDING', 'APPROVED'].includes(r.status))
        throw new BizException('INVALID_STATE_TRANSITION');
      if (input.decision === 'APPROVE') {
        if (r.status !== 'PENDING' || r.expiresAt <= new Date())
          throw new BizException('INVALID_STATE_TRANSITION');
        if (!(await tx.guardianBinding.count({ where: { id: r.bindingId, status: 'APPROVED' } })))
          throw new BizException('FORBIDDEN');
        await this.quote(tx, r.childUserId, r.itemId, {
          teamId: r.teamId,
          seasonId: r.seasonId,
          itemVersion: r.itemVersion,
          expectedAmount: r.amount,
        });
      }
      const status =
          input.decision === 'APPROVE'
            ? 'APPROVED'
            : r.status === 'APPROVED'
              ? 'REVOKED'
              : 'REJECTED',
        row = await tx.marketPurchaseConsent.update({
          where: { id },
          data: { status, decidedAt: new Date(), version: { increment: 1 } },
        });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'market.consent.decide',
        'market_purchase_consents',
        id,
        { status: r.status },
        { status },
      );
      return this.consentView(tx, row);
    });
  }
  cancel(p: Principal, id: string, version: number, actor: AuditActor) {
    return this.control(p, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const row = await tx.marketLicense.findFirst({ where: { id, buyerUserId: p.id } });
      if (!row) throw new BizException('NOT_FOUND');
      if (row.version !== version) throw new BizException('VERSION_CONFLICT');
      if (row.status !== 'AWAITING_PAYMENT') throw new BizException('INVALID_STATE_TRANSITION');
      await closePendingPayments(tx, 'MARKET_ORDER', id);
      const updated = await tx.marketLicense.update({
        where: { id },
        data: { status: 'CANCELLED', version: { increment: 1 } },
      });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'market.order.cancel',
        'market_licenses',
        id,
        { status: row.status },
        { status: updated.status },
      );
      return marketLicenseView(updated);
    });
  }
  async expire() {
    const db = this.access.graph.db.client,
      rows = await db.marketLicense.findMany({
        where: { status: 'AWAITING_PAYMENT', paymentDeadlineAt: { lte: new Date() } },
        select: { id: true },
        take: 100,
      });
    for (const row of rows)
      await db.$transaction(async (tx) => {
        await lockConfiguration(tx);
        const changed = await tx.marketLicense.updateMany({
          where: { id: row.id, status: 'AWAITING_PAYMENT', paymentDeadlineAt: { lte: new Date() } },
          data: { status: 'CANCELLED', version: { increment: 1 } },
        });
        if (changed.count) await closePendingPayments(tx, 'MARKET_ORDER', row.id);
      });
  }
}
