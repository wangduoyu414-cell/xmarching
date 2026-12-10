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

export interface SpaceModeratorRoleLike {
  role: string;
  scopeType: string;
  scopeId: string;
  status: string;
  startsAt: Date | null;
  endsAt: Date | null;
}

/**
 * 「有效 MODERATOR 角色」判定，与 identity.ts 的 activeRoles() 同口径：
 * 状态 ACTIVE、已到开始时间（startsAt 为空或 <= now）、未到结束时间（endsAt 为空或 > now）。
 */
export function isEffectiveModeratorRole(
  role: SpaceModeratorRoleLike,
  spaceId: string,
  now = new Date(),
): boolean {
  return (
    role.role === 'MODERATOR' &&
    role.scopeType === 'SPACE' &&
    role.scopeId === spaceId &&
    role.status === 'ACTIVE' &&
    (!role.startsAt || role.startsAt <= now) &&
    (!role.endsAt || role.endsAt > now)
  );
}

export interface SpaceSanctionLike {
  level: string;
  scopeType: string;
  scopeId: string;
  until: Date | null;
  revokedAt: Date | null;
}

const BLOCKING_SANCTION_LEVELS = ['LIMIT', 'MUTE', 'BAN'];

/**
 * 生效中的分区制裁判定：未撤销、级别为 LIMIT/MUTE/BAN、未到期（until 为空或 > now），
 * 且范围为全平台，或（spaceId 给定时）正是该分区。与原 unsanctioned 的 SQL 条件同口径。
 */
export function isActiveSpaceSanction(
  sanction: SpaceSanctionLike,
  spaceId: string | undefined,
  now = new Date(),
): boolean {
  return (
    !sanction.revokedAt &&
    BLOCKING_SANCTION_LEVELS.includes(sanction.level) &&
    (!sanction.until || sanction.until > now) &&
    (sanction.scopeType === 'PLATFORM' ||
      (spaceId !== undefined && sanction.scopeType === 'SPACE' && sanction.scopeId === spaceId))
  );
}

export async function hasActiveSpaceSanction(
  tx: Tx,
  userId: string,
  spaceId?: string,
  now = new Date(),
): Promise<boolean> {
  const rows = await tx.sanction.findMany({
    where: { userId, revokedAt: null, level: { in: BLOCKING_SANCTION_LEVELS } },
    select: { level: true, scopeType: true, scopeId: true, until: true, revokedAt: true },
  });
  return rows.some((s) => isActiveSpaceSanction(s, spaceId, now));
}

/**
 * 当前用户有效担任版主的分区 id 集合，与 moderation.ts 的 moderator() 权限判定完全一致：
 * 已认证社区用户（certifiedCommunityUser）、分区范围仍有效（spaceScopeActive，
 * 即 spaceMembership 对版主的前置条件）、未被移出该分区（在该分区的 SpaceMember 记录
 * 不是 REMOVED，与 spaceMembership 同口径）、有有效的 SPACE/MODERATOR 角色，
 * 且没有在该分区或全平台生效的 LIMIT/MUTE/BAN 制裁（原 unsanctioned）。
 * 调用方还须保证分区对用户可读（列表/详情已由 readSpace 过滤，审核接口先经 access.space 加载），
 * 未登录（userId 为空）一律得空集。一次查出全部版主分区，列表接口不应逐分区调用。
 */
export async function effectiveModeratorSpaceIds(
  tx: Tx,
  userId: string | undefined,
  now = new Date(),
): Promise<Set<string>> {
  if (!userId || !(await certifiedCommunityUser(tx, userId))) return new Set();
  const roles = await tx.scopeRole.findMany({
    where: { userId, role: 'MODERATOR', scopeType: 'SPACE' },
    select: {
      role: true,
      scopeType: true,
      scopeId: true,
      status: true,
      startsAt: true,
      endsAt: true,
    },
  });
  const candidateIds = [
    ...new Set(
      roles.filter((r) => isEffectiveModeratorRole(r, r.scopeId, now)).map((r) => r.scopeId),
    ),
  ];
  if (!candidateIds.length) return new Set();
  const spaces = await tx.space.findMany({ where: { id: { in: candidateIds } } });
  const candidates = new Set(candidateIds);
  const ids = new Set<string>();
  for (const s of spaces)
    if (candidates.has(s.id) && (await spaceScopeActive(tx, s))) ids.add(s.id);
  if (!ids.size) return ids;
  const removed = await tx.spaceMember.findMany({
    where: { userId, spaceId: { in: [...ids] }, status: 'REMOVED' },
    select: { spaceId: true },
  });
  for (const m of removed) ids.delete(m.spaceId);
  if (!ids.size) return ids;
  const sanctions = await tx.sanction.findMany({
    where: { userId, revokedAt: null, level: { in: BLOCKING_SANCTION_LEVELS } },
    select: { level: true, scopeType: true, scopeId: true, until: true, revokedAt: true },
  });
  for (const s of sanctions) {
    if (s.scopeType === 'PLATFORM' && isActiveSpaceSanction(s, undefined, now)) return new Set();
    if (s.scopeType === 'SPACE' && isActiveSpaceSanction(s, s.scopeId, now)) ids.delete(s.scopeId);
  }
  return ids;
}

/** 单个分区的版主判定，与批量版 effectiveModeratorSpaceIds 共用同一逻辑。 */
export async function isEffectiveSpaceModerator(
  tx: Tx,
  userId: string | undefined,
  space: Space,
  now = new Date(),
): Promise<boolean> {
  return (await effectiveModeratorSpaceIds(tx, userId, now)).has(space.id);
}
