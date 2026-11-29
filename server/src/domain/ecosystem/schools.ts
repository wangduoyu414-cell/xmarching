import { mergeMatchingParty } from './matching-merge';
import { syncUserGroups } from '../courses/learning-grants';
import beijingSchools from './beijing-schools-2026.json';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Prisma } from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { lockAccount } from '../auth/account-state';
import { EcosystemFeatures } from './features';
import { EcosystemIdentity, activeRoles } from './identity';
import { EcosystemOperations } from './operations';
import { analyticsEnabled, recordActivity } from './activity-facts';
import {
  SchoolAccess,
  SchoolTx,
  schoolName,
  schoolView,
  requestView,
  affiliationView,
  memberDisplayName,
  schoolNotice,
} from './school-access';
import {
  SchoolInputDto,
  SchoolPatchDto,
  SchoolRequestInputDto,
  SchoolAffiliationInputDto,
  SchoolMergeInputDto,
  SchoolReviewDto,
} from './schools.dto';
import { PlanListQueryDto } from './shared.dto';

@Injectable()
export class EcosystemSchools implements OnModuleInit {
  constructor(
    private readonly db: Db,
    private readonly access: SchoolAccess,
    private readonly features: EcosystemFeatures,
    private readonly identity: EcosystemIdentity,
    private readonly ops: EcosystemOperations,
  ) {}
  onModuleInit() {
    for (const refType of ['SCHOOL_REQUEST', 'SCHOOL_AFFILIATION'])
      this.ops.register('SCHOOL', refType, {
        permission: 'ecosystem_schools:write',
        actions: ['DONE'],
        apply: async (tx, task, input, actor) => {
          if (!input.decision || input.decision === 'HIDE')
            throw new BizException('VALIDATION_FAILED');
          const p = { id: actor.adminId, typ: 'admin' } as Principal;
          if (refType === 'SCHOOL_REQUEST') {
            const row = await tx.schoolRequest.findUniqueOrThrow({ where: { id: task.refId } });
            await this.reviewRequestTx(
              tx,
              p,
              row.id,
              { version: row.version, decision: input.decision, reason: input.reason },
              actor,
              false,
            );
          } else
            await this.reviewAffiliationTx(
              tx,
              p,
              task.refId,
              input.decision,
              input.reason.slice(0, 200),
              actor,
              false,
            );
        },
      });
  }
  async list(q: PlanListQueryDto, admin = false) {
    if (!admin) await this.features.require('schools');
    if (q.status && !['ACTIVE', 'PENDING', 'MERGED', 'DISABLED'].includes(q.status))
      throw new BizException('VALIDATION_FAILED');
    const where: Prisma.SchoolWhereInput = {
      ...(admin
        ? q.status
          ? { status: q.status }
          : {}
        : { status: 'ACTIVE', mergedIntoId: null }),
      ...(q.region ? { regionCode: { startsWith: q.region } } : {}),
      ...(q.q
        ? {
            OR: [
              { name: { contains: schoolName(q.q) } },
              { aliases: { array_contains: schoolName(q.q) } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.client.school.findMany({
        where,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        orderBy: [{ regionCode: 'asc' }, { name: 'asc' }, { id: 'asc' }],
      }),
      this.db.client.school.count({ where }),
    ]);
    return pageResult(rows.map(schoolView), total, q);
  }
  async teams(p: Principal, id: string) {
    return this.access.run(
      p,
      async (tx) => {
        const school = await this.access.schoolPermission(tx, p, id);
        return (
          await tx.team.findMany({
            where: { schoolId: school.id, deletedAt: null },
            orderBy: { createdAt: 'asc' },
          })
        ).map((r) => ({
          id: r.id,
          name: (r.name as Record<string, string>)['zh-CN'] ?? r.slug,
          status: r.status,
          version: r.version,
        }));
      },
      false,
    );
  }
  async detail(p: Principal, id: string) {
    return this.access.run(
      p,
      async (tx) => schoolView(await this.access.school(tx, id, false)),
      false,
    );
  }
  async importBeijing(p: Principal, reason: string, actor: AuditActor) {
    return this.access.run(p, async (tx) => {
      if (p.typ !== 'admin' || !reason.trim()) throw new BizException('FORBIDDEN');
      await this.access.regions(tx, 'CN-BJ');
      const codes: Record<string, string> = {
        东城区: 'DC',
        西城区: 'XC',
        朝阳区: 'CY',
        海淀区: 'HD',
        丰台区: 'FT',
        石景山区: 'SJS',
        门头沟区: 'MTG',
        房山区: 'FS',
        燕山区: 'YS',
        昌平区: 'CP',
        大兴区: 'DX',
        通州区: 'TZ',
        顺义区: 'SY',
        怀柔区: 'HR',
        平谷区: 'PG',
        延庆区: 'YQ',
        密云区: 'MY',
        北京经济技术开发区: 'BDA',
      };
      let created = 0,
        skipped = 0;
      for (const [name, suffix] of Object.entries(codes)) {
        const code = 'CN-BJ-' + suffix,
          existing = await tx.region.findUnique({ where: { code } });
        if (
          existing &&
          (existing.parentCode !== 'CN-BJ' || existing.name !== name || !existing.enabled)
        )
          throw new BizException('SCHOOL_MERGE_CONFLICT', 409, { regionCode: code });
        if (!existing) await tx.region.create({ data: { code, name, parentCode: 'CN-BJ' } });
      }
      for (const item of beijingSchools.schools) {
        const regionCode = 'CN-BJ-' + codes[item.district],
          name = schoolName(item.name);
        if (await tx.school.findFirst({ where: { name, regionCode } })) {
          skipped++;
          continue;
        }
        await this.createTx(tx, { name, regionCode, type: 'OTHER' }, 'PUBLIC_LIST', p.id);
        created++;
      }
      await this.access.log(
        tx,
        p,
        actor,
        'school.import',
        'schools',
        'BEIJING_HIGH_SCHOOLS_2026',
        null,
        { created, skipped, sourceUrl: beijingSchools.sourceUrl },
        reason,
      );
      return { created, skipped, sourceUrl: beijingSchools.sourceUrl };
    });
  }
  async createTx(tx: SchoolTx, input: SchoolInputDto, source: string, by: string) {
    const name = schoolName(input.name);
    await this.access.regions(tx, input.regionCode);
    const duplicate = await tx.school.findFirst({
      where: { name, regionCode: input.regionCode, status: { in: ['ACTIVE', 'PENDING'] } },
    });
    if (duplicate) throw new BizException('SCHOOL_EXISTS', 409, { schoolId: duplicate.id });
    const aliases = [...new Set((input.aliases ?? []).map(schoolName))].filter((a) => a !== name);
    const row = await tx.school.create({
      data: {
        id: ulid(),
        name,
        aliases,
        regionCode: input.regionCode,
        type: input.type,
        status: 'ACTIVE',
        source,
      },
    });
    await tx.scopeRole.create({
      data: {
        id: ulid(),
        role: 'SCHOOL_ADMIN',
        scopeType: 'SCHOOL',
        scopeId: row.id,
        status: 'PLACEHOLDER',
        assignedBy: by,
        label: '学校管理员待指派',
      },
    });
    return row;
  }
  async save(p: Principal, input: SchoolInputDto | SchoolPatchDto, actor: AuditActor, id?: string) {
    return this.access.run(p, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = id ? await this.access.school(tx, id, false) : null;
      if (old && ((input as SchoolPatchDto).version !== old.version || old.status === 'MERGED'))
        throw new BizException('VERSION_CONFLICT');
      const row = old
        ? await (async () => {
            const name = schoolName(input.name ?? old.name),
              regionCode = input.regionCode ?? old.regionCode;
            await this.access.regions(tx, regionCode);
            if (
              regionCode !== old.regionCode &&
              ((await tx.schoolAffiliation.count({
                where: { schoolId: old.id, status: { in: ['PENDING', 'APPROVED'] } },
              })) ||
                (await tx.team.count({ where: { schoolId: old.id, deletedAt: null } })) ||
                (await tx.scopeRole.count({
                  where: {
                    scopeType: 'SCHOOL',
                    scopeId: old.id,
                    status: 'ACTIVE',
                    userId: { not: null },
                  },
                })))
            )
              throw new BizException('SCHOOL_SCOPE_CHANGE_REQUIRES_REVIEW', 409);
            if (
              await tx.school.findFirst({
                where: {
                  id: { not: old.id },
                  name,
                  regionCode,
                  status: { in: ['ACTIVE', 'PENDING'] },
                },
              })
            )
              throw new BizException('SCHOOL_EXISTS', 409);
            return tx.school.update({
              where: { id: old.id },
              data: {
                name,
                regionCode,
                type: input.type,
                aliases: input.aliases?.map(schoolName),
                status: (input as SchoolPatchDto).status,
                version: { increment: 1 },
              },
            });
          })()
        : await this.createTx(tx, input as SchoolInputDto, 'ALLIANCE', p.id);
      await this.access.log(
        tx,
        p,
        actor,
        old ? 'school.update' : 'school.create',
        'schools',
        row.id,
        old,
        row,
      );
      return schoolView(row);
    });
  }
  async request(p: Principal, input: SchoolRequestInputDto) {
    return this.access.run(p, async (tx) => {
      const name = schoolName(input.name);
      await this.access.regions(tx, input.regionCode);
      if (
        await tx.school.findFirst({
          where: { name, regionCode: input.regionCode, status: 'ACTIVE' },
        })
      )
        throw new BizException('SCHOOL_EXISTS', 409);
      const old = await tx.schoolRequest.findFirst({
        where: { requestedBy: p.id, name, regionCode: input.regionCode, status: 'PENDING' },
      });
      if (old) return requestView(old);
      const row = await tx.schoolRequest.create({
        data: { id: ulid(), ...input, name, requestedBy: p.id },
      });
      const owner = await this.identity.reviewRegionOwner(row.regionCode, tx);
      await this.ops.enqueue(tx, {
        source: 'SCHOOL',
        refType: 'SCHOOL_REQUEST',
        refId: row.id,
        title: `新增学校：${row.name}`,
        priority: 2,
        ownerScopeType: owner.scopeType,
        ownerScopeId: owner.scopeId,
      });
      await this.notifyOwner(
        tx,
        owner,
        '收到新增学校申请',
        '有一项新增学校申请待审核。',
        '/learn/manage',
      );
      return requestView(row);
    });
  }
  async notifyOwner(
    tx: SchoolTx,
    owner: { scopeType: string; scopeId: string },
    title: string,
    body: string,
    link: string,
  ) {
    const roles = await tx.scopeRole.findMany({
      where: {
        scopeType: owner.scopeType,
        scopeId: owner.scopeId,
        role: { in: ['SCHOOL_ADMIN', 'REGION_ADMIN'] },
        userId: { not: null },
        ...activeRoles(),
      },
    });
    for (const id of new Set(roles.map((r) => r.userId!)))
      await schoolNotice(tx, id, 'school_review', title, body, link);
  }
  async requests(p: Principal, q: PlanListQueryDto, own = false) {
    return this.access.run(
      p,
      async (tx) => {
        if (q.status && !['PENDING', 'APPROVED', 'REJECTED', 'MERGED'].includes(q.status))
          throw new BizException('VALIDATION_FAILED');
        if (p.typ !== 'admin' && !own) {
          if (!q.region) throw new BizException('VALIDATION_FAILED');
          await this.access.regionPermission(tx, p, q.region);
        }
        const where: Prisma.SchoolRequestWhereInput = {
          ...(own ? { requestedBy: p.id } : {}),
          ...(q.region ? { regionCode: { in: await this.access.descendants(tx, q.region) } } : {}),
          ...(q.status ? { status: q.status } : {}),
          ...(q.q ? { name: { contains: q.q } } : {}),
        };
        const [rows, total] = await Promise.all([
          tx.schoolRequest.findMany({
            where,
            skip: (q.page - 1) * q.pageSize,
            take: q.pageSize,
            orderBy: { createdAt: 'desc' },
          }),
          tx.schoolRequest.count({ where }),
        ]);
        return pageResult(rows.map(requestView), total, q);
      },
      false,
    );
  }
  async requestDetail(p: Principal, id: string) {
    return this.access.run(
      p,
      async (tx) => {
        const row = await tx.schoolRequest.findUnique({ where: { id } });
        if (!row) throw new BizException('NOT_FOUND');
        if (p.typ !== 'admin') await this.access.regionPermission(tx, p, row.regionCode);
        return requestView(row);
      },
      false,
    );
  }
  async reviewRequestTx(
    tx: SchoolTx,
    p: Principal,
    id: string,
    input: SchoolReviewDto,
    actor: AuditActor,
    close = true,
  ) {
    const old = await tx.schoolRequest.findUnique({ where: { id } });
    if (!old) throw new BizException('NOT_FOUND');
    if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
    if (old.status !== 'PENDING') throw new BizException('INVALID_STATE_TRANSITION');
    await this.access.regionPermission(tx, p, old.regionCode);
    if (p.id === old.requestedBy) throw new BizException('FORBIDDEN');
    if (input.decision === 'REJECT' && !input.reason?.trim())
      throw new BizException('VALIDATION_FAILED');
    let schoolId: string | undefined;
    if (input.decision === 'APPROVE') {
      if (input.mergeIntoId) {
        const target = await this.access.school(tx, input.mergeIntoId);
        if (target.regionCode !== old.regionCode) throw new BizException('VALIDATION_FAILED');
        schoolId = target.id;
      } else
        schoolId = (
          await this.createTx(
            tx,
            {
              name: old.name,
              regionCode: old.regionCode,
              type: old.type as SchoolInputDto['type'],
            },
            'USER_REQUEST',
            p.id,
          )
        ).id;
    }
    const row = await tx.schoolRequest.update({
      where: { id },
      data: {
        status:
          input.decision === 'REJECT' ? 'REJECTED' : input.mergeIntoId ? 'MERGED' : 'APPROVED',
        mergedSchoolId: schoolId,
        reviewedBy: p.id,
        reviewedAt: new Date(),
        reviewReason: input.reason?.trim(),
        version: { increment: 1 },
      },
    });
    await this.access.log(
      tx,
      p,
      actor,
      'school_request.review',
      'school_requests',
      id,
      old,
      row,
      input.reason,
    );
    if (close)
      await this.ops.completeFromDomain(
        tx,
        'SCHOOL',
        'SCHOOL_REQUEST',
        id,
        actor,
        (input.reason ?? '学校申请已处理').slice(0, 200),
      );
    await schoolNotice(
      tx,
      old.requestedBy,
      'school_request_result',
      '新增学校申请已处理',
      input.decision === 'REJECT'
        ? '申请未通过，请查看审核结果。'
        : '学校已入库，可以选择学校并提交归属审核。',
    );
    return requestView(row);
  }
  async reviewRequest(p: Principal, id: string, input: SchoolReviewDto, actor: AuditActor) {
    return this.access.run(p, (tx) => this.reviewRequestTx(tx, p, id, input, actor));
  }
  async affiliations(p: Principal, q?: PlanListQueryDto, schoolId?: string) {
    return this.access.run(
      p,
      async (tx) => {
        const school = schoolId ? await this.access.schoolPermission(tx, p, schoolId) : null;
        const where: Prisma.SchoolAffiliationWhereInput = {
          ...(school ? { schoolId: school.id } : { userId: p.id }),
          ...(q?.status ? { status: q.status } : {}),
        };
        if (q?.status && !['PENDING', 'APPROVED', 'REJECTED', 'LEFT'].includes(q.status))
          throw new BizException('VALIDATION_FAILED');
        const rows = await tx.schoolAffiliation.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          ...(q ? { skip: (q.page - 1) * q.pageSize, take: q.pageSize } : {}),
        });
        const users = await tx.user.findMany({
          where: { id: { in: rows.map((r) => r.userId) } },
          select: { id: true, nickname: true, birthDate: true, isMinor: true },
        });
        const items = rows.map((r) => ({
          ...affiliationView(r),
          displayName: memberDisplayName(users.find((u) => u.id === r.userId)),
        }));
        return q ? pageResult(items, await tx.schoolAffiliation.count({ where }), q) : items;
      },
      false,
    );
  }
  async affiliate(p: Principal, input: SchoolAffiliationInputDto) {
    return this.access.run(p, async (tx) => {
      const school = await this.access.school(tx, input.schoolId);
      const old = await tx.schoolAffiliation.findUnique({
        where: { userId_schoolId: { userId: p.id, schoolId: school.id } },
      });
      if (old && ['PENDING', 'APPROVED'].includes(old.status)) return affiliationView(old);
      const row = await tx.schoolAffiliation.upsert({
        where: { userId_schoolId: { userId: p.id, schoolId: school.id } },
        create: {
          id: ulid(),
          userId: p.id,
          schoolId: school.id,
          enrollYear: input.enrollYear,
          via: 'SELECT',
        },
        update: {
          status: 'PENDING',
          enrollYear: input.enrollYear,
          via: 'SELECT',
          reviewedBy: null,
          reviewedAt: null,
          version: { increment: 1 },
        },
      });
      const owner = await this.identity.reviewOwner(school.id, tx);
      const task = await this.ops.enqueue(tx, {
        source: 'SCHOOL',
        refType: 'SCHOOL_AFFILIATION',
        refId: row.id,
        title: `学校归属：${school.name}`,
        priority: 2,
        ownerScopeType: owner.scopeType,
        ownerScopeId: owner.scopeId,
      });
      if (task.status !== 'OPEN')
        await tx.opsTask.update({
          where: { id: task.id },
          data: {
            status: 'OPEN',
            closedAt: null,
            ownerScopeType: owner.scopeType,
            ownerScopeId: owner.scopeId,
            version: { increment: 1 },
            slaDueAt: new Date(Date.now() + 72 * 3600000),
          },
        });
      await this.notifyOwner(
        tx,
        owner,
        '收到学生归属申请',
        '有一项学校归属申请待审核。',
        '/learn/manage',
      );
      await syncUserGroups(tx, row.userId);
      return affiliationView(row);
    });
  }
  async reviewAffiliationTx(
    tx: SchoolTx,
    p: Principal,
    id: string,
    decision: 'APPROVE' | 'REJECT',
    reason: string,
    actor: AuditActor,
    close = true,
    version?: number,
  ) {
    if (!reason.trim()) throw new BizException('VALIDATION_FAILED');
    const old = await tx.schoolAffiliation.findUnique({ where: { id } });
    if (!old) throw new BizException('NOT_FOUND');
    if (version !== undefined && old.version !== version)
      throw new BizException('VERSION_CONFLICT');
    await this.access.schoolPermission(tx, p, old.schoolId);
    if (p.id === old.userId) throw new BizException('FORBIDDEN');
    if (old.status !== 'PENDING') throw new BizException('INVALID_STATE_TRANSITION');
    await lockAccount(tx, old.userId, { active: true });
    const row = await tx.schoolAffiliation.update({
      where: { id },
      data: {
        status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        reviewedBy: p.id,
        reviewedAt: new Date(),
        version: { increment: 1 },
      },
    });
    if (decision === 'APPROVE' && (await analyticsEnabled(tx)))
      await recordActivity(tx, {
        type: 'school_affiliated',
        userId: row.userId,
        targetType: 'SCHOOL',
        targetId: row.schoolId,
        dedupeKey: row.id + ':' + row.version,
      });
    await this.access.log(
      tx,
      p,
      actor,
      'school_affiliation.review',
      'school_affiliations',
      id,
      old,
      row,
      reason,
    );
    if (close)
      await this.ops.completeFromDomain(
        tx,
        'SCHOOL',
        'SCHOOL_AFFILIATION',
        id,
        actor,
        reason.slice(0, 200),
      );
    await schoolNotice(
      tx,
      row.userId,
      'school_affiliation_result',
      '学校归属审核已处理',
      decision === 'APPROVE' ? '你的学校归属已通过。' : '学校归属未通过，请核对信息后重新申请。',
    );
    await syncUserGroups(tx, row.userId);
    return affiliationView(row);
  }
  async reviewAffiliation(
    p: Principal,
    id: string,
    decision: 'APPROVE' | 'REJECT',
    reason: string,
    actor: AuditActor,
    version?: number,
  ) {
    return this.access.run(p, (tx) =>
      this.reviewAffiliationTx(tx, p, id, decision, reason, actor, true, version),
    );
  }
  async merge(p: Principal, input: SchoolMergeInputDto, actor: AuditActor) {
    return this.access.run(p, async (tx) => {
      if (p.typ !== 'admin' || !input.reason.trim() || input.sourceIds.includes(input.targetId))
        throw new BizException('VALIDATION_FAILED');
      const target = await this.access.school(tx, input.targetId);
      const aliases = new Set([target.name, ...(target.aliases as string[])]);
      for (const id of [...input.sourceIds].sort()) {
        const source = await this.access.school(tx, id, false);
        if (source.status === 'MERGED' || source.regionCode !== target.regionCode)
          throw new BizException('SCHOOL_MERGE_CONFLICT', 409);
        const roleCount = await tx.scopeRole.count({
            where: { scopeType: 'SCHOOL', scopeId: id, status: 'ACTIVE', userId: { not: null } },
          }),
          policyCount = await tx.policySetting.count({
            where: { scopeType: 'SCHOOL', scopeId: id },
          });
        if (roleCount || policyCount)
          throw new BizException('SCHOOL_MERGE_REVIEW_REQUIRED', 409, {
            schoolId: id,
            roleCount,
            policyCount,
          });
        aliases.add(source.name);
        for (const alias of source.aliases as string[]) aliases.add(alias);
        const affiliations = await tx.schoolAffiliation.findMany({
          where: { schoolId: id },
          orderBy: { userId: 'asc' },
        });
        for (const a of affiliations) {
          await tx.$queryRaw`SELECT id FROM users WHERE id=${a.userId} FOR UPDATE`;
          const existing = await tx.schoolAffiliation.findUnique({
            where: { userId_schoolId: { userId: a.userId, schoolId: target.id } },
          });
          if (existing) {
            const active = await tx.user.count({ where: { id: a.userId, status: 'ACTIVE' } });
            const status = active
              ? ['APPROVED', 'PENDING', 'LEFT', 'REJECTED'].find((v) =>
                  [a.status, existing.status].includes(v),
                )!
              : 'LEFT';
            await tx.schoolAffiliation.update({
              where: { id: existing.id },
              data: { status, version: { increment: 1 } },
            });
            await tx.schoolAffiliation.update({
              where: { id: a.id },
              data: { status: 'LEFT', version: { increment: 1 } },
            });
            await this.ops.completeFromDomain(
              tx,
              'SCHOOL',
              'SCHOOL_AFFILIATION',
              a.id,
              actor,
              input.reason.slice(0, 200),
            );
            if (status !== 'PENDING')
              await this.ops.completeFromDomain(
                tx,
                'SCHOOL',
                'SCHOOL_AFFILIATION',
                existing.id,
                actor,
                input.reason.slice(0, 200),
              );
          } else
            await tx.schoolAffiliation.update({
              where: { id: a.id },
              data: { schoolId: target.id, version: { increment: 1 } },
            });
        }
        await tx.team.updateMany({
          where: { schoolId: id },
          data: { schoolId: target.id, version: { increment: 1 } },
        });
        await tx.scopeRole.updateMany({
          where: { scopeType: 'SCHOOL', scopeId: id, status: 'PLACEHOLDER' },
          data: { status: 'REVOKED', version: { increment: 1 } },
        });
        await mergeMatchingParty(tx, 'SCHOOL', id, target.id);
        const row = await tx.school.update({
          where: { id },
          data: { status: 'MERGED', mergedIntoId: target.id, version: { increment: 1 } },
        });
        await this.access.log(
          tx,
          p,
          actor,
          'school.merge',
          'schools',
          id,
          source,
          { ...row, affiliationIds: affiliations.map((a) => a.id) },
          input.reason,
        );
      }
      aliases.delete(target.name);
      if (aliases.size > 200)
        throw new BizException('VALIDATION_FAILED', 400, {
          reason: 'Too many aliases; merge fewer schools at a time.',
        });
      const row = await tx.school.update({
        where: { id: target.id },
        data: { aliases: [...aliases], version: { increment: 1 } },
      });
      const owner = await this.identity.reviewOwner(target.id, tx);
      const pending = await tx.schoolAffiliation.findMany({
        where: { schoolId: target.id, status: 'PENDING' },
      });
      await tx.opsTask.updateMany({
        where: {
          source: 'SCHOOL',
          refType: 'SCHOOL_AFFILIATION',
          refId: { in: pending.map((a) => a.id) },
          status: 'OPEN',
        },
        data: {
          ownerScopeType: owner.scopeType,
          ownerScopeId: owner.scopeId,
          version: { increment: 1 },
        },
      });
      await this.access.log(
        tx,
        p,
        actor,
        'school.merge_target',
        'schools',
        target.id,
        target,
        row,
        input.reason,
      );
      return schoolView(row);
    });
  }
}
