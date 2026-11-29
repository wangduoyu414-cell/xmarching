import { Locale, resolveText } from '../../common/i18n';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Disclosure, Prisma, SeedProgramEntry } from '../../generated/prisma/client';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Principal } from '../auth/sessions';
import { GraphAccess, GraphTx, graphText } from './graph-access';
import { GraphCatalog } from './graph-catalog';
import { Gear } from './gear';
import {
  DisclosureInputDto,
  DisclosurePatchDto,
  DisclosurePublicTargetDto,
  SeedEntryInputDto,
  SeedEntryPatchDto,
} from './graph.dto';
import { PlanListQueryDto, PlanTargetDto } from './shared.dto';
import { schoolRecord } from './school-access';

const disclosureView = (r: Disclosure) => ({
  ...schoolRecord(r),
  relationType: r.relationType,
  statement: r.statement,
  targets: r.targets,
  public: r.public,
  ...(r.startsAt ? { startsAt: r.startsAt.toISOString() } : {}),
  ...(r.endsAt ? { endsAt: r.endsAt.toISOString() } : {}),
});
const seedView = (r: SeedProgramEntry) => ({
  ...schoolRecord(r),
  program: r.program,
  targetType: r.targetType,
  targetId: r.targetId,
  status: r.status,
  ...Object.fromEntries(
    ['contactNote', 'owner', 'benefits', 'obligations']
      .filter((k) => r[k as keyof SeedProgramEntry] != null)
      .map((k) => [k, r[k as keyof SeedProgramEntry]]),
  ),
  ...(r.followUpAt ? { followUpAt: r.followUpAt.toISOString() } : {}),
});
export function disclosureActive(
  row: Pick<Disclosure, 'public' | 'startsAt' | 'endsAt' | 'deletedAt'>,
  now = new Date(),
) {
  return (
    row.public &&
    !row.deletedAt &&
    (!row.startsAt || row.startsAt <= now) &&
    (!row.endsAt || row.endsAt > now)
  );
}

