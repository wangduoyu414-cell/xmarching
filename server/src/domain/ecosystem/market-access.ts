import { Injectable } from '@nestjs/common';
import { BizException } from '../../common/errors/biz.exception';
import { CreatorProfile, Prisma } from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { GraphAccess, GraphTx } from './graph-access';
import { activeRoles } from './identity';
import { EcosystemPolicies, policyMinor } from './policies';
import { currentMemberWhere } from './activity-facts';
@Injectable()
export class MarketAccess {
  constructor(
    readonly graph: GraphAccess,
    readonly policies: EcosystemPolicies,
  ) {}
  run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.graph.run(p, fn, 'ecosystem_market', write, 'market');
  }
  async adult(tx: GraphTx, userId: string) {
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== 'ACTIVE' || policyMinor(user)) throw new BizException('FORBIDDEN');
    return user;
  }
  async owned(tx: GraphTx, p: Principal, type: string, id: string) {
    if (p.typ === 'admin') return;
    await this.adult(tx, p.id);
    if (type === 'PERSON') {
      if (
        !(await tx.person.count({
          where: { id, userId: p.id, isMinor: false, deletedAt: null, mergedIntoId: null },
        }))
      )
        throw new BizException('FORBIDDEN');
    } else if (type !== 'ORG' || !(await this.graph.orgAllowed(tx, p, id)))
      throw new BizException('FORBIDDEN');
  }
  async verified(tx: GraphTx, ownerType: string, ownerId: string) {
    const valid = { status: 'APPROVED', OR: [{ validTo: null }, { validTo: { gt: new Date() } }] };
    if (ownerType === 'ORG') {
      if (
        !(await tx.organization.count({
          where: {
            id: ownerId,
            status: 'PUBLISHED',
            claimStatus: 'CLAIMED',
            deletedAt: null,
            mergedIntoId: null,
          },
        }))
      )
        return false;
      return !!(await tx.verification.count({
        where: { ...valid, subjectType: 'ORG', subjectId: ownerId, type: 'ORG_LICENSE' },
      }));
    }
    const person = await tx.person.findFirst({
      where: {
        id: ownerId,
        status: 'PUBLISHED',
        visibility: 'PUBLIC',
        isMinor: false,
        deletedAt: null,
        mergedIntoId: null,
      },
    });
    if (!person?.userId) return false;
    const user = await tx.user.findUnique({ where: { id: person.userId } });
    if (!user || user.status !== 'ACTIVE' || policyMinor(user)) return false;
    return !!(await tx.verification.count({
      where: {
        AND: [
          valid,
          {
            type: 'REAL_NAME',
            OR: [
              { subjectType: 'PERSON', subjectId: person.id },
              { subjectType: 'USER', subjectId: user.id },
            ],
          },
        ],
      },
    }));
  }
  async profile(tx: GraphTx, id: string, p?: Principal, write = false) {
    const row = await tx.creatorProfile.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    if (p) await this.owned(tx, p, row.ownerType, row.ownerId);
    if (write) {
      if (row.status !== 'ACTIVE' || !(await this.verified(tx, row.ownerType, row.ownerId)))
        throw new BizException('POLICY_DENIED', 403, { reason: 'CREATOR_VERIFICATION_REQUIRED' });
      if (p?.typ === 'user') {
        const fields = (await this.policies.forDomain(tx, 'market.access', p.id)).value.fields!;
        if (fields.find((f) => f.key === 'upload')?.value !== 'true')
          throw new BizException('POLICY_DENIED', 403, { key: 'market.access' });
      }
    }
    return row;
  }
  async mine(tx: GraphTx, p: Principal) {
    if (p.typ === 'admin') return {} satisfies Prisma.CreatorProfileWhereInput;
    const people = await tx.person.findMany({
        where: { userId: p.id, deletedAt: null, mergedIntoId: null },
        select: { id: true },
      }),
      members = await tx.orgMember.findMany({
        where: { userId: p.id, status: 'ACTIVE', role: { in: ['OWNER', 'ADMIN'] } },
        select: { orgId: true },
      }),
      roles = await tx.scopeRole.findMany({
        where: { ...activeRoles(), userId: p.id, scopeType: 'ORG', role: 'ORG_ADMIN' },
        select: { scopeId: true },
      });
    return {
      OR: [
        { ownerType: 'PERSON', ownerId: { in: people.map((r) => r.id) } },
        {
          ownerType: 'ORG',
          ownerId: { in: [...members.map((r) => r.orgId), ...roles.map((r) => r.scopeId)] },
        },
      ],
    } satisfies Prisma.CreatorProfileWhereInput;
  }
  async upload(tx: GraphTx, p: Principal) {
    if (p.typ !== 'user') throw new BizException('FORBIDDEN');
    await this.graph.feature(tx, 'market');
    const profiles = await tx.creatorProfile.findMany({ where: await this.mine(tx, p) });
    for (const row of profiles) {
      try {
        await this.profile(tx, row.id, p, true);
        return;
      } catch (e) {
        if (
          !(e instanceof BizException) ||
          !['POLICY_DENIED', 'FORBIDDEN', 'NOT_FOUND'].includes(e.code)
        )
          throw e;
      }
    }
    throw new BizException('POLICY_DENIED', 403, { reason: 'CREATOR_VERIFICATION_REQUIRED' });
  }
  async buyer(tx: GraphTx, userId: string, teamId: string, seasonId: string) {
    await this.graph.feature(tx, 'market');
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== 'ACTIVE') throw new BizException('FORBIDDEN');
    const fields = (await this.policies.forDomain(tx, 'market.access', userId)).value.fields!;
    if (fields.find((f) => f.key === 'purchase')?.value === 'OFF')
      throw new BizException('POLICY_DENIED', 403, { key: 'market.access' });
    const team = await tx.team.findFirst({
        where: { id: teamId, status: 'PUBLISHED', deletedAt: null, mergedIntoId: null },
      }),
      season = await tx.season.findFirst({
        where: { id: seasonId, status: 'PUBLISHED', deletedAt: null },
      });
    if (!team || !season) throw new BizException('NOT_FOUND');
    if (
      !(await tx.teamMember.count({ where: { ...currentMemberWhere(userId), teamId } })) &&
      !(await this.graph.teamAllowed(tx, { id: userId, typ: 'user' } as Principal, teamId))
    )
      throw new BizException('FORBIDDEN');
    return {
      user,
      team,
      season,
      guardianRequired:
        policyMinor(user) || fields.find((f) => f.key === 'purchase')?.value === 'GUARDIAN',
    };
  }
  async visibleCreatorIds(tx: GraphTx) {
    const now = new Date(),
      adultBefore = new Date(
        Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()),
      );
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT c.id FROM creator_profiles c LEFT JOIN people p ON c.owner_type='PERSON' AND p.id=c.owner_id LEFT JOIN users u ON u.id=p.user_id LEFT JOIN organizations o ON c.owner_type='ORG' AND o.id=c.owner_id WHERE c.status='ACTIVE' AND ((c.owner_type='PERSON' AND p.status='PUBLISHED' AND p.visibility='PUBLIC' AND p.is_minor=0 AND p.deleted_at IS NULL AND p.merged_into_id IS NULL AND u.status='ACTIVE' AND u.is_minor=0 AND u.birth_date<=${adultBefore} AND EXISTS(SELECT 1 FROM verifications v WHERE v.type='REAL_NAME' AND v.status='APPROVED' AND (v.valid_to IS NULL OR v.valid_to>${now}) AND ((v.subject_type='PERSON' AND v.subject_id=p.id) OR (v.subject_type='USER' AND v.subject_id=u.id)))) OR (c.owner_type='ORG' AND o.status='PUBLISHED' AND o.claim_status='CLAIMED' AND o.deleted_at IS NULL AND o.merged_into_id IS NULL AND EXISTS(SELECT 1 FROM verifications v WHERE v.type='ORG_LICENSE' AND v.subject_type='ORG' AND v.subject_id=o.id AND v.status='APPROVED' AND (v.valid_to IS NULL OR v.valid_to>${now}))))`;
    return rows.map((r) => r.id);
  }
  profileView(r: CreatorProfile, verified: boolean) {
    return {
      id: r.id,
      ownerType: r.ownerType,
      ownerId: r.ownerId,
      displayName: r.displayName,
      status: r.status,
      verified,
      payoutReady: !!r.payoutRefCipher,
      hasTaxInfo: !!r.taxInfoCipher,
      ...(r.contractRef ? { contractRef: r.contractRef } : {}),
      version: r.version,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }
}
