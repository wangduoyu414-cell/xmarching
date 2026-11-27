import { Prisma } from '../../generated/prisma/client';
import { resolveText, type Locale } from '../../common/i18n';
import { BizException } from '../../common/errors/biz.exception';
import { PublicLink, type TargetType } from './dto';
const tables: Record<TargetType, string> = {
  ARTICLE: 'articles',
  EVENT: 'events',
  EXPERT: 'experts',
  BASE: 'bases',
  PRODUCT: 'products',
};
export async function lockTarget(tx: Prisma.TransactionClient, type: TargetType, id: string) {
  const table = tables[type];
  if (!table) throw new BizException('VALIDATION_FAILED');
  const rows = await tx.$queryRaw<{ id: string }[]>(
    Prisma.sql`SELECT id FROM ${Prisma.raw(table)} WHERE id=${id} AND deleted_at IS NULL FOR SHARE`,
  );
  if (!rows.length) throw new BizException('NOT_FOUND');
}
export async function target(
  tx: Prisma.TransactionClient,
  type: TargetType,
  id: string,
  lang: string,
  locales: Locale[],
  onlyPublic = true,
): Promise<PublicLink | null> {
  const base = { id, deletedAt: null };
  const link = (title: unknown, path: string): PublicLink => ({
    type,
    id,
    title: resolveText(title, lang, locales).value,
    path,
  });
  switch (type) {
    case 'ARTICLE': {
      const r = await tx.article.findFirst({
        where: {
          ...base,
          ...(onlyPublic ? { status: 'PUBLISHED' as const, publishedAt: { lte: new Date() } } : {}),
        },
        select: { slug: true, title: true },
      });
      return r ? link(r.title, '/learning/' + r.slug) : null;
    }
    case 'EVENT': {
      const r = await tx.event.findFirst({
        where: {
          ...base,
          ...(onlyPublic
            ? { status: { in: ['PUBLISHED', 'ARCHIVED'] as ('PUBLISHED' | 'ARCHIVED')[] } }
            : {}),
        },
        select: { slug: true, name: true },
      });
      return r ? link(r.name, '/events/' + r.slug) : null;
    }
    case 'PRODUCT': {
      const r = await tx.product.findFirst({
        where: { ...base, ...(onlyPublic ? { status: 'ON_SALE' as const } : {}) },
        select: { slug: true, name: true },
      });
      return r ? link(r.name, '/shop/' + r.slug) : null;
    }
    case 'EXPERT': {
      const r = await tx.expert.findFirst({
        where: { ...base, ...(onlyPublic ? { status: 'PUBLISHED' as const } : {}) },
        select: { id: true, name: true },
      });
      return r ? link(r.name, '/experts/' + r.id) : null;
    }
    case 'BASE': {
      const r = await tx.base.findFirst({
        where: { ...base, ...(onlyPublic ? { status: 'PUBLISHED' as const } : {}) },
        select: { slug: true, name: true },
      });
      return r ? link(r.name, '/about/bases/' + r.slug) : null;
    }
  }
}
