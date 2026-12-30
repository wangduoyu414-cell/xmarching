import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { OrgProduct, Prisma } from '../../generated/prisma/client';
import { Jobs } from '../../jobs/jobs';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import { ContentPresentation, localizedInfo } from '../content/presentation';
import { resolveText } from '../../common/i18n';
import { checkedAmount } from '../registrations/quotes';
import { businessDate } from '../site/settings';
import { GraphTx, graphText } from './graph-access';
import { GraphCatalog } from './graph-catalog';
import { Gear, publicGearWhere, gearMatches } from './gear';
import {
  OrgBilling,
  effectiveOrgSubscription,
  orgMembershipStatus,
  recordOrgView,
  subscriptionView,
} from './org-billing';
import { activeRoles } from './identity';
import { OrgProductInputDto, OrgProductPatchDto, OrgQueryDto } from './organizations.dto';
import { schoolRecord } from './school-access';

@Injectable()
export class OrgCenter {
  constructor(
    private readonly billing: OrgBilling,
    private readonly catalog: GraphCatalog,
    private readonly gear: Gear,
    private readonly files: Files,
    private readonly presentation: ContentPresentation,
    private readonly jobs: Jobs,
  ) {}
  memberships(p: Principal, lang: string) {
    return this.billing.run(p, false, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const [members, scopes, locales] = await Promise.all([
        tx.orgMember.findMany({
          where: { userId: p.id, status: 'ACTIVE', role: { in: ['OWNER', 'ADMIN', 'STAFF'] } },
        }),
        tx.scopeRole.findMany({
          where: { ...activeRoles(), userId: p.id, scopeType: 'ORG', role: 'ORG_ADMIN' },
        }),
        tx.locale.findMany(),
      ]);
      const roles = new Map(members.map((m) => [m.orgId, m.role]));
      for (const scope of scopes)
        if (roles.get(scope.scopeId) !== 'OWNER') roles.set(scope.scopeId, 'ADMIN');
      const orgs = await tx.organization.findMany({
        where: { id: { in: [...roles.keys()] }, deletedAt: null, mergedIntoId: null },
        orderBy: { slug: 'asc' },
      });
      return Promise.all(
        orgs.map(async (org) => ({
          orgId: org.id,
          name: resolveText(org.name, lang, locales).value,
          slug: org.slug,
          logo: await this.presentation.image(org.logoFileId, lang, locales, tx),
          role: roles.get(org.id)!,
          status: 'ACTIVE',
          claimStatus: org.claimStatus,
          membershipStatus: await orgMembershipStatus(tx, org.id),
          ...localizedInfo(org.name, lang, locales),
        })),
      );
    });
  }
  private async statsTx(tx: GraphTx, orgId: string) {
    const now = new Date(),
      day = new Date(businessDate(now) + 'T00:00:00Z'),
      start = new Date(+day - 29 * 86400000);
    const rows = await tx.metricSnapshot.groupBy({
      by: ['metric'],
      where: {
        scope: orgId,
        metric: { in: ['org_profile_views', 'org_product_views'] },
        date: { gte: start, lte: day },
      },
      _sum: { value: true },
    });
    const count = (key: string) => Number(rows.find((r) => r.metric === key)?._sum.value ?? 0);
    const gearEnabled = (await tx.featureFlag.findUnique({ where: { key: 'gear' } }))?.enabled,
      graphEnabled = (await tx.featureFlag.findUnique({ where: { key: 'graph' } }))?.enabled;
    const teams =
      gearEnabled && graphEnabled
        ? await tx.teamGear.findMany({
            where: {
              status: 'IN_USE',
              team: { status: 'PUBLISHED', deletedAt: null, mergedIntoId: null },
              gear: {
                ...publicGearWhere(),
                OR: [
                  { brandOrgId: orgId },
                  { organizations: { some: { orgId } } },
                  {
                    id: {
                      in: (
                        await tx.orgProduct.findMany({
                          where: { orgId, deletedAt: null, gearModelId: { not: null } },
                          select: { gearModelId: true },
                        })
                      ).map((r) => r.gearModelId!),
                    },
                  },
                ],
              },
            },
            distinct: ['teamId'],
            select: { teamId: true },
          })
        : [];
    const matchingEnabled = (await tx.featureFlag.findUnique({ where: { key: 'matching' } }))
      ?.enabled;
    let matchingStats = {
      matchedRequests: null as number | null,
      quotes: null as number | null,
      completedDeals: null as number | null,
      responseRate: null as number | null,
      averageResponseHours: null as number | null,
    };
    if (matchingEnabled) {
      const since = new Date(+start - 8 * 3600000),
        org = await tx.organization.findUniqueOrThrow({ where: { id: orgId } });
      const requests = (
        await tx.matchingRequest.findMany({
          where: {
            categoryCode: { in: org.categories as string[] },
            publishedAt: { gte: since, lte: now },
          },
        })
      ).filter(
        (r) =>
          !(r.buyerType === 'ORG' && r.buyerId === orgId) &&
          (r.audience === 'ALL' ||
            (r.audience === 'SELECTED' && (r.selectedOrgIds as string[]).includes(orgId)) ||
            (r.audience === 'REGION' &&
              (org.regionCode === r.regionCode || org.regionCode.startsWith(r.regionCode + '-')))),
      );
      const quotes = await tx.matchingQuote.findMany({
        where: { providerType: 'ORG', providerId: orgId, createdAt: { gte: since, lte: now } },
        include: { request: true },
      });
      const responded = quotes.filter((q) => requests.some((r) => r.id === q.requestId));
      const responseHours = responded
        .filter((q) => q.request.publishedAt)
        .map((q) => Math.max(0, (+q.createdAt - +q.request.publishedAt!) / 3600000));
      matchingStats = {
        matchedRequests: requests.length,
        quotes: quotes.length,
        completedDeals: await tx.matchingDeal.count({
          where: {
            providerType: 'ORG',
            providerId: orgId,
            status: 'COMPLETED',
            confirmedAt: { gte: since, lte: now },
          },
        }),
        responseRate: requests.length ? responded.length / requests.length : null,
        averageResponseHours: responseHours.length
          ? Math.round((responseHours.reduce((a, b) => a + b, 0) / responseHours.length) * 100) /
            100
          : null,
      };
    }
    return {
      profileViews: count('org_profile_views'),
      productViews: count('org_product_views'),
      teamsUsing: teams.length,
      ...matchingStats,
      periodFrom: new Date(+start - 8 * 3600000).toISOString(),
      periodTo: now.toISOString(),
    };
  }
  stats(p: Principal, orgId: string) {
    return this.billing.run(p, false, async (tx) => {
      await this.billing.authorize(tx, p, orgId, false);
      return this.statsTx(tx, orgId);
    });
  }
  center(p: Principal, orgId: string) {
    return this.billing.run(p, false, async (tx) => {
      const org = await this.billing.authorize(tx, p, orgId, false),
        member = await tx.orgMember.findUnique({
          where: { orgId_userId: { orgId, userId: p.id } },
        }),
        scopes = await tx.scopeRole.findMany({
          where: { ...activeRoles(), scopeType: 'ORG', scopeId: orgId, userId: p.id },
        });
      const sub = await effectiveOrgSubscription(tx, orgId),
        manager = await this.billing.access.orgAllowed(tx, p, orgId);
      return {
        organization: {
          ...this.catalog.view('orgs', org as unknown as Parameters<GraphCatalog['view']>[1]),
          membershipStatus: await orgMembershipStatus(tx, orgId),
        },
        roles: [
          ...(p.typ === 'admin' ? ['ADMIN'] : member?.status === 'ACTIVE' ? [member.role] : []),
          ...scopes.map((s) => s.role),
        ],
        stats: await this.statsTx(tx, orgId),
        ...(sub && manager ? { subscription: subscriptionView(sub) } : {}),
      };
    });
  }
  private async productViews(tx: GraphTx, rows: OrgProduct[], lang: string, publicOnly: boolean) {
    if (!rows.length) return [];
    const imageIds = rows.flatMap((row) => row.imageFileIds as string[]);
    const gearIds = Array.from(
      new Set(rows.flatMap((row) => (row.gearModelId ? [row.gearModelId] : []))),
    );
    const images = await this.presentation.images(
      imageIds,
      lang,
      imageIds.length ? await tx.locale.findMany() : [],
      tx,
    );
    const flags = gearIds.length
      ? await tx.featureFlag.findMany({
          where: { key: { in: ['gear', 'graph'] }, enabled: true },
          select: { key: true },
        })
      : [];
    const enabled = new Set(flags.map(({ key }) => key));
    const models = enabled.has('gear')
      ? await tx.gearModel.findMany({
          where: { id: { in: gearIds }, ...publicGearWhere() },
          select: { id: true },
        })
      : [];
    const visible = new Set(models.map(({ id }) => id.toUpperCase()));
    const teams =
      visible.size && enabled.has('graph')
        ? await tx.teamGear.groupBy({
            by: ['gearModelId', 'teamId'],
            where: {
              gearModelId: { in: [...visible] },
              status: 'IN_USE',
              team: { status: 'PUBLISHED', deletedAt: null, mergedIntoId: null },
            },
          })
        : [];
    const counts = new Map<string, number>();
    for (const { gearModelId } of teams) {
      if (!gearModelId) continue;
      const id = gearModelId.toUpperCase();
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return rows.map((row) => {
      const selected = (row.imageFileIds as string[]).flatMap((id) => images.get(id) ?? []);
      const gear = row.gearModelId;
      return {
        ...schoolRecord(row),
        orgId: row.orgId,
        name: row.name,
        ...(row.description ? { description: row.description } : {}),
        imageFileIds: publicOnly ? selected.map((i) => i.id) : row.imageFileIds,
        images: selected,
        ...(gear && (!publicOnly || visible.has(gear.toUpperCase())) ? { gearModelId: gear } : {}),
        ...(row.price ? { price: row.price } : {}),
        enabled: row.enabled,
        teamCount: gear ? (counts.get(gear.toUpperCase()) ?? 0) : 0,
      };
    });
  }
  products(p: Principal | undefined, q: OrgQueryDto, id?: string) {
    const read = async (tx: GraphTx) => {
      if (p) {
        if (p.typ !== 'admin' && !q.orgId) throw new BizException('FORBIDDEN');
        if (q.orgId) await this.billing.authorize(tx, p, q.orgId, false);
      } else {
        await this.billing.access.feature(tx, 'organizations');
        const org = await tx.organization.findFirst({
          where: {
            OR: [{ id: q.orgId }, { slug: q.orgId }],
            status: 'PUBLISHED',
            deletedAt: null,
            mergedIntoId: null,
          },
        });
        if (!org) throw new BizException('NOT_FOUND');
        q = { ...q, orgId: org.id };
      }
      const where = {
        deletedAt: null,
        ...(q.orgId ? { orgId: q.orgId } : {}),
        ...(id ? { id } : {}),
        ...(!p ? { enabled: true } : {}),
      };
      const lang = q.lang ?? 'zh-CN';
      if (id) {
        const row = await tx.orgProduct.findFirst({ where });
        if (!row || !gearMatches({ name: row.name, slug: row.id }, q.q))
          throw new BizException('NOT_FOUND');
        if (!p) await recordOrgView(tx, row.orgId, 'org_product_views');
        return (await this.productViews(tx, [row], lang, !p))[0];
      }
      const skip = (q.page - 1) * q.pageSize;
      const matches = q.q?.trim()
        ? (
            await tx.orgProduct.findMany({
              where,
              select: { id: true, name: true },
              orderBy: { id: 'asc' },
            })
          ).filter((r) => gearMatches({ name: r.name, slug: r.id }, q.q))
        : null;
      const count = matches ? matches.length : await tx.orgProduct.count({ where });
      const rows =
        skip >= count
          ? []
          : await tx.orgProduct.findMany({
              where: matches
                ? { ...where, id: { in: matches.slice(skip, skip + q.pageSize).map((r) => r.id) } }
                : where,
              orderBy: { id: 'asc' },
              skip: matches ? 0 : skip,
              take: q.pageSize,
            });
      return pageResult(await this.productViews(tx, rows, lang, !p), count, q);
    };
    return p ? this.billing.run(p, false, read) : this.billing.access.db.publicRead(read);
  }
  async saveProduct(
    p: Principal,
    orgId: string | undefined,
    input: OrgProductInputDto | OrgProductPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    const result = await this.billing.run(p, true, async (tx) => {
      const old = id
        ? await tx.orgProduct.findFirst({
            where: { id, deletedAt: null, ...(orgId ? { orgId } : {}) },
          })
        : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      const org = await this.billing.authorize(tx, p, old?.orgId ?? orgId!);
      if (old && old.version !== (input as OrgProductPatchDto).version)
        throw new BizException('VERSION_CONFLICT');
      if (p.typ !== 'admin') {
        const benefits = await this.billing.entitlement(tx, org.id);
        if (
          !old &&
          (await tx.orgProduct.count({ where: { orgId: org.id, deletedAt: null } })) >=
            benefits.products
        )
          throw new BizException('MEMBERSHIP_REQUIRED', 403, { reason: 'PRODUCT_QUOTA' });
      }
      const v = { ...old, ...input } as OrgProductInputDto,
        ids = [...new Set(v.imageFileIds)];
      for (const fileId of ids) {
        const existing = (old?.imageFileIds as string[] | undefined)?.includes(fileId);
        const file = existing
          ? await tx.file.findFirst({
              where: {
                id: fileId,
                status: 'READY',
                purpose: { in: ['ORG_PRODUCT_IMAGE', 'CONTENT_IMAGE'] },
              },
            })
          : await this.files.reference(
              tx,
              p,
              fileId,
              p.typ === 'admin' ? ['ORG_PRODUCT_IMAGE', 'CONTENT_IMAGE'] : ['ORG_PRODUCT_IMAGE'],
            );
        if (!file || file.bucket !== 'PUBLIC' || !file.mime.startsWith('image/'))
          throw new BizException('FILE_NOT_READY');
      }
      if (v.gearModelId) {
        if (p.typ !== 'admin') await this.billing.access.feature(tx, 'gear');
        v.gearModelId = (await this.gear.row(tx, v.gearModelId, p.typ !== 'admin')).id;
      }
      if (v.price) {
        checkedAmount(v.price.amount);
        if (!(await tx.currency.count({ where: { code: v.price.currency, enabled: true } })))
          throw new BizException('CURRENCY_NOT_SUPPORTED');
      }
      const data = {
        name: graphText(v.name),
        description: v.description ? graphText(v.description, false) : Prisma.DbNull,
        imageFileIds: ids,
        gearModelId: v.gearModelId,
        price: v.price ? (v.price as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
        enabled: v.enabled,
      };
      const row = old
        ? await tx.orgProduct.update({
            where: { id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.orgProduct.create({ data: { ...data, id: ulid(), orgId: org.id } });
      await this.billing.access.log(
        tx,
        p,
        actor,
        'org.product_save',
        'org_products',
        row.id,
        old,
        row,
      );
      return (await this.productViews(tx, [row], 'zh-CN', false))[0];
    });
    await this.jobs.revalidate(['orgs', 'org:' + result.orgId]);
    return result;
  }
  async removeProduct(p: Principal, id: string, actor: AuditActor, orgId?: string) {
    const org = await this.billing.run(p, true, async (tx) => {
      const row = await tx.orgProduct.findFirst({
        where: { id, deletedAt: null, ...(orgId ? { orgId } : {}) },
      });
      if (!row) throw new BizException('NOT_FOUND');
      await this.billing.authorize(tx, p, row.orgId);
      await tx.orgProduct.update({
        where: { id },
        data: { enabled: false, deletedAt: new Date(), version: { increment: 1 } },
      });
      await this.billing.access.log(tx, p, actor, 'org.product_remove', 'org_products', id, null, {
        deleted: true,
      });
      return row.orgId;
    });
    await this.jobs.revalidate(['orgs', 'org:' + org]);
    return { ok: true };
  }
}
