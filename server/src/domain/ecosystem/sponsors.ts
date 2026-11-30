import { ContentSponsor } from '../../generated/prisma/client';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { PaginationDto, pageResult } from '../../common/pagination';
import { resolveText } from '../../common/i18n';
import { Principal } from '../auth/sessions';
import { GraphAccess, GraphTx } from './graph-access';
import { policyMinor } from './policies';
import { SponsorInputDto, SponsorPatchDto, SponsorType, SponsorDto } from './sponsors.dto';
@Injectable()
export class Sponsors {
  private view(r: ContentSponsor) {
    return {
      id: r.id,
      targetType: r.targetType,
      targetId: r.targetId,
      orgId: r.orgId,
      version: r.version,
    };
  }
  constructor(private readonly graph: GraphAccess) {}
  private async target(tx: GraphTx, type: SponsorType, id: string) {
    const found =
      type === 'COURSE'
        ? await tx.course.count({ where: { id, deletedAt: null } })
        : type === 'CHALLENGE'
          ? await tx.challenge.count({ where: { id } })
          : type === 'CLINIC'
            ? await tx.clinicSession.count({ where: { id } })
            : type === 'EVENT'
              ? await tx.event.count({ where: { id, deletedAt: null } })
              : /^\d{4}$/.test(id)
                ? await tx.yearbook.count({ where: { year: Number(id) } })
                : 0;
    if (!found) throw new BizException('NOT_FOUND');
  }
  list(p: Principal, q: PaginationDto, id?: string) {
    return this.graph.run(
      p,
      async (tx) => {
        if (id) {
          const row = await tx.contentSponsor.findUnique({ where: { id } });
          if (!row) throw new BizException('NOT_FOUND');
          return this.view(row);
        }
        return pageResult(
          (
            await tx.contentSponsor.findMany({
              orderBy: { updatedAt: 'desc' },
              skip: (q.page - 1) * q.pageSize,
              take: q.pageSize,
            })
          ).map((r) => this.view(r)),
          await tx.contentSponsor.count(),
          q,
        );
      },
      'ecosystem_operations',
      false,
    );
  }
  save(p: Principal, input: SponsorInputDto | SponsorPatchDto, actor: AuditActor, id?: string) {
    return this.graph.run(
      p,
      async (tx) => {
        const old = id ? await tx.contentSponsor.findUnique({ where: { id } }) : null;
        if (id && !old) throw new BizException('NOT_FOUND');
        if (old && old.version !== (input as SponsorPatchDto).version)
          throw new BizException('VERSION_CONFLICT');
        const merged = { ...old, ...input } as SponsorInputDto;
        await this.target(tx, merged.targetType, merged.targetId);
        if (
          merged.orgId &&
          !(await tx.organization.count({
            where: { id: merged.orgId, deletedAt: null, mergedIntoId: null },
          }))
        )
          throw new BizException('NOT_FOUND');
        if (
          !old &&
          (await tx.contentSponsor.count({
            where: { targetType: merged.targetType, targetId: merged.targetId },
          }))
        )
          throw new BizException('VERSION_CONFLICT');
        const row = old
          ? await tx.contentSponsor.update({
              where: { id: old.id },
              data: { orgId: merged.orgId ?? null, version: { increment: 1 } },
            })
          : await tx.contentSponsor.create({
              data: {
                id: ulid(),
                targetType: merged.targetType,
                targetId: merged.targetId,
                orgId: merged.orgId ?? null,
              },
            });
        await this.graph.log(
          tx,
          p,
          actor,
          'sponsor.save',
          'CONTENT_SPONSOR',
          row.id,
          old ? { orgId: old.orgId, version: old.version } : null,
          { orgId: row.orgId, version: row.version },
        );
        return this.view(row);
      },
      'ecosystem_operations',
      true,
    );
  }
  async views(
    type: SponsorType,
    ids: string[],
    p: Principal | undefined,
    lang: string,
  ): Promise<Map<string, SponsorDto>> {
    return this.graph.db.client.$transaction(async (tx) => {
      const result = new Map<string, SponsorDto>();
      const flags = await tx.featureFlag.findMany({
        where: { key: { in: ['commercial', 'organizations'] }, enabled: true },
      });
      if (flags.length !== 2) return result;
      const rows = await tx.contentSponsor.findMany({
        where: { targetType: type, targetId: { in: ids }, orgId: { not: null } },
      });
      const orgs = await tx.organization.findMany({
          where: {
            id: { in: rows.map((r) => r.orgId!) },
            status: 'PUBLISHED',
            deletedAt: null,
            mergedIntoId: null,
          },
        }),
        locales = await tx.locale.findMany();
      const user = p?.typ === 'user' ? await tx.user.findUnique({ where: { id: p.id } }) : null;
      const links = !!user && user.status === 'ACTIVE' && !policyMinor(user);
      for (const row of rows) {
        const org = orgs.find((o) => o.id === row.orgId);
        if (org)
          result.set(row.targetId, {
            orgId: links ? org.id : null,
            orgName: resolveText(org.name, lang, locales).value,
            orgSlug: links ? org.slug : null,
            label: '赞助',
          });
      }
      return result;
    });
  }
}