@Injectable()
export class Disclosures {
  constructor(
    private readonly access: GraphAccess,
    private readonly catalog: GraphCatalog,
    private readonly gear: Gear,
  ) {}
  private async target(
    tx: GraphTx,
    input: PlanTargetDto,
    publicOnly = false,
  ): Promise<PlanTargetDto> {
    let id = input.targetId;
    if (input.targetType === 'GEAR') {
      if (publicOnly) await this.access.feature(tx, 'gear');
      return { targetType: 'GEAR', targetId: (await this.gear.row(tx, id, publicOnly)).id };
    }
    if (input.targetType === 'ORG' || input.targetType === 'PERSON') {
      const kind = input.targetType === 'ORG' ? 'orgs' : 'people';
      const row = publicOnly
        ? await this.catalog.publicRow(tx, kind, id)
        : await this.catalog.row(tx, kind, id);
      id = row.id;
    } else {
      const base = { id, deletedAt: null };
      const row =
        input.targetType === 'TEAM'
          ? await tx.team.findFirst({
              where: {
                ...base,
                mergedIntoId: null,
                ...(publicOnly ? { status: 'PUBLISHED' } : {}),
              },
            })
          : input.targetType === 'EVENT'
            ? await tx.event.findFirst({
                where: {
                  ...base,
                  ...(publicOnly ? { status: { in: ['PUBLISHED', 'ARCHIVED'] } } : {}),
                },
              })
            : input.targetType === 'PRODUCT'
              ? await tx.product.findFirst({
                  where: { ...base, ...(publicOnly ? { status: 'ON_SALE' } : {}) },
                })
              : input.targetType === 'EXPERT'
                ? await tx.expert.findFirst({ where: base })
                : null;
      if (!row) throw new BizException('NOT_FOUND');
    }
    return { targetType: input.targetType, targetId: id };
  }
  private async publicTarget(
    tx: GraphTx,
    input: PlanTargetDto,
    lang: string,
    locales: Locale[],
  ): Promise<DisclosurePublicTargetDto> {
    const target = await this.target(tx, input, true);
    const where = { id: target.targetId },
      select = { slug: true, name: true } as const;
    const row =
      target.targetType === 'GEAR'
        ? await tx.gearModel.findUnique({ where, select })
        : target.targetType === 'ORG'
          ? await tx.organization.findUnique({ where, select })
          : target.targetType === 'EVENT'
            ? await tx.event.findUnique({ where, select })
            : target.targetType === 'PRODUCT'
              ? await tx.product.findUnique({ where, select })
              : null;
    if (!row) throw new BizException('NOT_FOUND');
    return { ...target, name: resolveText(row.name, lang, locales).value, slug: row.slug };
  }
  async publicList(q: PlanListQueryDto, lang = 'zh-CN') {
    return this.access.db.client.$transaction(async (tx) => {
      await this.access.feature(tx);
      if (!!q.targetType !== !!q.targetId) throw new BizException('VALIDATION_FAILED');
      const target = q.targetType
        ? await this.target(tx, { targetType: q.targetType, targetId: q.targetId! }, true)
        : null;
      const now = new Date();
      const brand =
        target?.targetType === 'GEAR'
          ? (await this.gear.row(tx, target.targetId, true)).brandOrgId
          : null;
      const rows = await tx.disclosure.findMany({
        where: {
          public: true,
          deletedAt: null,
          AND: [
            { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
            { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
          ],
          ...(target
            ? {
                OR: [
                  {
                    targets: {
                      array_contains: [
                        { targetType: target.targetType, targetId: target.targetId },
                      ],
                    },
                  },
                  ...(brand
                    ? [{ targets: { array_contains: [{ targetType: 'ORG', targetId: brand }] } }]
                    : []),
                ],
              }
            : {}),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      });
      const locales = await tx.locale.findMany();
      const result = [];
      for (const row of rows) {
        const targets: DisclosurePublicTargetDto[] = [];
        for (const item of row.targets as unknown as PlanTargetDto[]) {
          try {
            targets.push(await this.publicTarget(tx, item, lang, locales));
          } catch (error) {
            if (
              !(error instanceof BizException) ||
              !['NOT_FOUND', 'FEATURE_DISABLED', 'NOT_IMPLEMENTED'].includes(error.code)
            )
              throw error;
          }
        }
        if (disclosureActive(row) && targets.length === (row.targets as unknown[]).length)
          result.push({
            ...disclosureView(row),
            statement: resolveText(row.statement, lang, locales).value,
            targets,
          });
      }
      return result;
    });
  }
  async list(p: Principal, kind: 'disclosures' | 'seeds', q: PlanListQueryDto, id?: string) {
    return this.access.run(
      p,
      async (tx) => {
        if (kind === 'disclosures') {
          const where: Prisma.DisclosureWhereInput = {
            deletedAt: null,
            ...(id ? { id } : {}),
            ...(q.targetType && q.targetId
              ? {
                  targets: { array_contains: [{ targetType: q.targetType, targetId: q.targetId }] },
                }
              : {}),
          };
          const rows = await tx.disclosure.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            ...(!id ? { skip: (q.page - 1) * q.pageSize, take: q.pageSize } : {}),
          });
          if (id) {
            if (!rows[0]) throw new BizException('NOT_FOUND');
            return disclosureView(rows[0]);
          }
          return pageResult(rows.map(disclosureView), await tx.disclosure.count({ where }), q);
        }
        const where = {
          deletedAt: null,
          ...(id ? { id } : {}),
          status: q.status,
          program: q.category,
          targetType: q.targetType,
          targetId: q.targetId,
          owner: q.scopeId,
        };
        const rows = await tx.seedProgramEntry.findMany({
          where,
          orderBy: [{ followUpAt: 'asc' }, { id: 'asc' }],
          ...(!id ? { skip: (q.page - 1) * q.pageSize, take: q.pageSize } : {}),
        });
        if (id) {
          if (!rows[0]) throw new BizException('NOT_FOUND');
          return seedView(rows[0]);
        }
        return pageResult(rows.map(seedView), await tx.seedProgramEntry.count({ where }), q);
      },
      'ecosystem_graph',
      false,
    );
  }
  async saveDisclosure(
    p: Principal,
    input: DisclosureInputDto | DisclosurePatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.access.run(p, async (tx) => {
      const old = id ? await tx.disclosure.findFirst({ where: { id, deletedAt: null } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && (!('version' in input) || input.version !== old.version))
        throw new BizException('VERSION_CONFLICT');
      const targets: PlanTargetDto[] = [];
      for (const target of input.targets ?? (old?.targets as unknown as PlanTargetDto[]) ?? []) {
        if (!['ORG', 'EVENT', 'PRODUCT', 'GEAR'].includes(target.targetType))
          throw new BizException('VALIDATION_FAILED');
        const resolved = await this.target(tx, target);
        if (
          !targets.some(
            (t) => t.targetType === resolved.targetType && t.targetId === resolved.targetId,
          )
        )
          targets.push(resolved);
      }
      const startsAt =
        input.startsAt !== undefined
          ? input.startsAt
            ? new Date(input.startsAt)
            : null
          : (old?.startsAt ?? null);
      const endsAt =
        input.endsAt !== undefined
          ? input.endsAt
            ? new Date(input.endsAt)
            : null
          : (old?.endsAt ?? null);
      if (startsAt && endsAt && endsAt <= startsAt) throw new BizException('VALIDATION_FAILED');
      const data = {
        relationType: input.relationType ?? old!.relationType,
        statement: graphText(input.statement ?? old?.statement),
        targets: targets as unknown as Prisma.InputJsonValue,
        startsAt,
        endsAt,
        public: input.public ?? old?.public ?? false,
      };
      const row = old
        ? await tx.disclosure.update({
            where: { id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.disclosure.create({ data: { id: ulid(), ...data } });
      await this.access.log(
        tx,
        p,
        actor,
        old ? 'disclosure.update' : 'disclosure.create',
        'disclosures',
        row.id,
        old,
        row,
      );
      return disclosureView(row);
    });
  }
  async saveSeed(
    p: Principal,
    input: SeedEntryInputDto | SeedEntryPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    try {
      return await this.access.run(p, async (tx) => {
        const old = id
          ? await tx.seedProgramEntry.findFirst({ where: { id, deletedAt: null } })
          : null;
        if (id && !old) throw new BizException('NOT_FOUND');
        if (old && (!('version' in input) || old.version !== input.version))
          throw new BizException('VERSION_CONFLICT');
        const program = input.program ?? old!.program,
          targetType = input.targetType ?? old!.targetType;
        const allowed: Record<string, string[]> = {
          EXPERT: ['EXPERT', 'PERSON'],
          TEACHER: ['EXPERT', 'PERSON'],
          ORG: ['ORG'],
          TEAM: ['TEAM'],
        };
        if (!allowed[program]?.includes(targetType)) throw new BizException('VALIDATION_FAILED');
        const target = await this.target(tx, {
          targetType,
          targetId: input.targetId ?? old!.targetId,
        });
        const owner = input.owner !== undefined ? input.owner || null : (old?.owner ?? null);
        if (
          owner &&
          !(await tx.admin.findFirst({ where: { id: owner, status: 'ACTIVE', deletedAt: null } }))
        )
          throw new BizException('NOT_FOUND');
        const data = {
          program,
          ...target,
          owner,
          status: input.status ?? old?.status ?? 'CANDIDATE',
          contactNote: input.contactNote ?? old?.contactNote,
          benefits: input.benefits ?? old?.benefits,
          obligations: input.obligations ?? old?.obligations,
          followUpAt:
            input.followUpAt !== undefined
              ? input.followUpAt
                ? new Date(input.followUpAt)
                : null
              : old?.followUpAt,
        };
        const row = old
          ? await tx.seedProgramEntry.update({
              where: { id },
              data: { ...data, version: { increment: 1 } },
            })
          : await tx.seedProgramEntry.create({ data: { id: ulid(), ...data } });
        await this.access.log(
          tx,
          p,
          actor,
          old ? 'seed.update' : 'seed.create',
          'seed_entries',
          row.id,
          old,
          row,
        );
        return seedView(row);
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002')
        throw new BizException('INVALID_STATE_TRANSITION', 422, {
          message: '该计划已有此档案；已移除记录仍保留历史，请更新原记录或联系管理员核对',
        });
      throw error;
    }
  }
  async remove(p: Principal, kind: 'disclosures' | 'seeds', id: string, actor: AuditActor) {
    return this.access.run(p, async (tx) => {
      const old =
        kind === 'disclosures'
          ? await tx.disclosure.findFirst({ where: { id, deletedAt: null } })
          : await tx.seedProgramEntry.findFirst({ where: { id, deletedAt: null } });
      if (!old) throw new BizException('NOT_FOUND');
      const data = { deletedAt: new Date(), version: { increment: 1 } };
      if (kind === 'disclosures') await tx.disclosure.update({ where: { id }, data });
      else await tx.seedProgramEntry.update({ where: { id }, data });
      await this.access.log(tx, p, actor, kind + '.remove', kind, id, old, { deleted: true });
      return { ok: true };
    });
  }
}
