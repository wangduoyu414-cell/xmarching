import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Prisma, Region } from '../../generated/prisma/client';
import { Db } from '../../infra/prisma';
import { lockConfiguration } from '../site/configuration';
import { activeRoles, assertTabs, parseInstant, PERSONAS } from './identity';
import {
  RegionInputDto,
  RegionPatchDto,
  ScopeTreeNodeDto,
  SeasonPhaseInputDto,
  SeasonPhasePatchDto,
  TabConfigInputDto,
  TabConfigPatchDto,
} from './identity.dto';
import { PlanListQueryDto } from './shared.dto';

const regionView = (r: Region) => ({
  code: r.code,
  ...(r.parentCode ? { parentCode: r.parentCode } : {}),
  name: r.name,
  enabled: r.enabled,
  version: r.version,
});
@Injectable()
export class IdentityAdministration {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
  ) {}
  async scopeTree(): Promise<ScopeTreeNodeDto[]> {
    const [regions, schools, teams, roles, orgs, camps, spaces, lives] = await Promise.all([
      this.db.client.region.findMany({ orderBy: { code: 'asc' } }),
      this.db.client.school.findMany({
        where: { mergedIntoId: null, status: { not: 'REJECTED' } },
        select: { id: true, name: true, regionCode: true },
        orderBy: { name: 'asc' },
      }),
      this.db.client.team.findMany({
        where: { deletedAt: null },
        select: { id: true, name: true, schoolId: true, regionCode: true },
        orderBy: { sort: 'asc' },
      }),
      this.db.client.scopeRole.findMany({
        where: { OR: [activeRoles(), { status: 'PLACEHOLDER' }] },
      }),
      this.db.client.organization.findMany({
        where: { deletedAt: null, mergedIntoId: null },
        select: { id: true, name: true, regionCode: true },
        orderBy: { id: 'asc' },
      }),
      this.db.client.camp.findMany({
        select: { id: true, title: true },
        orderBy: { startAt: 'desc' },
      }),
      this.db.client.space.findMany({ where: { status: 'ACTIVE' }, orderBy: { sort: 'asc' } }),
      this.db.client.liveSession.findMany({
        select: { id: true, title: true, scopeType: true, scopeId: true },
        orderBy: { startAt: 'desc' },
      }),
    ]);
    const channels = await this.db.client.imChannel.findMany({
      where: { status: { in: ['ACTIVE', 'PENDING'] } },
      select: { id: true, spaceId: true },
    });
    const users = new Set(
      (
        await this.db.client.user.findMany({
          where: {
            id: { in: roles.flatMap((r) => (r.userId ? [r.userId] : [])) },
            status: 'ACTIVE',
          },
          select: { id: true },
        })
      ).map((u) => u.id),
    );
    const nodes: ScopeTreeNodeDto[] = [
      {
        id: 'PLATFORM:PLATFORM',
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
        label: '平台',
        assignedCount: 0,
        placeholderCount: 0,
      },
    ];
    const regionIds = new Set(regions.map((r) => r.code)),
      schoolIds = new Set(schools.map((r) => r.id));
    const regionParent = (code: string | null) =>
      code && regionIds.has(code) ? 'REGION:' + code : 'PLATFORM:PLATFORM';
    for (const c of channels)
      nodes.push({
        id: 'CHANNEL:' + c.id,
        parentId: 'SPACE:' + c.spaceId,
        scopeType: 'CHANNEL',
        scopeId: c.id,
        label: spaces.find((s) => s.id === c.spaceId)?.name ?? c.id,
        assignedCount: 0,
        placeholderCount: 0,
      });
    for (const live of lives)
      nodes.push({
        id: 'LIVE:' + live.id,
        parentId: live.scopeType + ':' + live.scopeId,
        scopeType: 'LIVE',
        scopeId: live.id,
        label: live.title,
        assignedCount: 0,
        placeholderCount: 0,
      });
    for (const c of camps)
      nodes.push({
        id: 'CAMP:' + c.id,
        parentId: 'PLATFORM:PLATFORM',
        scopeType: 'CAMP',
        scopeId: c.id,
        label: c.title,
        assignedCount: 0,
        placeholderCount: 0,
      });
    for (const r of regions)
      nodes.push({
        id: 'REGION:' + r.code,
        parentId: regionParent(r.parentCode),
        scopeType: 'REGION',
        scopeId: r.code,
        label: r.name,
        assignedCount: 0,
        placeholderCount: 0,
      });
    for (const r of schools)
      nodes.push({
        id: 'SCHOOL:' + r.id,
        parentId: regionParent(r.regionCode),
        scopeType: 'SCHOOL',
        scopeId: r.id,
        label: r.name,
        assignedCount: 0,
        placeholderCount: 0,
      });
    for (const r of teams) {
      const labels = r.name as Record<string, string>;
      nodes.push({
        id: 'TEAM:' + r.id,
        parentId:
          r.schoolId && schoolIds.has(r.schoolId)
            ? 'SCHOOL:' + r.schoolId
            : regionParent(r.regionCode),
        scopeType: 'TEAM',
        scopeId: r.id,
        label: labels['zh-CN'] ?? labels.en ?? r.id,
        assignedCount: 0,
        placeholderCount: 0,
      });
    }
    for (const org of orgs) {
      const names = org.name as Record<string, string>;
      nodes.push({
        id: 'ORG:' + org.id,
        parentId: regionParent(org.regionCode),
        scopeType: 'ORG',
        scopeId: org.id,
        label: names['zh-CN'] ?? Object.values(names)[0] ?? org.id,
        assignedCount: 0,
        placeholderCount: 0,
      });
    }
    for (const space of spaces)
      nodes.push({
        id: 'SPACE:' + space.id,
        parentId:
          space.scopeType === 'PLATFORM'
            ? 'PLATFORM:PLATFORM'
            : space.scopeType + ':' + space.scopeId,
        scopeType: 'SPACE',
        scopeId: space.id,
        label: space.name,
        assignedCount: 0,
        placeholderCount: 0,
      });
    const indexed = new Map(nodes.map((r) => [r.id, r]));
    for (const role of roles) {
      const node = indexed.get(role.scopeType + ':' + role.scopeId);
      if (!node) continue;
      if (role.status === 'PLACEHOLDER') node.placeholderCount++;
      else if (role.userId && users.has(role.userId)) node.assignedCount++;
    }
    return nodes;
  }
  async assignees(q: PlanListQueryDto) {
    const where: Prisma.UserWhereInput = {
      status: 'ACTIVE',
      ...(q.q ? { OR: [{ id: q.q }, { nickname: { contains: q.q } }] } : {}),
    };
    const [rows, total] = await this.db.client.$transaction([
      this.db.client.user.findMany({
        where,
        select: { id: true, nickname: true },
        orderBy: { id: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.user.count({ where }),
    ]);
    return pageResult(
      rows.map((r) => ({ id: r.id, displayName: r.nickname })),
      total,
      q,
    );
  }
  async regions(q: PlanListQueryDto) {
    const where: Prisma.RegionWhereInput = q.q
      ? { OR: [{ code: { contains: q.q } }, { name: { contains: q.q } }] }
      : {};
    const [rows, total] = await this.db.client.$transaction([
      this.db.client.region.findMany({
        where,
        orderBy: { code: 'asc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.region.count({ where }),
    ]);
    return pageResult(rows.map(regionView), total, q);
  }
  async region(code: string) {
    const r = await this.db.client.region.findUnique({ where: { code } });
    if (!r) throw new BizException('NOT_FOUND');
    return regionView(r);
  }
  async saveRegion(input: RegionInputDto | RegionPatchDto, actor: AuditActor, code?: string) {
    return this.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      const old = code ? await tx.region.findUnique({ where: { code } }) : null;
      if (code && !old) throw new BizException('NOT_FOUND');
      if (old && ('version' in input ? input.version : undefined) !== old.version)
        throw new BizException('VERSION_CONFLICT');
      const key = code ?? input.code;
      if (!key || !/^[A-Z]{2}(?:-[A-Z0-9]{1,12}){0,3}$/.test(key))
        throw new BizException('VALIDATION_FAILED');
      if (code && input.code !== undefined && input.code !== code)
        throw new BizException('VALIDATION_FAILED');
      if (!old && (await tx.region.findUnique({ where: { code: key } })))
        throw new BizException('INVALID_STATE_TRANSITION');
      const parentCode =
          input.parentCode === null ? null : (input.parentCode ?? old?.parentCode ?? null),
        name = input.name ?? old?.name,
        enabled = input.enabled ?? old?.enabled ?? true;
      if (!name?.trim() || name.length > 100) throw new BizException('VALIDATION_FAILED');
      let parent = parentCode;
      const visited = new Set([key]);
      while (parent) {
        if (visited.has(parent) || visited.size > 50)
          throw new BizException('VALIDATION_FAILED', 400, {
            field: 'parentCode',
            reason: 'Region hierarchy must be acyclic',
          });
        visited.add(parent);
        const row: Region | null = await tx.region.findUnique({ where: { code: parent } });
        if (!row) throw new BizException('NOT_FOUND');
        parent = row.parentCode;
      }
      const data = { name: name.trim(), parentCode, enabled };
      const row = old
        ? await tx.region.update({
            where: { code: key },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.region.create({ data: { ...data, code: key } });
      await this.audit.write(
        {
          ...actor,
          action: 'region.save',
          resourceType: 'regions',
          resourceId: key,
          before: old,
          after: row,
        },
        tx,
      );
      return regionView(row);
    });
  }
  async tabs(q: PlanListQueryDto) {
    const where = q.q ? { persona: { contains: q.q } } : {};
    const [items, total] = await this.db.client.$transaction([
      this.db.client.tabConfig.findMany({
        where,
        orderBy: { persona: 'asc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.tabConfig.count({ where }),
    ]);
    return pageResult(items, total, q);
  }
  async tab(id: string) {
    const row = await this.db.client.tabConfig.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  async saveTab(input: TabConfigInputDto | TabConfigPatchDto, actor: AuditActor, id?: string) {
    return this.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      const old = id ? await tx.tabConfig.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && ('version' in input ? input.version : undefined) !== old.version)
        throw new BizException('VERSION_CONFLICT');
      const persona = input.persona ?? old?.persona;
      if (!persona || !PERSONAS.includes(persona as (typeof PERSONAS)[number]))
        throw new BizException('VALIDATION_FAILED');
      if (await tx.tabConfig.findFirst({ where: { persona, id: { not: old?.id ?? '' } } }))
        throw new BizException('INVALID_STATE_TRANSITION');
      if (input.tabs) assertTabs(input.tabs);
      const tabs = input.tabs ?? old?.tabs;
      if (!tabs) throw new BizException('VALIDATION_FAILED');
      const data = { persona, tabs: tabs as unknown as Prisma.InputJsonValue };
      const row = old
        ? await tx.tabConfig.update({
            where: { id: old.id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.tabConfig.create({ data: { ...data, id: ulid() } });
      await this.audit.write(
        {
          ...actor,
          action: 'tab_config.save',
          resourceType: 'tab_configs',
          resourceId: row.id,
          before: old,
          after: row,
        },
        tx,
      );
      return row;
    });
  }
  async phases(q: PlanListQueryDto) {
    const where = q.year ? { year: q.year } : {};
    const [items, total] = await this.db.client.$transaction([
      this.db.client.seasonPhase.findMany({
        where,
        orderBy: { startsAt: 'asc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.seasonPhase.count({ where }),
    ]);
    return pageResult(items, total, q);
  }
  async phase(id: string) {
    const row = await this.db.client.seasonPhase.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  async savePhase(
    input: SeasonPhaseInputDto | SeasonPhasePatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      const old = id ? await tx.seasonPhase.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && ('version' in input ? input.version : undefined) !== old.version)
        throw new BizException('VERSION_CONFLICT');
      const year = input.year ?? old?.year,
        phase = input.phase ?? old?.phase;
      const startsAt = input.startsAt ? parseInstant(input.startsAt) : old?.startsAt,
        endsAt = input.endsAt ? parseInstant(input.endsAt) : old?.endsAt;
      if (
        !year ||
        year < 2000 ||
        year > 2200 ||
        !phase ||
        !startsAt ||
        !endsAt ||
        startsAt >= endsAt
      )
        throw new BizException('VALIDATION_FAILED');
      if (
        await tx.seasonPhase.findFirst({
          where: {
            id: { not: old?.id ?? '' },
            OR: [
              { year, phase },
              { startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
            ],
          },
        })
      )
        throw new BizException('INVALID_STATE_TRANSITION', 422, {
          reason: 'Season phases cannot overlap',
        });
      const data = {
        year,
        phase,
        startsAt,
        endsAt,
        modules: (input.modules ?? old?.modules ?? []) as Prisma.InputJsonValue,
      };
      const row = old
        ? await tx.seasonPhase.update({
            where: { id: old.id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.seasonPhase.create({ data: { ...data, id: ulid() } });
      await this.audit.write(
        {
          ...actor,
          action: 'season_phase.save',
          resourceType: 'season_phases',
          resourceId: row.id,
          before: old,
          after: row,
        },
        tx,
      );
      return row;
    });
  }
}
