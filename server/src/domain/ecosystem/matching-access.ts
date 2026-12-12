import { Injectable } from '@nestjs/common';
import { BizException } from '../../common/errors/biz.exception';
import { MatchingRequest, MatchingQuote } from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { GraphAccess, GraphTx } from './graph-access';
import { activeRoles } from './identity';
import { OrgBilling, effectiveOrgSubscription } from './org-billing';
import { EcosystemPolicies, policyMinor } from './policies';
import { effectivePersona } from './verification-state';

@Injectable()
export class MatchingAccess {
  constructor(
    readonly graph: GraphAccess,
    readonly billing: OrgBilling,
    readonly policies: EcosystemPolicies,
  ) {}
  run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.graph.run(
      p,
      async (tx) => {
        if (p.typ === 'user') await this.adult(tx, p);
        return fn(tx);
      },
      'ecosystem_matching',
      write,
      'matching',
    );
  }
  async adult(tx: GraphTx, p: Principal) {
    if (p.typ === 'admin') return;
    const user = await tx.user.findUnique({ where: { id: p.id } });
    if (!user || user.status !== 'ACTIVE' || policyMinor(user)) throw new BizException('FORBIDDEN');
  }
  async owns(tx: GraphTx, p: Principal, type: string, id: string) {
    if (p.typ === 'admin') return true;
    if (type === 'TEAM') {
      const team = await tx.team.findFirst({ where: { id, deletedAt: null, mergedIntoId: null } });
      return !!team && this.graph.teamAllowed(tx, p, id);
    }
    if (type === 'SCHOOL')
      return (
        !!(await tx.school.count({ where: { id, status: 'ACTIVE', mergedIntoId: null } })) &&
        !!(await tx.scopeRole.count({
          where: {
            ...activeRoles(),
            userId: p.id,
            scopeType: 'SCHOOL',
            scopeId: id,
            role: 'SCHOOL_ADMIN',
          },
        }))
      );
    if (type === 'ORG') return this.graph.orgAllowed(tx, p, id);
    if (type === 'PERSON')
      return !!(await tx.person.count({
        where: { id, userId: p.id, isMinor: false, deletedAt: null, mergedIntoId: null },
      }));
    return false;
  }
  async professional(tx: GraphTx, userId: string) {
    const rows = await tx.userPersona.findMany({
      where: {
        userId,
        status: 'VERIFIED',
        persona: {
          in: ['TEACHER', 'COACH', 'CHOREOGRAPHER', 'ARRANGER', 'PERFORMER', 'EXPERT', 'JUDGE'],
        },
      },
    });
    for (const row of rows)
      if ((await effectivePersona(tx, row)).status === 'VERIFIED') return true;
    return false;
  }
  async buyer(tx: GraphTx, p: Principal, type: string, id: string, create = false) {
    if (!(await this.owns(tx, p, type, id))) throw new BizException('FORBIDDEN');
    if (p.typ === 'admin') return;
    await this.adult(tx, p);
    if (create) {
      const scope =
        type === 'SCHOOL' || type === 'TEAM'
          ? { scopeType: type as 'TEAM' | 'SCHOOL', scopeId: id }
          : undefined;
      if (
        (await this.policies.forDomain(tx, 'matching.requestCreate', p.id, scope)).value.choice !==
        'VERIFIED_MANAGERS'
      )
        throw new BizException('POLICY_DENIED', 403, { key: 'matching.requestCreate' });
      if (type === 'PERSON' && !(await this.professional(tx, p.id)))
        throw new BizException('FORBIDDEN');
      if (
        type === 'ORG' &&
        (await tx.organization.findUniqueOrThrow({ where: { id } })).claimStatus !== 'CLAIMED'
      )
        throw new BizException('FORBIDDEN');
    }
  }
  async orgMatches(tx: GraphTx, r: MatchingRequest, orgId: string) {
    const org = await tx.organization.findFirst({
      where: {
        id: orgId,
        status: 'PUBLISHED',
        claimStatus: 'CLAIMED',
        deletedAt: null,
        mergedIntoId: null,
      },
    });
    if (
      !org ||
      !(org.categories as string[]).includes(r.categoryCode) ||
      !(await effectiveOrgSubscription(tx, orgId))
    )
      return false;
    if (r.buyerType === 'ORG' && r.buyerId === orgId) return false;
    return (
      r.audience === 'ALL' ||
      (r.audience === 'REGION' &&
        (org.regionCode === r.regionCode || org.regionCode.startsWith(r.regionCode + '-'))) ||
      (r.audience === 'SELECTED' && (r.selectedOrgIds as string[]).includes(orgId))
    );
  }
  async provider(
    tx: GraphTx,
    p: Principal,
    type: string,
    id: string,
    r?: MatchingRequest,
    newQuote = false,
  ) {
    if (!['ORG', 'PERSON'].includes(type) || !(await this.owns(tx, p, type, id)))
      throw new BizException('FORBIDDEN');
    if (p.typ === 'admin') return;
    await this.adult(tx, p);
    if (!r) return;
    if (type === 'ORG') {
      await this.graph.feature(tx, 'organizations');
      if (!r || !(await this.orgMatches(tx, r, id))) throw new BizException('FORBIDDEN');
      const benefits = await this.billing.entitlement(tx, id);
      const month = new Date(Date.now() + 8 * 3600000);
      month.setUTCDate(1);
      month.setUTCHours(0, 0, 0, 0);
      if (
        newQuote &&
        (await tx.matchingQuote.count({
          where: {
            providerType: type,
            providerId: id,
            createdAt: { gte: new Date(+month - 8 * 3600000) },
          },
        })) >= benefits.monthlyQuotes
      )
        throw new BizException('MEMBERSHIP_REQUIRED', 403, { reason: 'QUOTE_QUOTA' });
    } else {
      const person = await tx.person.findUniqueOrThrow({ where: { id } });
      if (
        !r ||
        r.audience !== 'ALL' ||
        !(await this.graph.personPublic(tx, person)) ||
        !(await this.professional(tx, p.id))
      )
        throw new BizException('FORBIDDEN');
      if (
        (
          await this.policies.forScope(tx, 'matching.individualProviderFee', {
            scopeType: 'PLATFORM',
            scopeId: 'PLATFORM',
          })
        ).value.boolean
      )
        throw new BizException('POLICY_DENIED', 403, {
          reason: 'INDIVIDUAL_PROVIDER_FEE_UNCONFIGURED',
        });
    }
  }
  async request(tx: GraphTx, p: Principal, id: string) {
    const r = await tx.matchingRequest.findUnique({ where: { id } });
    if (!r) throw new BizException('NOT_FOUND');
    const buyer = await this.owns(tx, p, r.buyerType, r.buyerId);
    if (buyer) return { r, buyer: true, reveal: true };
    const quotes = await tx.matchingQuote.findMany({ where: { requestId: id } });
    for (const q of quotes)
      if (await this.owns(tx, p, q.providerType, q.providerId))
        return { r, buyer: false, reveal: !r.anonymous || q.status === 'AWARDED' };
    if (['OPEN', 'EVALUATING'].includes(r.status) && r.expiresAt > new Date()) {
      const orgs = await tx.organization.findMany({
        where: { status: 'PUBLISHED', deletedAt: null, mergedIntoId: null },
        select: { id: true },
      });
      for (const org of orgs)
        if ((await this.owns(tx, p, 'ORG', org.id)) && (await this.orgMatches(tx, r, org.id)))
          return { r, buyer: false, reveal: !r.anonymous };
      if (r.audience === 'ALL' && (await this.professional(tx, p.id))) {
        const person = await tx.person.findFirst({
          where: { userId: p.id, deletedAt: null, mergedIntoId: null },
        });
        if (person && (await this.graph.personPublic(tx, person)))
          return { r, buyer: false, reveal: !r.anonymous };
      }
    }
    throw new BizException('NOT_FOUND');
  }
  async quote(tx: GraphTx, p: Principal, id: string) {
    const q = await tx.matchingQuote.findUnique({ where: { id }, include: { request: true } });
    if (!q) throw new BizException('NOT_FOUND');
    const buyer = await this.owns(tx, p, q.request.buyerType, q.request.buyerId),
      provider = await this.owns(tx, p, q.providerType, q.providerId);
    if (!buyer && !provider) throw new BizException('NOT_FOUND');
    return { q, r: q.request, buyer, provider };
  }
  async quoteContext(tx: GraphTx, p: Principal | undefined, id: string, write = false) {
    if (!p) throw new BizException('NOT_FOUND');
    if (p.typ === 'user') {
      await this.graph.feature(tx, 'matching');
      await this.adult(tx, p);
    }
    const { q, r } = await this.quote(tx, p, id);
    if (
      write &&
      (['CANCELLED', 'EXPIRED', 'COMPLETED'].includes(r.status) ||
        ['WITHDRAWN', 'DECLINED', 'EXPIRED'].includes(q.status) ||
        (r.status !== 'AWARDED' && r.expiresAt <= new Date()))
    )
      throw new BizException('INVALID_STATE_TRANSITION');
    return { authorUserId: null, visibility: 'PARTIES', version: q.version, status: 'PUBLISHED' };
  }
  async deal(tx: GraphTx, p: Principal, id: string) {
    const d = await tx.matchingDeal.findUnique({ where: { id } });
    if (!d) throw new BizException('NOT_FOUND');
    const buyer = await this.owns(tx, p, d.buyerType, d.buyerId),
      provider = await this.owns(tx, p, d.providerType, d.providerId);
    if (!buyer && !provider) throw new BizException('NOT_FOUND');
    return { d, buyer, provider };
  }
}
export const quoteCurrent = (q: MatchingQuote) =>
  ['SUBMITTED', 'SHORTLISTED'].includes(q.status) && q.validUntil > new Date();
