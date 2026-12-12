import { Env } from '../../config/env';
import { requireOrderIntake } from '../orders/intake';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { DealReview, MatchingDeal } from '../../generated/prisma/client';
import { Jobs } from '../../jobs/jobs';
import { Principal } from '../auth/sessions';
import { GraphTx } from './graph-access';
import { Matching } from './matching';
import { MatchingAccess, quoteCurrent } from './matching-access';
import {
  AwardQuoteInputDto,
  DealDeliveryInputDto,
  DealReviewInputDto,
  MatchingQueryDto,
} from './matching.dto';
import { CommunityModeration, reviewSubject } from './moderation';
import { recordActivity } from './activity-facts';
import { schoolName, schoolRecord } from './school-access';
import { Settlements } from './settlements';
import { settlementAmounts } from './settlement-rules';
export const dealView = (r: MatchingDeal) => ({
  id: r.id,
  requestId: r.requestId,
  quoteId: r.quoteId,
  buyerType: r.buyerType,
  buyerId: r.buyerId,
  providerType: r.providerType,
  providerId: r.providerId,
  amount: r.amount,
  currency: r.currency,
  mode: r.mode,
  status: r.status,
  commissionRate: Number(r.commissionRate),
  commissionAmount: r.commissionAmount,
  ...(r.paymentId ? { paymentId: r.paymentId } : {}),
  ...(r.paymentDeadlineAt ? { paymentDeadlineAt: r.paymentDeadlineAt.toISOString() } : {}),
  ...(r.paidAt ? { paidAt: r.paidAt.toISOString() } : {}),
  ...(r.settlementId ? { settlementId: r.settlementId } : {}),
  ...(r.deliveryNote ? { deliveryNote: r.deliveryNote } : {}),
  attachmentIds: r.attachmentIds,
  ...(r.deliveredAt ? { deliveredAt: r.deliveredAt.toISOString() } : {}),
  ...(r.confirmedAt ? { confirmedAt: r.confirmedAt.toISOString() } : {}),
  ...(r.autoConfirmAt ? { autoConfirmAt: r.autoConfirmAt.toISOString() } : {}),
  ...(r.disputeCaseId ? { disputeCaseId: r.disputeCaseId } : {}),
  ...(r.buyerConfirmedAt ? { buyerConfirmedAt: r.buyerConfirmedAt.toISOString() } : {}),
  ...(r.providerConfirmedAt ? { providerConfirmedAt: r.providerConfirmedAt.toISOString() } : {}),
  ...(r.cancelRequestedBy ? { cancelRequestedBy: r.cancelRequestedBy } : {}),
  ...(r.cancelReason ? { cancelReason: r.cancelReason } : {}),
  nextSteps: ['COMPLETED', 'SETTLED'].includes(r.status)
    ? ['ADD_CREDIT', 'ADD_TEAM_GEAR', 'WRITE_REVIEW']
    : [],
  version: r.version,
});
@Injectable()
export class MatchingDeals {
  constructor(
    private readonly env: Env,
    readonly access: MatchingAccess,
    private readonly matching: Matching,
    private readonly moderation: CommunityModeration,
    private readonly jobs: Jobs,
    private readonly settlements: Settlements,
  ) {}
  award(p: Principal, id: string, input: AwardQuoteInputDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      const r = await tx.matchingRequest.findUnique({ where: { id } });
      if (!r) throw new BizException('NOT_FOUND');
      await this.access.buyer(tx, p, r.buyerType, r.buyerId);
      if (r.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (!['OPEN', 'EVALUATING'].includes(r.status) || r.expiresAt <= new Date())
        throw new BizException('INVALID_STATE_TRANSITION');
      const q = await tx.matchingQuote.findUnique({ where: { id: input.quoteId } });
      if (!q || q.requestId !== id || !quoteCurrent(q))
        throw new BizException('INVALID_STATE_TRANSITION');
      if (q.amount !== input.expectedAmount)
        throw new BizException('VALIDATION_FAILED', 409, { reason: 'PRICE_CHANGED' });
      if (input.mode === 'PLATFORM_PAY')
        requireOrderIntake(this.env.get('ORDER_INTAKE_CLOSED'), 'MATCHING_DEAL');
      const terms =
        input.mode === 'PLATFORM_PAY'
          ? await this.settlements.terms(tx, r.categoryCode, q.providerType, q.providerId)
          : null;
      if (terms && q.currency !== 'CNY')
        throw new BizException('VALIDATION_FAILED', 400, { reason: 'PLATFORM_PAY_CNY_ONLY' });
      const amounts = terms ? settlementAmounts(q.amount, terms.commissionRate) : null;
      if (q.providerType === 'ORG') {
        const org = await tx.organization.findFirst({
          where: {
            id: q.providerId,
            status: 'PUBLISHED',
            claimStatus: 'CLAIMED',
            deletedAt: null,
            mergedIntoId: null,
          },
        });
        if (!org) throw new BizException('NOT_FOUND');
        await this.access.billing.entitlement(tx, q.providerId);
      } else {
        const person = await tx.person.findUnique({ where: { id: q.providerId } });
        if (
          !person?.userId ||
          !(await this.access.graph.personPublic(tx, person)) ||
          !(await this.access.professional(tx, person.userId))
        )
          throw new BizException('FORBIDDEN');
      }
      const row = await tx.matchingDeal.create({
        data: {
          id: ulid(),
          requestId: id,
          quoteId: q.id,
          buyerType: r.buyerType,
          buyerId: r.buyerId,
          providerType: q.providerType,
          providerId: q.providerId,
          amount: q.amount,
          currency: q.currency,
          attachmentIds: [],
          ...(terms
            ? {
                ...terms,
                mode: 'PLATFORM_PAY',
                status: 'AWAITING_PAYMENT',
                commissionAmount: amounts!.commission,
              }
            : {}),
        },
      });
      await tx.matchingRequest.update({
        where: { id },
        data: { status: 'AWARDED', version: { increment: 1 } },
      });
      await tx.matchingQuote.updateMany({
        where: { requestId: id, id: { not: q.id }, status: { in: ['SUBMITTED', 'SHORTLISTED'] } },
        data: { status: 'DECLINED', version: { increment: 1 } },
      });
      await tx.matchingQuote.update({
        where: { id: q.id },
        data: { status: 'AWARDED', version: { increment: 1 } },
      });
      await this.matching.notifyParty(
        tx,
        q.providerType,
        q.providerId,
        'quote_awarded',
        '报价已获选',
        terms
          ? '买方将在平台付款，款项冻结后可提交交付。'
          : '双方可在线下约定合同与付款，并在平台确认交付。',
        '/learn/deals/' + row.id,
      );
      await recordActivity(tx, {
        type: 'deal_awarded',
        userId: p.typ === 'user' ? p.id : undefined,
        targetType: 'DEAL',
        targetId: row.id,
        ...(r.buyerType === 'TEAM' ? { teamId: r.buyerId } : {}),
        dedupeKey: row.id,
      });
      await this.access.graph.log(tx, p, actor, 'matching.award', 'matching_deals', row.id, null, {
        requestId: id,
        quoteId: q.id,
        amount: q.amount,
      });
      return dealView(row);
    });
  }
  deals(p: Principal, q: MatchingQueryDto, id?: string) {
    return this.access.run(p, false, async (tx) => {
      if (id) return dealView((await this.access.deal(tx, p, id)).d);
      const all = await tx.matchingDeal.findMany({
        where: {
          ...(q.status ? { status: q.status } : {}),
          ...(q.orgId ? { providerType: 'ORG', providerId: q.orgId } : {}),
          ...(q.buyerType ? { buyerType: q.buyerType } : {}),
          ...(q.buyerId ? { buyerId: q.buyerId } : {}),
        },
        orderBy: { createdAt: 'desc' },
      });
      const rows: MatchingDeal[] = [];
      for (const r of all)
        if (
          (await this.access.owns(tx, p, r.buyerType, r.buyerId)) ||
          (await this.access.owns(tx, p, r.providerType, r.providerId))
        )
          rows.push(r);
      return pageResult(
        rows.slice((q.page - 1) * q.pageSize, q.page * q.pageSize).map(dealView),
        rows.length,
        q,
      );
    });
  }
  deliver(p: Principal, id: string, input: DealDeliveryInputDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      const { d, provider } = await this.access.deal(tx, p, id);
      if (!provider) throw new BizException('FORBIDDEN');
      if (d.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (d.status !== (d.mode === 'PLATFORM_PAY' ? 'PAID_HELD' : 'AWARDED') || d.cancelRequestedBy)
        throw new BizException('INVALID_STATE_TRANSITION');
      if (!input.note.trim()) throw new BizException('VALIDATION_FAILED');
      await this.matching.filesReady(tx, p, input.attachmentIds);
      const row = await tx.matchingDeal.update({
        where: { id },
        data: {
          status: 'DELIVERED',
          deliveryNote: input.note.trim(),
          attachmentIds: input.attachmentIds,
          deliveredAt: new Date(),
          ...(d.mode === 'PLATFORM_PAY'
            ? { autoConfirmAt: new Date(Date.now() + d.autoConfirmDays * 86400000) }
            : {}),
          version: { increment: 1 },
        },
      });
      await this.matching.notifyParty(
        tx,
        d.buyerType,
        d.buyerId,
        'quote_awarded',
        '合作已提交交付',
        '核对交付材料后由双方确认完成。',
        '/learn/deals/' + id,
      );
      await this.access.graph.log(
        tx,
        p,
        actor,
        'matching.deliver',
        'matching_deals',
        id,
        { status: d.status },
        { status: row.status },
      );
      return dealView(row);
    });
  }
  async confirm(p: Principal, id: string, version: number, actor: AuditActor) {
    const row = await this.access.run(p, true, async (tx) => {
      const { d, buyer, provider } = await this.access.deal(tx, p, id);
      if (p.typ === 'admin')
        throw new BizException('FORBIDDEN', 403, { reason: 'PARTY_CONFIRMATION_REQUIRED' });
      if (d.version !== version) throw new BizException('VERSION_CONFLICT');
      if (d.mode === 'PLATFORM_PAY') {
        if (!buyer || provider || d.status !== 'DELIVERED') throw new BizException('FORBIDDEN');
        const updated = await this.settlements.confirmTx(tx, d);
        await this.access.graph.log(
          tx,
          p,
          actor,
          'matching.confirm',
          'matching_deals',
          id,
          { status: d.status },
          { status: updated.status },
        );
        return updated;
      }
      if (d.mode !== 'MATCH_ONLY' || d.status !== 'DELIVERED' || d.cancelRequestedBy)
        throw new BizException('INVALID_STATE_TRANSITION');
      if (buyer && provider)
        throw new BizException('FORBIDDEN', 403, { reason: 'CONFLICTING_PARTIES' });
      const now = new Date(),
        buyerConfirmedAt = buyer ? now : d.buyerConfirmedAt,
        providerConfirmedAt = provider ? now : d.providerConfirmedAt;
      if ((buyer && d.buyerConfirmedAt) || (provider && d.providerConfirmedAt))
        throw new BizException('INVALID_STATE_TRANSITION');
      const completed = !!(buyerConfirmedAt && providerConfirmedAt);
      const updated = await tx.matchingDeal.update({
        where: { id },
        data: {
          buyerConfirmedAt,
          providerConfirmedAt,
          ...(completed ? { status: 'COMPLETED', confirmedAt: now } : {}),
          version: { increment: 1 },
        },
      });
      if (completed) {
        await tx.matchingRequest.update({
          where: { id: d.requestId },
          data: { status: 'COMPLETED', version: { increment: 1 } },
        });
        await recordActivity(tx, {
          type: 'deal_completed',
          userId: p.id,
          targetType: 'DEAL',
          targetId: id,
          ...(d.buyerType === 'TEAM' ? { teamId: d.buyerId } : {}),
          dedupeKey: id,
        });
        await this.matching.notifyParty(
          tx,
          d.buyerType,
          d.buyerId,
          'quote_awarded',
          '合作已完成',
          '可补充演职员署名、装备墙并评价本次合作。',
          '/learn/deals/' + id,
        );
      }
      await this.access.graph.log(
        tx,
        p,
        actor,
        'matching.confirm',
        'matching_deals',
        id,
        { status: d.status },
        { status: updated.status, side: buyer ? 'BUYER' : 'PROVIDER' },
      );
      return updated;
    });
    if (row.status === 'COMPLETED') await this.jobs.revalidate(['orgs', 'org:' + row.providerId]);
    return dealView(row);
  }
  cancel(p: Principal, id: string, version: number, reason: string, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      const { d, buyer, provider } = await this.access.deal(tx, p, id);
      if (d.version !== version) throw new BizException('VERSION_CONFLICT');
      if (d.mode === 'PLATFORM_PAY') {
        if (!buyer || (p.typ === 'user' && provider)) throw new BizException('FORBIDDEN');
        const row = await this.settlements.cancelUnpaidTx(tx, d, reason);
        await this.access.graph.log(
          tx,
          p,
          actor,
          'matching.cancel',
          'matching_deals',
          id,
          { status: d.status },
          { status: row.status },
          reason,
        );
        return dealView(row);
      }
      if (d.mode !== 'MATCH_ONLY' || !['AWARDED', 'DELIVERED'].includes(d.status) || !reason.trim())
        throw new BizException('INVALID_STATE_TRANSITION');
      if (p.typ === 'user' && buyer && provider) throw new BizException('FORBIDDEN');
      const side = buyer ? 'BUYER' : 'PROVIDER',
        cancelled = p.typ === 'admin' || (!!d.cancelRequestedBy && d.cancelRequestedBy !== side);
      if (!cancelled && d.cancelRequestedBy === side)
        throw new BizException('INVALID_STATE_TRANSITION');
      const row = await tx.matchingDeal.update({
        where: { id },
        data: {
          cancelRequestedBy: side,
          cancelReason: schoolName(reason),
          ...(cancelled ? { status: 'CANCELLED' } : {}),
          version: { increment: 1 },
        },
      });
      if (cancelled)
        await tx.matchingRequest.update({
          where: { id: d.requestId },
          data: { status: 'CANCELLED', closeReason: schoolName(reason), version: { increment: 1 } },
        });
      await this.matching.notifyParty(
        tx,
        buyer ? d.providerType : d.buyerType,
        buyer ? d.providerId : d.buyerId,
        'quote_awarded',
        cancelled ? '合作已取消' : '合作方申请取消',
        '请在成交详情查看原因。',
        '/learn/deals/' + id,
      );
      await this.access.graph.log(
        tx,
        p,
        actor,
        'matching.cancel',
        'matching_deals',
        id,
        { status: d.status },
        { status: row.status, requestedBy: side },
        reason,
      );
      return dealView(row);
    });
  }
  private async publicProvider(tx: GraphTx, type: string, id: string) {
    if (type === 'ORG')
      return (
        !!(await tx.featureFlag.findUnique({ where: { key: 'organizations' } }))?.enabled &&
        !!(await tx.organization.count({
          where: { id, status: 'PUBLISHED', deletedAt: null, mergedIntoId: null },
        }))
      );
    const person = await tx.person.findUnique({ where: { id } });
    return (
      !!(await tx.featureFlag.findUnique({ where: { key: 'graph' } }))?.enabled &&
      !!person &&
      this.access.graph.personPublic(tx, person)
    );
  }
  async reviewView(tx: GraphTx, r: DealReview, privateView = false) {
    const req = await tx.matchingDeal.findUniqueOrThrow({
      where: { id: r.dealId },
      include: { request: true },
    });
    return {
      ...schoolRecord(r),
      dealId: r.dealId,
      ...(privateView || !req.request.anonymous ? { reviewerUserId: r.reviewerUserId } : {}),
      providerType: r.providerType,
      providerId: r.providerId,
      quality: r.quality,
      timeliness: r.timeliness,
      communication: r.communication,
      value: r.value,
      text: r.text,
      status: r.status,
      ...(r.reply && (privateView || r.replyStatus === 'PUBLISHED')
        ? { reply: r.reply, replyAt: r.replyAt?.toISOString(), replyStatus: r.replyStatus }
        : {}),
    };
  }
  async reviewContext(tx: GraphTx, p: Principal | undefined, id: string, reply = false) {
    const r = await tx.dealReview.findUnique({ where: { id } });
    if (
      !r ||
      r.status !== 'PUBLISHED' ||
      (reply && r.replyStatus !== 'PUBLISHED') ||
      !(await this.publicProvider(tx, r.providerType, r.providerId))
    )
      throw new BizException('NOT_FOUND');
    await this.access.graph.feature(tx, 'matching');
    return {
      authorUserId: reply ? r.repliedBy : r.reviewerUserId,
      visibility: 'PUBLIC',
      version: reply ? r.replyVersion : r.version,
      status: 'PUBLISHED',
    };
  }
  reviews(p: Principal | undefined, q: MatchingQueryDto, id?: string, dealId?: string) {
    const read = async (tx: GraphTx) => {
      if (!p) await this.access.graph.feature(tx, 'matching');
      if (dealId) {
        if (!p) throw new BizException('NOT_FOUND');
        await this.access.deal(tx, p, dealId);
      }
      const rows = await tx.dealReview.findMany({
        where: {
          ...(id ? { id } : {}),
          ...(dealId ? { dealId } : {}),
          ...(q.providerId || q.orgId ? { providerId: q.providerId ?? q.orgId } : {}),
          ...(q.orgId
            ? { providerType: 'ORG' }
            : q.providerType
              ? { providerType: q.providerType }
              : {}),
          ...(p?.typ === 'admin'
            ? q.status
              ? { status: q.status }
              : {}
            : dealId
              ? {}
              : { status: 'PUBLISHED' }),
        },
        orderBy: { createdAt: 'desc' },
      });
      const visible: DealReview[] = [];
      for (const r of rows)
        if (
          p?.typ === 'admin' ||
          dealId ||
          (await this.publicProvider(tx, r.providerType, r.providerId))
        )
          visible.push(r);
      if (id) {
        if (!visible[0]) throw new BizException('NOT_FOUND');
        return this.reviewView(tx, visible[0], p?.typ === 'admin' || !!dealId);
      }
      return pageResult(
        await Promise.all(
          visible
            .slice((q.page - 1) * q.pageSize, q.page * q.pageSize)
            .map((r) => this.reviewView(tx, r, p?.typ === 'admin' || !!dealId)),
        ),
        visible.length,
        q,
      );
    };
    return p
      ? this.access.graph.run(p, read, 'ecosystem_matching', false, 'matching')
      : this.access.graph.db.client.$transaction(read);
  }
  review(p: Principal, dealId: string, input: DealReviewInputDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      const { d, buyer } = await this.access.deal(tx, p, dealId);
      if (p.typ !== 'user' || !buyer) throw new BizException('FORBIDDEN');
      if (
        !['COMPLETED', 'SETTLED'].includes(d.status) ||
        (await tx.dealReview.count({ where: { dealId } }))
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      const row = await tx.dealReview.create({
        data: {
          id: ulid(),
          dealId,
          reviewerUserId: p.id,
          providerType: d.providerType,
          providerId: d.providerId,
          ...input,
          text: input.text.trim(),
        },
      });
      if (!row.text) throw new BizException('VALIDATION_FAILED');
      await this.moderation.prepare(tx, reviewSubject(row), actor);
      await recordActivity(tx, {
        type: 'review_created',
        userId: p.id,
        targetType: 'REVIEW',
        targetId: row.id,
        dedupeKey: row.id,
      });
      await this.access.graph.log(tx, p, actor, 'matching.review', 'deal_reviews', row.id, null, {
        dealId,
      });
      return this.reviewView(
        tx,
        await tx.dealReview.findUniqueOrThrow({ where: { id: row.id } }),
        true,
      );
    });
  }
  reply(p: Principal, id: string, text: string, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      const r = await tx.dealReview.findUnique({ where: { id } });
      if (!r) throw new BizException('NOT_FOUND');
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      await this.access.provider(tx, p, r.providerType, r.providerId);
      if (r.status !== 'PUBLISHED' || r.reply || !text.trim())
        throw new BizException('INVALID_STATE_TRANSITION');
      const row = await tx.dealReview.update({
        where: { id },
        data: {
          reply: text.trim(),
          repliedBy: p.id,
          replyAt: new Date(),
          replyStatus: 'PENDING_REVIEW',
        },
      });
      await this.moderation.prepare(tx, reviewSubject(row, true), actor);
      await this.access.graph.log(tx, p, actor, 'matching.review_reply', 'deal_reviews', id, null, {
        replyStatus: 'PENDING_REVIEW',
      });
      return this.reviewView(tx, await tx.dealReview.findUniqueOrThrow({ where: { id } }), true);
    });
  }
}
