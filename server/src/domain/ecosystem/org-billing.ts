import { Env } from '../../config/env';
import { requireOrderIntake } from '../orders/intake';
import { requireStudentName } from '../auth/account-state';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import Decimal from 'decimal.js';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { OrgPlan, OrgPromotion, OrgSubscription, Prisma } from '../../generated/prisma/client';
import { Jobs } from '../../jobs/jobs';
import { Providers } from '../../infra/providers';
import { Principal } from '../auth/sessions';
import { lockAccount } from '../auth/account-state';
import { OrderActor } from '../orders/orders';
import { requireOffline, closePendingPayments } from '../payments/online-boundary';
import { checkedAmount } from '../registrations/quotes';
import { Prices } from '../site/prices';
import { lockConfiguration } from '../site/configuration';
import { Files } from '../files/files';
import { GraphAccess, GraphTx } from './graph-access';
import { activeRoles } from './identity';
import { EcosystemPolicies, policyMinor } from './policies';
import { EcosystemOperations } from './operations';
import { businessDate } from '../site/settings';
import { schoolNotice, schoolRecord, schoolName } from './school-access';
import { ConfirmOfflineInputDto, PlanListQueryDto } from './shared.dto';
import {
  OrgBenefitsDto,
  OrgInvoiceRequestInputDto,
  OrgPlanInputDto,
  OrgPlanPatchDto,
  OrgPromotionInputDto,
  OrgPromotionPatchDto,
  OrgSubscriptionInputDto,
  InvoiceIssueInputDto,
  OrgQueryDto,
  OrgOfflineRefundDto,
} from './organizations.dto';
import { inQuietHours, shanghaiClock } from './ops-digests';

export const orgPlanView = (r: OrgPlan) => ({
  ...schoolRecord(r),
  code: r.code,
  name: r.name,
  annualPrice: r.annualPrice,
  currency: r.currency,
  benefits: r.benefits,
  enabled: r.enabled,
  sort: r.sort,
});
const promotionView = (r: OrgPromotion) => ({
  ...schoolRecord(r),
  name: r.name,
  kind: r.kind,
  value: Number(r.value),
  durationMonths: r.durationMonths,
  joinFrom: r.joinFrom.toISOString(),
  joinTo: r.joinTo.toISOString(),
  orgTypes: r.orgTypes,
  regionCodes: r.regionCodes,
  foundingPartnerOnly: r.foundingPartnerOnly,
  autoApply: r.autoApply,
  priority: r.priority,
  enabled: r.enabled,
});
export function orgPrice(
  annualPrice: number,
  promotion?: Pick<OrgPromotion, 'kind' | 'value' | 'durationMonths'>,
) {
  const months = promotion?.durationMonths ?? 12,
    listPrice = checkedAmount(new Decimal(annualPrice).mul(months).div(12).round());
  const payAmount = !promotion
    ? listPrice
    : promotion.kind === 'FREE'
      ? 0
      : promotion.kind === 'FIXED_PRICE'
        ? checkedAmount(promotion.value)
        : checkedAmount(new Decimal(listPrice).mul(promotion.value).round());
  return { months, listPrice, payAmount };
}
export function orgMonthEnd(start: Date, months: number) {
  const result = new Date(start),
    day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  result.setUTCDate(
    Math.min(
      day,
      new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate(),
    ),
  );
  return result;
}
export async function effectiveOrgSubscription(tx: GraphTx, orgId: string, now = new Date()) {
  return tx.orgSubscription.findFirst({
    where: {
      orgId,
      paidAt: { not: null },
      status: { in: ['ACTIVE', 'GRACE'] },
      startAt: { lte: now },
      graceUntil: { gt: now },
    },
    orderBy: { endAt: 'desc' },
  });
}
export async function orgMembershipStatus(tx: GraphTx, orgId: string, now = new Date()) {
  const active = await effectiveOrgSubscription(tx, orgId, now);
  return active
    ? active.endAt > now
      ? 'ACTIVE'
      : 'GRACE'
    : (await tx.orgSubscription.count({
          where: {
            orgId,
            paidAt: { not: null },
            status: { not: 'CANCELLED' },
            startAt: { lte: now },
          },
        }))
      ? 'EXPIRED'
      : 'NONE';
}
export async function recordOrgView(
  tx: GraphTx,
  orgId: string,
  metric: 'org_profile_views' | 'org_product_views',
) {
  const date = new Date(businessDate() + 'T00:00:00Z'),
    key = { metric, scope: orgId, date, seasonYear: 0 };
  await tx.metricSnapshot.upsert({
    where: { metric_scope_date_seasonYear: key },
    create: { id: ulid(), ...key, value: 1 },
    update: { value: { increment: 1 }, computedAt: new Date() },
  });
}
export const subscriptionView = (r: OrgSubscription) => ({
  ...schoolRecord(r),
  orgId: r.orgId,
  planId: r.planId,
  ...(r.promotionId ? { promotionId: r.promotionId } : {}),
  status: r.status,
  startAt: r.startAt.toISOString(),
  endAt: r.endAt.toISOString(),
  graceUntil: r.graceUntil.toISOString(),
  listPrice: r.listPrice,
  payAmount: r.payAmount,
  amountBase: r.amountBase,
  currency: r.currency,
  ...(r.paymentId ? { paymentId: r.paymentId } : {}),
  paidOffline: r.paidOffline,
  paymentDeadlineAt: r.paymentDeadlineAt.toISOString(),
  ...(r.paidAt ? { paidAt: r.paidAt.toISOString() } : {}),
  benefits: (r.snapshot as { benefits?: unknown }).benefits,
});

