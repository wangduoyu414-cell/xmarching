import { policyMinor } from './policies';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { resolveText } from '../../common/i18n';
import { pageResult } from '../../common/pagination';
import { Prisma, ScopeRole, UserPersona } from '../../generated/prisma/client';
import { Db } from '../../infra/prisma';
import { lockAccount } from '../auth/account-state';
import { Principal } from '../auth/sessions';
import { lockConfiguration } from '../site/configuration';
import { certifiedCommunityUser } from './community-scope';
import { EcosystemFeatures } from './features';
import {
  PersonaDto,
  PersonaInputDto,
  PersonaPatchDto,
  ScopeRoleDto,
  ScopeRoleInputDto,
  ScopeRolePatchDto,
  TabItemDto,
} from './identity.dto';
import { PlanListQueryDto } from './shared.dto';
import { effectivePersona } from './verification-state';

export const PERSONAS = [
  'STUDENT',
  'PARENT',
  'TEACHER',
  'COACH',
  'CHOREOGRAPHER',
  'ARRANGER',
  'PERFORMER',
  'EXPERT',
  'JUDGE',
  'ORG_MEMBER',
  'ENTHUSIAST',
] as const;
const ROLE_SCOPES: Record<string, readonly string[]> = {
  REGION_ADMIN: ['REGION'],
  SCHOOL_ADMIN: ['SCHOOL'],
  TEAM_ADMIN: ['TEAM'],
  TEAM_COACH: ['TEAM'],
  SECTION_LEADER: ['SECTION'],
  CHANNEL_ADMIN: ['CHANNEL'],
  MODERATOR: ['PLATFORM', 'REGION', 'SCHOOL', 'TEAM', 'CHANNEL', 'SPACE'],
  ORG_ADMIN: ['ORG'],
  ORG_STAFF: ['ORG'],
  CAMP_HEAD: ['CAMP'],
};
export const activeRoles = (now = new Date()): Prisma.ScopeRoleWhereInput => ({
  status: 'ACTIVE',
  AND: [
    { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
    { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
  ],
});
export function personaView(r: UserPersona): PersonaDto {
  return {
    id: r.id,
    persona: r.persona as PersonaDto['persona'],
    primary: r.primary,
    status: r.status as PersonaDto['status'],
    ...(r.verificationId ? { verificationId: r.verificationId } : {}),
    version: r.version,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}
export function scopeRoleView(r: ScopeRole, now = new Date()): ScopeRoleDto {
  return {
    id: r.id,
    ...(r.userId ? { userId: r.userId } : {}),
    role: r.role as ScopeRoleDto['role'],
    scopeType: r.scopeType as ScopeRoleDto['scopeType'],
    scopeId: r.scopeId,
    ...(r.label ? { label: r.label } : {}),
    ...(r.startsAt ? { startsAt: r.startsAt.toISOString() } : {}),
    ...(r.endsAt ? { endsAt: r.endsAt.toISOString() } : {}),
    status: (r.status === 'ACTIVE' && r.endsAt && r.endsAt <= now
      ? 'EXPIRED'
      : r.status) as ScopeRoleDto['status'],
    assignedBy: r.assignedBy,
    version: r.version,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}
export function assertRoleScope(role: string, scopeType: string) {
  if (!Object.hasOwn(ROLE_SCOPES, role) || !ROLE_SCOPES[role].includes(scopeType))
    throw new BizException('VALIDATION_FAILED', 400, [
      { field: 'scopeType', message: 'Role is not valid for this scope' },
    ]);
}
export function parseInstant(value: string): Date {
  const date = new Date(value);
  if (!/(Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(+date))
    throw new BizException('VALIDATION_FAILED', 400, {
      reason: 'An ISO timestamp with timezone is required',
    });
  return date;
}
export function assertTabs(tabs: TabItemDto[]) {
  if (tabs.length !== 5 || new Set(tabs.map((t) => t.key)).size !== tabs.length)
    throw new BizException('VALIDATION_FAILED');
  if (
    tabs
      .slice(2)
      .some(
        (tab, index) =>
          tab.key !== ['events', 'messages', 'me'][index] ||
          tab.path !== ['/learn/events', '/learn/messages', '/learn/me'][index],
      )
  )
    throw new BizException('VALIDATION_FAILED', 400, {
      reason: 'The last tabs must be events, messages and me',
    });
  for (const tab of tabs)
    if (!/^\/learn(?:\/[-a-zA-Z0-9_/]*)?$/.test(tab.path) || !tab.label.trim() || !tab.key.trim())
      throw new BizException('VALIDATION_FAILED');
}

@Injectable()
export class EcosystemIdentity {
  constructor(
    private readonly db: Db,
    private readonly features: EcosystemFeatures,
    private readonly audit: Audit,
  ) {}
  async personas(p: Principal) {
    await this.features.require('identity');
    return Promise.all(
      (
        await this.db.client.userPersona.findMany({
          where: { userId: p.id, status: { not: 'REVOKED' } },
          orderBy: [{ primary: 'desc' }, { createdAt: 'asc' }],
        })
      ).map(async (row) => personaView(await effectivePersona(this.db.client, row))),
    );
  }
  async savePersona(p: Principal, input: PersonaInputDto | PersonaPatchDto, id?: string) {
    await this.features.require('identity');
    if (input.primary !== undefined && typeof input.primary !== 'boolean')
      throw new BizException('VALIDATION_FAILED');
    return this.db.client.$transaction(async (tx) => {
      await lockAccount(tx, p.id, { active: true, sessionId: p.sessionId });
      const old = id
        ? await tx.userPersona.findFirst({
            where: { id, userId: p.id, status: { not: 'REVOKED' } },
          })
        : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && ('version' in input ? input.version : undefined) !== old.version)
        throw new BizException('VERSION_CONFLICT');
      const persona = input.persona ?? old?.persona;
      if (!persona || !PERSONAS.includes(persona as (typeof PERSONAS)[number]))
        throw new BizException('VALIDATION_FAILED');
      if (old && persona !== old.persona)
        throw new BizException('VALIDATION_FAILED', 400, {
          field: 'persona',
          reason: 'Add a separate persona instead of changing its identity',
        });
      const duplicate = await tx.userPersona.findUnique({
        where: { userId_persona: { userId: p.id, persona } },
      });
      if (!id && duplicate && duplicate.status !== 'REVOKED')
        throw new BizException('INVALID_STATE_TRANSITION');
      const count = await tx.userPersona.count({
        where: { userId: p.id, status: { not: 'REVOKED' } },
      });
      const primary =
        count === 0 || input.primary === true || (!!old?.primary && input.primary === undefined);
      if (old?.primary && input.primary === false)
        throw new BizException('VALIDATION_FAILED', 400, {
          field: 'primary',
          reason: 'Select another primary persona first',
        });
      if (primary)
        await tx.userPersona.updateMany({
          where: { userId: p.id, primary: true, id: { not: old?.id ?? duplicate?.id ?? '' } },
          data: { primary: false, version: { increment: 1 } },
        });
      const row = old
        ? await tx.userPersona.update({
            where: { id: old.id },
            data: { primary, version: { increment: 1 } },
          })
        : duplicate
          ? await tx.userPersona.update({
              where: { id: duplicate.id },
              data: {
                primary,
                status: 'SELF_DECLARED',
                verificationId: null,
                version: { increment: 1 },
              },
            })
          : await tx.userPersona.create({
              data: { id: ulid(), userId: p.id, persona, primary, status: 'SELF_DECLARED' },
            });
      await tx.activityEvent.create({
        data: {
          id: ulid(),
          userId: p.id,
          type: 'persona_set',
          targetType: 'PERSONA',
          targetId: row.id,
          context: { persona: row.persona, primary: row.primary },
          dedupeKey: 'persona:' + row.id + ':' + row.version,
        },
      });
      return personaView(row);
    });
  }
  async removePersona(p: Principal, id: string) {
    await this.features.require('identity');
    await this.db.client.$transaction(async (tx) => {
      await lockAccount(tx, p.id, { active: true, sessionId: p.sessionId });
      const row = await tx.userPersona.findFirst({
        where: { id, userId: p.id, status: { not: 'REVOKED' } },
      });
      if (!row) throw new BizException('NOT_FOUND');
      const remaining = await tx.userPersona.findFirst({
        where: { userId: p.id, id: { not: id }, status: { not: 'REVOKED' } },
        orderBy: { createdAt: 'asc' },
      });
      await tx.userPersona.update({
        where: { id },
        data: { primary: false, status: 'REVOKED', version: { increment: 1 } },
      });
      if (row.primary && remaining)
        await tx.userPersona.update({
          where: { id: remaining.id },
          data: { primary: true, version: { increment: 1 } },
        });
    });
    return { ok: true };
  }
  async myScopes(p: Principal, lang = 'zh-CN') {
    await this.features.require('identity');
    const tx = this.db.client;
    const roles = await tx.scopeRole.findMany({
      where: { userId: p.id, ...activeRoles() },
      orderBy: [{ scopeType: 'asc' }, { scopeId: 'asc' }],
    });
    const ids = (type: string) => roles.filter((r) => r.scopeType === type).map((r) => r.scopeId);
    const [schools, teams, orgs, camps, regions, locales] = await Promise.all([
      tx.school.findMany({
        where: { id: { in: ids('SCHOOL') } },
        select: { id: true, name: true },
      }),
      tx.team.findMany({
        where: { id: { in: ids('TEAM') }, deletedAt: null },
        select: { id: true, name: true },
      }),
      tx.organization.findMany({
        where: { id: { in: ids('ORG') }, deletedAt: null },
        select: { id: true, name: true },
      }),
      tx.camp.findMany({ where: { id: { in: ids('CAMP') } }, select: { id: true, title: true } }),
      tx.region.findMany({
        where: { code: { in: ids('REGION') } },
        select: { code: true, name: true },
      }),
      tx.locale.findMany(),
    ]);
    return roles.map((r) => ({
      ...scopeRoleView(r),
      name:
        (r.scopeType === 'SCHOOL'
          ? schools.find((v) => v.id === r.scopeId)?.name
          : r.scopeType === 'TEAM'
            ? resolveText(teams.find((v) => v.id === r.scopeId)?.name, lang, locales).value
            : r.scopeType === 'ORG'
              ? resolveText(orgs.find((v) => v.id === r.scopeId)?.name, lang, locales).value
              : r.scopeType === 'CAMP'
                ? camps.find((v) => v.id === r.scopeId)?.title
                : r.scopeType === 'REGION'
                  ? regions.find((v) => v.code === r.scopeId)?.name
                  : null) ||
        r.label ||
        r.scopeType,
    }));
  }
  async snapshot(p: Principal, tx: Prisma.TransactionClient = this.db.client) {
    const [user, persona, roles] = await Promise.all([
      tx.user.findUnique({ where: { id: p.id } }),
      tx.userPersona.findFirst({
        where: { userId: p.id, primary: true, status: { not: 'REVOKED' } },
      }),
      tx.scopeRole.findMany({ where: { userId: p.id, ...activeRoles() }, orderBy: { id: 'asc' } }),
    ]);
    if (!user || user.status !== 'ACTIVE') throw new BizException('UNAUTHENTICATED');
    return {
      userId: p.id,
      persona: persona?.persona ?? 'ENTHUSIAST',
      verificationStatus: persona ? (await effectivePersona(tx, persona)).status : 'SELF_DECLARED',
      displayName: user.nickname,
      scopeRoles: roles.map((r) => scopeRoleView(r)),
      capturedAt: new Date().toISOString(),
    };
  }
  async publicRegions() {
    if (
      !(
        await this.db.client.region.findUnique({ where: { code: 'CN' }, select: { enabled: true } })
      )?.enabled
    )
      return [];
    return this.db.client.region.findMany({
      where: { enabled: true, parentCode: 'CN' },
      select: { code: true, name: true, parentCode: true },
      orderBy: { code: 'asc' },
    });
  }
  async tabs(p: Principal) {
    await this.features.require('identity');
    const persona = await this.db.client.userPersona.findFirst({
      where: { userId: p.id, primary: true, status: { not: 'REVOKED' } },
    });
    const row = await this.db.client.tabConfig.findUnique({
      where: { persona: persona?.persona ?? 'ENTHUSIAST' },
    });
    if (!row) throw new BizException('NOT_FOUND');
    return { ...row, tabs: row.tabs as unknown as TabItemDto[] };
  }
  async roles(q: PlanListQueryDto) {
    const and: Prisma.ScopeRoleWhereInput[] = [];
    if (q.status === 'EXPIRED')
      and.push({ OR: [{ status: 'EXPIRED' }, { status: 'ACTIVE', endsAt: { lte: new Date() } }] });
    else if (q.status === 'ACTIVE') and.push(activeRoles());
    else if (q.status) and.push({ status: q.status });
    if (q.q) and.push({ OR: [{ label: { contains: q.q } }, { userId: q.q }] });
    const where: Prisma.ScopeRoleWhereInput = {
      ...(q.scopeType ? { scopeType: q.scopeType } : {}),
      ...(q.scopeId ? { scopeId: q.scopeId } : {}),
      AND: and,
    };
    const [rows, total] = await this.db.client.$transaction([
      this.db.client.scopeRole.findMany({
        where,
        orderBy: [{ scopeType: 'asc' }, { scopeId: 'asc' }, { createdAt: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.scopeRole.count({ where }),
    ]);
    return pageResult(
      rows.map((r) => scopeRoleView(r)),
      total,
      q,
    );
  }
  async role(id: string) {
    const row = await this.db.client.scopeRole.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return scopeRoleView(row);
  }
  async saveRole(input: ScopeRoleInputDto | ScopeRolePatchDto, actor: AuditActor, id?: string) {
    return this.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      const old = id ? await tx.scopeRole.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old?.status === 'REVOKED')
        throw new BizException('INVALID_STATE_TRANSITION', 422, {
          reason: 'Revoked roles are immutable; create a new assignment explicitly',
        });
      if (old && ('version' in input ? input.version : undefined) !== old.version)
        throw new BizException('VERSION_CONFLICT');
      const role = input.role ?? old?.role,
        scopeType = input.scopeType ?? old?.scopeType,
        scopeId = input.scopeId ?? old?.scopeId,
        userId = input.userId === null ? null : (input.userId ?? old?.userId ?? null);
      if (!role || !scopeType || !scopeId) throw new BizException('VALIDATION_FAILED');
      assertRoleScope(role, scopeType);
      const startsAt = input.startsAt
          ? parseInstant(input.startsAt)
          : input.startsAt === null
            ? null
            : (old?.startsAt ?? null),
        endsAt = input.endsAt
          ? parseInstant(input.endsAt)
          : input.endsAt === null
            ? null
            : (old?.endsAt ?? null);
      if ((startsAt && endsAt && startsAt >= endsAt) || (endsAt && endsAt <= new Date()))
        throw new BizException('VALIDATION_FAILED');
      if (scopeType === 'PLATFORM' && scopeId !== 'PLATFORM')
        throw new BizException('VALIDATION_FAILED');
      if (
        scopeType === 'REGION' &&
        !(await tx.region.findFirst({ where: { code: scopeId, enabled: true } }))
      )
        throw new BizException('NOT_FOUND');
      if (
        scopeType === 'SCHOOL' &&
        !(await tx.school.findFirst({
          where: { id: scopeId, status: { in: ['ACTIVE', 'PENDING'] } },
        }))
      )
        throw new BizException('NOT_FOUND');
      if (
        scopeType === 'TEAM' &&
        !(await tx.team.findFirst({ where: { id: scopeId, deletedAt: null } }))
      )
        throw new BizException('NOT_FOUND');
      if (
        scopeType === 'SPACE' &&
        !(await tx.space.count({ where: { id: scopeId, status: 'ACTIVE' } }))
      )
        throw new BizException('NOT_FOUND');
      if (
        scopeType === 'CHANNEL' &&
        !(await tx.imChannel.count({ where: { id: scopeId, status: 'ACTIVE' } }))
      )
        throw new BizException('NOT_FOUND');
      if (scopeType === 'CAMP' && !(await tx.camp.count({ where: { id: scopeId } })))
        throw new BizException('NOT_FOUND');
      if (userId) {
        const user = await tx.user.findFirst({ where: { id: userId, status: 'ACTIVE' } });
        if (!user) throw new BizException('NOT_FOUND');
        if (
          scopeType === 'ORG' &&
          !(await tx.organization.findFirst({
            where: { id: scopeId, deletedAt: null, mergedIntoId: null },
          }))
        )
          throw new BizException('NOT_FOUND');
        if (
          scopeType === 'SPACE' &&
          (role !== 'MODERATOR' || !(await certifiedCommunityUser(tx, userId)))
        )
          throw new BizException('FORBIDDEN');
        if (scopeType === 'CHANNEL' && policyMinor(user)) throw new BizException('FORBIDDEN');
        if (
          !['PLATFORM', 'REGION', 'SCHOOL', 'TEAM', 'ORG', 'CAMP', 'SPACE', 'CHANNEL'].includes(
            scopeType,
          )
        )
          throw new BizException('INVALID_STATE_TRANSITION', 422, {
            reason: 'Create the target scope before assigning its user',
          });
        // Check current and future overlapping terms. A future assignment must not
        // evade duplicate detection simply because it is not effective today.
        const now = new Date();
        const effectiveStart = startsAt && startsAt > now ? startsAt : now;
        if (
          await tx.scopeRole.findFirst({
            where: {
              userId,
              role,
              scopeType,
              scopeId,
              id: { not: old?.id ?? '' },
              status: 'ACTIVE',
              AND: [
                { OR: [{ endsAt: null }, { endsAt: { gt: effectiveStart } }] },
                ...(endsAt ? [{ OR: [{ startsAt: null }, { startsAt: { lt: endsAt } }] }] : []),
              ],
            },
          })
        )
          throw new BizException('INVALID_STATE_TRANSITION');
      }
      const data = {
        userId,
        role,
        scopeType,
        scopeId,
        label: input.label ?? old?.label ?? null,
        startsAt,
        endsAt,
        status: userId ? 'ACTIVE' : 'PLACEHOLDER',
        assignedBy: actor.adminId,
      };
      const row = old
        ? await tx.scopeRole.update({
            where: { id: old.id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.scopeRole.create({ data: { ...data, id: ulid() } });
      await this.audit.write(
        {
          ...actor,
          action: 'scope_role.assign',
          resourceType: 'scope_roles',
          resourceId: row.id,
          before: old,
          after: row,
        },
        tx,
      );
      for (const target of new Set([old?.userId, userId].filter((id): id is string => !!id)))
        await tx.notification.create({
          data: {
            id: ulid(),
            userId: target,
            key: 'scope_role_changed',
            title: '管理范围已更新',
            body: '你的管理职责发生变化，请查看当前范围角色。',
            link: '/learn/me',
          },
        });
      return scopeRoleView(row);
    });
  }
  async revokeRole(id: string, actor: AuditActor) {
    await this.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      const old = await tx.scopeRole.findUnique({ where: { id } });
      if (!old) throw new BizException('NOT_FOUND');
      if (old.status === 'REVOKED') return;
      const row = await tx.scopeRole.update({
        where: { id },
        data: { status: 'REVOKED', version: { increment: 1 } },
      });
      await this.audit.write(
        {
          ...actor,
          action: 'scope_role.revoke',
          resourceType: 'scope_roles',
          resourceId: id,
          before: old,
          after: row,
        },
        tx,
      );
      if (old.userId)
        await tx.notification.create({
          data: {
            id: ulid(),
            userId: old.userId,
            key: 'scope_role_changed',
            title: '管理职责已撤销',
            body: '你在该范围的管理权限已失效。',
            link: '/learn/me',
          },
        });
    });
    return { ok: true };
  }
  private async hasActiveAssignee(roles: ScopeRole[], tx: Prisma.TransactionClient) {
    const ids = roles.flatMap((r) => (r.userId ? [r.userId] : []));
    return !!(
      ids.length && (await tx.user.count({ where: { id: { in: ids }, status: 'ACTIVE' } }))
    );
  }
  async reviewOwner(schoolId: string, tx: Prisma.TransactionClient = this.db.client) {
    const school = await tx.school.findUnique({ where: { id: schoolId } });
    if (!school) throw new BizException('NOT_FOUND');
    const schoolRoles = await tx.scopeRole.findMany({
      where: {
        scopeType: 'SCHOOL',
        scopeId: schoolId,
        role: 'SCHOOL_ADMIN',
        userId: { not: null },
        ...activeRoles(),
      },
    });
    if (await this.hasActiveAssignee(schoolRoles, tx))
      return { scopeType: 'SCHOOL', scopeId: schoolId };
    return this.reviewRegionOwner(school.regionCode, tx);
  }
  async reviewRegionOwner(regionCode: string, tx: Prisma.TransactionClient = this.db.client) {
    let code: string | null = regionCode;
    const visited = new Set<string>();
    while (code && !visited.has(code)) {
      visited.add(code);
      const roles = await tx.scopeRole.findMany({
        where: {
          scopeType: 'REGION',
          scopeId: code,
          role: 'REGION_ADMIN',
          userId: { not: null },
          ...activeRoles(),
        },
      });
      if (await this.hasActiveAssignee(roles, tx)) return { scopeType: 'REGION', scopeId: code };
      const region: { parentCode: string | null } | null = await tx.region.findUnique({
        where: { code },
      });
      code = region?.parentCode ?? null;
    }
    return { scopeType: 'PLATFORM', scopeId: 'PLATFORM' };
  }
}
