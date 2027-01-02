import { liveAudience } from './live-access';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { TaggedCache } from '../../common/redis-tools';
import { PolicySetting, Prisma, Region, User } from '../../generated/prisma/client';
import { Db } from '../../infra/prisma';
import { Jobs } from '../../jobs/jobs';
import { lockAccount } from '../auth/account-state';
import { Principal } from '../auth/sessions';
import { lockConfiguration } from '../site/configuration';
import { spaceMembership } from './community-scope';
import { EcosystemFeatures } from './features';
import { activeRoles } from './identity';
import {
  PolicySettingAdminInputDto,
  PolicySettingDto,
  PolicySettingInputDto,
} from './identity.dto';
import { POLICY_FIELDS, resolvePolicySources, validatePolicy } from './policy-rules';
import { POLICY_CATALOG, PolicyDefinition, PolicyScope } from './policy.catalog';
import {
  PlanListQueryDto,
  PolicyContextDto,
  PolicyResolveQueryDto,
  PolicySourceDto,
  PolicyValueDto,
  ResolvedPolicyDto,
} from './shared.dto';

type Client = Prisma.TransactionClient;
export interface PolicyScopeRef {
  scopeType: PolicyScope;
  scopeId: string;
}
const platform: PolicyScopeRef = { scopeType: 'PLATFORM', scopeId: 'PLATFORM' };
const contextKeys = [
  'regionId',
  'schoolId',
  'teamId',
  'sectionId',
  'projectId',
  'channelId',
  'spaceId',
  'orgId',
  'campId',
  'categoryId',
  'eventId',
  'liveId',
  'subjectUserId',
];
const deferredContexts = ['sectionId', 'projectId', 'orgId', 'campId', 'categoryId'];
const scopeOrder = [
  'PLATFORM',
  'REGION',
  'SCHOOL',
  'TEAM',
  'SECTION',
  'PROJECT',
  'CHANNEL',
  'SPACE',
  'EVENT',
  'CATEGORY',
  'ORG',
  'LIVE',
  'PARENT',
  'USER',
];
const manageable: Record<string, string[]> = {
  REGION: ['REGION_ADMIN'],
  SCHOOL: ['SCHOOL_ADMIN'],
  TEAM: ['TEAM_ADMIN', 'TEAM_COACH'],
};
const policy = (key: string) => {
  const def = POLICY_CATALOG.find((d) => d.key === key);
  if (!def) throw new BizException('NOT_FOUND');
  return def;
};
export function policyMinor(user?: Pick<User, 'isMinor' | 'birthDate'>, now = new Date()): boolean {
  if (!user || user.isMinor || !user.birthDate) return true;
  const today = new Date(now.getTime() + 8 * 3600000).toISOString().slice(0, 10);
  const adultOn = `${user.birthDate.getUTCFullYear() + 18}${user.birthDate.toISOString().slice(4, 10)}`;
  return today < adultOn;
}
function parseContext(raw?: string): PolicyContextDto {
  if (!raw) return {};
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    throw new BizException('VALIDATION_FAILED');
  }
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.entries(input).some(
      ([k, v]) => !contextKeys.includes(k) || typeof v !== 'string' || !v.length || v.length > 64,
    )
  )
    throw new BizException('VALIDATION_FAILED');
  const context = input as PolicyContextDto;
  if (deferredContexts.some((k) => Object.hasOwn(context, k)))
    throw new BizException('VALIDATION_FAILED', 422, {
      reason: 'This context is not available until its owning module is enabled',
    });
  return context;
}
function uniqueScopes(scopes: PolicyScopeRef[]) {
  return [...new Map(scopes.map((s) => [`${s.scopeType}:${s.scopeId}`, s])).values()].sort(
    (a, b) => scopeOrder.indexOf(a.scopeType) - scopeOrder.indexOf(b.scopeType),
  );
}
const settingView = (r: PolicySetting): PolicySettingDto => ({
  key: r.key,
  scopeType: r.scopeType,
  scopeId: r.scopeId,
  value: r.value as unknown as PolicyValueDto,
  locked: r.locked,
  version: r.version,
  updatedBy: r.updatedBy,
  updatedAt: r.updatedAt.toISOString(),
  configured: true,
});
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

@Injectable()
export class EcosystemPolicies {
  constructor(
    private readonly db: Db,
    private readonly features: EcosystemFeatures,
    private readonly cache: TaggedCache,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
  ) {}

