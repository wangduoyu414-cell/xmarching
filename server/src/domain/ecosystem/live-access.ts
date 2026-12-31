import { Prisma } from '../../generated/prisma/client';
import { currentMemberWhere } from './activity-facts';
import { activeRoles } from './identity';
import { clinicLiveAudienceMembers, clinicLiveExclusions } from './clinic-live';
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
export async function liveAudienceMembers(
  tx: Prisma.TransactionClient,
  scope: LiveScope,
  ids: string[],
) {
  const allowed = new Set<string>();
  if (!ids.length) return allowed;
  const userId = { in: ids };
  const now = new Date();
  const add = (rows: { userId: string | null }[]) => {
    for (const row of rows) if (row.userId) allowed.add(row.userId);
  };
  const schoolAdmin = (id: string): Prisma.ScopeRoleWhereInput => ({
    scopeType: 'SCHOOL',
    scopeId: id,
    role: 'SCHOOL_ADMIN',
  });
  const roles: Prisma.ScopeRoleWhereInput[] = [];
  const id = scope.scopeId;
  if (scope.scopeType === 'PLATFORM' && id === 'PLATFORM') {
    for (const key of ids) allowed.add(key);
  } else if (scope.scopeType === 'TEAM') {
    const team = await tx.team.findFirst({
      where: { id, deletedAt: null, mergedIntoId: null },
      select: { schoolId: true },
    });
    if (!team) return allowed;
    if (team.schoolId) {
      if (
        !(await tx.school.count({
          where: { id: team.schoolId, status: 'ACTIVE', mergedIntoId: null },
        }))
      )
        return allowed;
      roles.push(schoolAdmin(team.schoolId));
    }
    roles.push({ scopeType: 'TEAM', scopeId: id, role: { in: ['TEAM_ADMIN', 'TEAM_COACH'] } });
    add(
      await tx.teamMember.findMany({
        where: { ...currentMemberWhere(userId, now), teamId: id },
        select: { userId: true },
      }),
    );
  } else if (scope.scopeType === 'SCHOOL') {
    if (!(await tx.school.count({ where: { id, status: 'ACTIVE', mergedIntoId: null } })))
      return allowed;
    roles.push(schoolAdmin(id));
    add(
      await tx.schoolAffiliation.findMany({
        where: { schoolId: id, userId, status: 'APPROVED' },
        select: { userId: true },
      }),
    );
  } else if (scope.scopeType === 'CAMP') {
    if (!(await tx.camp.count({ where: { id, status: { in: ['OPEN', 'COMPLETED'] } } })))
      return allowed;
    roles.push({ scopeType: 'CAMP', scopeId: id, role: 'CAMP_HEAD' });
    add(
      await tx.campEnrollment.findMany({
        where: { campId: id, userId, status: { in: ['ENROLLED', 'COMPLETED'] } },
        select: { userId: true },
      }),
    );
  }
  if (roles.length)
    add(
      await tx.scopeRole.findMany({
        where: { ...activeRoles(now), userId, OR: roles },
        select: { userId: true },
      }),
    );
  return scope.id ? clinicLiveAudienceMembers(tx, scope.id, allowed) : allowed;
}
export async function liveAudience(tx: Prisma.TransactionClient, scope: LiveScope, userId: string) {
  return (await liveAudienceMembers(tx, scope, [userId])).has(userId);
}
