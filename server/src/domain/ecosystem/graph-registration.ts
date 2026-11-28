import { ulid } from 'ulid';
import { Prisma, Registration } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { activeRoles } from './identity';
import { policyMinor } from './policies';
import { recordTeamChange } from './activity-facts';

export async function registrationSelection(
  tx: Prisma.TransactionClient,
  userId: string,
  seasonId: string,
  teamId?: string | null,
  showId?: string | null,
) {
  if (!teamId && !showId) return;
  if (!(await tx.featureFlag.findUnique({ where: { key: 'graph' } }))?.enabled)
    throw new BizException('FEATURE_DISABLED');
  if (!teamId) throw new BizException('VALIDATION_FAILED');
  const team = await tx.team.findFirst({ where: { id: teamId, deletedAt: null } });
  if (!team) throw new BizException('NOT_FOUND');
  if (
    !(await tx.scopeRole.count({
      where: {
        ...activeRoles(),
        userId,
        OR: [
          { scopeType: 'TEAM', scopeId: teamId, role: { in: ['TEAM_ADMIN', 'TEAM_COACH'] } },
          ...(team.schoolId
            ? [{ scopeType: 'SCHOOL', scopeId: team.schoolId, role: 'SCHOOL_ADMIN' }]
            : []),
        ],
      },
    }))
  )
    throw new BizException('FORBIDDEN');
  if (
    showId &&
    !(await tx.show.findFirst({
      where: { id: showId, teamId, seasonId, deletedAt: null, mergedIntoId: null },
    }))
  )
    throw new BizException('VALIDATION_FAILED');
}

/** Runs inside the existing locked registration approval; drafts never publish names automatically. */
export async function registrationGraph(
  tx: Prisma.TransactionClient,
  row: Registration,
  teamId: string,
  adminId: string,
) {
  if (!(await tx.featureFlag.findUnique({ where: { key: 'graph' } }))?.enabled) return row.showId;
  const event = await tx.event.findUniqueOrThrow({ where: { id: row.targetId } });
  if (
    row.showId &&
    !(await tx.show.findFirst({
      where: {
        id: row.showId,
        teamId,
        seasonId: event.seasonId,
        deletedAt: null,
        mergedIntoId: null,
      },
    }))
  )
    throw new BizException('INVALID_STATE_TRANSITION');
  const user = await tx.user.findUniqueOrThrow({ where: { id: row.userId } });
  const person = await tx.person.upsert({
    where: { userId: user.id },
    update: {},
    create: {
      id: ulid(),
      userId: user.id,
      slug: 'member-' + user.id.toLowerCase(),
      displayName: user.nickname,
      isMinor: policyMinor(user),
    },
  });
  const member = await tx.teamMember.findFirst({
    where: { teamId, userId: user.id },
    orderBy: { createdAt: 'desc' },
  });
  const data = {
    personId: person.id,
    status: 'CONFIRMED',
    confirmedBy: adminId,
    graduatedAt: null,
    toYear: null,
    rejoinRequiresApproval: false,
  };
  const saved = member
    ? await tx.teamMember.update({
        where: { id: member.id },
        data: { ...data, version: { increment: 1 } },
      })
    : await tx.teamMember.create({
        data: {
          id: ulid(),
          userId: user.id,
          teamId,
          role: 'LEADER',
          joinMethod: 'REGISTRATION',
          fromYear: new Date().getUTCFullYear(),
          ...data,
        },
      });
  if (!row.teamId)
    await tx.scopeRole.create({
      data: {
        id: ulid(),
        userId: user.id,
        role: 'TEAM_ADMIN',
        scopeType: 'TEAM',
        scopeId: teamId,
        status: 'ACTIVE',
        assignedBy: adminId,
        label: '报名审核确认领队',
      },
    });
  await recordTeamChange(tx, { teamId, kind: 'member', dedupeKey: saved.id + ':' + saved.version });
  if (row.showId) return row.showId;
  const show = await tx.show.upsert({
    where: { sourceKey: 'registration:' + row.id },
    update: {},
    create: {
      id: ulid(),
      teamId,
      seasonId: event.seasonId,
      title: { [row.locale]: row.programTitle?.trim() || row.teamName + ' · 演出节目' },
      source: 'REGISTRATION',
      sourceKey: 'registration:' + row.id,
    },
  });
  return show.id;
}
