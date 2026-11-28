import { ulid } from 'ulid';
import { Claim, Prisma, Registration, User } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { activeRoles } from './identity';
import { GraphTx } from './graph-access';
import { policyMinor } from './policies';

export function registrationClaimMatch(user: User, row: Registration) {
  return (
    !!row.approvedAt &&
    ['AWAITING_PAYMENT', 'CONFIRMED'].includes(row.status) &&
    (row.userId === user.id ||
      (!!user.verifiedPhoneKey &&
        user.verifiedPhoneKey === row.leaderPhoneCountryCode + row.leaderPhone) ||
      (!!user.verifiedEmailKey &&
        user.verifiedEmailKey.toLowerCase() === row.leaderEmail.trim().toLowerCase()))
  );
}
const conflict = () => {
  throw new BizException('INVALID_STATE_TRANSITION', 422, {
    reason: '该档案已有归属或授权已变化，请先核对',
  });
};
/** The claim stores only its own effects, so withdrawal never removes pre-existing authority. */
export async function grantClaim(
  tx: GraphTx,
  row: Claim,
  actorId: string,
): Promise<Prisma.InputJsonObject> {
  if (
    await tx.claim.count({
      where: {
        subjectType: row.subjectType,
        subjectId: row.subjectId,
        status: 'APPROVED',
        id: { not: row.id },
      },
    })
  )
    conflict();
  if (row.subjectType === 'TEAM') {
    const existing = await tx.scopeRole.findFirst({
      where: {
        ...activeRoles(),
        userId: row.claimantId,
        scopeType: 'TEAM',
        scopeId: row.subjectId,
        role: 'TEAM_ADMIN',
      },
    });
    if (existing) return {};
    const role = await tx.scopeRole.create({
      data: {
        id: ulid(),
        userId: row.claimantId,
        scopeType: 'TEAM',
        scopeId: row.subjectId,
        role: 'TEAM_ADMIN',
        status: 'ACTIVE',
        assignedBy: actorId,
        label: '档案认领授权',
      },
    });
    return { scopeRoleId: role.id, scopeRoleVersion: role.version };
  }
  if (row.subjectType === 'PERSON') {
    const person = await tx.person.findUniqueOrThrow({ where: { id: row.subjectId } });
    const owned = await tx.person.findUnique({ where: { userId: row.claimantId } });
    if ((person.userId && person.userId !== row.claimantId) || (owned && owned.id !== person.id))
      conflict();
    if (person.userId) return {};
    const user = await tx.user.findUniqueOrThrow({ where: { id: row.claimantId } });
    await tx.person.update({
      where: { id: person.id },
      data: {
        userId: user.id,
        isMinor: policyMinor(user),
        visibility: 'PRIVATE',
        version: { increment: 1 },
      },
    });
    return { personId: person.id };
  }
  if (row.subjectType === 'ORG') {
    if (
      await tx.orgMember.count({
        where: {
          orgId: row.subjectId,
          role: 'OWNER',
          status: 'ACTIVE',
          userId: { not: row.claimantId },
        },
      })
    )
      conflict();
    const org = await tx.organization.findUniqueOrThrow({ where: { id: row.subjectId } });
    const old = await tx.orgMember.findUnique({
      where: { orgId_userId: { orgId: row.subjectId, userId: row.claimantId } },
    });
    let grant: Prisma.InputJsonObject = {};
    if (!old || old.status !== 'ACTIVE' || old.role !== 'OWNER') {
      const saved = old
        ? await tx.orgMember.update({
            where: { id: old.id },
            data: { status: 'ACTIVE', role: 'OWNER', version: { increment: 1 } },
          })
        : await tx.orgMember.create({
            data: {
              id: ulid(),
              orgId: row.subjectId,
              userId: row.claimantId,
              role: 'OWNER',
              status: 'ACTIVE',
            },
          });
      grant = {
        orgMemberId: saved.id,
        orgMemberVersion: saved.version,
        previousRole: old?.role ?? null,
        previousStatus: old?.status ?? null,
      };
    }
    await tx.organization.update({
      where: { id: row.subjectId },
      data: { claimStatus: 'CLAIMED', version: { increment: 1 } },
    });
    return { ...grant, previousClaimStatus: org.claimStatus };
  }
  const credit = await tx.credit.findUniqueOrThrow({ where: { id: row.subjectId } });
  let person = await tx.person.findUnique({ where: { userId: row.claimantId } });
  if (credit.subjectType !== 'NAME_ONLY') {
    if (credit.subjectType !== 'PERSON' || !person || credit.subjectId !== person.id) conflict();
    return {};
  }
  if (person?.deletedAt || person?.mergedIntoId) conflict();
  if (!person) {
    const user = await tx.user.findUniqueOrThrow({ where: { id: row.claimantId } });
    person = await tx.person.create({
      data: {
        id: ulid(),
        slug: 'member-' + user.id.toLowerCase(),
        displayName: user.nickname,
        userId: user.id,
        isMinor: policyMinor(user),
      },
    });
  }
  const saved = await tx.credit.update({
    where: { id: credit.id },
    data: { subjectType: 'PERSON', subjectId: person.id, version: { increment: 1 } },
  });
  return { creditId: credit.id, creditVersion: saved.version, nameText: credit.nameText };
}

export async function revokeClaimGrant(tx: GraphTx, row: Claim) {
  const grant = (row.grant ?? {}) as Record<string, string | number | null>;
  if (grant.scopeRoleId) {
    const changed = await tx.scopeRole.updateMany({
      where: {
        id: String(grant.scopeRoleId),
        userId: row.claimantId,
        version: Number(grant.scopeRoleVersion),
        status: 'ACTIVE',
      },
      data: { status: 'REVOKED', version: { increment: 1 } },
    });
    if (
      !changed.count &&
      (await tx.scopeRole.count({ where: { id: String(grant.scopeRoleId), status: 'ACTIVE' } }))
    )
      conflict();
  }
  if (grant.personId)
    await tx.person.updateMany({
      where: { id: String(grant.personId), userId: row.claimantId },
      data: { userId: null, visibility: 'PRIVATE', version: { increment: 1 } },
    });
  if (grant.orgMemberId) {
    const member = await tx.orgMember.findUnique({ where: { id: String(grant.orgMemberId) } });
    if (member && member.status !== 'REVOKED') {
      if (member.version !== grant.orgMemberVersion) conflict();
      await tx.orgMember.update({
        where: { id: member.id },
        data: {
          role: String(grant.previousRole ?? 'OWNER'),
          status: String(grant.previousStatus ?? 'REVOKED'),
          version: { increment: 1 },
        },
      });
    }
  }
  if (
    grant.previousClaimStatus !== undefined &&
    !(await tx.orgMember.count({
      where: { orgId: row.subjectId, role: 'OWNER', status: 'ACTIVE' },
    }))
  )
    await tx.organization.update({
      where: { id: row.subjectId },
      data: { claimStatus: String(grant.previousClaimStatus), version: { increment: 1 } },
    });
  if (grant.creditId) {
    const credit = await tx.credit.findUniqueOrThrow({ where: { id: String(grant.creditId) } });
    if (credit.version !== grant.creditVersion) conflict();
    await tx.credit.update({
      where: { id: credit.id },
      data: {
        subjectType: 'NAME_ONLY',
        subjectId: null,
        nameText: grant.nameText == null ? null : String(grant.nameText),
        version: { increment: 1 },
      },
    });
  }
}