  keys() {
    return POLICY_CATALOG.map((d) => ({
      key: d.key,
      label: d.label,
      group: d.feature,
      valueType: d.minor.kind,
      options: d.options,
      allowedScopes: d.scopes,
      strictest: d.merge,
      minorDefault: d.minor,
      adultDefault: d.adult,
      platformLocked: !!d.locked,
      description: d.description,
      ...(d.min === undefined ? {} : { min: d.min }),
      ...(d.max === undefined ? {} : { max: d.max }),
      ...(d.integer === undefined ? {} : { integer: d.integer }),
      fields: POLICY_FIELDS[d.key] ?? [],
    }));
  }
  async list(query: PlanListQueryDto) {
    const where: Prisma.PolicySettingWhereInput = {
      ...(query.scopeType ? { scopeType: query.scopeType } : {}),
      ...(query.scopeId ? { scopeId: query.scopeId } : {}),
      ...(query.q ? { key: { contains: query.q } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.client.policySetting.findMany({
        where,
        orderBy: [{ key: 'asc' }, { scopeType: 'asc' }, { scopeId: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.db.client.policySetting.count({ where }),
    ]);
    return pageResult(rows.map(settingView), total, query);
  }
  async audits(query: PlanListQueryDto) {
    const where: Prisma.PolicyAuditWhereInput = {
      ...(query.scopeType ? { scopeType: query.scopeType } : {}),
      ...(query.scopeId ? { scopeId: query.scopeId } : {}),
      ...(query.q ? { key: { contains: query.q } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.client.policyAudit.findMany({
        where,
        orderBy: [{ at: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.db.client.policyAudit.count({ where }),
    ]);
    return pageResult(
      rows.map((r) => ({
        id: r.id,
        key: r.key,
        scopeType: r.scopeType,
        scopeId: r.scopeId,
        ...(r.before ? { before: r.before as unknown as PolicyValueDto } : {}),
        ...(r.beforeLocked === null ? {} : { beforeLocked: r.beforeLocked }),
        after: r.after as unknown as PolicyValueDto,
        afterLocked: r.afterLocked,
        actorType: r.actorType as 'admin' | 'user',
        actorId: r.actorId,
        reason: r.reason,
        at: r.at.toISOString(),
      })),
      total,
      query,
    );
  }
  private async user(tx: Client, id: string) {
    const user = await tx.user.findUnique({ where: { id } });
    if (!user || user.status !== 'ACTIVE') throw new BizException('NOT_FOUND');
    return user;
  }
  private async regionScopes(tx: Client, code: string): Promise<PolicyScopeRef[]> {
    const seen = new Set<string>(),
      scopes: PolicyScopeRef[] = [];
    let next: string | null = code;
    while (next) {
      if (seen.has(next)) throw new BizException('VALIDATION_FAILED');
      seen.add(next);
      const region: Region | null = await tx.region.findUnique({ where: { code: next } });
      if (!region || !region.enabled) throw new BizException('NOT_FOUND');
      scopes.unshift({ scopeType: 'REGION', scopeId: region.code });
      next = region.parentCode;
    }
    return scopes;
  }
  /** Every scope is resolved from an owned table, never from a caller-supplied parent chain. */
  async scopeChain(tx: Client, scope: PolicyScopeRef): Promise<PolicyScopeRef[]> {
    if (scope.scopeType === 'PLATFORM') {
      if (scope.scopeId !== 'PLATFORM') throw new BizException('VALIDATION_FAILED');
      return [platform];
    }
    if (scope.scopeType === 'CHANNEL') {
      const channel = await tx.imChannel.findUnique({ where: { id: scope.scopeId } });
      if (!channel) throw new BizException('NOT_FOUND');
      return [
        ...(await this.scopeChain(tx, { scopeType: 'SPACE', scopeId: channel.spaceId })),
        scope,
      ];
    }
    if (scope.scopeType === 'LIVE') {
      const live = await tx.liveSession.findUnique({ where: { id: scope.scopeId } });
      if (!live) throw new BizException('NOT_FOUND');
      const parent =
        live.scopeType === 'CAMP'
          ? [platform]
          : await this.scopeChain(tx, {
              scopeType: live.scopeType as PolicyScope,
              scopeId: live.scopeId,
            });
      return [...parent, scope];
    }
    if (scope.scopeType === 'CATEGORY') {
      if (!(await tx.orgCategory.count({ where: { code: scope.scopeId } })))
        throw new BizException('NOT_FOUND');
      return [platform, scope];
    }
    if (scope.scopeType === 'REGION')
      return [platform, ...(await this.regionScopes(tx, scope.scopeId))];
    if (scope.scopeType === 'SCHOOL') {
      const school = await tx.school.findUnique({ where: { id: scope.scopeId } });
      if (!school || school.status !== 'ACTIVE' || school.mergedIntoId)
        throw new BizException('NOT_FOUND');
      return [platform, ...(await this.regionScopes(tx, school.regionCode)), scope];
    }
    if (scope.scopeType === 'TEAM') {
      const team = await tx.team.findUnique({ where: { id: scope.scopeId } });
      if (!team || team.deletedAt) throw new BizException('NOT_FOUND');
      const parents = team.schoolId
        ? await this.scopeChain(tx, { scopeType: 'SCHOOL', scopeId: team.schoolId })
        : team.regionCode
          ? [platform, ...(await this.regionScopes(tx, team.regionCode))]
          : [platform];
      return [...parents, scope];
    }
    if (scope.scopeType === 'SPACE') {
      const space = await tx.space.findUnique({ where: { id: scope.scopeId } });
      if (!space || space.status !== 'ACTIVE') throw new BizException('NOT_FOUND');
      const parent = ['TEAM', 'SCHOOL', 'ORG'].includes(space.scopeType)
        ? await this.scopeChain(tx, {
            scopeType: space.scopeType as PolicyScope,
            scopeId: space.scopeId,
          })
        : [platform];
      return [...parent, scope];
    }
    if (scope.scopeType === 'EVENT') {
      const event = await tx.event.findUnique({ where: { id: scope.scopeId } });
      if (!event || event.deletedAt) throw new BizException('NOT_FOUND');
      return [platform, scope];
    }
    if (scope.scopeType === 'ORG') {
      const org = await tx.organization.findFirst({
        where: { id: scope.scopeId, deletedAt: null, mergedIntoId: null },
      });
      if (!org) throw new BizException('NOT_FOUND');
      return [platform, ...(await this.regionScopes(tx, org.regionCode)), scope];
    }
    if (scope.scopeType === 'USER' || scope.scopeType === 'PARENT') {
      await this.user(tx, scope.scopeId);
      const chain = await this.personScopes(tx, scope.scopeId);
      if (scope.scopeType === 'PARENT' && !chain.some((s) => s.scopeType === 'PARENT'))
        throw new BizException('FORBIDDEN');
      return scope.scopeType === 'PARENT' ? chain.filter((s) => s.scopeType !== 'USER') : chain;
    }
    throw new BizException('VALIDATION_FAILED', 422, {
      reason: 'Scope must be registered by its owning module before configuring policies',
      scopeType: scope.scopeType,
    });
  }
  private async personScopes(tx: Client, userId: string): Promise<PolicyScopeRef[]> {
    const [schools, teams] = await Promise.all([
      tx.schoolAffiliation.findMany({
        where: { userId, status: 'APPROVED' },
        orderBy: { schoolId: 'asc' },
      }),
      tx.teamMember.findMany({
        where: { userId, status: 'CONFIRMED', graduatedAt: null },
        orderBy: { teamId: 'asc' },
      }),
    ]);
    const scopes: PolicyScopeRef[] = [platform];
    for (const school of schools)
      scopes.push(
        ...(await this.scopeChain(tx, { scopeType: 'SCHOOL', scopeId: school.schoolId })),
      );
    for (const team of teams)
      scopes.push(...(await this.scopeChain(tx, { scopeType: 'TEAM', scopeId: team.teamId })));
    const user = await this.user(tx, userId);
    if (policyMinor(user)) {
      const bindings = await tx.guardianBinding.findMany({
        where: { childUserId: userId, status: 'APPROVED' },
      });
      const active = await tx.user.count({
        where: { id: { in: bindings.map((b) => b.guardianUserId) }, status: 'ACTIVE' },
      });
      if (active) scopes.push({ scopeType: 'PARENT', scopeId: userId });
    }
    scopes.push({ scopeType: 'USER', scopeId: userId });
    return uniqueScopes(scopes);
  }
  private async guardian(tx: Client, guardianUserId: string, childUserId: string) {
    const child = await this.user(tx, childUserId);
    const binding = await tx.guardianBinding.findUnique({
      where: { childUserId_guardianUserId: { childUserId, guardianUserId } },
    });
    if (!policyMinor(child) || !binding || binding.status !== 'APPROVED')
      throw new BizException('FORBIDDEN');
    return child;
  }
  private async scopePermission(
    tx: Client,
    principal: Principal,
    scope: PolicyScopeRef,
    write: boolean,
  ) {
    if (principal.typ === 'admin') return;
    await this.user(tx, principal.id);
    if (scope.scopeType === 'USER' && scope.scopeId === principal.id) return;
    if (scope.scopeType === 'PARENT') {
      await this.guardian(tx, principal.id, scope.scopeId);
      return;
    }
    if (scope.scopeType === 'SPACE') {
      const space = await tx.space.findUnique({ where: { id: scope.scopeId } });
      if (!space || space.status !== 'ACTIVE') throw new BizException('NOT_FOUND');
      if (!write && (space.tier === 'PUBLIC' || (await spaceMembership(tx, space, principal.id))))
        return;
      // Policy administration stays with platform administrators; moderators cannot relax safety.
      throw new BizException('FORBIDDEN');
    }
    if (scope.scopeType === 'CHANNEL') {
      const channel = await tx.imChannel.findUnique({ where: { id: scope.scopeId } });
      const space = channel && (await tx.space.findUnique({ where: { id: channel.spaceId } }));
      if (
        !channel ||
        !space ||
        channel.status !== 'ACTIVE' ||
        (channel.expiresAt && channel.expiresAt <= new Date())
      )
        throw new BizException('NOT_FOUND');
      if (!write && (space.tier === 'PUBLIC' || (await spaceMembership(tx, space, principal.id))))
        return;
      throw new BizException('FORBIDDEN');
    }
    if (scope.scopeType === 'LIVE') {
      const live = await tx.liveSession.findUnique({ where: { id: scope.scopeId } });
      if (!live) throw new BizException('NOT_FOUND');
      if (!write && (await liveAudience(tx, live, principal.id))) return;
      throw new BizException('FORBIDDEN');
    }
    const roles = await tx.scopeRole.findMany({
      where: {
        ...activeRoles(),
        userId: principal.id,
        scopeType: scope.scopeType,
        scopeId: scope.scopeId,
      },
    });
    if (roles.some((r) => manageable[scope.scopeType]?.includes(r.role))) return;
    if (!write && ['REGION', 'SCHOOL', 'TEAM'].includes(scope.scopeType)) {
      const own = await this.personScopes(tx, principal.id);
      if (own.some((s) => s.scopeType === scope.scopeType && s.scopeId === scope.scopeId)) return;
    }
    throw new BizException('FORBIDDEN');
  }
  private async context(principal: Principal, input: PolicyContextDto) {
    const tx = this.db.client;
    const subjectId = input.subjectUserId ?? (principal.typ === 'user' ? principal.id : undefined);
    let subject: User | undefined;
    if (subjectId) {
      subject =
        principal.typ === 'user' && subjectId !== principal.id
          ? await this.guardian(tx, principal.id, subjectId)
          : await this.user(tx, subjectId);
    }
    let scopes: PolicyScopeRef[] = subject ? await this.personScopes(tx, subject.id) : [platform];
    const selected: PolicyScopeRef | undefined = input.teamId
      ? { scopeType: 'TEAM', scopeId: input.teamId }
      : input.schoolId
        ? { scopeType: 'SCHOOL', scopeId: input.schoolId }
        : input.regionId
          ? { scopeType: 'REGION', scopeId: input.regionId }
          : undefined;
    if (selected) {
      const chain = await this.scopeChain(tx, selected);
      if (
        principal.typ === 'user' &&
        !scopes.some((s) => s.scopeType === selected.scopeType && s.scopeId === selected.scopeId)
      )
        await this.scopePermission(tx, principal, selected, false);
      if (
        (input.schoolId &&
          !chain.some((s) => s.scopeType === 'SCHOOL' && s.scopeId === input.schoolId)) ||
        (input.regionId &&
          !chain.some((s) => s.scopeType === 'REGION' && s.scopeId === input.regionId))
      )
        throw new BizException('VALIDATION_FAILED', 400, {
          reason: 'Context hierarchy does not match the stored school and team',
        });
      // Personal settings consider all confirmed affiliations, even if the caller omits one.
      scopes = uniqueScopes([...chain, ...scopes]);
    }
    if (input.spaceId) {
      await this.scopePermission(
        tx,
        principal,
        { scopeType: 'SPACE', scopeId: input.spaceId },
        false,
      );
      const chain = await this.scopeChain(tx, { scopeType: 'SPACE', scopeId: input.spaceId });
      if (
        selected &&
        !chain.some((s) => s.scopeType === selected.scopeType && s.scopeId === selected.scopeId)
      )
        throw new BizException('VALIDATION_FAILED');
      scopes = uniqueScopes([...scopes, ...chain]);
    }
    if (input.channelId) {
      const ref: PolicyScopeRef = { scopeType: 'CHANNEL', scopeId: input.channelId };
      await this.scopePermission(tx, principal, ref, false);
      const chain = await this.scopeChain(tx, ref);
      if (
        selected &&
        !chain.some((s) => s.scopeType === selected.scopeType && s.scopeId === selected.scopeId)
      )
        throw new BizException('VALIDATION_FAILED');
      scopes = uniqueScopes([...scopes, ...chain]);
    }
    if (input.liveId) {
      const ref: PolicyScopeRef = { scopeType: 'LIVE', scopeId: input.liveId };
      await this.scopePermission(tx, principal, ref, false);
      const chain = await this.scopeChain(tx, ref);
      if (
        selected &&
        !chain.some((s) => s.scopeType === selected.scopeType && s.scopeId === selected.scopeId)
      )
        throw new BizException('VALIDATION_FAILED');
      scopes = uniqueScopes([...scopes, ...chain]);
    }
    if (input.eventId)
      scopes = uniqueScopes([
        ...scopes,
        ...(await this.scopeChain(tx, { scopeType: 'EVENT', scopeId: input.eventId })),
      ]);
    return { scopes, isMinor: policyMinor(subject) };
  }
  private sources(
    def: PolicyDefinition,
    scopes: PolicyScopeRef[],
    rows: PolicySetting[],
    isMinor: boolean,
    ancestors: Map<string, PolicyScopeRef[]>,
  ): PolicySourceDto[] {
    const allowed = scopes.filter((s) => def.scopes.includes(s.scopeType));
    const roots = new Set(
      allowed
        .filter(
          (s) =>
            !(ancestors.get(`${s.scopeType}:${s.scopeId}`) ?? []).some((a) =>
              def.scopes.includes(a.scopeType),
            ),
        )
        .map((s) => `${s.scopeType}:${s.scopeId}`),
    );
    const fallback = (scope: PolicyScopeRef): PolicySourceDto => ({
      ...scope,
      value: isMinor ? def.minor : def.adult,
      locked: !!def.locked && isMinor,
      default: true,
    });
    const sources: PolicySourceDto[] = [];
    if (!allowed.length) sources.push(fallback({ scopeType: def.scopes[0], scopeId: 'DEFAULT' }));
    for (const scope of allowed) {
      const row = rows.find(
        (r) => r.key === def.key && r.scopeType === scope.scopeType && r.scopeId === scope.scopeId,
      );
      if (roots.has(`${scope.scopeType}:${scope.scopeId}`) && (!row || (def.locked && isMinor)))
        sources.push(fallback(scope));
      if (row)
        sources.push({
          ...scope,
          value: row.value as unknown as PolicyValueDto,
          locked: row.locked,
          default: false,
        });
    }
    let locked = false;
    return sources.map((s) => {
      const applied = def.locked && isMinor ? !!s.default : def.merge !== 'OVERRIDE' || !locked;
      locked ||= s.locked;
      return { ...s, applied };
    });
  }

  private async resolveAt(
    keys: string[],
    scopes: PolicyScopeRef[],
    isMinor: boolean,
    tx: Client = this.db.client,
    useCache = true,
    verifiedParents?: Map<string, PolicyScopeRef[]>,
  ): Promise<ResolvedPolicyDto[]> {
    const definitions = keys.map(policy);
    const [rows, flags] = await Promise.all([
      tx.policySetting.findMany({
        where: {
          key: { in: keys },
          OR: scopes.map((s) => ({ scopeType: s.scopeType, scopeId: s.scopeId })),
        },
      }),
      tx.featureFlag.findMany(),
    ]);
    const ancestors = verifiedParents ?? new Map<string, PolicyScopeRef[]>();
    for (const scope of scopes) {
      if (ancestors.has(scope.scopeType + ':' + scope.scopeId)) continue;
      const chain = await this.scopeChain(tx, scope);
      ancestors.set(
        `${scope.scopeType}:${scope.scopeId}`,
        chain.filter((a) => a.scopeType !== scope.scopeType || a.scopeId !== scope.scopeId),
      );
    }
    const load = async () =>
      definitions.map((def) => {
        const sources = this.sources(def, scopes, rows, isMinor, ancestors);
        return {
          key: def.key,
          value: resolvePolicySources(def, isMinor, sources),
          sources,
          isMinor,
          featureEnabled:
            !!flags.find((f) => f.key === 'policies')?.enabled &&
            !!flags.find((f) => f.key === def.feature)?.enabled,
        };
      });
    if (!useCache) return load();
    // Versions are read from MySQL before cache lookup. Revocations, parent changes and
    // restrictive writes cannot keep authorizing through a stale Redis cache entry.
    return this.cache.remember(
      'ecosystem.policies',
      {
        keys,
        scopes,
        ancestors: [...ancestors],
        isMinor,
        rows: rows.map((r) => [r.id, r.version, r.updatedAt]),
        flags: flags.map((f) => [f.key, f.enabled, f.version]),
      },
      '',
      scopes.map((s) => `policy:${s.scopeType}:${s.scopeId}`),
      120,
      load,
    );
  }
  /** Internal business evaluation after domain authorization, using the caller's locked transaction.
   * Unlike the settings UI, business safety defaults still apply when the policies UI is disabled. */
  async forDomain(
    tx: Prisma.TransactionClient,
    key: string,
    userId: string,
    scope?: PolicyScopeRef,
  ) {
    const subject = await this.user(tx, userId);
    const scopes = await this.personScopes(tx, userId);
    if (scope) scopes.push(...(await this.scopeChain(tx, scope)));
    return (await this.resolveAt([key], uniqueScopes(scopes), policyMinor(subject), tx, false))[0];
  }
  async rosterVisibility(tx: Client, teamId: string, userIds: string[]) {
    const result = new Map<string, { showName: boolean; ranked: boolean }>();
    const ids = [...new Set(userIds)];
    if (!ids.length) return result;
    const [users, affiliations, members] = await Promise.all([
      tx.user.findMany({
        where: { id: { in: ids }, status: 'ACTIVE' },
        select: { id: true, isMinor: true, birthDate: true },
      }),
      tx.schoolAffiliation.findMany({
        where: { userId: { in: ids }, status: 'APPROVED' },
        select: { userId: true, schoolId: true },
        orderBy: { schoolId: 'asc' },
      }),
      tx.teamMember.findMany({
        where: { userId: { in: ids }, status: 'CONFIRMED', graduatedAt: null },
        select: { userId: true, teamId: true },
        orderBy: { teamId: 'asc' },
      }),
    ]);
    if (users.length !== ids.length) throw new BizException('NOT_FOUND');
    const now = new Date();
    const minors = new Set(users.filter((u) => policyMinor(u, now)).map((u) => u.id));
    const bindings = minors.size
      ? await tx.guardianBinding.findMany({
          where: { childUserId: { in: [...minors] }, status: 'APPROVED' },
          select: { childUserId: true, guardianUserId: true },
        })
      : [];
    const guardians = bindings.length
      ? await tx.user.findMany({
          where: { id: { in: bindings.map((b) => b.guardianUserId) }, status: 'ACTIVE' },
          select: { id: true },
        })
      : [];
    const active = new Set(guardians.map((u) => u.id));
    const children = new Set(
      bindings.filter((b) => active.has(b.guardianUserId)).map((b) => b.childUserId),
    );

    const team: PolicyScopeRef = { scopeType: 'TEAM', scopeId: teamId };
    const parents = new Map<string, PolicyScopeRef[]>();
    const lineages = new Map<string, PolicyScopeRef[]>();
    const roots = new Map(ids.map((id) => [id, [] as PolicyScopeRef[]]));
    for (const a of affiliations)
      roots.get(a.userId)?.push({ scopeType: 'SCHOOL', scopeId: a.schoolId });
    for (const m of members)
      if (m.userId) roots.get(m.userId)?.push({ scopeType: 'TEAM', scopeId: m.teamId });
    const keyOf = (s: PolicyScopeRef) => s.scopeType + ':' + s.scopeId;
    // Scope chains are transaction-local. A restrictive rule in another team still applies.
    for (const s of uniqueScopes([team, ...[...roots.values()].flat()])) {
      const chain = await this.scopeChain(tx, s);
      lineages.set(keyOf(s), chain);
      chain.forEach((scope, i) => parents.set(keyOf(scope), chain.slice(0, i)));
    }
    const subjects = new Map<string, PolicyScopeRef[]>();
    for (const id of ids) {
      const person = uniqueScopes([
        platform,
        ...roots.get(id)!.flatMap((s) => lineages.get(keyOf(s))!),
      ]);
      if (children.has(id)) {
        parents.set('PARENT:' + id, [...person]);
        person.push({ scopeType: 'PARENT', scopeId: id });
      }
      parents.set('USER:' + id, [...person]);
      person.push({ scopeType: 'USER', scopeId: id });
      subjects.set(id, uniqueScopes([...person, ...lineages.get(keyOf(team))!]));
    }
    const rank = policy('ranking.individual'),
      display = policy('roster.display');
    const groups = new Map<PolicyScope, string[]>();
    for (const s of uniqueScopes([...subjects.values()].flat())) {
      if (!rank.scopes.includes(s.scopeType) && !display.scopes.includes(s.scopeType)) continue;
      const ids = groups.get(s.scopeType) ?? [];
      ids.push(s.scopeId);
      groups.set(s.scopeType, ids);
    }
    const settings = await tx.policySetting.findMany({
      where: {
        key: { in: [rank.key, display.key] },
        OR: [...groups].map(([scopeType, values]) => ({ scopeType, scopeId: { in: values } })),
      },
    });
    const byScope = new Map<string, PolicySetting[]>();
    for (const row of settings) {
      const key = row.scopeType + ':' + row.scopeId;
      const list = byScope.get(key) ?? [];
      list.push(row);
      byScope.set(key, list);
    }
    for (const [id, scopes] of subjects) {
      const rows = scopes.flatMap((s) => byScope.get(keyOf(s)) ?? []);
      const minor = minors.has(id);
      const choice = (def: PolicyDefinition) =>
        resolvePolicySources(def, minor, this.sources(def, scopes, rows, minor, parents)).choice;
      const showName = choice(display) === 'NICKNAME';
      result.set(id, { showName, ranked: showName && choice(rank) !== 'OFF' });
    }
    return result;
  }

  /** Domain-owned business rules for one authorized scope, without unrelated affiliations. */
  async forScope(tx: Prisma.TransactionClient, key: string, scope: PolicyScopeRef) {
    const scopes = await this.scopeChain(tx, scope);
    const parents = new Map<string, PolicyScopeRef[]>();
    if (
      scope.scopeType === 'LIVE' &&
      scopes.every((s) => ['PLATFORM', 'REGION', 'SCHOOL', 'TEAM', 'LIVE'].includes(s.scopeType))
    ) {
      // One verified classroom chain is linear. Personal and merged scopes may have several parents.
      scopes.forEach((s, i) => parents.set(s.scopeType + ':' + s.scopeId, scopes.slice(0, i)));
    }
    return (await this.resolveAt([key], scopes, false, tx, false, parents))[0];
  }
  async forScopes(tx: Prisma.TransactionClient, key: string, scopes: PolicyScopeRef[]) {
    return (
      await this.resolveAt(
        [key],
        uniqueScopes((await Promise.all(scopes.map((s) => this.scopeChain(tx, s)))).flat()),
        false,
        tx,
        false,
      )
    )[0];
  }
  async resolve(principal: Principal, query: PolicyResolveQueryDto) {
    if (principal.typ === 'user') await this.features.require('policies');
    const keys =
      query.keys === '*'
        ? POLICY_CATALOG.map((d) => d.key)
        : [...new Set(query.keys.split(',').map((k) => k.trim()))];
    if (!keys.length || keys.length > POLICY_CATALOG.length || keys.some((k) => !k))
      throw new BizException('VALIDATION_FAILED');
    const context = await this.context(principal, parseContext(query.context));
    return this.resolveAt(keys, context.scopes, context.isMinor);
  }
  async read(
    principal: Principal,
    scopeType: string,
    scopeId: string,
    key: string,
  ): Promise<PolicySettingDto> {
    if (principal.typ === 'user') await this.features.require('policies');
    const scope = { scopeType: scopeType as PolicyScope, scopeId },
      def = policy(key);
    if (!def.scopes.includes(scope.scopeType)) throw new BizException('VALIDATION_FAILED');
    await this.scopePermission(this.db.client, principal, scope, false);
    const chain = await this.scopeChain(this.db.client, scope);
    const subject = ['USER', 'PARENT'].includes(scope.scopeType)
      ? await this.user(this.db.client, scopeId)
      : undefined;
    const effective = (await this.resolveAt([key], chain, policyMinor(subject)))[0];
    const row = await this.db.client.policySetting.findUnique({
      where: { key_scopeType_scopeId: { key, scopeType, scopeId } },
    });
    return {
      ...(row
        ? settingView(row)
        : {
            key,
            ...scope,
            value: effective.value,
            locked: false,
            version: 0,
            updatedBy: '',
            updatedAt: '1970-01-01T00:00:00.000Z',
            configured: false,
          }),
      effective,
    };
  }
  async save(
    principal: Principal,
    scopeType: string,
    scopeId: string,
    key: string,
    input: PolicySettingInputDto,
    actor: AuditActor,
  ) {
    if (principal.typ === 'user') await this.features.require('policies');
    const scope = { scopeType: scopeType as PolicyScope, scopeId },
      def = policy(key);
    if (!def.scopes.includes(scope.scopeType) || !input.reason.trim() || input.locked === null)
      throw new BizException('VALIDATION_FAILED');
    validatePolicy(def, input.value);
    const row = await this.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      if (
        principal.typ === 'user' &&
        !(await tx.featureFlag.findUnique({ where: { key: 'policies' } }))?.enabled
      )
        throw new BizException('FEATURE_DISABLED', 403, { feature: 'policies' });
      if (principal.typ === 'user')
        await lockAccount(tx, principal.id, { active: true, sessionId: principal.sessionId });
      await this.scopePermission(tx, principal, scope, true);
      const chain = await this.scopeChain(tx, scope);
      const subject = ['USER', 'PARENT'].includes(scope.scopeType)
        ? await this.user(tx, scopeId)
        : undefined;
      const ancestors = chain.filter(
        (s) => s.scopeType !== scope.scopeType || s.scopeId !== scope.scopeId,
      );
      const ancestorResult = (
        await this.resolveAt([key], ancestors, policyMinor(subject), tx, false)
      )[0];
      if (ancestorResult.sources.some((s) => s.locked && !s.default))
        throw new BizException('POLICY_DENIED', 403, {
          reason: 'An ancestor has locked this policy',
          ...ancestorResult,
        });
      if (principal.typ === 'user' && scopeType === 'USER' && input.locked)
        throw new BizException('FORBIDDEN');
      const old = await tx.policySetting.findUnique({
        where: { key_scopeType_scopeId: { key, scopeType, scopeId } },
      });
      if ((old?.version ?? 0) !== input.version) throw new BizException('VERSION_CONFLICT');
      const result = await tx.policySetting.upsert({
        where: { key_scopeType_scopeId: { key, scopeType, scopeId } },
        create: {
          id: ulid(),
          key,
          ...scope,
          value: json(input.value),
          locked: input.locked ?? false,
          updatedBy: principal.id,
        },
        update: {
          value: json(input.value),
          locked: input.locked ?? old?.locked ?? false,
          updatedBy: principal.id,
          version: { increment: 1 },
        },
      });
      await tx.policyAudit.create({
        data: {
          id: ulid(),
          key,
          ...scope,
          before: old?.value === undefined ? Prisma.DbNull : json(old.value),
          beforeLocked: old?.locked ?? null,
          after: json(result.value),
          afterLocked: result.locked,
          actorId: principal.id,
          actorType: principal.typ,
          reason: input.reason.trim(),
        },
      });
      await this.audit.write(
        {
          ...actor,
          adminId: principal.typ === 'admin' ? principal.id : null,
          action: 'policy.update',
          resourceType: 'policy_settings',
          resourceId: result.id,
          before: old,
          after: result,
          reason: input.reason.trim(),
        },
        tx,
      );
      return result;
    });
    await this.cache.invalidate([`policy:${scopeType}:${scopeId}`]);
    if (key === 'resume.visibility') await this.jobs.kick('search.rebuild');
    return settingView(row);
  }
  saveAdmin(principal: Principal, input: PolicySettingAdminInputDto, actor: AuditActor) {
    return this.save(principal, input.scopeType, input.scopeId, input.key, input, actor);
  }
}
