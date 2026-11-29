import { Prisma, Space } from '../../generated/prisma/client';
import { currentMemberWhere } from './activity-facts';
import { activeRoles } from './identity';
import { policyMinor } from './policies';
import { effectivePersona } from './verification-state';

type Tx = Prisma.TransactionClient;
export async function certifiedCommunityUser(tx: Tx, userId: string, expertOnly = false) {
  const user = await tx.user.findUnique({ where: { id: userId } });
  if (!user || user.status !== 'ACTIVE' || policyMinor(user)) return false;
  const rows = await tx.userPersona.findMany({
    where: {
      userId,
      status: 'VERIFIED',
      persona: { in: expertOnly ? ['EXPERT', 'JUDGE'] : ['TEACHER', 'COACH', 'EXPERT', 'JUDGE'] },
    },
  });
  for (const row of rows) if ((await effectivePersona(tx, row)).status === 'VERIFIED') return true;
  return false;
}
export async function spaceScopeActive(tx: Tx, s: Space) {
  if (s.scopeType === 'PLATFORM') return s.scopeId === 'PLATFORM';
  if (s.scopeType === 'TEAM') {
    const t = await tx.team.findFirst({
      where: { id: s.scopeId, deletedAt: null, mergedIntoId: null },
    });
    return (
      !!t &&
      (!t.schoolId ||
        !!(await tx.school.count({
          where: { id: t.schoolId, status: 'ACTIVE', mergedIntoId: null },
        })))
    );
  }
  if (s.scopeType === 'SCHOOL')
    return !!(await tx.school.count({
      where: { id: s.scopeId, status: 'ACTIVE', mergedIntoId: null },
    }));
  if (s.scopeType === 'ORG')
    return !!(await tx.organization.count({
      where: { id: s.scopeId, deletedAt: null, mergedIntoId: null },
    }));
  if (s.scopeType === 'CAMP')
    return !!(await tx.camp.count({ where: { id: s.scopeId, status: { not: 'DRAFT' } } }));
  return false;
}
export async function spaceMembership(tx: Tx, s: Space, userId: string) {
  if (!(await spaceScopeActive(tx, s))) return false;
  const member = await tx.spaceMember.findUnique({
    where: { spaceId_userId: { spaceId: s.id, userId } },
  });
  if (member?.status === 'REMOVED') return false;
  const roles = await tx.scopeRole.findMany({ where: { userId, ...activeRoles() } });
  if (
    roles.some((r) => r.scopeType === 'SPACE' && r.scopeId === s.id && r.role === 'MODERATOR') &&
    (await certifiedCommunityUser(tx, userId))
  )
    return true;
  if (s.scopeType === 'TEAM') {
    const team = await tx.team.findUniqueOrThrow({ where: { id: s.scopeId } });
    if (
      roles.some(
        (r) =>
          (r.scopeType === 'TEAM' &&
            r.scopeId === s.scopeId &&
            ['TEAM_ADMIN', 'TEAM_COACH'].includes(r.role)) ||
          (r.scopeType === 'SCHOOL' && r.scopeId === team.schoolId && r.role === 'SCHOOL_ADMIN'),
      )
    )
      return true;
    if (s.kind === 'PROJECT' && member?.status !== 'ACTIVE') return false;
    return !!(await tx.teamMember.count({
      where: {
        ...currentMemberWhere(userId),
        teamId: s.scopeId,
        ...(s.kind === 'SECTION' ? { sectionCode: s.sectionCode } : {}),
      },
    }));
  }
  if (s.scopeType === 'SCHOOL')
    return (
      !!(await tx.schoolAffiliation.count({
        where: { schoolId: s.scopeId, userId, status: 'APPROVED' },
      })) ||
      roles.some(
        (r) => r.scopeType === 'SCHOOL' && r.scopeId === s.scopeId && r.role === 'SCHOOL_ADMIN',
      )
    );
  if (s.scopeType === 'ORG')
    return !!(await tx.orgMember.count({ where: { orgId: s.scopeId, userId, status: 'ACTIVE' } }));
  if (s.scopeType === 'CAMP')
    return (
      !!(await tx.campEnrollment.count({
        where: { campId: s.scopeId, userId, status: { in: ['ENROLLED', 'COMPLETED'] } },
      })) ||
      roles.some((r) => r.scopeType === 'CAMP' && r.scopeId === s.scopeId && r.role === 'CAMP_HEAD')
    );
  return member?.status === 'ACTIVE';
}
