import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { requestLocale, resolveText, validateLText } from '../../common/i18n';
import { pageResult } from '../../common/pagination';
import { GearModel, Prisma, TeamGear } from '../../generated/prisma/client';
import { Providers } from '../../infra/providers';
import { Jobs } from '../../jobs/jobs';
import { Principal } from '../auth/sessions';
import { ContentPresentation } from '../content/presentation';
import { Files } from '../files/files';
import { recordActivity } from './activity-facts';
import { GraphAccess, GraphTx, graphText, graphYear } from './graph-access';
import { EntityMergeInputDto } from './graph.dto';
import {
  GearCategoryInputDto,
  GearCategoryPatchDto,
  GearModelInputDto,
  GearModelPatchDto,
  GearOrganizationInputDto,
  GearQueryDto,
  GearSpecDto,
  gearText,
  TeamGearInputDto,
  TeamGearPatchDto,
} from './gear.dto';
import { schoolRecord } from './school-access';
import { PlanListQueryDto, PlanTargetDto, PlanVersionDto } from './shared.dto';

export const publicGearWhere = (): Prisma.GearModelWhereInput => ({
  status: 'PUBLISHED',
  deletedAt: null,
  mergedIntoId: null,
  category: { enabled: true },
});
export function gearMatches(row: { slug: string; name: unknown }, q = '') {
  const term = q.trim().toLocaleLowerCase();
  return (
    !term ||
    [row.slug, ...Object.values(row.name as Record<string, string>)].some((v) =>
      v.toLocaleLowerCase().includes(term),
    )
  );
}
const categoryView = (r: Prisma.GearCategoryGetPayload<object>) => ({
  ...schoolRecord(r),
  code: r.code,
  name: r.name,
  enabled: r.enabled,
  ...(r.parentCode ? { parentCode: r.parentCode } : {}),
  ...(r.sectionCode ? { sectionCode: r.sectionCode } : {}),
});
const orgView = (r: Prisma.GearOrganizationGetPayload<object>) => ({
  ...schoolRecord(r),
  gearModelId: r.gearModelId,
  orgId: r.orgId,
  role: r.role,
});

