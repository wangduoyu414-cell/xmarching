import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { priceView } from '../../common/money';
import { resolveText } from '../../common/i18n';
import { Settings } from '../site/settings';
import { Prices } from '../site/prices';
import { ContentPresentation } from '../content/presentation';
import { ProductSpec } from '../products/specs';
import { OrderQuoteDto, OrderQuoteInputDto } from './order.dto';
import { checkedAmount } from '../registrations/quotes';
import { PaymentChannels } from '../payments/channels';
import type { OrderSettingDto } from '../site/settings.dto';
import { orderRoutes } from './payment-routes';
export type OrderConfig = OrderSettingDto;
@Injectable()
export class OrderQuotes {
  constructor(
    private readonly db: Db,
    private readonly settings: Settings,
    private readonly prices: Prices,
    private readonly channels: PaymentChannels,
    private readonly presentation: ContentPresentation,
  ) {}
  async config(tx: Prisma.TransactionClient = this.db.client) {
    const config = await this.settings.get<OrderConfig>('order.config', tx);
    if (config.mode === 'CONTACT_ONLY') throw new BizException('FEATURE_DISABLED');
    return config;
  }
  async calculate(
    input: OrderQuoteInputDto,
    lang: string,
    tx: Prisma.TransactionClient = this.db.client,
    lock = false,
  ) {
    const config = await this.config(tx);
    if (input.items.length > config.maxItems) throw new BizException('VALIDATION_FAILED');
    const quantities = new Map<string, number>();
    for (const i of input.items) {
      const qty = (quantities.get(i.skuId.toUpperCase()) ?? 0) + i.quantity;
      if (qty > config.maxQtyPerItem) throw new BizException('VALIDATION_FAILED');
      quantities.set(i.skuId.toUpperCase(), qty);
    }
    let skus = await tx.productSku.findMany({ where: { id: { in: [...quantities.keys()] } } });
    const productIds = [...new Set(skus.map((s) => s.productId))].sort();
    if (lock) {
      // Same parent-before-SKU order as product editing, with deterministic multi-item order.
      for (const id of productIds)
        await tx.$queryRaw`SELECT id FROM products WHERE id=${id} FOR UPDATE`;
      for (const id of [...quantities.keys()].sort())
        await tx.$queryRaw`SELECT id FROM product_skus WHERE id=${id} FOR UPDATE`;
      skus = await tx.productSku.findMany({ where: { id: { in: [...quantities.keys()] } } });
    }
    const [products, locales, currencies, { snapshot }] = await Promise.all([
      tx.product.findMany({ where: { id: { in: productIds } } }),
      tx.locale.findMany(),
      this.prices.currencies(tx),
      this.prices.forPricing(tx),
    ]);
    if (!currencies.some((c) => c.code === input.displayCurrency))
      throw new BizException('CURRENCY_NOT_SUPPORTED');
    const entries = await Promise.all(
      [...quantities].map(async ([skuId, quantity]) => {
        const sku = skus.find((s) => s.id.toUpperCase() === skuId),
          product = products.find((p) => p.id === sku?.productId);
        const specs = (product?.specs ?? []) as unknown as ProductSpec[],
          values = (sku?.specValues ?? {}) as Record<string, string>;
        const specText = Object.fromEntries(
          locales.map((l) => [
            l.code,
            specs
              .map(
                (s) =>
                  resolveText(s.name, l.code, locales).value +
                  ': ' +
                  resolveText(
                    s.values.find((v) => v.code === values[s.code])?.name,
                    l.code,
                    locales,
                  ).value,
              )
              .join(' / '),
          ]),
        );
        const unitPrice = priceView(
          sku?.priceBase ?? 0,
          (sku?.priceOverrides ?? {}) as Record<string, number>,
          currencies,
          snapshot.rates as Record<string, string>,
          snapshot.asOf,
        );
        const imageFileId = (product?.images as string[] | undefined)?.[0] ?? null;
        const issue =
          !sku || !sku.enabled || !product || product.deletedAt || product.status !== 'ON_SALE'
            ? 'UNAVAILABLE'
            : sku.stock < quantity
              ? 'OUT_OF_STOCK'
              : null;
        const view = {
          skuId: sku?.id ?? skuId,
          productId: product?.id ?? '',
          productSlug: product?.slug ?? '',
          productName: resolveText(product?.name, lang, locales).value,
          specText: resolveText(specText, lang, locales).value,
          image: await this.presentation.image(imageFileId, lang, locales, tx),
          unitPrice,
          quantity,
          subtotalBase: checkedAmount((sku?.priceBase ?? 0) * quantity),
          issue,
        };
        return { view, sku, product, specText, imageFileId };
      }),
    );
    const subtotalBase = checkedAmount(entries.reduce((n, e) => n + e.view.subtotalBase, 0));
    if (entries.some((e) => e.view.unitPrice.display[input.displayCurrency] === undefined))
      throw new BizException('UPSTREAM_UNAVAILABLE');
    const onlineMethods =
      config.mode === 'ONLINE_PAYMENT' ? (await this.channels.options('ORDER', tx)).methods : [];
    const shippingFeeBase =
      config.shippingMode === 'FREE_SHIPPING'
        ? 0
        : config.shippingMode === 'FIXED_SHIPPING'
          ? config.fixedShippingFeeBase
          : null;
    if (shippingFeeBase === undefined) throw new BizException('FEATURE_DISABLED');
    const quote: OrderQuoteDto = {
      shippingFeeBase,
      totalBase: shippingFeeBase === null ? null : checkedAmount(subtotalBase + shippingFeeBase),
      paymentRoutes: orderRoutes(config, onlineMethods),
      onlineMethods,
      items: entries.map((e) => e.view),
      subtotalBase,
      display: {
        currency: input.displayCurrency,
        subtotal: checkedAmount(
          entries.reduce(
            (n, e) => n + e.view.unitPrice.display[input.displayCurrency] * e.view.quantity,
            0,
          ),
        ),
      },
      shippingFeeNote:
        shippingFeeBase !== null
          ? ''
          : lang.startsWith('zh')
            ? '运费由客服确认后告知'
            : 'Shipping will be confirmed by customer service.',
      rateSnapshotId: snapshot.id,
      rateUpdatedAt: snapshot.asOf.toISOString(),
    };
    return { quote, entries, config };
  }
  async quote(input: OrderQuoteInputDto, lang: string) {
    return (await this.calculate(input, lang)).quote;
  }
}
