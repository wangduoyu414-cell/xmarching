import { ulid } from 'ulid';
import { Order, OrderItem, Prisma, InventoryLogReason } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { priceView } from '../../common/money';
import { checkedAmount } from '../registrations/quotes';
import type { OrderActor } from './orders';
import type { OrderConfig } from './quotes';
import { transferAccount } from './payment-routes';

export async function lockItems(tx: Prisma.TransactionClient, orderId: string) {
  const items = await tx.orderItem.findMany({ where: { orderId }, orderBy: { skuId: 'asc' } });
  for (const id of [...new Set(items.map((i) => i.productId))].sort())
    await tx.$queryRaw`SELECT id FROM products WHERE id=${id} FOR UPDATE`;
  for (const i of items)
    await tx.$queryRaw`SELECT id FROM product_skus WHERE id=${i.skuId} FOR UPDATE`;
  return items;
}
export async function inventory(
  tx: Prisma.TransactionClient,
  row: Order,
  items: OrderItem[],
  reason: InventoryLogReason,
  actor: OrderActor,
) {
  for (const i of items) {
    const sku = await tx.productSku.findUnique({ where: { id: i.skuId } });
    if (!sku) throw new BizException('PRODUCT_UNAVAILABLE');
    const delta = reason === 'ORDER_CONFIRM' ? -i.quantity : i.quantity;
    if (delta < 0) {
      const result = await tx.productSku.updateMany({
        where: { id: sku.id, stock: { gte: i.quantity } },
        data: { stock: { decrement: i.quantity }, version: { increment: 1 } },
      });
      if (!result.count)
        throw new BizException('OUT_OF_STOCK', 422, {
          items: [{ skuId: sku.id, availableStock: sku.stock }],
        });
    } else
      await tx.productSku.update({
        where: { id: sku.id },
        data: { stock: checkedAmount(sku.stock + delta), version: { increment: 1 } },
      });
    await tx.inventoryLog.create({
      data: {
        id: ulid(),
        skuId: sku.id,
        delta,
        stockAfter: sku.stock + delta,
        reason,
        refType: 'ORDER',
        refId: row.id,
        adminId: actor.type === 'ADMIN' ? actor.id : null,
      },
    });
  }
}

export async function confirmOrder(
  tx: Prisma.TransactionClient,
  row: Order,
  actor: OrderActor,
  config: OrderConfig,
  shippingFeeBase: number,
): Promise<Prisma.OrderUpdateInput> {
  const now = new Date();
  const items = await lockItems(tx, row.id);
  const bank = row.paymentRoute === 'BANK_TRANSFER' ? transferAccount(config) : null;
  if (row.paymentRoute === 'BANK_TRANSFER' && !bank)
    throw new BizException('FEATURE_DISABLED', 409, { reason: 'ORDER_PAYMENT_ROUTE_UNAVAILABLE' });
  await inventory(tx, row, items, 'ORDER_CONFIRM', actor);
  let shipping = shippingFeeBase;
  // Only pre-existing foreign-currency orders need their original conversion for freight.
  if (row.displayCurrency !== 'CNY') {
    const snapshot = await tx.exchangeRateSnapshot.findUniqueOrThrow({
        where: { id: row.rateSnapshotId },
      }),
      currency = await tx.currency.findUniqueOrThrow({
        where: { code: row.displayCurrency },
      });
    // Preserve the goods' fixed-currency snapshot; convert only the added freight.
    shipping = priceView(
      shippingFeeBase,
      null,
      [{ ...currency, enabled: true }],
      snapshot.rates as Record<string, string>,
      snapshot.asOf,
    ).display[row.displayCurrency];
    if (shipping === undefined) throw new BizException('UPSTREAM_UNAVAILABLE');
  }
  return {
    status: 'AWAITING_PAYMENT',
    bankTransfer: bank ?? undefined,
    shippingFeeBase,
    totalBase: checkedAmount(row.subtotalBase + shippingFeeBase - row.discountBase),
    displayTotal: checkedAmount(row.displayTotal + shipping),
    stockLocked: true,
    confirmedAt: now,
    paymentDeadlineAt: new Date(now.getTime() + config.paymentDeadlineDays * 86400000),
  };
}