@Injectable()
export class Gear {
  constructor(
    readonly access: GraphAccess,
    private readonly files: Files,
    private readonly presentation: ContentPresentation,
    private readonly providers: Providers,
    private readonly jobs: Jobs,
  ) {}
  private run<T>(p: Principal | undefined, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return p
      ? this.access.run(p, fn, 'ecosystem_gear', write, 'gear')
      : this.access.db.publicRead(async (tx) => {
          await this.access.feature(tx, 'gear');
          return fn(tx);
        });
  }
  private changed(ids: string[] = []) {
    return this.jobs.revalidate(['gear', 'teams', 'orgs', ...ids.map((id) => 'gear:' + id)]);
  }
  async row(tx: GraphTx, id: string, publicOnly = false, follow = true): Promise<GearModel> {
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      if (seen.has(id)) throw new BizException('INVALID_STATE_TRANSITION');
      seen.add(id);
      const row = await tx.gearModel.findFirst({
        where: { deletedAt: null, OR: [{ id }, { slug: id }] },
      });
      if (!row) throw new BizException('NOT_FOUND');
      if (follow && row.mergedIntoId) {
        id = row.mergedIntoId;
        continue;
      }
      if (
        publicOnly &&
        !(await tx.gearModel.count({ where: { id: row.id, ...publicGearWhere() } }))
      )
        throw new BizException('NOT_FOUND');
      return row;
    }
    throw new BizException('INVALID_STATE_TRANSITION');
  }
  private async section(tx: GraphTx, code?: string | null) {
    if (code && !(await tx.expertSpecialty.count({ where: { code, enabled: true } })))
      throw new BizException('NOT_FOUND');
  }
  categories(p: Principal | undefined, q: PlanListQueryDto, id?: string) {
    return this.run(p, false, async (tx) => {
      const where = {
        ...(p?.typ === 'admin' ? {} : { enabled: true }),
        ...(id ? { id } : {}),
      };
      const rows = (
        await tx.gearCategory.findMany({
          where,
          orderBy: { code: 'asc' },
        })
      ).filter((r) => gearMatches({ slug: r.code, name: r.name }, q.q));
      const locales = await tx.locale.findMany();
      const lang = requestLocale(locales, q.lang);
      const view = (r: (typeof rows)[number]) => {
        const text = resolveText(r.name, lang, locales);
        return {
          ...categoryView(r),
          ...(p?.typ === 'admin'
            ? {}
            : {
                name: text.value,
                locale: text.locale ?? lang,
                isFallback: text.locale !== lang,
              }),
        };
      };
      if (id) {
        if (!rows[0]) throw new BizException('NOT_FOUND');
        return view(rows[0]);
      }
      return pageResult(
        rows.slice((q.page - 1) * q.pageSize, q.page * q.pageSize).map(view),
        rows.length,
        q,
      );
    });
  }
  async saveCategory(
    p: Principal,
    input: GearCategoryInputDto | GearCategoryPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    const result = await this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = id ? await tx.gearCategory.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && old.version !== (input as GearCategoryPatchDto).version)
        throw new BizException('VERSION_CONFLICT');
      const v = { ...old, ...input } as GearCategoryInputDto;
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(v.code) || (old && old.code !== v.code))
        throw new BizException('VALIDATION_FAILED');
      let parentCode = v.parentCode;
      const seen = new Set([v.code]);
      while (parentCode) {
        if (seen.has(parentCode)) throw new BizException('VALIDATION_FAILED');
        seen.add(parentCode);
        const parent = await tx.gearCategory.findUnique({ where: { code: parentCode } });
        if (!parent) throw new BizException('NOT_FOUND');
        parentCode = parent.parentCode;
      }
      await this.section(tx, v.sectionCode);
      const name = graphText(v.name);
      validateLText(name, await tx.locale.findMany(), true, 'name');
      if (Object.values(name).some((s) => s.length > 200))
        throw new BizException('VALIDATION_FAILED');
      const data = {
        code: v.code,
        name,
        parentCode: v.parentCode,
        sectionCode: v.sectionCode,
        enabled: v.enabled ?? true,
      };
      const row = old
        ? await tx.gearCategory.update({
            where: { id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.gearCategory.create({ data: { ...data, id: ulid() } });
      await this.access.log(
        tx,
        p,
        actor,
        'gear.category_save',
        'gear_categories',
        row.id,
        old,
        row,
      );
      return categoryView(row);
    });
    await this.changed();
    return result;
  }
  private async counts(tx: GraphTx, ids: string[]) {
    if (!(await tx.featureFlag.findUnique({ where: { key: 'graph' } }))?.enabled)
      return new Map<string, number>();
    const rows = await tx.teamGear.groupBy({
      by: ['gearModelId', 'teamId'],
      where: {
        gearModelId: { in: ids },
        status: 'IN_USE',
        team: { status: 'PUBLISHED', deletedAt: null, mergedIntoId: null },
      },
    });
    const result = new Map<string, number>();
    for (const r of rows) {
      const id = r.gearModelId.toUpperCase();
      result.set(id, (result.get(id) ?? 0) + 1);
    }
    return result;
  }
  private async view(tx: GraphTx, row: GearModel, p?: Principal, lang?: string) {
    const counts = await this.counts(tx, [row.id]);
    const [item] = await this.views(tx, [row], counts, p, lang);
    return item;
  }
  private async views(
    tx: GraphTx,
    rows: GearModel[],
    counts: Map<string, number>,
    p?: Principal,
    lang = 'zh-CN',
  ) {
    if (!rows.length) return [];
    const admin = p?.typ === 'admin',
      locales = await tx.locale.findMany();
    lang = requestLocale(locales, lang);
    const orgEnabled =
      admin || (await tx.featureFlag.findUnique({ where: { key: 'organizations' } }))?.enabled;
    const relations = orgEnabled
      ? await tx.gearOrganization.findMany({
          where: { gearModelId: { in: rows.map((r) => r.id) } },
          select: { gearModelId: true, orgId: true, role: true },
        })
      : [];
    const orgIds = new Set(relations.map((r) => r.orgId));
    if (orgEnabled) for (const r of rows) if (r.brandOrgId) orgIds.add(r.brandOrgId);
    const partners = orgIds.size
      ? await tx.organization.findMany({
          where: {
            id: { in: [...orgIds] },
            deletedAt: null,
            mergedIntoId: null,
            ...(admin ? {} : { status: 'PUBLISHED' }),
          },
          select: { id: true, slug: true, name: true },
        })
      : [];
    const orgs = new Map(partners.map((o) => [o.id.toUpperCase(), o]));
    const byGear = new Map<string, typeof relations>();
    for (const relation of relations) {
      const group = byGear.get(relation.gearModelId.toUpperCase()) ?? [];
      group.push(relation);
      byGear.set(relation.gearModelId.toUpperCase(), group);
    }
    const pictures = await this.presentation.images(
      rows.flatMap((r) => r.imageFileIds as string[]),
      lang,
      locales,
      tx,
    );
    const modelIds = rows.flatMap((r) => (r.model3dFileId ? [r.model3dFileId] : []));
    const files = modelIds.length
      ? await tx.file.findMany({
          where: {
            id: { in: modelIds },
            status: 'READY',
            bucket: 'PUBLIC',
            purpose: 'GEAR_MODEL_3D',
            ownerType: 'ADMIN',
          },
          select: { id: true, objectKey: true },
        })
      : [];
    const models = new Map(files.map((f) => [f.id.toUpperCase(), f]));
    return rows.map((row) => {
      const name = resolveText(row.name, lang, locales);
      const refs = byGear.get(row.id.toUpperCase()) ?? [];
      const organizations = [
        ...(row.brandOrgId ? [{ orgId: row.brandOrgId, role: 'MAKER' }] : []),
        ...refs,
      ].flatMap((r) => {
        const o = orgs.get(r.orgId.toUpperCase());
        return o
          ? [
              {
                ...(admin ? { orgId: o.id } : {}),
                slug: o.slug,
                name: resolveText(o.name, lang, locales).value,
                role: r.role,
              },
            ]
          : [];
      });
      const images = (row.imageFileIds as string[]).flatMap((id) => pictures.get(id) ?? []);
      const brand = organizations.find((o) => o.role === 'MAKER');
      const model = row.model3dFileId ? models.get(row.model3dFileId.toUpperCase()) : null;
      return {
        ...schoolRecord(row),
        slug: row.slug,
        ...(admin
          ? { name: row.name }
          : {
              name: name.value,
              locale: name.locale ?? lang,
              isFallback: name.locale !== lang,
              brand: brand ? { slug: brand.slug, name: brand.name } : null,
            }),
        ...(row.brandOrgId && admin ? { brandOrgId: row.brandOrgId } : {}),
        categoryCode: row.categoryCode,
        ...(row.sectionCode ? { sectionCode: row.sectionCode } : {}),
        specs: (row.specs as unknown as GearSpecDto[]).map((s) => ({
          key: admin ? gearText(s.key) : resolveText(gearText(s.key), lang, locales).value,
          value: admin ? gearText(s.value) : resolveText(gearText(s.value), lang, locales).value,
        })),
        ...(admin ? { imageFileIds: row.imageFileIds } : {}),
        images,
        ...(model
          ? {
              ...(admin ? { model3dFileId: model.id } : {}),
              model3d: {
                ...(admin ? { id: model.id } : {}),
                url: this.providers.storage.publicUrl(model.objectKey),
              },
            }
          : admin
            ? {}
            : { model3d: null }),
        ...(row.mergedIntoId ? { mergedIntoId: row.mergedIntoId } : {}),
        status: row.status,
        organizations,
        teamCount: counts.get(row.id.toUpperCase()) ?? 0,
      };
    });
  }
  list(p: Principal | undefined, q: GearQueryDto, rankings = false) {
    return this.run(p, false, async (tx) => {
      if (q.orgId) {
        if (p?.typ !== 'admin') await this.access.feature(tx, 'organizations');
        if (
          !(await tx.organization.count({
            where: {
              id: q.orgId,
              deletedAt: null,
              mergedIntoId: null,
              ...(p?.typ === 'admin' ? {} : { status: 'PUBLISHED' }),
            },
          }))
        )
          throw new BizException('NOT_FOUND');
      }
      const where: Prisma.GearModelWhereInput = {
        ...(p?.typ === 'admin'
          ? { deletedAt: null, ...(q.status ? { status: q.status } : {}) }
          : publicGearWhere()),
        ...(q.category ? { categoryCode: q.category } : {}),
        ...(q.sectionCode ? { sectionCode: q.sectionCode } : {}),
        ...(q.orgId
          ? { OR: [{ brandOrgId: q.orgId }, { organizations: { some: { orgId: q.orgId } } }] }
          : {}),
      };
      const start = (q.page - 1) * q.pageSize;
      if (!rankings && !q.q?.trim()) {
        const total = await tx.gearModel.count({ where });
        const page =
          start < total
            ? await tx.gearModel.findMany({
                where,
                orderBy: { slug: 'asc' },
                skip: start,
                take: q.pageSize,
              })
            : [];
        const counts = page.length
          ? await this.counts(
              tx,
              page.map((r) => r.id),
            )
          : new Map<string, number>();
        return pageResult(await this.views(tx, page, counts, p, q.lang), total, q);
      }
      const candidates = (
        await tx.gearModel.findMany({
          where,
          orderBy: { slug: 'asc' },
          select: { id: true, slug: true, name: !!q.q?.trim() },
        })
      ).filter((r) => gearMatches(r, q.q));
      const pageIds = () => candidates.slice(start, start + q.pageSize).map((r) => r.id);
      const ids = rankings ? candidates.map((r) => r.id) : pageIds();
      const counts = ids.length ? await this.counts(tx, ids) : new Map<string, number>();
      if (rankings)
        candidates.sort(
          (a, b) =>
            (counts.get(b.id.toUpperCase()) ?? 0) - (counts.get(a.id.toUpperCase()) ?? 0) ||
            a.slug.localeCompare(b.slug),
        );
      const selected = pageIds();
      const records = selected.length
        ? await tx.gearModel.findMany({ where: { AND: [where, { id: { in: selected } }] } })
        : [];
      const found = new Map(records.map((r) => [r.id, r]));
      const views = await this.views(
        tx,
        selected.flatMap((id) => found.get(id) ?? []),
        counts,
        p,
        q.lang,
      );
      return pageResult(
        views.map((view, i) =>
          rankings ? { gear: view, teamCount: view.teamCount, rank: start + i + 1 } : view,
        ),
        candidates.length,
        q,
      );
    });
  }
  detail(p: Principal | undefined, id: string, lang?: string) {
    return this.run(p, false, async (tx) =>
      this.view(tx, await this.row(tx, id, p?.typ !== 'admin', p?.typ !== 'admin'), p, lang),
    );
  }
  completeness(p: Principal, q: PlanListQueryDto) {
    return this.run(p, false, async (tx) => {
      const where = { deletedAt: null, mergedIntoId: null };
      const rows = await tx.gearModel.findMany({
        where,
        orderBy: { id: 'asc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      });
      return pageResult(
        rows.map((r) => {
          const missingFields = [
            !r.brandOrgId && 'brandOrgId',
            !(r.imageFileIds as string[]).length && 'imageFileIds',
            !(r.specs as unknown[]).length && 'specs',
          ].filter((v): v is string => !!v);
          return {
            entityType: 'GEAR',
            entityId: r.id,
            score: Math.round(100 * (1 - missingFields.length / 3)),
            missingFields,
          };
        }),
        await tx.gearModel.count({ where }),
        q,
      );
    });
  }
  async save(
    p: Principal,
    input: GearModelInputDto | GearModelPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    const result = await this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = id ? await this.row(tx, id, false, false) : null;
      if (old?.mergedIntoId) throw new BizException('INVALID_STATE_TRANSITION');
      if (old && old.version !== (input as GearModelPatchDto).version)
        throw new BizException('VERSION_CONFLICT');
      const v = { ...old, ...input } as GearModelInputDto;
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v.slug)) throw new BizException('VALIDATION_FAILED');
      if (!(await tx.gearCategory.count({ where: { code: v.categoryCode, enabled: true } })))
        throw new BizException('NOT_FOUND');
      await this.section(tx, v.sectionCode);
      if (
        v.brandOrgId &&
        !(await tx.organization.count({
          where: { id: v.brandOrgId, deletedAt: null, mergedIntoId: null },
        }))
      )
        throw new BizException('NOT_FOUND');
      const ids = [...new Set(v.imageFileIds ?? [])];
      for (const fileId of ids) {
        const f = await this.files.reference(tx, p, fileId, ['CONTENT_IMAGE']);
        if (f.bucket !== 'PUBLIC' || !f.mime.startsWith('image/'))
          throw new BizException('FILE_NOT_READY');
      }
      if (v.model3dFileId) {
        const f = await this.files.reference(tx, p, v.model3dFileId, ['GEAR_MODEL_3D']);
        if (f.bucket !== 'PUBLIC' || f.mime !== 'model/gltf-binary')
          throw new BizException('FILE_NOT_READY');
      }
      const locales = await tx.locale.findMany();
      const specs = (v.specs ?? []).map((s) => ({
        key: gearText(s.key),
        value: gearText(s.value),
      }));
      for (const spec of specs)
        for (const field of ['key', 'value'] as const) {
          validateLText(spec[field], locales, true, 'specs.' + field);
          if (Object.values(spec[field]).some((v) => v.length > 200))
            throw new BizException('VALIDATION_FAILED');
        }
      if (new Set(specs.map((s) => s.key['zh-CN'])).size !== specs.length)
        throw new BizException('VALIDATION_FAILED');
      const data = {
        slug: v.slug,
        name: graphText(v.name),
        brandOrgId: v.brandOrgId,
        categoryCode: v.categoryCode,
        sectionCode: v.sectionCode,
        specs: specs as unknown as Prisma.InputJsonArray,
        imageFileIds: ids,
        model3dFileId: v.model3dFileId,
      };
      const row = old
        ? await tx.gearModel.update({
            where: { id: old.id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.gearModel.create({ data: { ...data, id: ulid() } });
      await this.access.log(tx, p, actor, 'gear.save', 'gear_models', row.id, old, row);
      return this.view(tx, row, p);
    });
    await this.changed([result.id, result.slug]);
    return result;
  }
  async status(
    p: Principal,
    id: string,
    status: 'PUBLISHED' | 'HIDDEN' | 'DELETED',
    input: PlanVersionDto | undefined,
    actor: AuditActor,
  ) {
    const result = await this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = await this.row(tx, id, false, false);
      if (old.mergedIntoId) throw new BizException('INVALID_STATE_TRANSITION');
      if (input && old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (
        status === 'PUBLISHED' &&
        !(await tx.gearCategory.count({ where: { code: old.categoryCode, enabled: true } }))
      )
        throw new BizException('INVALID_STATE_TRANSITION');
      const row = await tx.gearModel.update({
        where: { id },
        data: {
          status: status === 'DELETED' ? 'HIDDEN' : status,
          ...(status === 'DELETED' ? { deletedAt: new Date() } : {}),
          version: { increment: 1 },
        },
      });
      await this.access.log(
        tx,
        p,
        actor,
        'gear.' + status.toLowerCase(),
        'gear_models',
        id,
        { status: old.status },
        { status },
      );
      return this.view(tx, row, p);
    });
    await this.changed([id, result.slug]);
    return result;
  }
  private async wallView(tx: GraphTx, r: TeamGear, lang = 'zh-CN', manager = false) {
    const [gear, team, locales] = await Promise.all([
      tx.gearModel.findUniqueOrThrow({ where: { id: r.gearModelId } }),
      tx.team.findUniqueOrThrow({ where: { id: r.teamId } }),
      tx.locale.findMany(),
    ]);
    return {
      ...schoolRecord(r),
      gearModelId: r.gearModelId,
      teamId: r.teamId,
      gearName: resolveText(gear.name, lang, locales).value,
      gearSlug: gear.slug,
      teamName: resolveText(team.name, lang, locales).value,
      teamSlug: team.slug,
      ...(r.sectionCode ? { sectionCode: r.sectionCode } : {}),
      ...(r.sinceYear ? { sinceYear: r.sinceYear } : {}),
      status: r.status,
      source: r.source,
      verified: r.verified,
      ...(manager && r.dealId ? { dealId: r.dealId } : {}),
    };
  }
  wall(p: Principal | undefined, q: GearQueryDto) {
    return this.run(p, false, async (tx) => {
      const manager =
        p?.typ === 'admin' || !!(p && q.teamId && (await this.access.teamAllowed(tx, p, q.teamId)));
      if (!manager) await this.access.feature(tx, 'graph');
      const where: Prisma.TeamGearWhereInput = {
        ...(q.teamId ? { teamId: q.teamId } : {}),
        ...(q.gearModelId ? { gearModelId: q.gearModelId } : {}),
        ...(q.sectionCode ? { sectionCode: q.sectionCode } : {}),
        ...(q.status ? { status: q.status } : {}),
        ...(manager
          ? {}
          : {
              gear: publicGearWhere(),
              team: { status: 'PUBLISHED', deletedAt: null, mergedIntoId: null },
              status: 'IN_USE',
            }),
      };
      return pageResult(
        await Promise.all(
          (
            await tx.teamGear.findMany({
              where,
              orderBy: { id: 'asc' },
              skip: (q.page - 1) * q.pageSize,
              take: q.pageSize,
            })
          ).map((r) => this.wallView(tx, r, q.lang, manager)),
        ),
        await tx.teamGear.count({ where }),
        q,
      );
    });
  }
  async saveWall(
    p: Principal,
    teamId: string | undefined,
    input: TeamGearInputDto | TeamGearPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    const result = await this.run(p, true, async (tx) => {
      const old = id ? await tx.teamGear.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      const team = await this.access.manageTeam(tx, p, old?.teamId ?? teamId!);
      if (team.mergedIntoId) throw new BizException('NOT_FOUND');
      if (old && old.version !== (input as TeamGearPatchDto).version)
        throw new BizException('VERSION_CONFLICT');
      if (old && input.gearModelId && input.gearModelId !== old.gearModelId)
        throw new BizException('VALIDATION_FAILED');
      const v = { ...old, ...input } as TeamGearInputDto & { status?: string };
      const gear = await this.row(tx, v.gearModelId, p.typ !== 'admin');
      await this.section(tx, v.sectionCode);
      graphYear(v.sinceYear);
      if (v.sinceYear && v.sinceYear > new Date().getFullYear())
        throw new BizException('VALIDATION_FAILED');
      const sectionCode = v.sectionCode ?? '';
      const existing = await tx.teamGear.findUnique({
        where: {
          teamId_gearModelId_sectionCode: { teamId: team.id, gearModelId: gear.id, sectionCode },
        },
      });
      if (existing && existing.id !== old?.id) {
        if (old || existing.status !== 'IN_USE') throw new BizException('INVALID_STATE_TRANSITION');
        return this.wallView(tx, existing, undefined, true);
      }
      const data = {
        gearModelId: gear.id,
        sectionCode,
        sinceYear: v.sinceYear,
        status: v.status ?? 'IN_USE',
      };
      const row = old
        ? await tx.teamGear.update({
            where: { id },
            data: { ...data, verified: p.typ === 'admin', version: { increment: 1 } },
          })
        : await tx.teamGear.create({
            data: {
              ...data,
              id: ulid(),
              teamId: team.id,
              source: p.typ === 'admin' ? 'ADMIN' : 'TEAM',
              verified: p.typ === 'admin',
            },
          });
      if (row.status === 'IN_USE' && (!old || old.status !== 'IN_USE'))
        await recordActivity(tx, {
          type: 'gear_added',
          ...(p.typ === 'user' ? { userId: p.id } : {}),
          targetType: 'GEAR',
          targetId: gear.id,
          teamId: team.id,
          dedupeKey: row.id + ':' + row.version,
        });
      await this.access.log(tx, p, actor, 'gear.wall_save', 'team_gear', row.id, old, row);
      return this.wallView(tx, row, undefined, true);
    });
    await this.changed([result.gearModelId]);
    return result;
  }
  async removeWall(p: Principal, id: string, actor: AuditActor) {
    const gearId = await this.run(p, true, async (tx) => {
      const row = await tx.teamGear.findUnique({ where: { id } });
      if (!row) throw new BizException('NOT_FOUND');
      await this.access.manageTeam(tx, p, row.teamId);
      await tx.teamGear.delete({ where: { id } });
      await this.access.log(tx, p, actor, 'gear.wall_remove', 'team_gear', id, row, null);
      return row.gearModelId;
    });
    await this.changed([gearId]);
    return { ok: true };
  }
  relations(p: Principal, id: string, q: PlanListQueryDto) {
    return this.run(p, false, async (tx) => {
      const where = { gearModelId: (await this.row(tx, id, false, false)).id };
      return pageResult(
        (
          await tx.gearOrganization.findMany({
            where,
            orderBy: { id: 'asc' },
            skip: (q.page - 1) * q.pageSize,
            take: q.pageSize,
          })
        ).map(orgView),
        await tx.gearOrganization.count({ where }),
        q,
      );
    });
  }
  async linkOrg(
    p: Principal,
    gearModelId: string,
    input: GearOrganizationInputDto,
    actor: AuditActor,
  ) {
    const result = await this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') {
        await this.access.feature(tx, 'organizations');
        if (!(await this.access.orgAllowed(tx, p, input.orgId)))
          throw new BizException('FORBIDDEN');
      }
      if (
        !(await tx.organization.count({
          where: { id: input.orgId, deletedAt: null, mergedIntoId: null },
        }))
      )
        throw new BizException('NOT_FOUND');
      const gear = await this.row(tx, gearModelId, p.typ !== 'admin');
      const key = { gearModelId: gear.id, orgId: input.orgId, role: input.role };
      const row = await tx.gearOrganization.upsert({
        where: { gearModelId_orgId_role: key },
        update: {},
        create: { id: ulid(), ...key },
      });
      await this.access.log(tx, p, actor, 'gear.org_link', 'gear_organizations', row.id, null, row);
      return orgView(row);
    });
    await this.changed([result.gearModelId]);
    return result;
  }
  async unlinkOrg(p: Principal, id: string, actor: AuditActor) {
    const gearId = await this.run(p, true, async (tx) => {
      const row = await tx.gearOrganization.findUnique({ where: { id } });
      if (!row) throw new BizException('NOT_FOUND');
      if (p.typ !== 'admin') {
        await this.access.feature(tx, 'organizations');
        if (!(await this.access.orgAllowed(tx, p, row.orgId))) throw new BizException('FORBIDDEN');
      }
      await tx.gearOrganization.delete({ where: { id } });
      await this.access.log(tx, p, actor, 'gear.org_unlink', 'gear_organizations', id, row, null);
      return row.gearModelId;
    });
    await this.changed([gearId]);
    return { ok: true };
  }
  async merge(p: Principal, input: EntityMergeInputDto, actor: AuditActor) {
    await this.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      if (
        !input.sourceIds.length ||
        input.sourceIds.includes(input.targetId) ||
        new Set(input.sourceIds).size !== input.sourceIds.length ||
        !input.reason.trim()
      )
        throw new BizException('VALIDATION_FAILED');
      const target = await this.row(tx, input.targetId, false, false);
      if (target.id !== input.targetId) throw new BizException('VALIDATION_FAILED');
      if (target.mergedIntoId) throw new BizException('INVALID_STATE_TRANSITION');
      for (const sourceId of input.sourceIds) {
        const source = await this.row(tx, sourceId, false, false);
        if (source.id !== sourceId || source.id === target.id)
          throw new BizException('VALIDATION_FAILED');
        if (
          source.mergedIntoId ||
          source.categoryCode !== target.categoryCode ||
          (source.brandOrgId && target.brandOrgId && source.brandOrgId !== target.brandOrgId)
        )
          throw new BizException('INVALID_STATE_TRANSITION');
        if (!target.brandOrgId && source.brandOrgId) target.brandOrgId = source.brandOrgId;
        await tx.orgProduct.updateMany({
          where: { gearModelId: source.id },
          data: { gearModelId: target.id, version: { increment: 1 } },
        });
        for (const row of await tx.teamGear.findMany({ where: { gearModelId: source.id } })) {
          const old = await tx.teamGear.findUnique({
            where: {
              teamId_gearModelId_sectionCode: {
                teamId: row.teamId,
                gearModelId: target.id,
                sectionCode: row.sectionCode,
              },
            },
          });
          if (old) {
            if (old.dealId && row.dealId && old.dealId !== row.dealId)
              throw new BizException('INVALID_STATE_TRANSITION');
            await tx.teamGear.update({
              where: { id: old.id },
              data: {
                status: [old.status, row.status].includes('IN_USE') ? 'IN_USE' : 'RETIRED',
                verified: old.verified || row.verified,
                sinceYear:
                  old.sinceYear && row.sinceYear
                    ? Math.min(old.sinceYear, row.sinceYear)
                    : (old.sinceYear ?? row.sinceYear),
                dealId: old.dealId ?? row.dealId,
                version: { increment: 1 },
              },
            });
            await tx.teamGear.delete({ where: { id: row.id } });
          } else
            await tx.teamGear.update({
              where: { id: row.id },
              data: { gearModelId: target.id, version: { increment: 1 } },
            });
        }
        for (const row of await tx.gearOrganization.findMany({
          where: { gearModelId: source.id },
        })) {
          const key = { gearModelId: target.id, orgId: row.orgId, role: row.role };
          if (await tx.gearOrganization.count({ where: key }))
            await tx.gearOrganization.delete({ where: { id: row.id } });
          else
            await tx.gearOrganization.update({
              where: { id: row.id },
              data: { gearModelId: target.id, version: { increment: 1 } },
            });
        }
        for (const row of await tx.follow.findMany({
          where: { targetType: 'GEAR', targetId: source.id },
        })) {
          if (
            await tx.follow.count({
              where: { userId: row.userId, targetType: 'GEAR', targetId: target.id },
            })
          )
            await tx.follow.delete({ where: { id: row.id } });
          else
            await tx.follow.update({
              where: { id: row.id },
              data: { targetId: target.id, version: { increment: 1 } },
            });
        }
        await tx.verifyCode.updateMany({
          where: { targetType: 'GEAR', targetId: source.id },
          data: { targetId: target.id, version: { increment: 1 } },
        });
        await tx.shareCard.updateMany({
          where: { targetType: 'GEAR', targetId: source.id },
          data: { targetId: target.id, version: { increment: 1 } },
        });
        for (const row of await tx.disclosure.findMany({
          where: { targets: { array_contains: [{ targetType: 'GEAR', targetId: source.id }] } },
        })) {
          const refs = (row.targets as unknown as PlanTargetDto[]).map((v) =>
            v.targetType === 'GEAR' && v.targetId === source.id ? { ...v, targetId: target.id } : v,
          );
          await tx.disclosure.update({
            where: { id: row.id },
            data: {
              targets: refs.filter(
                (v, i) =>
                  refs.findIndex(
                    (x) => x.targetType === v.targetType && x.targetId === v.targetId,
                  ) === i,
              ) as unknown as Prisma.InputJsonArray,
              version: { increment: 1 },
            },
          });
        }
        await tx.gearModel.update({
          where: { id: source.id },
          data: { status: 'MERGED', mergedIntoId: target.id, version: { increment: 1 } },
        });
        await this.access.log(
          tx,
          p,
          actor,
          'gear.merge',
          'gear_models',
          source.id,
          { version: source.version },
          { targetId: target.id },
          input.reason,
        );
      }
      await tx.gearModel.update({
        where: { id: target.id },
        data: { brandOrgId: target.brandOrgId, version: { increment: 1 } },
      });
    });
    await this.changed([...input.sourceIds, input.targetId]);
    return { ok: true };
  }
}
