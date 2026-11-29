import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { resolveText } from '../../common/i18n';
import {
  AnnualElection,
  ElectionNomination,
  ElectionPeerReview,
  Prisma,
} from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { GraphAccess, GraphTx } from './graph-access';
import { certifiedCommunityUser } from './community-scope';
import { communityText } from './community-rules';
import { currentMemberWhere } from './activity-facts';
import { activeRoles } from './identity';
import { policyMinor } from './policies';
import { schoolRecord } from './school-access';
import { knowledgeSlug } from './knowledge';

import {
  ElectionQueryDto,
  ElectionInputDto,
  ElectionPatchDto,
  ElectionStatusDto,
  ElectionNominateDto,
  ElectionNominationDecisionDto,
  ElectionReviewInputDto,
} from './elections.dto';
export function electionQuorum(
  reviews: { role: string; decision: string }[],
  minCommittee: number,
  minPeers: number,
) {
  return (
    reviews.filter((r) => r.role === 'COMMITTEE' && r.decision !== 'ABSTAIN').length >=
      minCommittee &&
    reviews.filter((r) => r.role === 'PEER' && r.decision !== 'ABSTAIN').length >= minPeers
  );
}
export function electionTransition(from: string, to: string) {
  return (
    (
      {
        DRAFT: ['NOMINATING', 'OFFLINE'],
        NOMINATING: ['REVIEW', 'OFFLINE'],
        REVIEW: ['PUBLISHED', 'OFFLINE'],
        PUBLISHED: ['OFFLINE'],
      } as Record<string, string[]>
    )[from]?.includes(to) ?? false
  );
}
const view = (r: AnnualElection) => ({
  ...schoolRecord(r),
  slug: r.slug,
  year: r.year,
  title: r.title,
  rules: r.rules,
  categories: r.categories,
  committeePersonIds: r.committeePersonIds,
  nominationClosesAt: r.nominationClosesAt.toISOString(),
  reviewClosesAt: r.reviewClosesAt.toISOString(),
  minCommittee: r.minCommittee,
  minPeers: r.minPeers,
  status: r.status,
  freeParticipation: true,
});
const reviewView = (r: ElectionPeerReview) => ({
  ...schoolRecord(r),
  nominationId: r.nominationId,
  ...(r.reviewerId ? { reviewerId: r.reviewerId } : {}),
  role: r.role,
  decision: r.decision,
  comment: r.comment,
});
@Injectable()
export class Elections {
  constructor(private readonly graph: GraphAccess) {}
  private run<T>(p: Principal | undefined, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return p
      ? this.graph.run(p, fn, 'ecosystem_knowledge', write, 'yearbook')
      : this.graph.db.client.$transaction(async (tx) => {
          await this.graph.feature(tx, 'yearbook');
          return fn(tx);
        });
  }
  private admin(p: Principal) {
    if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
  }
  private version(r: { version: number }, version: number) {
    if (r.version !== version) throw new BizException('VERSION_CONFLICT');
  }
  private async election(tx: GraphTx, id: string) {
    const r = await tx.annualElection.findFirst({ where: { OR: [{ id }, { slug: id }] } });
    if (!r) throw new BizException('NOT_FOUND');
    return r;
  }
  private async adult(tx: GraphTx, p: Principal) {
    if (p.typ !== 'user') throw new BizException('FORBIDDEN');
    const u = await tx.user.findUnique({ where: { id: p.id } });
    if (!u || policyMinor(u)) throw new BizException('FORBIDDEN');
  }
  private async committee(tx: GraphTx, e: AnnualElection, userId: string) {
    return (
      !!(await tx.person.count({
        where: {
          id: { in: e.committeePersonIds as string[] },
          userId,
          isMinor: false,
          deletedAt: null,
          mergedIntoId: null,
          status: 'PUBLISHED',
          visibility: 'PUBLIC',
        },
      })) && (await certifiedCommunityUser(tx, userId, true))
    );
  }
  private async target(tx: GraphTx, type: string, id: string, lang = 'zh-CN') {
    const where = { id, deletedAt: null, mergedIntoId: null, status: 'PUBLISHED' as const },
      text = async (v: unknown) => resolveText(v, lang, await tx.locale.findMany()).value;
    if (type === 'TEAM') {
      const r = await tx.team.findFirst({ where });
      return r ? text(r.name) : null;
    }
    if (type === 'ORG') {
      const r = await tx.organization.findFirst({ where });
      return r ? text(r.name) : null;
    }
    if (type === 'PERSON') {
      const r = await tx.person.findFirst({
        where: { ...where, visibility: 'PUBLIC', isMinor: false },
      });
      return r?.displayName ?? null;
    }
    if (type === 'SHOW') {
      const r = await tx.show.findFirst({ where });
      if (
        !r ||
        !(await tx.season.count({
          where: { id: r.seasonId, status: 'PUBLISHED', deletedAt: null },
        })) ||
        !(await tx.team.count({ where: { ...where, id: r.teamId } }))
      )
        return null;
      return text(r.title);
    }
    return null;
  }
  private async conflict(tx: GraphTx, n: ElectionNomination, userId: string) {
    if (n.nominatorId === userId) return true;
    if (n.targetType === 'PERSON')
      return !!(await tx.person.count({ where: { id: n.targetId, userId } }));
    if (n.targetType === 'ORG')
      return !!(await tx.orgMember.count({
        where: { orgId: n.targetId, userId, status: 'ACTIVE' },
      }));
    const teamId =
      n.targetType === 'TEAM'
        ? n.targetId
        : (await tx.show.findUnique({ where: { id: n.targetId } }))?.teamId;
    return (
      !!teamId &&
      (!!(await tx.teamMember.count({ where: { ...currentMemberWhere(userId), teamId } })) ||
        !!(await tx.scopeRole.count({
          where: { userId, scopeType: 'TEAM', scopeId: teamId, ...activeRoles() },
        })))
    );
  }
  private async quorum(tx: GraphTx, e: AnnualElection, n: ElectionNomination) {
    const valid: ElectionPeerReview[] = [];
    for (const r of await tx.electionPeerReview.findMany({ where: { nominationId: n.id } })) {
      if (!r.reviewerId || (await this.conflict(tx, n, r.reviewerId))) continue;
      if (
        r.role === 'COMMITTEE'
          ? await this.committee(tx, e, r.reviewerId)
          : await certifiedCommunityUser(tx, r.reviewerId)
      )
        valid.push(r);
    }
    if (!electionQuorum(valid, e.minCommittee, e.minPeers))
      throw new BizException('INVALID_STATE_TRANSITION', 409, {
        reason: 'COMMITTEE_AND_PEER_REVIEW_REQUIRED',
      });
  }
  list(p: Principal | undefined, q: ElectionQueryDto, id?: string) {
    return this.run(p, false, async (tx) => {
      const admin = p?.typ === 'admin';
      if (id) {
        const r = await this.election(tx, id);
        if (!admin && !['NOMINATING', 'REVIEW', 'PUBLISHED'].includes(r.status))
          throw new BizException('NOT_FOUND');
        return view(r);
      }
      const where: Prisma.AnnualElectionWhereInput = {
        status: admin ? (q.status ?? undefined) : { in: ['NOMINATING', 'REVIEW', 'PUBLISHED'] },
        ...(q.q ? { title: { contains: q.q } } : {}),
      };
      const rows = await tx.annualElection.findMany({
        where,
        orderBy: [{ year: 'desc' }, { id: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      });
      return pageResult(rows.map(view), await tx.annualElection.count({ where }), q);
    });
  }
  save(p: Principal, input: ElectionInputDto | ElectionPatchDto, actor: AuditActor, id?: string) {
    return this.run(p, true, async (tx) => {
      this.admin(p);
      const old = id ? await this.election(tx, id) : null;
      if (old) {
        this.version(old, (input as ElectionPatchDto).version);
        if (old.status !== 'DRAFT') throw new BizException('INVALID_STATE_TRANSITION');
      }
      const v = { ...old, ...input } as ElectionInputDto,
        nominationClosesAt = new Date(v.nominationClosesAt),
        reviewClosesAt = new Date(v.reviewClosesAt);
      if (reviewClosesAt <= nominationClosesAt) throw new BizException('VALIDATION_FAILED');
      for (const personId of v.committeePersonIds) {
        const person = await tx.person.findFirst({
          where: {
            id: personId,
            isMinor: false,
            deletedAt: null,
            mergedIntoId: null,
            status: 'PUBLISHED',
            visibility: 'PUBLIC',
          },
        });
        if (!person?.userId || !(await certifiedCommunityUser(tx, person.userId, true)))
          throw new BizException('VALIDATION_FAILED');
      }
      const data = {
        slug: knowledgeSlug(v.slug),
        year: v.year,
        title: communityText(v.title, 200),
        rules: communityText(v.rules, 20000),
        categories: v.categories.map((c) => communityText(c, 100)),
        committeePersonIds: v.committeePersonIds,
        nominationClosesAt,
        reviewClosesAt,
        minCommittee: v.minCommittee ?? 1,
        minPeers: v.minPeers ?? 1,
      };
      if (new Set(data.categories).size !== data.categories.length)
        throw new BizException('VALIDATION_FAILED');
      const row = old
        ? await tx.annualElection.update({
            where: { id: old.id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.annualElection.create({ data: { ...data, id: ulid() } });
      await this.graph.log(
        tx,
        p,
        actor,
        'election.save',
        'ANNUAL_ELECTION',
        row.id,
        old,
        view(row),
      );
      return view(row);
    });
  }
  status(p: Principal, id: string, input: ElectionStatusDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      this.admin(p);
      const e = await this.election(tx, id);
      this.version(e, input.version);
      if (!electionTransition(e.status, input.status))
        throw new BizException('INVALID_STATE_TRANSITION');
      if (
        input.status === 'NOMINATING' &&
        (e.committeePersonIds as string[]).length < e.minCommittee
      )
        throw new BizException('VALIDATION_FAILED');
      if (input.status === 'PUBLISHED') {
        if (await tx.electionNomination.count({ where: { electionId: e.id, status: 'SUBMITTED' } }))
          throw new BizException('INVALID_STATE_TRANSITION', 409, {
            reason: 'UNRESOLVED_NOMINATIONS',
          });
        const winners = await tx.electionNomination.findMany({
          where: { electionId: e.id, status: 'WINNER' },
        });
        if (!winners.length) throw new BizException('INVALID_STATE_TRANSITION');
        for (const n of winners) {
          if (!(await this.target(tx, n.targetType, n.targetId)))
            throw new BizException('VALIDATION_FAILED');
          await this.quorum(tx, e, n);
        }
      }
      const row = await tx.annualElection.update({
        where: { id: e.id },
        data: { status: input.status, version: { increment: 1 } },
      });
      await this.graph.log(
        tx,
        p,
        actor,
        'election.status',
        'ANNUAL_ELECTION',
        e.id,
        { status: e.status },
        { status: row.status },
      );
      return view(row);
    });
  }
  private async nominationView(tx: GraphTx, n: ElectionNomination, p: Principal, lang?: string) {
    const mine =
      p.typ === 'user'
        ? await tx.electionPeerReview.findUnique({
            where: { nominationId_reviewerId: { nominationId: n.id, reviewerId: p.id } },
          })
        : null;
    return {
      ...schoolRecord(n),
      electionId: n.electionId,
      category: n.category,
      targetType: n.targetType,
      targetId: n.targetId,
      targetName: (await this.target(tx, n.targetType, n.targetId, lang)) ?? '已隐藏',
      reason: n.reason,
      citation: n.citation,
      status: n.status,
      ...(p.typ === 'admin' && n.nominatorId ? { nominatorId: n.nominatorId } : {}),
      ...(mine ? { myReview: reviewView(mine) } : {}),
    };
  }
  nominations(p: Principal, q: ElectionQueryDto, electionId?: string) {
    return this.run(p, false, async (tx) => {
      if (electionId) electionId = (await this.election(tx, electionId)).id;
      const certified = p.typ === 'user' && (await certifiedCommunityUser(tx, p.id)),
        where: Prisma.ElectionNominationWhereInput = {
          ...(electionId ? { electionId } : {}),
          ...(q.status ? { status: q.status } : {}),
          ...(p.typ === 'admin'
            ? {}
            : {
                OR: [
                  { nominatorId: p.id },
                  ...(certified
                    ? [{ status: { in: ['ACCEPTED', 'WINNER'] }, election: { status: 'REVIEW' } }]
                    : []),
                ],
              }),
        };
      const rows = await tx.electionNomination.findMany({
        where,
        orderBy: { id: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      });
      return pageResult(
        await Promise.all(rows.map((n) => this.nominationView(tx, n, p, q.lang))),
        await tx.electionNomination.count({ where }),
        q,
      );
    });
  }
  nominate(p: Principal, id: string, input: ElectionNominateDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      await this.adult(tx, p);
      const e = await this.election(tx, id);
      if (e.status !== 'NOMINATING' || e.nominationClosesAt <= new Date())
        throw new BizException('INVALID_STATE_TRANSITION');
      if (
        !(e.categories as string[]).includes(input.category) ||
        !(await this.target(tx, input.targetType, input.targetId))
      )
        throw new BizException('VALIDATION_FAILED');
      const data = {
        electionId: e.id,
        category: input.category,
        targetType: input.targetType,
        targetId: input.targetId,
      };
      if (await tx.electionNomination.count({ where: data }))
        throw new BizException('VERSION_CONFLICT');
      const n = await tx.electionNomination.create({
        data: {
          ...data,
          id: ulid(),
          nominatorId: p.id,
          reason: communityText(input.reason, 4000),
          citation: '',
        },
      });
      await this.graph.log(tx, p, actor, 'election.nominate', 'ELECTION_NOMINATION', n.id, null, {
        electionId: e.id,
        targetId: n.targetId,
      });
      return this.nominationView(tx, n, p);
    });
  }
  decide(p: Principal, id: string, input: ElectionNominationDecisionDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      this.admin(p);
      const n = await tx.electionNomination.findUnique({ where: { id } });
      if (!n) throw new BizException('NOT_FOUND');
      const e = await this.election(tx, n.electionId);
      this.version(n, input.version);
      if (!['NOMINATING', 'REVIEW'].includes(e.status))
        throw new BizException('INVALID_STATE_TRANSITION');
      if (input.status === 'WINNER') {
        if (e.status !== 'REVIEW' || !['ACCEPTED', 'WINNER'].includes(n.status))
          throw new BizException('INVALID_STATE_TRANSITION');
        await this.quorum(tx, e, n);
      }
      const r = await tx.electionNomination.update({
        where: { id },
        data: {
          status: input.status,
          citation: communityText(input.citation, 4000),
          version: { increment: 1 },
        },
      });
      await this.graph.log(
        tx,
        p,
        actor,
        'election.decide',
        'ELECTION_NOMINATION',
        id,
        { status: n.status },
        { status: r.status, citation: r.citation },
      );
      return this.nominationView(tx, r, p);
    });
  }
  review(p: Principal, id: string, input: ElectionReviewInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      await this.adult(tx, p);
      const n = await tx.electionNomination.findUnique({ where: { id } });
      if (!n) throw new BizException('NOT_FOUND');
      const e = await this.election(tx, n.electionId);
      if (e.status !== 'REVIEW' || e.reviewClosesAt <= new Date() || n.status !== 'ACCEPTED')
        throw new BizException('INVALID_STATE_TRANSITION');
      if (
        !input.noConflict ||
        !(await certifiedCommunityUser(tx, p.id)) ||
        (await this.conflict(tx, n, p.id))
      )
        throw new BizException('FORBIDDEN');
      if (!(await this.target(tx, n.targetType, n.targetId))) throw new BizException('NOT_FOUND');
      if (await tx.electionPeerReview.count({ where: { nominationId: id, reviewerId: p.id } }))
        throw new BizException('VERSION_CONFLICT');
      const r = await tx.electionPeerReview.create({
        data: {
          id: ulid(),
          nominationId: id,
          reviewerId: p.id,
          role: (await this.committee(tx, e, p.id)) ? 'COMMITTEE' : 'PEER',
          decision: input.decision,
          comment: communityText(input.comment, 4000),
        },
      });
      await this.graph.log(tx, p, actor, 'election.review', 'ELECTION_REVIEW', r.id, null, {
        nominationId: id,
        role: r.role,
        decision: r.decision,
      });
      return reviewView(r);
    });
  }
  reviews(p: Principal, id: string) {
    return this.run(p, false, async (tx) => {
      this.admin(p);
      return (
        await tx.electionPeerReview.findMany({
          where: { nominationId: id },
          orderBy: { id: 'asc' },
        })
      ).map(reviewView);
    });
  }
  results(id: string, lang?: string) {
    return this.run(undefined, false, async (tx) => {
      const e = await this.election(tx, id);
      if (e.status !== 'PUBLISHED') throw new BizException('NOT_FOUND');
      const results = [];
      for (const n of await tx.electionNomination.findMany({
        where: { electionId: e.id, status: 'WINNER' },
        orderBy: [{ category: 'asc' }, { id: 'asc' }],
      })) {
        const targetName = await this.target(tx, n.targetType, n.targetId, lang);
        if (targetName)
          results.push({
            id: n.id,
            category: n.category,
            targetType: n.targetType,
            targetId: n.targetId,
            targetName,
            citation: n.citation,
          });
      }
      return results;
    });
  }
}
