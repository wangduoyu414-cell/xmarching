import { policyMinor } from './policies';
import type { User } from '../../generated/prisma/client';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import {
  Prisma,
  School,
  SchoolAffiliation,
  SchoolRequest,
  TeamMember,
} from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { permissionsForRoles } from '../auth/permissions';
import { lockAccount } from '../auth/account-state';
import { lockConfiguration } from '../site/configuration';
import { activeRoles } from './identity';
import { SchoolDto, SchoolAffiliationDto, SchoolRequestDto } from './schools.dto';
import { TeamMemberDto } from './graph.dto';
export type SchoolTx = Prisma.TransactionClient;
export const schoolRecord = (r: {
  id: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}) => ({
  id: r.id,
  version: r.version,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});
export function schoolName(value: string) {
  const name = value.normalize('NFKC').replace(/\s+/g, ' ').trim();
  if (!name || name.length > 200) throw new BizException('VALIDATION_FAILED');
  return name;
}
export const schoolView = (r: School): SchoolDto => ({
  ...schoolRecord(r),
  name: r.name,
  aliases: Array.isArray(r.aliases)
    ? r.aliases.filter((v): v is string => typeof v === 'string')
    : [],
  regionCode: r.regionCode,
  type: r.type as SchoolDto['type'],
  status: r.status as SchoolDto['status'],
  source: r.source as SchoolDto['source'],
  ...(r.mergedIntoId ? { mergedIntoId: r.mergedIntoId } : {}),
});
export const affiliationView = (r: SchoolAffiliation): SchoolAffiliationDto => ({
  ...schoolRecord(r),
  schoolId: r.schoolId,
  userId: r.userId,
  enrollYear: r.enrollYear,
  status: r.status as SchoolAffiliationDto['status'],
  via: r.via as SchoolAffiliationDto['via'],
  ...(r.reviewedBy ? { reviewedBy: r.reviewedBy } : {}),
});
export const requestView = (r: SchoolRequest): SchoolRequestDto => ({
  ...schoolRecord(r),
  name: r.name,
  regionCode: r.regionCode,
  type: r.type as SchoolRequestDto['type'],
  requestedBy: r.requestedBy,
  status: r.status as SchoolRequestDto['status'],
  ...(r.note ? { note: r.note } : {}),
  ...(r.mergedSchoolId ? { mergedSchoolId: r.mergedSchoolId } : {}),
});
export const memberView = (r: TeamMember): TeamMemberDto => ({
  ...schoolRecord(r),
  teamId: r.teamId,
  role: r.role as TeamMemberDto['role'],
  status: r.status as TeamMemberDto['status'],
  joinMethod: r.joinMethod as TeamMemberDto['joinMethod'],
  ...(r.userId ? { userId: r.userId } : {}),
  ...(r.personId ? { personId: r.personId } : {}),
  ...(r.sectionCode ? { sectionCode: r.sectionCode } : {}),
  ...(r.fromYear !== null ? { fromYear: r.fromYear } : {}),
  ...(r.toYear !== null ? { toYear: r.toYear } : {}),
  ...(r.confirmedBy ? { confirmedBy: r.confirmedBy } : {}),
  ...(r.graduatedAt ? { graduatedAt: r.graduatedAt.toISOString() } : {}),
  ...(r.lastShowId ? { lastShowId: r.lastShowId } : {}),
});
export async function schoolNotice(
  tx: SchoolTx,
  userId: string,
  key: string,
  title: string,
  body: string,
  link = '/learn/me',
) {
  const rows = await tx.$queryRaw<
    { status: string }[]
  >`SELECT status FROM users WHERE id=${userId} FOR UPDATE`;
  if (rows[0]?.status === 'ACTIVE')
    await tx.notification.create({ data: { id: ulid(), userId, key, title, body, link } });
}
export async function requireSchoolAdmin(tx: SchoolTx, id: string, write = true) {
  const a = await tx.admin.findUnique({
    where: { id },
    include: { roles: { include: { role: true } } },
  });
  if (
    !a ||
    a.deletedAt ||
    a.status !== 'ACTIVE' ||
    !permissionsForRoles(a.roles.map((r) => r.role)).includes(
      'ecosystem_schools:' + (write ? 'write' : 'read'),
    )
  )
    throw new BizException('FORBIDDEN');
}
@Injectable()
export class SchoolAccess {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
  ) {}
  async run<T>(p: Principal, fn: (tx: SchoolTx) => Promise<T>, write = true) {
    return this.db.client.$transaction(
      async (tx) => {
        await lockConfiguration(tx);
        if (p.typ === 'admin') await requireSchoolAdmin(tx, p.id, write);
        else {
          await lockAccount(tx, p.id, { active: true, sessionId: p.sessionId });
          if (!(await tx.featureFlag.findUnique({ where: { key: 'schools' } }))?.enabled)
            throw new BizException('FEATURE_DISABLED', 403, { feature: 'schools' });
        }
        return fn(tx);
      },
      { timeout: 30000, isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
  async school(tx: SchoolTx, id: string, followMerge = true): Promise<School> {
    const seen = new Set<string>();
    while (!seen.has(id)) {
      seen.add(id);
      const row = await tx.school.findUnique({ where: { id } });
      if (!row) throw new BizException('NOT_FOUND');
      if (followMerge && row.status === 'MERGED' && row.mergedIntoId) {
        id = row.mergedIntoId;
        continue;
      }
      if (followMerge && row.status !== 'ACTIVE') throw new BizException('SCHOOL_UNAVAILABLE', 409);
      return row;
    }
    throw new BizException('INVALID_STATE_TRANSITION');
  }
  async regions(tx: SchoolTx, code: string) {
    const codes: string[] = [];
    while (!codes.includes(code)) {
      const row = await tx.region.findUnique({ where: { code } });
      if (!row?.enabled) throw new BizException('NOT_FOUND');
      codes.push(code);
      if (!row.parentCode) return codes;
      code = row.parentCode;
    }
    throw new BizException('INVALID_STATE_TRANSITION');
  }
  async descendants(tx: SchoolTx, code: string) {
    await this.regions(tx, code);
    const all = await tx.region.findMany({ where: { enabled: true } }),
      codes = new Set([code]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const r of all)
        if (r.parentCode && codes.has(r.parentCode) && !codes.has(r.code)) {
          codes.add(r.code);
          changed = true;
        }
    }
    return [...codes];
  }
  async regionPermission(tx: SchoolTx, p: Principal, regionCode: string) {
    if (p.typ === 'admin') return;
    const codes = await this.regions(tx, regionCode);
    if (
      !(await tx.scopeRole.count({
        where: {
          userId: p.id,
          role: 'REGION_ADMIN',
          scopeType: 'REGION',
          scopeId: { in: codes },
          ...activeRoles(),
        },
      }))
    )
      throw new BizException('FORBIDDEN');
  }
  async schoolPermission(tx: SchoolTx, p: Principal, id: string) {
    const school = await this.school(tx, id);
    if (p.typ === 'admin') return school;
    if (
      await tx.scopeRole.count({
        where: {
          userId: p.id,
          role: 'SCHOOL_ADMIN',
          scopeType: 'SCHOOL',
          scopeId: school.id,
          ...activeRoles(),
        },
      })
    )
      return school;
    await this.regionPermission(tx, p, school.regionCode);
    return school;
  }
  async teamPermission(tx: SchoolTx, p: Pick<Principal, 'id' | 'typ'>, id: string) {
    const team = await tx.team.findFirst({ where: { id, deletedAt: null } });
    if (!team) throw new BizException('NOT_FOUND');
    if (team.schoolId) await this.school(tx, team.schoolId);
    if (p.typ === 'admin') {
      await requireSchoolAdmin(tx, p.id);
      return team;
    }
    if (!(await tx.user.count({ where: { id: p.id, status: 'ACTIVE' } })))
      throw new BizException('FORBIDDEN');
    if (
      !(await tx.scopeRole.count({
        where: {
          userId: p.id,
          ...activeRoles(),
          OR: [
            { scopeType: 'TEAM', scopeId: id, role: { in: ['TEAM_ADMIN', 'TEAM_COACH'] } },
            ...(team.schoolId
              ? [{ scopeType: 'SCHOOL', scopeId: team.schoolId, role: 'SCHOOL_ADMIN' }]
              : []),
          ],
        },
      }))
    )
      throw new BizException('FORBIDDEN');
    return team;
  }
  async log(
    tx: SchoolTx,
    p: Pick<Principal, 'id' | 'typ'>,
    actor: AuditActor,
    action: string,
    resourceType: string,
    resourceId: string,
    before: unknown,
    after: unknown,
    reason?: string,
  ) {
    await this.audit.write(
      {
        ...actor,
        adminId: p.typ === 'admin' ? p.id : null,
        action,
        resourceType,
        resourceId,
        before,
        after: p.typ === 'user' ? { actorUserId: p.id, value: after } : after,
        reason: reason?.slice(0, 200),
      },
      tx,
    );
  }
}

export function memberDisplayName(
  user: Pick<User, 'nickname' | 'birthDate' | 'isMinor'> | null | undefined,
) {
  if (!user) return '未关联账号';
  return policyMinor(user) ? (Array.from(user.nickname)[0] ?? '学') + '**' : user.nickname;
}

/** Display name for a user account: minors keep only the first character (memberDisplayName); missing or non-ACTIVE accounts read as disabled. Shared by live views and moderation views so both mask minors the same way. */
export function liveDisplayName(
  user: (Pick<User, 'nickname' | 'birthDate' | 'isMinor'> & { status?: string }) | null | undefined,
): string {
  if (!user || (user.status && user.status !== 'ACTIVE')) return '已停用用户';
  return memberDisplayName(user);
}
