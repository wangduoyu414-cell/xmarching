import { Prisma } from '../../generated/prisma/client';
import { currentMemberWhere } from './activity-facts';
import { activeRoles } from './identity';
import { clinicLiveAudience, clinicLiveExclusions } from './clinic-live';
export type LiveScope = { scopeType: string; scopeId: string; id?: string };
/** Resolve current membership on every access; attendance never grants lasting access. */
export async function liveScopes(tx: Prisma.TransactionClient, userId: string) {
  const [roles, members, affiliations, enrollments] = await Promise.all([
    tx.scopeRole.findMany({ where: { ...activeRoles(), userId } }),
    tx.teamMember.findMany({ where: currentMemberWhere(userId), select: { teamId: true } }),
    tx.schoolAffiliation.findMany({
      where: { userId, status: 'APPROVED' },
      select: { schoolId: true },
    }),
    tx.campEnrollment.findMany({
      where: { userId, status: { in: ['ENROLLED', 'COMPLETED'] } },
      select: { campId: true },
    }),
  ]);
  const schoolManagers = roles
    .filter((r) => r.scopeType === 'SCHOOL' && r.role === 'SCHOOL_ADMIN')
    .map((r) => r.scopeId);
  const schools = await tx.school.findMany({
    where: {
      id: { in: [...affiliations.map((a) => a.schoolId), ...schoolManagers] },
      status: 'ACTIVE',
      mergedIntoId: null,
    },
    select: { id: true },
  });
  const candidates = await tx.team.findMany({
    where: {
      deletedAt: null,
      mergedIntoId: null,
      OR: [
        {
          id: {
            in: [
              ...members.map((m) => m.teamId),
              ...roles
                .filter(
                  (r) => r.scopeType === 'TEAM' && ['TEAM_ADMIN', 'TEAM_COACH'].includes(r.role),
                )
                .map((r) => r.scopeId),
            ],
          },
        },
        { schoolId: { in: schoolManagers } },
      ],
    },
    select: { id: true, schoolId: true },
  });
  const activeSchools = new Set(
    (
      await tx.school.findMany({
        where: {
          id: { in: candidates.flatMap((t) => (t.schoolId ? [t.schoolId] : [])) },
          status: 'ACTIVE',
          mergedIntoId: null,
        },
        select: { id: true },
      })
    ).map((s) => s.id),
  );
  const teams = candidates.filter((t) => !t.schoolId || activeSchools.has(t.schoolId));
  const camps = await tx.camp.findMany({
    where: {
      id: {
        in: [
          ...enrollments.map((e) => e.campId),
          ...roles
            .filter((r) => r.scopeType === 'CAMP' && r.role === 'CAMP_HEAD')
            .map((r) => r.scopeId),
        ],
      },
      status: { in: ['OPEN', 'COMPLETED'] },
    },
    select: { id: true },
  });
  return {
    schools: schools.map((s) => s.id),
    teams: teams.map((t) => t.id),
    camps: camps.map((c) => c.id),
  };
}
export async function liveAudienceWhere(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<Prisma.LiveSessionWhereInput> {
  const s = await liveScopes(tx, userId);
  return {
    id: { notIn: await clinicLiveExclusions(tx, userId) },
    OR: [
      { scopeType: 'PLATFORM', scopeId: 'PLATFORM' },
      { scopeType: 'SCHOOL', scopeId: { in: s.schools } },
      { scopeType: 'TEAM', scopeId: { in: s.teams } },
      { scopeType: 'CAMP', scopeId: { in: s.camps } },
    ],
  };
}
export async function liveAudience(tx: Prisma.TransactionClient, scope: LiveScope, userId: string) {
  if (scope.id && !(await clinicLiveAudience(tx, scope.id, userId))) return false;
  if (scope.scopeType === 'PLATFORM') return scope.scopeId === 'PLATFORM';
  const s = await liveScopes(tx, userId);
  return (
    scope.scopeType === 'TEAM'
      ? s.teams
      : scope.scopeType === 'SCHOOL'
        ? s.schools
        : scope.scopeType === 'CAMP'
          ? s.camps
          : []
  ).includes(scope.scopeId);
}
