import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { Audit, AuditActor } from '../../common/audit';
import { decrypt } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Env } from '../../config/env';
import { CreatorSettlement, Prisma, RevenueShareRule } from '../../generated/prisma/client';
import { PlatformFinance } from '../../infra/platform-finance';
import { funding, PlatformPending } from '../../infra/platform-finance-types';
import { SettlementProviders } from '../../infra/settlement-provider';
import { Jobs } from '../../jobs/jobs';
import { Principal } from '../auth/sessions';
import { lockConfiguration } from '../site/configuration';
import { GraphTx } from './graph-access';
import { MarketAccess } from './market-access';
import {
  CreatorSettlementPatchDto,
  RevenueShareRuleInputDto,
  RevenueShareRulePatchDto,
} from './market.dto';
import { PlanDecisionDto, PlanListQueryDto, PlanVersionDto } from './shared.dto';
import { schoolNotice, schoolRecord } from './school-access';
export function closedMarketMonth(period: string, now = new Date()) {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(period)) throw new BizException('VALIDATION_FAILED');
  const start = new Date(period + '-01T00:00:00+08:00'),
    shift = new Date(+start + 8 * 3600000);
  shift.setUTCMonth(shift.getUTCMonth() + 1);
  const end = new Date(+shift - 8 * 3600000);
  if (end > now)
    throw new BizException('INVALID_STATE_TRANSITION', 422, { reason: 'MONTH_NOT_CLOSED' });
  return { start, end };
}
const ruleView = (r: RevenueShareRule) => ({
  ...schoolRecord(r),
  level: r.level,
  refId: r.refId,
  creatorRate: r.creatorRateBps / 10000,
});
const settlementView = (r: CreatorSettlement) => ({
  id: r.id,
  creatorId: r.creatorId,
  period: r.period,
  gross: r.gross,
  fees: r.fees,
  refunds: r.refunds,
  net: r.net,
  creatorAmount: r.creatorAmount,
  taxWithheld: r.taxWithheld,
  invoiceStatus: r.invoiceStatus,
  status: r.status,
  currency: r.currency,
  version: r.version,
  provider: r.provider,
  ...(r.reference ? { reference: r.reference } : {}),
  ...(r.invoiceRef ? { invoiceRef: r.invoiceRef } : {}),
  ...(r.paidAt ? { paidAt: r.paidAt.toISOString() } : {}),
});
@Injectable()
export class MarketRoyalties implements OnApplicationBootstrap {
  private readonly logger = new Logger(MarketRoyalties.name);
  constructor(
    private readonly access: MarketAccess,
    private readonly provider: SettlementProviders,
    private readonly env: Env,
    private readonly jobs: Jobs,
    private readonly platform: PlatformFinance,
    private readonly audit: Audit,
  ) {
    jobs.register('market.monthly', () => this.monthly());
    jobs.register('market.settlements', () => this.recover());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true') {
      await this.jobs.schedule('market.monthly', 3600000);
      await this.jobs.schedule('market.settlements', 60000);
    }
  }
  rules(p: Principal, q: PlanListQueryDto, id?: string) {
    return this.access.run(p, false, async (tx) => {
      if (id) {
        const row = await tx.revenueShareRule.findUnique({ where: { id } });
        if (!row) throw new BizException('NOT_FOUND');
        return ruleView(row);
      }
      const where = {
          ...(q.scopeType ? { level: q.scopeType } : {}),
          ...(q.scopeId ? { refId: q.scopeId } : {}),
        },
        rows = await tx.revenueShareRule.findMany({
          where,
          orderBy: { id: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        });
      return pageResult(rows.map(ruleView), await tx.revenueShareRule.count({ where }), q);
    });
  }
  saveRule(
    p: Principal,
    input: RevenueShareRuleInputDto | RevenueShareRulePatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.access.run(p, true, async (tx) => {
      const old = id ? await tx.revenueShareRule.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && old.version !== (input as RevenueShareRulePatchDto).version)
        throw new BizException('VERSION_CONFLICT');
      const level = input.level ?? old!.level,
        refId = input.refId ?? old!.refId,
        rate = input.creatorRate ?? old!.creatorRateBps / 10000;
      if (
        !refId.trim() ||
        (level === 'PLATFORM' && refId !== 'PLATFORM') ||
        (level === 'CREATOR_TYPE' && !['PERSON', 'ORG'].includes(refId)) ||
        (old && (old.level !== level || old.refId !== refId))
      )
        throw new BizException('VALIDATION_FAILED');
      if (level === 'ITEM' && !(await tx.marketItem.count({ where: { id: refId } })))
        throw new BizException('NOT_FOUND');
      if (
        !Number.isFinite(rate) ||
        rate < 0 ||
        rate > 1 ||
        Math.abs(rate * 10000 - Math.round(rate * 10000)) > 1e-6
      )
        throw new BizException('VALIDATION_FAILED');
      const duplicate = await tx.revenueShareRule.findFirst({
        where: { level, refId, ...(old ? { id: { not: old.id } } : {}) },
      });
      if (duplicate) throw new BizException('VERSION_CONFLICT');
      const data = { level, refId, creatorRateBps: Math.round(rate * 10000) },
        row = old
          ? await tx.revenueShareRule.update({
              where: { id: old.id },
              data: { ...data, version: { increment: 1 } },
            })
          : await tx.revenueShareRule.create({ data: { id: ulid(), ...data } });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'market.rule.save',
        'revenue_share_rules',
        row.id,
        old ? ruleView(old) : null,
        ruleView(row),
      );
      return ruleView(row);
    });
  }
  private async totals(tx: GraphTx, creatorId: string, period: string) {
    const { start, end } = closedMarketMonth(period),
      rows = await tx.marketLicense.findMany({
        where: {
          creatorId,
          paidAt: { gte: start, lt: end },
          amount: { gt: 0 },
          status: { in: ['PAID', 'REFUNDED'] },
        },
      });
    const payments = await tx.payment.findMany({
      where: { id: { in: rows.flatMap((r) => (r.paymentId ? [r.paymentId] : [])) } },
    });
    const byId = new Map(payments.map((p) => [p.id, p]));
    const modes = new Set(
      rows.map((r) => (byId.get(r.paymentId ?? '')?.channelMode === 'MOCK' ? 'MOCK' : 'NATIVE')),
    );
    if (modes.size > 1)
      throw new BizException('INVALID_STATE_TRANSITION', 409, {
        reason: 'MIXED_PAYMENT_MODES_REQUIRE_SEPARATE_RECONCILIATION',
      });
    for (const r of rows) {
      const payment = byId.get(r.paymentId ?? '');
      if (!payment || (payment.channelMode !== 'MOCK' && !funding(payment)))
        throw new BizException('INVALID_STATE_TRANSITION', 409, {
          reason: 'PLATFORM_PAYMENT_SNAPSHOT_REQUIRED',
        });
      if (
        payment.channelMode !== 'MOCK' &&
        r.status === 'PAID' &&
        (payment.channelFeeAmount === null || payment.channelFeeAmount !== r.fees)
      )
        throw new BizException('INVALID_STATE_TRANSITION', 409, {
          reason: 'WAITING_FOR_ACTUAL_CHANNEL_FEES',
        });
    }
    const provider = modes.has('NATIVE') ? 'NATIVE' : 'MOCK';
    let gross = 0,
      fees = 0,
      refunds = 0,
      creatorAmount = 0;
    for (const r of rows) {
      gross += r.amount;
      if (r.status === 'REFUNDED') refunds += r.amount;
      else {
        fees += r.fees;
        creatorAmount += r.creatorAmount;
      }
    }
    const net = gross - fees - refunds;
    if (
      [gross, fees, refunds, net, creatorAmount].some(
        (n) => !Number.isSafeInteger(n) || n < 0 || n > 2147483647,
      )
    )
      throw new BizException('VALIDATION_FAILED', 400, {
        reason: 'SETTLEMENT_AMOUNT_OUT_OF_RANGE',
      });
    return { rows, values: { gross, fees, refunds, net, creatorAmount, provider } };
  }
  private async buildTx(tx: GraphTx, period: string) {
    const { start, end } = closedMarketMonth(period),
      creators = await tx.marketLicense.findMany({
        where: {
          paidAt: { gte: start, lt: end },
          amount: { gt: 0 },
          status: { in: ['PAID', 'REFUNDED'] },
        },
        select: { creatorId: true },
        distinct: ['creatorId'],
      }),
      ids: string[] = [];
    for (const { creatorId } of creators) {
      const old = await tx.creatorSettlement.findUnique({
        where: { creatorId_period: { creatorId, period } },
      });
      if (old && old.status !== 'DRAFT') {
        ids.push(old.id);
        continue;
      }
      const { rows, values } = await this.totals(tx, creatorId, period);
      if (!rows.length) continue;
      if (
        old &&
        Object.entries(values).every(([k, v]) => old[k as keyof typeof values] === v) &&
        rows.every((r) => r.settlementId === old.id)
      ) {
        ids.push(old.id);
        continue;
      }
      const row = old
        ? await tx.creatorSettlement.update({
            where: { id: old.id },
            data: { ...values, version: { increment: 1 } },
          })
        : await tx.creatorSettlement.create({
            data: { id: ulid(), creatorId, period, ...values, requestNo: ulid() },
          });
      await tx.marketLicense.updateMany({
        where: { id: { in: rows.map((r) => r.id) } },
        data: { settlementId: row.id },
      });
      ids.push(row.id);
    }
    return ids;
  }
  async build(p: Principal, period: string, actor: AuditActor) {
    await this.access.run(p, true, async () => undefined);
    await this.reconcileFees(period);
    return this.access.run(p, true, async (tx) => {
      const ids = await this.buildTx(tx, period);
      await this.access.graph.log(
        tx,
        p,
        actor,
        'market.settlement.build',
        'creator_settlements',
        period,
        null,
        { count: ids.length },
      );
      return (await tx.creatorSettlement.findMany({ where: { id: { in: ids } } })).map(
        settlementView,
      );
    });
  }
  list(p: Principal, q: PlanListQueryDto, id?: string) {
    return this.access.run(p, false, async (tx) => {
      const creators =
          p.typ === 'user'
            ? (
                await tx.creatorProfile.findMany({
                  where: await this.access.mine(tx, p),
                  select: { id: true },
                })
              ).map((r) => r.id)
            : null,
        where: Prisma.CreatorSettlementWhereInput = {
          ...(creators ? { creatorId: { in: creators } } : {}),
          ...(q.status ? { status: q.status } : {}),
        };
      if (id) {
        const row = await tx.creatorSettlement.findFirst({ where: { id, ...where } });
        if (!row) throw new BizException('NOT_FOUND');
        return settlementView(row);
      }
      const rows = await tx.creatorSettlement.findMany({
        where,
        orderBy: { id: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      });
      return pageResult(rows.map(settlementView), await tx.creatorSettlement.count({ where }), q);
    });
  }
  patch(p: Principal, id: string, input: CreatorSettlementPatchDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      const old = await tx.creatorSettlement.findUnique({ where: { id } });
      if (!old) throw new BizException('NOT_FOUND');
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (
        old.status !== 'DRAFT' ||
        input.taxWithheld > old.creatorAmount ||
        (old.provider === 'NATIVE' && input.taxWithheld !== 0) ||
        (input.invoiceStatus === 'RECEIVED' && !input.invoiceRef?.trim())
      )
        throw new BizException('VALIDATION_FAILED');
      const row = await tx.creatorSettlement.update({
        where: { id },
        data: {
          taxWithheld: input.taxWithheld,
          invoiceStatus: input.invoiceStatus,
          invoiceRef: input.invoiceRef ?? null,
          version: { increment: 1 },
        },
      });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'market.settlement.tax',
        'creator_settlements',
        id,
        { taxWithheld: old.taxWithheld, invoiceStatus: old.invoiceStatus },
        { taxWithheld: row.taxWithheld, invoiceStatus: row.invoiceStatus },
      );
      return settlementView(row);
    });
  }
  approve(p: Principal, id: string, input: PlanDecisionDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      const old = await tx.creatorSettlement.findUnique({ where: { id } });
      if (!old) throw new BizException('NOT_FOUND');
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (old.status !== 'DRAFT') throw new BizException('INVALID_STATE_TRANSITION');
      const { rows, values } = await this.totals(tx, old.creatorId, old.period);
      if (old.provider === 'NATIVE' && old.taxWithheld !== 0)
        throw new BizException('INVALID_STATE_TRANSITION', 409, {
          reason: 'NATIVE_TAX_WITHHOLDING_REQUIRES_SEPARATE_PRODUCT',
        });
      if (old.taxWithheld > values.creatorAmount) throw new BizException('VALIDATION_FAILED');
      const pending = await tx.payment.count({
        where: {
          businessType: 'MARKET_ORDER',
          businessId: { in: rows.map((r) => r.id) },
          status: 'REFUNDING',
        },
      });
      if (pending)
        throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'REFUND_IN_PROGRESS' });
      const status = input.decision === 'APPROVE' ? 'APPROVED' : 'DRAFT',
        row = await tx.creatorSettlement.update({
          where: { id },
          data: { ...values, status, version: { increment: 1 } },
        });
      await tx.marketLicense.updateMany({
        where: { id: { in: rows.map((r) => r.id) } },
        data: { settlementId: id },
      });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'market.settlement.approve',
        'creator_settlements',
        id,
        { status: old.status },
        { status, reason: input.reason ?? '' },
      );
      return settlementView(row);
    });
  }
  async pay(p: Principal, id: string, input: PlanVersionDto, actor: AuditActor) {
    const native = await this.access.run(p, true, async (tx) => {
      const old = await tx.creatorSettlement.findUnique({ where: { id } });
      if (!old) throw new BizException('NOT_FOUND');
      if (old.provider !== 'NATIVE' || old.status === 'PAID') return false;
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (!['APPROVED', 'PROCESSING', 'UNCERTAIN'].includes(old.status) || old.taxWithheld !== 0)
        throw new BizException('INVALID_STATE_TRANSITION', 409, {
          reason: 'NATIVE_SETTLEMENT_NOT_READY',
        });
      await this.access.profile(tx, old.creatorId, undefined, true);
      await tx.creatorSettlement.update({
        where: { id },
        data: { status: 'PROCESSING', version: { increment: 1 } },
      });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'market.settlement.start',
        'creator_settlements',
        id,
        { status: old.status },
        { status: 'PROCESSING' },
      );
      return true;
    });
    if (native) {
      await this.payNative(id);
      return settlementView(
        await this.access.graph.db.client.creatorSettlement.findUniqueOrThrow({ where: { id } }),
      );
    }
    return this.access.run(p, true, async (tx) => {
      const old = await tx.creatorSettlement.findUnique({ where: { id } });
      if (!old) throw new BizException('NOT_FOUND');
      if (old.status === 'PAID') return settlementView(old);
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (
        old.status !== 'APPROVED' ||
        old.provider !== 'MOCK' ||
        this.provider.adapter.name !== 'MOCK'
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      const creator = await this.access.profile(tx, old.creatorId, undefined, true);
      if (!creator.payoutRefCipher) throw new BizException('INVALID_STATE_TRANSITION');
      const amount = old.creatorAmount - old.taxWithheld,
        result = await this.provider.adapter.payout({
          requestNo: old.requestNo,
          accountRef: decrypt(creator.payoutRefCipher, this.env),
          amount,
          currency: old.currency,
        });
      if (result.amount !== amount || result.currency !== old.currency)
        throw new BizException('VALIDATION_FAILED');
      const row = await tx.creatorSettlement.update({
        where: { id },
        data: {
          status: 'PAID',
          reference: result.reference,
          paidAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'market.settlement.paid',
        'creator_settlements',
        id,
        { status: old.status },
        { status: 'PAID', amount, reference: row.reference },
      );
      if (creator.ownerType === 'PERSON') {
        const person = await tx.person.findUnique({ where: { id: creator.ownerId } });
        if (person?.userId)
          await schoolNotice(
            tx,
            person.userId,
            'creator_settlement',
            '创作者结算已处理',
            '本月结算由模拟适配器处理，不代表真实资金到账。',
            '/learn/studio',
          );
      }
      return settlementView(row);
    });
  }
  private async reconcileFees(period: string) {
    const { start, end } = closedMarketMonth(period),
      db = this.access.graph.db.client;
    let cursor: string | undefined;
    while (true) {
      const rows = await db.marketLicense.findMany({
        where: { paidAt: { gte: start, lt: end }, status: 'PAID', amount: { gt: 0 } },
        orderBy: { id: 'asc' },
        take: 100,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      if (!rows.length) break;
      const payments = await db.payment.findMany({
        where: {
          id: { in: rows.flatMap((r) => (r.paymentId ? [r.paymentId] : [])) },
          channelMode: { not: 'MOCK' },
          status: 'PAID',
        },
      });
      for (const payment of payments) {
        try {
          const fee = await this.platform.fee(payment),
            license = rows.find((r) => r.paymentId === payment.id)!;
          const creatorAmount = Math.floor(
            ((license.amount - fee) * license.creatorRateBps + 5000) / 10000,
          );
          if (license.fees === fee && license.creatorAmount === creatorAmount) continue;
          await db.$transaction(async (tx) => {
            await lockConfiguration(tx);
            const current = await tx.marketLicense.findUniqueOrThrow({ where: { id: license.id } });
            if (current.status !== 'PAID') return;
            if (
              current.settlementId &&
              (
                await tx.creatorSettlement.findUniqueOrThrow({
                  where: { id: current.settlementId },
                })
              ).status !== 'DRAFT'
            )
              throw new PlatformPending('APPROVED_STATEMENT_REQUIRES_RECONCILIATION');
            await tx.marketLicense.update({
              where: { id: current.id },
              data: { fees: fee, creatorAmount, version: { increment: 1 } },
            });
          });
        } catch (error) {
          this.logger.warn(
            'Fee reconciliation pending for ' +
              payment.id +
              ': ' +
              (error instanceof PlatformPending ? error.reason : 'CHANNEL_NOT_RECONCILED'),
          );
        }
      }
      cursor = rows[rows.length - 1].id;
      if (rows.length < 100) break;
    }
  }
  private async payNative(id: string) {
    const db = this.access.graph.db.client,
      old = await db.creatorSettlement.findUniqueOrThrow({ where: { id } });
    if (old.provider !== 'NATIVE' || !['PROCESSING', 'UNCERTAIN'].includes(old.status)) return;
    let complete = true;
    try {
      const licenses = await db.marketLicense.findMany({
        where: { settlementId: id, status: 'PAID', amount: { gt: 0 } },
      });
      if (
        old.taxWithheld !== 0 ||
        licenses.reduce((n, r) => n + r.creatorAmount, 0) !== old.creatorAmount
      )
        throw new PlatformPending('MONTHLY_TOTAL_REQUIRES_RECONCILIATION');
      for (const license of licenses) {
        const payment = license.paymentId
          ? await db.payment.findUnique({ where: { id: license.paymentId } })
          : null;
        if (
          !payment ||
          !funding(payment) ||
          payment.channelFeeAmount === null ||
          payment.channelFeeAmount !== license.fees
        )
          throw new PlatformPending('WAITING_FOR_ACTUAL_CHANNEL_FEES');
        // Each original order pays its commission once. This statement never makes a second aggregate transfer.
        const result = await this.platform.settle(
          payment.id,
          license.amount - license.fees - license.creatorAmount,
          license.fees,
        );
        if (result.status !== 'SUCCEEDED') complete = false;
      }
    } catch (error) {
      complete = false;
      await db.creatorSettlement.updateMany({
        where: { id, status: { in: ['PROCESSING', 'UNCERTAIN'] } },
        data: { status: 'UNCERTAIN' },
      });
      this.logger.warn(
        'Native creator settlement pending: ' +
          id +
          ': ' +
          (error instanceof PlatformPending ? error.reason : 'PROVIDER_RESULT_UNKNOWN'),
      );
    }
    if (!complete) return;
    await db.$transaction(async (tx) => {
      await lockConfiguration(tx);
      const changed = await tx.creatorSettlement.updateMany({
        where: { id, provider: 'NATIVE', status: { in: ['PROCESSING', 'UNCERTAIN'] } },
        data: {
          status: 'PAID',
          reference: 'original-payments:' + id,
          paidAt: new Date(),
          version: { increment: 1 },
        },
      });
      if (!changed.count) return;
      await this.audit.write(
        {
          adminId: null,
          ip: '',
          ua: 'Authorized creator settlement worker',
          action: 'market.settlement.paid',
          resourceType: 'creator_settlements',
          resourceId: id,
          after: { status: 'PAID', provider: 'NATIVE', amount: old.creatorAmount },
        },
        tx,
      );
    });
  }
  async recover() {
    const db = this.access.graph.db.client;
    for (const row of await db.creatorSettlement.findMany({
      where: { provider: 'NATIVE', status: { in: ['PROCESSING', 'UNCERTAIN'] } },
      orderBy: { updatedAt: 'asc' },
      take: 20,
    }))
      await this.payNative(row.id);
  }
  async monthly() {
    const date = new Date(Date.now() + 8 * 3600000);
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() - 1);
    const period = date.toISOString().slice(0, 7);
    if (
      !(await this.access.graph.db.client.featureFlag.findUnique({ where: { key: 'market' } }))
        ?.enabled
    )
      return;
    await this.reconcileFees(period);
    await this.access.graph.db.client.$transaction(
      async (tx) => {
        await lockConfiguration(tx);
        if ((await tx.featureFlag.findUnique({ where: { key: 'market' } }))?.enabled)
          await this.buildTx(tx, period);
      },
      { timeout: 30000 },
    );
  }
}