@Injectable()
export class OrgBilling implements OnApplicationBootstrap {
  constructor(
    private readonly env: Env,
    readonly access: GraphAccess,
    private readonly policies: EcosystemPolicies,
    private readonly prices: Prices,
    private readonly jobs: Jobs,
    private readonly ops: EcosystemOperations,
    private readonly files: Files,
    private readonly providers: Providers,
  ) {
    jobs.register('org.subscriptions.tick', () => this.tick());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('org.subscriptions.tick', 3600000);
  }
  run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.access.run(p, fn, 'ecosystem_organizations', write, 'organizations');
  }
  async config(tx: GraphTx) {
    const p = await this.policies.forScope(tx, 'org.subscription', {
      scopeType: 'PLATFORM',
      scopeId: 'PLATFORM',
    });
    return Object.fromEntries(p.value.fields!.map((f) => [f.key, Number(f.value)])) as {
      graceDays: number;
      paymentHours: number;
      firstReminderDays: number;
      secondReminderDays: number;
      lastReminderDays: number;
    };
  }
  async authorize(tx: GraphTx, p: Principal, orgId: string, manage = true) {
    const org = await tx.organization.findFirst({
      where: { id: orgId, deletedAt: null, mergedIntoId: null },
    });
    if (!org) throw new BizException('NOT_FOUND');
    if (p.typ === 'admin') return org;
    if (
      !(await this.access.orgAllowed(tx, p, orgId)) &&
      (manage || !(await tx.orgMember.count({ where: { orgId, userId: p.id, status: 'ACTIVE' } })))
    )
      throw new BizException('FORBIDDEN');
    if (manage) {
      const user = await tx.user.findUniqueOrThrow({ where: { id: p.id } });
      if (user.status !== 'ACTIVE' || policyMinor(user)) throw new BizException('FORBIDDEN');
    }
    return org;
  }
  async entitlement(tx: GraphTx, orgId: string) {
    const r = await effectiveOrgSubscription(tx, orgId);
    if (!r) throw new BizException('MEMBERSHIP_REQUIRED', 403);
    return (r.snapshot as unknown as { benefits: OrgBenefitsDto }).benefits;
  }
  private async quote(tx: GraphTx, plan: OrgPlan, orgId?: string, promotionId?: string) {
    const org = orgId ? await tx.organization.findUniqueOrThrow({ where: { id: orgId } }) : null;
    const first = orgId
        ? !(await tx.orgSubscription.count({ where: { orgId, paidAt: { not: null } } }))
        : true,
      now = new Date();
    const promotions = first
      ? (
          await tx.orgPromotion.findMany({
            where: { enabled: true, autoApply: true, joinFrom: { lte: now }, joinTo: { gt: now } },
            orderBy: [{ priority: 'desc' }, { id: 'asc' }],
          })
        ).filter((r) => {
          const types = r.orgTypes as string[],
            regions = r.regionCodes as string[];
          return (
            (!types.length || (!!org && types.includes(org.type))) &&
            (!regions.length || (!!org && regions.some((v) => org.regionCode.startsWith(v)))) &&
            (!r.foundingPartnerOnly ||
              (!!org?.foundingPartner &&
                (!org.foundingPartnerUntil || org.foundingPartnerUntil > now)))
          );
        })
      : [];
    const selected = promotionId ? promotions.find((r) => r.id === promotionId) : promotions[0];
    if (promotionId && !selected)
      throw new BizException('VALIDATION_FAILED', 409, { reason: 'PROMOTION_UNAVAILABLE' });
    const price = orgPrice(plan.annualPrice, selected);
    const charging = (
      await this.policies.forScope(tx, 'org.membershipCharging', {
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
      })
    ).value.boolean;
    return { ...price, payAmount: charging ? price.payAmount : 0, promotion: selected, promotions };
  }
  plans(p: Principal | undefined, q: OrgQueryDto, id?: string) {
    const read = async (tx: GraphTx) => {
      if (!p) await this.access.feature(tx, 'organizations');
      if (q.orgId) {
        if (!p) throw new BizException('UNAUTHENTICATED');
        await this.authorize(tx, p, q.orgId);
      }
      const where = {
        ...(id ? { id } : {}),
        ...(p?.typ === 'admin' ? {} : { enabled: true }),
        ...(q.q ? { OR: [{ name: { contains: q.q } }, { code: { contains: q.q } }] } : {}),
      };
      const rows = await tx.orgPlan.findMany({
        where,
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
        ...(id ? {} : { skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      });
      if (id) {
        if (!rows[0]) throw new BizException('NOT_FOUND');
        return orgPlanView(rows[0]);
      }
      return pageResult(
        await Promise.all(
          rows.map(async (r) => {
            if (p?.typ === 'admin') return orgPlanView(r);
            const offer = await this.quote(tx, r, q.orgId);
            return {
              plan: orgPlanView(r),
              promotions: offer.promotions.map(promotionView),
              payableAmount: offer.payAmount,
              durationMonths: offer.months,
              ...(offer.promotion ? { appliedPromotionId: offer.promotion.id } : {}),
            };
          }),
        ),
        await tx.orgPlan.count({ where }),
        q,
      );
    };
    return p ? this.run(p, false, read) : this.access.db.client.$transaction(read);
  }
  savePlan(p: Principal, input: OrgPlanInputDto | OrgPlanPatchDto, actor: AuditActor, id?: string) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = id ? await tx.orgPlan.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && old.version !== (input as OrgPlanPatchDto).version)
        throw new BizException('VERSION_CONFLICT');
      const v = { ...old, ...input } as OrgPlanInputDto;
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(v.code) || (old && old.code !== v.code))
        throw new BizException('VALIDATION_FAILED');
      checkedAmount(v.annualPrice);
      if (!(await tx.currency.count({ where: { code: v.currency, enabled: true } })))
        throw new BizException('CURRENCY_NOT_SUPPORTED');
      for (const value of [
        v.benefits.monthlyQuotes,
        v.benefits.products,
        v.benefits.weeklyBrandPosts,
        v.benefits.memberSeats,
      ])
        if (!Number.isSafeInteger(value) || value < 0 || value > 100000)
          throw new BizException('VALIDATION_FAILED');
      if (v.benefits.memberSeats < 1) throw new BizException('VALIDATION_FAILED');
      const data = {
        code: v.code,
        name: schoolName(v.name),
        annualPrice: v.annualPrice,
        currency: v.currency,
        benefits: v.benefits as unknown as Prisma.InputJsonValue,
        enabled: v.enabled,
        sort: v.sort,
      };
      const row = old
        ? await tx.orgPlan.update({ where: { id }, data: { ...data, version: { increment: 1 } } })
        : await tx.orgPlan.create({ data: { ...data, id: ulid() } });
      await this.access.log(tx, p, actor, 'org.plan_save', 'org_plans', row.id, old, row);
      return orgPlanView(row);
    });
  }
  promotions(p: Principal, q: PlanListQueryDto, id?: string) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const where = { ...(id ? { id } : {}), ...(q.q ? { name: { contains: q.q } } : {}) };
      const rows = await tx.orgPromotion.findMany({
        where,
        orderBy: [{ priority: 'desc' }, { id: 'asc' }],
        skip: id ? 0 : (q.page - 1) * q.pageSize,
        take: id ? 1 : q.pageSize,
      });
      if (id) {
        if (!rows[0]) throw new BizException('NOT_FOUND');
        return promotionView(rows[0]);
      }
      return pageResult(rows.map(promotionView), await tx.orgPromotion.count({ where }), q);
    });
  }
  savePromotion(
    p: Principal,
    input: OrgPromotionInputDto | OrgPromotionPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = id ? await tx.orgPromotion.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && old.version !== (input as OrgPromotionPatchDto).version)
        throw new BizException('VERSION_CONFLICT');
      const v = { ...old, ...input } as OrgPromotionInputDto,
        from = new Date(v.joinFrom),
        to = new Date(v.joinTo),
        value = Number(v.value);
      if (
        from >= to ||
        v.durationMonths < 1 ||
        v.durationMonths > 120 ||
        value < 0 ||
        value > 2147483647 ||
        (v.kind === 'DISCOUNT_RATE' && value > 1) ||
        (v.kind === 'FIXED_PRICE' && !Number.isSafeInteger(value))
      )
        throw new BizException('VALIDATION_FAILED');
      const data = {
        name: schoolName(v.name),
        kind: v.kind,
        value: v.kind === 'FREE' ? 0 : value,
        durationMonths: v.durationMonths,
        joinFrom: from,
        joinTo: to,
        orgTypes: v.orgTypes,
        regionCodes: v.regionCodes,
        foundingPartnerOnly: v.foundingPartnerOnly,
        autoApply: v.autoApply,
        priority: v.priority,
        enabled: v.enabled,
      };
      const row = old
        ? await tx.orgPromotion.update({
            where: { id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.orgPromotion.create({ data: { id: ulid(), ...data } });
      await this.access.log(tx, p, actor, 'org.promotion_save', 'org_promotions', row.id, old, row);
      return promotionView(row);
    });
  }
  async subscribe(p: Principal, orgId: string, input: OrgSubscriptionInputDto, actor: AuditActor) {
    const result = await this.run(p, true, async (tx) => {
      const org = await this.authorize(tx, p, orgId);
      if (p.typ !== 'user' || org.claimStatus !== 'CLAIMED') throw new BizException('FORBIDDEN');
      const pending = await tx.orgSubscription.findUnique({ where: { pendingKey: orgId } });
      if (pending) {
        if (pending.paymentDeadlineAt > new Date())
          throw new BizException('INVALID_STATE_TRANSITION', 409, {
            reason: 'PENDING_SUBSCRIPTION',
            id: pending.id,
          });
        await this.cancelTx(tx, pending);
      }
      const plan = await tx.orgPlan.findUnique({ where: { id: input.planId } });
      if (!plan?.enabled) throw new BizException('NOT_FOUND');
      const offer = await this.quote(tx, plan, orgId, input.promotionId),
        config = await this.config(tx);
      if (offer.payAmount !== input.expectedAmount)
        throw new BizException('VALIDATION_FAILED', 409, {
          reason: 'PRICE_CHANGED',
          amount: offer.payAmount,
          currency: plan.currency,
        });
      const existing = await tx.orgSubscription.findFirst({
        where: {
          orgId,
          paidAt: { not: null },
          status: { in: ['ACTIVE', 'GRACE'] },
          endAt: { gt: new Date() },
        },
        orderBy: { endAt: 'desc' },
      });
      if (!offer.payAmount && existing)
        throw new BizException('INVALID_STATE_TRANSITION', 409, {
          reason: 'FREE_SUBSCRIPTION_ALREADY_ACTIVE',
          id: existing.id,
        });
      const now = new Date(),
        startAt = existing?.endAt ?? now,
        endAt = orgMonthEnd(startAt, offer.months);
      let amountBase = offer.payAmount;
      if (plan.currency !== 'CNY') {
        const currency = await tx.currency.findUniqueOrThrow({ where: { code: plan.currency } }),
          { snapshot } = await this.prices.snapshot(tx),
          rate = (snapshot.rates as Record<string, string>)[plan.currency];
        if (!rate) throw new BizException('UPSTREAM_UNAVAILABLE');
        amountBase = checkedAmount(
          new Decimal(offer.payAmount)
            .div(new Decimal(10).pow(currency.exponent))
            .div(rate)
            .mul(100)
            .round(),
        );
      }
      if (offer.payAmount > 0)
        requireOrderIntake(this.env.get('ORDER_INTAKE_CLOSED'), 'ORG_SUBSCRIPTION');
      let row = await tx.orgSubscription.create({
        data: {
          id: ulid(),
          orgId,
          planId: plan.id,
          promotionId: offer.promotion?.id,
          userId: p.id,
          pendingKey: orgId,
          startAt,
          endAt,
          graceUntil: new Date(+endAt + config.graceDays * 86400000),
          months: offer.months,
          graceDays: config.graceDays,
          listPrice: offer.listPrice,
          payAmount: offer.payAmount,
          amountBase,
          currency: plan.currency,
          snapshot: {
            orgName: org.name,
            planCode: plan.code,
            planName: plan.name,
            benefits: plan.benefits,
            promotion: offer.promotion ? promotionView(offer.promotion) : null,
          },
          paymentDeadlineAt: new Date(+now + config.paymentHours * 3600000),
          remindedAt: {},
        },
      });
      if (!row.payAmount) row = await this.activate(tx, row, now, { source: 'FREE' });
      else
        await this.ops.enqueue(tx, {
          source: 'ORG',
          refType: 'ORG_SUBSCRIPTION',
          refId: row.id,
          title: '机构入驻付款待确认',
          priority: 1,
        });
      await this.access.log(tx, p, actor, 'org.subscribe', 'org_subscriptions', row.id, null, {
        orgId,
        planId: row.planId,
        payAmount: row.payAmount,
        status: row.status,
      });
      return subscriptionView(row);
    });
    await this.jobs.revalidate(['orgs', 'org:' + orgId]);
    return result;
  }
  async syncOrg(tx: GraphTx, orgId: string, now = new Date()) {
    const status = await orgMembershipStatus(tx, orgId, now);
    await tx.organization.updateMany({
      where: { id: orgId, membershipStatus: { not: status } },
      data: { membershipStatus: status, version: { increment: 1 } },
    });
  }
  private async activate(
    tx: GraphTx,
    row: OrgSubscription,
    paidAt: Date,
    receipt: Prisma.InputJsonValue,
    paymentId?: string,
    confirmedBy?: string,
  ) {
    if (row.status !== 'PENDING_PAYMENT') throw new BizException('INVALID_STATE_TRANSITION');
    const last = await tx.orgSubscription.findFirst({
        where: {
          orgId: row.orgId,
          id: { not: row.id },
          paidAt: { not: null },
          status: { in: ['ACTIVE', 'GRACE'] },
          endAt: { gt: paidAt },
        },
        orderBy: { endAt: 'desc' },
      }),
      startAt = last?.endAt ?? paidAt,
      endAt = orgMonthEnd(startAt, row.months);
    const updated = await tx.orgSubscription.update({
      where: { id: row.id },
      data: {
        status: 'ACTIVE',
        pendingKey: null,
        startAt,
        endAt,
        graceUntil: new Date(+endAt + row.graceDays * 86400000),
        paymentId,
        paidOffline: !!confirmedBy,
        confirmedBy,
        paidAt,
        receipt,
        version: { increment: 1 },
      },
    });
    await tx.opsTask.updateMany({
      where: {
        refType: 'ORG_SUBSCRIPTION',
        refId: row.id,
        status: { in: ['OPEN', 'IN_PROGRESS'] },
      },
      data: { status: 'DONE', closedAt: new Date(), version: { increment: 1 } },
    });
    await this.syncOrg(tx, row.orgId);
    return updated;
  }
  async locked(tx: GraphTx, id: string, actor: OrderActor) {
    await lockConfiguration(tx);
    const first = await tx.orgSubscription.findUnique({ where: { id } });
    if (!first || (actor.type === 'USER' && actor.id !== first.userId))
      throw new BizException('NOT_FOUND');
    if (actor.type === 'USER') {
      await lockAccount(tx, first.userId, { active: true, sessionId: actor.sessionId });
      await this.access.feature(tx, 'organizations');
      await this.authorize(tx, { typ: 'user', id: first.userId } as Principal, first.orgId);
    }
    await tx.$queryRaw`SELECT id FROM org_subscriptions WHERE id=${id} FOR UPDATE`;
    const row = await tx.orgSubscription.findUniqueOrThrow({ where: { id } });
    return { ...row, status: row.status === 'PENDING_PAYMENT' ? 'AWAITING_PAYMENT' : row.status };
  }
  async authorizeReceipt(tx: GraphTx, row: OrgSubscription) {
    try {
      await this.access.feature(tx, 'organizations');
      const org = await this.authorize(tx, { typ: 'user', id: row.userId } as Principal, row.orgId);
      if (org.claimStatus !== 'CLAIMED') throw new BizException('FORBIDDEN');
      return true;
    } catch (e) {
      if (
        !(e instanceof BizException) ||
        !['FORBIDDEN', 'NOT_FOUND', 'FEATURE_DISABLED'].includes(e.code)
      )
        throw e;
      await this.cancelTx(tx, row);
      return false;
    }
  }
  async paid(
    tx: GraphTx,
    id: string,
    paymentId: string,
    receipt: {
      amount: number;
      currency: string;
      amountBase: number;
      paidAt: string;
      reference: string;
      settlement: { amount: number; currency: string };
    },
  ) {
    const row = await tx.orgSubscription.findUniqueOrThrow({ where: { id } });
    if (
      receipt.amount !== row.payAmount ||
      receipt.currency !== row.currency ||
      receipt.amountBase !== row.amountBase
    )
      throw new BizException('VALIDATION_FAILED');
    return this.activate(tx, row, new Date(receipt.paidAt), receipt, paymentId);
  }
  async refunded(tx: GraphTx, id: string, amount: number, at = new Date()) {
    const row = await tx.orgSubscription.findUniqueOrThrow({ where: { id } });
    if (!['ACTIVE', 'GRACE', 'EXPIRED'].includes(row.status) || amount !== row.payAmount)
      throw new BizException('INVALID_STATE_TRANSITION');
    await tx.orgSubscription.update({
      where: { id },
      data: { status: 'CANCELLED', refundedAt: at, version: { increment: 1 } },
    });
    await this.syncOrg(tx, row.orgId);
    const invoice = await tx.orgInvoiceRequest.findUnique({ where: { subscriptionId: id } });
    if (invoice?.status === 'PENDING') {
      await tx.orgInvoiceRequest.update({
        where: { id: invoice.id },
        data: { status: 'REJECTED', reason: '订阅已退款', version: { increment: 1 } },
      });
      await tx.opsTask.updateMany({
        where: { refType: 'ORG_INVOICE', refId: invoice.id },
        data: { status: 'DONE', closedAt: new Date(), version: { increment: 1 } },
      });
    } else if (invoice?.status === 'ISSUED')
      await this.ops.enqueue(tx, {
        source: 'ORG',
        refType: 'ORG_INVOICE_REFUND',
        refId: invoice.id,
        title: '机构退款后发票待处理',
        priority: 1,
      });
  }
  async offline(p: Principal, id: string, input: ConfirmOfflineInputDto, actor: AuditActor) {
    const result = await this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      await this.locked(tx, id, { type: 'ADMIN', id: p.id });
      const row = await tx.orgSubscription.findUniqueOrThrow({ where: { id } });
      if (row.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (
        input.amount !== row.payAmount ||
        input.currency !== row.currency ||
        !input.reference.trim() ||
        !input.reason.trim() ||
        new Date(input.paidAt) > new Date() ||
        new Date(input.paidAt) < row.createdAt ||
        row.paymentDeadlineAt <= new Date()
      )
        throw new BizException('VALIDATION_FAILED');
      await requireOffline(
        tx,
        'ORG_SUBSCRIPTION',
        id,
        { action: 'MARK_PAID', payment: { method: 'BANK_TRANSFER' } },
        false,
      );
      const org = await this.authorize(tx, { typ: 'user', id: row.userId } as Principal, row.orgId);
      if (org.claimStatus !== 'CLAIMED') throw new BizException('FORBIDDEN');
      const updated = await this.activate(
        tx,
        row,
        new Date(input.paidAt),
        { amount: input.amount, currency: input.currency, reference: input.reference },
        undefined,
        p.id,
      );
      await this.access.log(
        tx,
        p,
        actor,
        'org.offline_confirm',
        'org_subscriptions',
        id,
        { status: row.status },
        { status: updated.status, reference: input.reference },
        input.reason,
      );
      return subscriptionView(updated);
    });
    await this.jobs.revalidate(['orgs', 'org:' + result.orgId]);
    return result;
  }
  async cancelTx(tx: GraphTx, row: OrgSubscription) {
    await tx.orgSubscription.update({
      where: { id: row.id },
      data: { status: 'CANCELLED', pendingKey: null, version: { increment: 1 } },
    });
    await closePendingPayments(tx, 'ORG_SUBSCRIPTION', row.id);
    await tx.opsTask.updateMany({
      where: {
        refType: 'ORG_SUBSCRIPTION',
        refId: row.id,
        status: { in: ['OPEN', 'IN_PROGRESS'] },
      },
      data: { status: 'DONE', closedAt: new Date(), version: { increment: 1 } },
    });
  }
  async offlineRefund(p: Principal, id: string, input: OrgOfflineRefundDto, actor: AuditActor) {
    const result = await this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const row = await this.locked(tx, id, { type: 'ADMIN', id: p.id });
      if (row.version !== input.version) throw new BizException('VERSION_CONFLICT');
      const at = new Date(input.refundedAt);
      if (
        !row.paidOffline ||
        !row.payAmount ||
        !row.paidAt ||
        row.paymentId ||
        !input.reference.trim() ||
        !input.reason.trim() ||
        input.currency !== row.currency ||
        at > new Date() ||
        at < row.paidAt
      )
        throw new BizException('VALIDATION_FAILED');
      await requireOffline(tx, 'ORG_SUBSCRIPTION', id, { action: 'REFUND' }, false);
      await this.refunded(tx, id, input.amount, at);
      await this.access.log(
        tx,
        p,
        actor,
        'org.offline_refund',
        'org_subscriptions',
        id,
        { status: row.status },
        { status: 'CANCELLED', reference: input.reference, amount: input.amount },
        input.reason,
      );
      return subscriptionView(await tx.orgSubscription.findUniqueOrThrow({ where: { id } }));
    });
    await this.jobs.revalidate(['orgs', 'org:' + result.orgId]);
    return result;
  }
  cancel(p: Principal, id: string, version: number, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const row = await tx.orgSubscription.findUnique({ where: { id } });
      if (!row) throw new BizException('NOT_FOUND');
      await this.authorize(tx, p, row.orgId);
      if (row.version !== version) throw new BizException('VERSION_CONFLICT');
      if (row.status !== 'PENDING_PAYMENT') throw new BizException('INVALID_STATE_TRANSITION');
      await this.cancelTx(tx, row);
      await this.access.log(
        tx,
        p,
        actor,
        'org.subscription_cancel',
        'org_subscriptions',
        id,
        { status: row.status },
        { status: 'CANCELLED' },
      );
      return { ok: true };
    });
  }
  subscriptions(p: Principal, q: OrgQueryDto, id?: string) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'admin' && !q.orgId && !id) throw new BizException('FORBIDDEN');
      const row = id ? await tx.orgSubscription.findUnique({ where: { id } }) : null;
      if (id && !row) throw new BizException('NOT_FOUND');
      if (row || q.orgId) await this.authorize(tx, p, row?.orgId ?? q.orgId!);
      if (row) return subscriptionView(row);
      const where = {
        ...(q.orgId ? { orgId: q.orgId } : {}),
        ...(q.status ? { status: q.status } : {}),
      };
      return pageResult(
        (
          await tx.orgSubscription.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (q.page - 1) * q.pageSize,
            take: q.pageSize,
          })
        ).map(subscriptionView),
        await tx.orgSubscription.count({ where }),
        q,
      );
    });
  }
  private async invoiceView(tx: GraphTx, r: Prisma.OrgInvoiceRequestGetPayload<object>) {
    const f = r.fileId
      ? await tx.file.findFirst({
          where: { id: r.fileId, status: 'READY', purpose: 'ORG_INVOICE', bucket: 'PRIVATE' },
        })
      : null;
    return {
      ...schoolRecord(r),
      subscriptionId: r.subscriptionId,
      title: r.title,
      taxNo: r.taxNo,
      type: r.type,
      email: r.email,
      status: r.status,
      ...(r.fileId ? { fileId: r.fileId } : {}),
      ...(r.reason ? { reason: r.reason } : {}),
      ...(f
        ? { fileUrl: await this.providers.storage.signGetUrl('PRIVATE', f.objectKey, 300) }
        : {}),
    };
  }
  invoiceRequest(p: Principal, id: string, input: OrgInvoiceRequestInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const sub = await tx.orgSubscription.findUnique({ where: { id } });
      if (!sub) throw new BizException('NOT_FOUND');
      await this.authorize(tx, p, sub.orgId);
      if (p.typ === 'user')
        requireStudentName(
          await tx.user.findUniqueOrThrow({
            where: { id: p.id },
            select: { username: true, realName: true },
          }),
        );
      if (!sub.paidAt || sub.status === 'CANCELLED' || !sub.payAmount)
        throw new BizException('INVALID_STATE_TRANSITION');
      const old = await tx.orgInvoiceRequest.findUnique({ where: { subscriptionId: id } });
      if (old && old.status !== 'REJECTED') throw new BizException('INVALID_STATE_TRANSITION');
      const data = {
        title: schoolName(input.title),
        taxNo: schoolName(input.taxNo),
        type: input.type,
        email: input.email.trim(),
        status: 'PENDING',
        reason: null,
      };
      const r = old
        ? await tx.orgInvoiceRequest.update({
            where: { id: old.id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.orgInvoiceRequest.create({ data: { ...data, id: ulid(), subscriptionId: id } });
      await this.ops.enqueue(tx, {
        source: 'ORG',
        refType: 'ORG_INVOICE',
        refId: r.id,
        title: '机构发票待处理',
        priority: 1,
      });
      if (old)
        await tx.opsTask.updateMany({
          where: { refType: 'ORG_INVOICE', refId: r.id },
          data: { status: 'OPEN', closedAt: null, version: { increment: 1 } },
        });
      await this.access.log(
        tx,
        p,
        actor,
        'org.invoice_request',
        'org_invoice_requests',
        r.id,
        null,
        { status: r.status },
      );
      return this.invoiceView(tx, r);
    });
  }
  invoices(p: Principal, q: OrgQueryDto, id?: string) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'admin' && !q.orgId) throw new BizException('FORBIDDEN');
      if (q.orgId) await this.authorize(tx, p, q.orgId);
      const where = {
        ...(id ? { id } : {}),
        ...(q.orgId ? { subscription: { orgId: q.orgId } } : {}),
        ...(q.status ? { status: q.status } : {}),
      };
      const rows = await tx.orgInvoiceRequest.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: id ? 0 : (q.page - 1) * q.pageSize,
        take: id ? 1 : q.pageSize,
      });
      if (id) {
        if (!rows[0]) throw new BizException('NOT_FOUND');
        return this.invoiceView(tx, rows[0]);
      }
      return pageResult(
        await Promise.all(rows.map((r) => this.invoiceView(tx, r))),
        await tx.orgInvoiceRequest.count({ where }),
        q,
      );
    });
  }
  invoiceDecision(
    p: Principal,
    id: string,
    input: Omit<InvoiceIssueInputDto, 'fileId'> & { fileId?: string },
    actor: AuditActor,
    reject = false,
  ) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const row = await tx.orgInvoiceRequest.findUnique({
        where: { id },
        include: { subscription: true },
      });
      if (!row) throw new BizException('NOT_FOUND');
      if (row.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (row.status !== 'PENDING' || row.subscription.status === 'CANCELLED')
        throw new BizException('INVALID_STATE_TRANSITION');
      if (reject && !input.reason?.trim()) throw new BizException('VALIDATION_FAILED');
      if (!reject) {
        if (!input.fileId) throw new BizException('VALIDATION_FAILED');
        const file = await this.files.reference(tx, p, input.fileId, ['ORG_INVOICE']);
        if (file.bucket !== 'PRIVATE' || file.mime !== 'application/pdf')
          throw new BizException('FILE_NOT_READY');
      }
      const updated = await tx.orgInvoiceRequest.update({
        where: { id },
        data: {
          status: reject ? 'REJECTED' : 'ISSUED',
          fileId: reject ? null : input.fileId,
          reason: input.reason,
          version: { increment: 1 },
        },
      });
      await tx.opsTask.updateMany({
        where: { refType: 'ORG_INVOICE', refId: id },
        data: { status: 'DONE', closedAt: new Date(), version: { increment: 1 } },
      });
      await this.access.log(
        tx,
        p,
        actor,
        'org.invoice_decide',
        'org_invoice_requests',
        id,
        { status: row.status },
        { status: updated.status },
        input.reason,
      );
      return this.invoiceView(tx, updated);
    });
  }
  async tick(now = new Date()) {
    const rows = await this.access.db.client.orgSubscription.findMany({
      where: { status: { in: ['PENDING_PAYMENT', 'ACTIVE', 'GRACE'] } },
      select: { id: true },
    });
    for (const { id } of rows)
      await this.access.db.client.$transaction(
        async (tx) => {
          await lockConfiguration(tx);
          const row = await tx.orgSubscription.findUniqueOrThrow({ where: { id } });
          if (row.status === 'PENDING_PAYMENT') {
            if (row.paymentDeadlineAt <= now) await this.cancelTx(tx, row);
            return;
          }
          if (!['ACTIVE', 'GRACE'].includes(row.status)) return;
          const status = row.graceUntil <= now ? 'EXPIRED' : row.endAt <= now ? 'GRACE' : 'ACTIVE';
          if (status !== row.status)
            await tx.orgSubscription.update({
              where: { id },
              data: { status, version: { increment: 1 } },
            });
          await this.syncOrg(tx, row.orgId, now);
          if (
            status !== 'ACTIVE' ||
            !(await tx.featureFlag.findUnique({ where: { key: 'organizations' } }))?.enabled
          )
            return;
          if (
            await tx.orgSubscription.count({
              where: {
                orgId: row.orgId,
                id: { not: id },
                paidAt: { not: null },
                status: { in: ['ACTIVE', 'GRACE'] },
                endAt: { gt: row.endAt },
              },
            })
          )
            return;
          const config = await this.config(tx),
            days = Math.ceil((+row.endAt - +now) / 86400000),
            threshold = [
              config.lastReminderDays,
              config.secondReminderDays,
              config.firstReminderDays,
            ]
              .sort((a, b) => a - b)
              .find((n) => days <= n);
          if (!threshold) return;
          const reminded = { ...(row.remindedAt as Record<string, string>) };
          const users = [
            ...new Set([
              ...(
                await tx.orgMember.findMany({
                  where: { orgId: row.orgId, status: 'ACTIVE', role: { in: ['OWNER', 'ADMIN'] } },
                  select: { userId: true },
                })
              ).map((r) => r.userId),
              ...(
                await tx.scopeRole.findMany({
                  where: {
                    ...activeRoles(),
                    scopeType: 'ORG',
                    scopeId: row.orgId,
                    role: 'ORG_ADMIN',
                  },
                  select: { userId: true },
                })
              ).map((r) => r.userId),
            ]),
          ];
          for (const userId of users.filter((v): v is string => !!v)) {
            const key = threshold + ':' + userId;
            if (reminded[key]) continue;
            const quiet = (await this.policies.forDomain(tx, 'notify.quietHours', userId)).value,
              minute = shanghaiClock(now).minute;
            if (
              quiet.windows?.some((w) => minute >= w.startMinute && minute < w.endMinute) ||
              (quiet.start && quiet.end && inQuietHours(minute, quiet.start, quiet.end))
            )
              continue;
            await schoolNotice(
              tx,
              userId,
              'subscription_renewal',
              '机构会员即将到期',
              `距到期还有 ${days} 天，请在机构中心查看续费。`,
              '/learn/org/' + row.orgId,
            );
            reminded[key] = now.toISOString();
          }
          if (JSON.stringify(reminded) !== JSON.stringify(row.remindedAt))
            await tx.orgSubscription.update({ where: { id }, data: { remindedAt: reminded } });
        },
        { isolationLevel: 'ReadCommitted', timeout: 30000 },
      );
    return { checked: rows.length };
  }
}
