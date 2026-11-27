import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { AdminAuth } from '../auth/admin-auth';
import { EditorialRelation, Prisma } from '../../generated/prisma/client';
import { lockTarget, target } from './targets';
import {
  PublicLink,
  RelationInput,
  RelationPatch,
  RelationQuery,
  TARGET_TYPES,
  TargetType,
} from './dto';
const domains: Record<TargetType, string> = {
  EVENT: 'event',
  EXPERT: 'expert',
  BASE: 'about',
  ARTICLE: 'article',
  PRODUCT: 'product',
};
@Injectable()
export class Editorial {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly auth: AdminAuth,
  ) {}
  private async adminView(r: EditorialRelation, lang: string) {
    const locales = await this.db.client.locale.findMany();
    const [owner, to] = await Promise.all([
      target(this.db.client, r.ownerType as TargetType, r.ownerId, lang, locales, false),
      target(this.db.client, r.targetType as TargetType, r.targetId, lang, locales, false),
    ]);
    return { ...r, ownerName: owner?.title ?? '', targetName: to?.title ?? '' };
  }
  async list(q: RelationQuery, actor: string, lang: string) {
    const { permissions } = await this.auth.me(actor);
    const owners = ['EVENT', 'BASE', 'EXPERT'].filter((t) =>
      permissions.includes(domains[t as TargetType] + ':read'),
    );
    const targets = ['ARTICLE', 'PRODUCT'].filter((t) =>
      permissions.includes(domains[t as TargetType] + ':read'),
    );
    const where = {
      ownerType: { in: q.ownerType ? owners.filter((t) => t === q.ownerType) : owners },
      ownerId: q.ownerId,
      targetType: { in: targets },
    };
    const [rows, total] = await this.db.client.$transaction([
      this.db.client.editorialRelation.findMany({
        where,
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
        take: q.pageSize,
        skip: (q.page - 1) * q.pageSize,
      }),
      this.db.client.editorialRelation.count({ where }),
    ]);
    return pageResult(await Promise.all(rows.map((r) => this.adminView(r, lang))), total, q);
  }
  async save(input: RelationInput | RelationPatch, actor: AuditActor, lang: string, id?: string) {
    const { permissions } = await this.auth.me(actor.adminId);
    const row = await this.db.client
      .$transaction(
        async (tx) => {
          let old: EditorialRelation | null = null;
          if (id) {
            await tx.$queryRaw`SELECT id FROM editorial_relations WHERE id=${id} FOR UPDATE`;
            old = await tx.editorialRelation.findUnique({ where: { id } });
            if (!old) throw new BizException('NOT_FOUND');
          }
          const v = { ...old, ...input } as RelationInput;
          if (
            !permissions.includes(domains[v.ownerType] + ':write') ||
            !permissions.includes(domains[v.targetType] + ':read')
          )
            throw new BizException('FORBIDDEN');
          if (v.enabled || old?.enabled) {
            const ownerPublish =
              v.ownerType === 'EVENT' ? 'event:publish' : domains[v.ownerType] + ':write';
            const targetPublish = v.targetType === 'ARTICLE' ? 'article:publish' : 'product:write';
            if (!permissions.includes(ownerPublish) || !permissions.includes(targetPublish))
              throw new BizException('FORBIDDEN');
          }
          if (old && old.version !== (input as RelationPatch).version)
            throw new BizException('VERSION_CONFLICT');
          if (
            (v.ownerType !== 'EVENT' && v.targetType !== 'ARTICLE') ||
            !v.evidence.trim() ||
            (v.startAt && v.endAt && new Date(v.startAt) >= new Date(v.endAt))
          )
            throw new BizException('VALIDATION_FAILED');
          if (!old || v.enabled) {
            await lockTarget(tx, v.ownerType, v.ownerId);
            await lockTarget(tx, v.targetType, v.targetId);
            if (v.ownerType !== 'EVENT') {
              const article = await tx.article.findUniqueOrThrow({ where: { id: v.targetId } });
              const category = await tx.articleCategory.findUnique({
                where: { code: article.categoryCode },
              });
              if (category?.channel !== 'LEARNING') throw new BizException('VALIDATION_FAILED');
            }
            for (const [code, type, id] of [
              [v.ownerSource, v.ownerType, v.ownerId],
              [v.targetSource, v.targetType, v.targetId],
            ] as const) {
              if (
                code &&
                !(await tx.marketingSource.findFirst({
                  where: { code, targetType: type, targetId: id, enabled: true },
                }))
              )
                throw new BizException('VALIDATION_FAILED', 400, [
                  {
                    field: type === v.ownerType ? 'ownerSource' : 'targetSource',
                    message: 'Choose an active source for this destination',
                  },
                ]);
            }
          }
          const data = {
            evidence: v.evidence.trim(),
            enabled: v.enabled,
            sort: v.sort,
            startAt: v.startAt ? new Date(v.startAt) : null,
            endAt: v.endAt ? new Date(v.endAt) : null,
            ownerSource: v.ownerSource ?? null,
            targetSource: v.targetSource ?? null,
            updatedBy: actor.adminId,
          };
          const saved = old
            ? await tx.editorialRelation.update({
                where: { id: old.id },
                data: { ...data, version: { increment: 1 } },
              })
            : await tx.editorialRelation.create({
                data: {
                  ...data,
                  id: ulid(),
                  ownerType: v.ownerType,
                  ownerId: v.ownerId,
                  targetType: v.targetType,
                  targetId: v.targetId,
                },
              });
          await this.audit.write(
            {
              ...actor,
              action: old ? 'editorial.update' : 'editorial.create',
              resourceType: 'editorial_relations',
              resourceId: saved.id,
              before: old,
              after: saved,
            },
            tx,
          );
          return saved;
        },
        { isolationLevel: 'ReadCommitted' },
      )
      .catch((e) => {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
          throw new BizException('VERSION_CONFLICT');
        throw e;
      });
    return this.adminView(row, lang);
  }
  async publicLinks(type: string, id: string, lang: string) {
    if (!TARGET_TYPES.includes(type as TargetType)) throw new BizException('NOT_FOUND');
    const locales = await this.db.client.locale.findMany();
    if (!(await target(this.db.client, type as TargetType, id, lang, locales))) return [];
    const now = new Date();
    const rows = await this.db.client.editorialRelation.findMany({
      where: {
        enabled: true,
        AND: [
          {
            OR: [
              { ownerType: type, ownerId: id },
              { targetType: type, targetId: id },
            ],
          },
          { OR: [{ startAt: null }, { startAt: { lte: now } }] },
          { OR: [{ endAt: null }, { endAt: { gt: now } }] },
        ],
      },
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    });
    const learningIds = rows
      .filter((r) => r.ownerType !== 'EVENT' && r.targetType === 'ARTICLE')
      .map((r) => r.targetId);
    const training = new Set<string>();
    if (learningIds.length) {
      const categories = await this.db.client.articleCategory.findMany({
        where: { channel: 'LEARNING' },
        select: { code: true },
      });
      for (const article of await this.db.client.article.findMany({
        where: { id: { in: learningIds }, categoryCode: { in: categories.map((c) => c.code) } },
        select: { id: true },
      }))
        training.add(article.id);
    }
    const codes = rows
      .flatMap((r) => [r.ownerSource, r.targetSource])
      .filter((code): code is string => !!code);
    const active = new Set(
      (
        await this.db.client.marketingSource.findMany({
          where: { code: { in: codes }, enabled: true },
          select: { code: true },
        })
      ).map((s) => s.code),
    );
    const links = await Promise.all(
      rows
        .filter((r) => r.ownerType === 'EVENT' || training.has(r.targetId))
        .map(async (r) => {
          const forward = r.ownerType === type && r.ownerId === id;
          const link = forward
            ? await target(this.db.client, r.targetType as TargetType, r.targetId, lang, locales)
            : await target(this.db.client, r.ownerType as TargetType, r.ownerId, lang, locales);
          const code = forward ? r.targetSource : r.ownerSource;
          return link && code && active.has(code) ? { ...link, sourceCode: code } : link;
        }),
    );
    return links.filter((v): v is PublicLink => v !== null);
  }
}
