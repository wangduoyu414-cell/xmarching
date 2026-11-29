import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { decrypt } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Env } from '../../config/env';
import { CreatorSettlement, Prisma, RevenueShareRule } from '../../generated/prisma/client';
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
  constructor(
    private readonly access: MarketAccess,
    private readonly provider: SettlementProviders,
    private readonly env: Env,
    private readonly jobs: Jobs,
  ) {
    jobs.register('market.monthly', () => this.monthly());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true') await this.jobs.schedule('market.monthly', 3600000);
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
    return { rows, values: { gross, fees, refunds, net, creatorAmount } };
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
  build(p: Principal, period: string, actor: AuditActor) {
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
  pay(p: Principal, id: string, input: PlanVersionDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      const old = await tx.creatorSettlement.findUnique({ where: { id } });
      if (!old) throw new BizException('NOT_FOUND');
      if (old.status === 'PAID') return settlementView(old);
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (
        old.status !== 'APPROVED' ||
        this.env.get('PAYMENT_MODE') !== 'MOCK' ||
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
  async monthly() {
    const date = new Date(Date.now() + 8 * 3600000);
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() - 1);
    const period = date.toISOString().slice(0, 7);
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
