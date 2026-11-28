import { GraphSharing } from '../ecosystem/graph-sharing';
import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { Db } from '../../infra/prisma';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { Prisma } from '../../generated/prisma/client';
import { sha256 } from '../../common/crypto';
import { HttpRequest } from '../../common/http';
import { pageResult, PaginationDto } from '../../common/pagination';
import { RateLimit } from '../../common/redis-tools';
import { lockTarget, target } from './targets';
import { SignalInput, SourceInput, SourcePatch, TargetType } from './dto';
import { AdminAuth } from '../auth/admin-auth';

export const SOURCE_COOKIE = 'xm_ref';
export const SOURCE_WINDOW = 30 * 24 * 60 * 60 * 1000;
function cookieHash(req: Pick<HttpRequest, 'cookies'>) {
  const token = req.cookies?.[SOURCE_COOKIE];
  return typeof token === 'string' && /^[a-f0-9]{64}$/.test(token) ? sha256(token) : null;
}
export async function acquisitionCode(
  tx: Prisma.TransactionClient,
  req: Pick<HttpRequest, 'cookies'>,
) {
  const tokenHash = cookieHash(req);
  if (!tokenHash) return null;
  const visit = await tx.marketingVisit.findFirst({
    where: { tokenHash, createdAt: { gte: new Date(Date.now() - SOURCE_WINDOW) } },
    select: { code: true },
  });
  return visit?.code ?? null;
}
const reads: Record<TargetType, string> = {
  ARTICLE: 'article:read',
  EVENT: 'event:read',
  BASE: 'about:read',
  PRODUCT: 'product:read',
  EXPERT: 'expert:read',
};
@Injectable()
export class Sources {
  constructor(
    private readonly sharing: GraphSharing,
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly auth: AdminAuth,
    private readonly rate: RateLimit,
  ) {}
  async list(q: PaginationDto, actor: string, lang: string) {
    const rights = (await this.auth.me(actor)).permissions;
    const where = {
      targetType: { in: Object.keys(reads).filter((k) => rights.includes(reads[k as TargetType])) },
    };
    const [records, total, locales] = await this.db.client.$transaction([
      this.db.client.marketingSource.findMany({
        where,
        take: q.pageSize,
        skip: (q.page - 1) * q.pageSize,
        orderBy: { code: 'asc' },
      }),
      this.db.client.marketingSource.count({ where }),
      this.db.client.locale.findMany(),
    ]);
    return pageResult(
      await Promise.all(
        records.map(async (r) => ({
          ...r,
          targetName:
            (
              await target(
                this.db.client,
                r.targetType as TargetType,
                r.targetId,
                lang,
                locales,
                false,
              )
            )?.title ?? '',
        })),
      ),
      total,
      q,
    );
  }
  async save(v: SourceInput | SourcePatch, actor: AuditActor, lang: string, code?: string) {
    const rights = (await this.auth.me(actor.adminId)).permissions;
    const saved = await this.db.client
      .$transaction(
        async (tx) => {
          if (code)
            await tx.$queryRaw`SELECT code FROM marketing_sources WHERE code=${code} FOR UPDATE`;
          const old = code ? await tx.marketingSource.findUnique({ where: { code } }) : null;
          if (code && !old) throw new BizException('NOT_FOUND');
          const input = { ...old, ...v } as SourceInput;
          if (!rights.includes(reads[input.targetType])) throw new BizException('FORBIDDEN');
          if (old && old.version !== (v as SourcePatch).version)
            throw new BizException('VERSION_CONFLICT');
          if (!input.name.trim() || !input.channel.trim())
            throw new BizException('VALIDATION_FAILED');
          if (!old || input.enabled) await lockTarget(tx, input.targetType, input.targetId);
          const data = {
            name: input.name.trim(),
            enabled: input.enabled,
            updatedBy: actor.adminId,
          };
          const row = old
            ? await tx.marketingSource.update({
                where: { code: old.code },
                data: { ...data, version: { increment: 1 } },
              })
            : await tx.marketingSource.create({
                data: {
                  ...data,
                  code: input.code,
                  targetType: input.targetType,
                  targetId: input.targetId,
                  channel: input.channel.trim(),
                },
              });
          await this.audit.write(
            {
              ...actor,
              action: old ? 'source.update' : 'source.create',
              resourceType: 'marketing_sources',
              resourceId: row.code,
              before: old,
              after: row,
            },
            tx,
          );
          return row;
        },
        { isolationLevel: 'ReadCommitted' },
      )
      .catch((e) => {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
          throw new BizException('VERSION_CONFLICT');
        throw e;
      });
    const title = await target(
      this.db.client,
      saved.targetType as TargetType,
      saved.targetId,
      lang,
      await this.db.client.locale.findMany(),
      false,
    );
    return { ...saved, targetName: title?.title ?? '' };
  }
  async open(code: string, lang: string, req: HttpRequest) {
    if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(code)) throw new BizException('NOT_FOUND');
    const destination = req.get('sec-fetch-dest');
    const prefetch =
      req.method === 'HEAD' ||
      (!!destination && destination !== 'document') ||
      [req.get('sec-purpose'), req.get('purpose')].some((v) => v?.includes('prefetch'));
    if (!prefetch) await this.rate.check('marketing-visit:' + req.ip, 120, 60000);
    return this.db.client.$transaction(async (tx) => {
      const source = await tx.marketingSource.findFirst({ where: { code, enabled: true } });
      if (!source) throw new BizException('NOT_FOUND');
      const dest =
        source.targetType === 'SHARE_CARD'
          ? await this.sharing.destination(tx, source.targetId)
          : await target(
              tx,
              source.targetType as TargetType,
              source.targetId,
              lang,
              await tx.locale.findMany(),
            );
      if (!dest) throw new BizException('NOT_FOUND');
      const previous = cookieHash(req);
      if (
        prefetch ||
        (previous &&
          (await tx.marketingVisit.findFirst({
            where: {
              tokenHash: previous,
              code,
              createdAt: { gte: new Date(Date.now() - 30 * 60000) },
            },
          })))
      )
        return { path: dest.path };
      const token = randomBytes(32).toString('hex');
      await tx.marketingVisit.create({ data: { tokenHash: sha256(token), code } });
      return { path: dest.path, token };
    });
  }
  async signal(code: string, input: SignalInput, req: HttpRequest) {
    await this.rate.check('marketing-signal:' + req.ip, 180, 60000);
    const source = await this.db.client.marketingSource.findFirst({
      where: { code, enabled: true },
    });
    if (
      !source ||
      !(source.targetType === 'SHARE_CARD'
        ? await this.sharing.destination(this.db.client, source.targetId)
        : await target(
            this.db.client,
            source.targetType as TargetType,
            source.targetId,
            'zh-CN',
            await this.db.client.locale.findMany(),
          ))
    )
      throw new BizException('NOT_FOUND');
    await this.db.client.marketingSignal.createMany({
      data: [{ code, instanceId: input.instanceId, kind: input.kind }],
      skipDuplicates: true,
    });
  }
}
