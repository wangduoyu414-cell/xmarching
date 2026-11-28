import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { Product, Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { resolveText, LText } from '../../common/i18n';
import { pageResult } from '../../common/pagination';
import { priceView } from '../../common/money';
import { ContentPresentation, availableLocales, localizedInfo } from '../content/presentation';
import { Prices } from '../site/prices';
import { Settings } from '../site/settings';
import { CustomerServices } from '../content/customer-services';
import { ProductQueryDto } from './product.dto';
import { ProductSpec } from './specs';
@Injectable()
export class PublicProducts {
  constructor(
    private readonly db: Db,
    private readonly presentation: ContentPresentation,
    private readonly prices: Prices,
    private readonly settings: Settings,
    private readonly cs: CustomerServices,
  ) {}
  async categories(lang: string) {
    const [locales, rows, counts] = await Promise.all([
      this.db.client.locale.findMany(),
      this.db.client.productCategory.findMany({
        where: { deletedAt: null, enabled: true },
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      }),
      this.db.client.product.groupBy({
        by: ['categoryId'],
        where: { deletedAt: null, status: 'ON_SALE' },
        _count: true,
      }),
    ]);
    return rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      name: resolveText(r.name, lang, locales).value,
      productCount: counts.find((c) => c.categoryId === r.id)?._count ?? 0,
    }));
  }
  private async presentationData(row: Product, lang: string) {
    const [locales, skus, category, { snapshot }, currencies] = await Promise.all([
      this.db.client.locale.findMany(),
      this.db.client.productSku.findMany({
        where: { productId: row.id },
        orderBy: [{ sort: 'asc' }, { id: 'asc' }],
      }),
      this.db.client.productCategory.findUniqueOrThrow({ where: { id: row.categoryId } }),
      this.prices.snapshot(),
      this.db.client.currency.findMany({ where: { enabled: true } }),
    ]);
    const skuViews = skus.map((s) => ({
      id: s.id,
      skuCode: s.skuCode,
      specValues: s.specValues,
      price: priceView(
        s.priceBase,
        s.priceOverrides as Record<string, number>,
        currencies,
        snapshot.rates as Record<string, string>,
        snapshot.asOf,
      ),
      stock: s.stock,
      available: s.enabled && s.stock > 0,
    }));
    const enabled = skuViews.filter((s) => skus.find((r) => r.id === s.id)!.enabled);
    // Each displayed currency has its own minimum when SKUs have fixed currency prices.
    const price = priceView(
      enabled.length ? Math.min(...enabled.map((s) => s.price.base.amount)) : 0,
      {},
      currencies,
      snapshot.rates as Record<string, string>,
      snapshot.asOf,
    );
    for (const code of new Set(enabled.flatMap((s) => Object.keys(s.price.display))))
      price.display[code] = Math.min(
        ...enabled.map((s) => s.price.display[code]).filter((v) => v !== undefined),
      );
    const card = {
      id: row.id,
      slug: row.slug,
      name: resolveText(row.name, lang, locales).value,
      cover: await this.presentation.image((row.images as string[])[0] ?? null, lang, locales),
      price,
      hasMultiplePrices: enabled.some((s) =>
        Object.entries(s.price.display).some(([c, v]) => v !== price.display[c]),
      ),
      badges: row.badges,
      inStock: enabled.some((s) => s.available),
      category: {
        id: category.id,
        slug: category.slug,
        name: resolveText(category.name, lang, locales).value,
      },
      ...localizedInfo(row.name, lang, locales),
    };
    return { card, locales, skuViews };
  }
  async card(row: Product, lang: string) {
    return (await this.presentationData(row, lang)).card;
  }
  async list(q: ProductQueryDto, lang: string, search?: { ids: string[]; total: number }) {
    const category = q.category
      ? await this.db.client.productCategory.findFirst({
          where: { slug: q.category, deletedAt: null },
        })
      : null;
    if (q.category && !category) return pageResult([], 0, q);
    const where: Prisma.ProductWhereInput = {
      deletedAt: null,
      status: 'ON_SALE',
      ...(category ? { categoryId: category.id } : {}),
      ...(search ? { id: { in: search.ids } } : {}),
    };
    const orders: Record<ProductQueryDto['sort'], Prisma.ProductOrderByWithRelationInput> = {
      newest: { createdAt: 'desc' },
      price_asc: { minPriceBase: 'asc' },
      price_desc: { minPriceBase: 'desc' },
      sales: { salesCount: 'desc' },
    };
    const [rows, total] = await Promise.all([
      this.db.client.product.findMany({
        where,
        orderBy: [orders[q.sort], { id: 'asc' }],
        ...(search ? {} : { skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      }),
      search ? search.total : this.db.client.product.count({ where }),
    ]);
    if (search) rows.sort((a, b) => search.ids.indexOf(a.id) - search.ids.indexOf(b.id));
    return pageResult(await Promise.all(rows.map((r) => this.card(r, lang))), total, q);
  }
  async detail(key: string, lang: string, preview = false) {
    const row = await this.db.client.product.findFirst({
      where: { ...(preview ? { id: key } : { slug: key, status: 'ON_SALE' }), deletedAt: null },
    });
    if (!row) throw new BizException('NOT_FOUND');
    const { card, locales, skuViews } = await this.presentationData(row, lang),
      seo = row.seo as { title: LText; description: LText };
    return {
      ...card,
      subtitle: resolveText(row.subtitle, lang, locales).value,
      images: (
        await Promise.all(
          (row.images as string[]).map((id) => this.presentation.image(id, lang, locales)),
        )
      ).filter((v) => v !== null),
      description: resolveText(row.description, lang, locales).value,
      specs: (row.specs as unknown as ProductSpec[]).map((s) => ({
        code: s.code,
        name: resolveText(s.name, lang, locales).value,
        values: s.values.map((v) => ({
          code: v.code,
          name: resolveText(v.name, lang, locales).value,
        })),
      })),
      skus: skuViews,
      orderMode: (await this.settings.get<{ mode: string }>('order.config')).mode,
      customerServices: await this.cs.list('SHOP', lang, this.db.client, row.id),
      seo: {
        title: resolveText(seo.title, lang, locales).value || card.name,
        description:
          resolveText(seo.description, lang, locales).value ||
          resolveText(row.subtitle, lang, locales).value,
      },
      availableLocales: availableLocales(row.name),
    };
  }
}
