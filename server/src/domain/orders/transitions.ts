import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Order, OrderItem, Prisma, InventoryLogReason } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { HttpRequest } from '../../common/http';
import { priceView } from '../../common/money';
import { checkedAmount } from '../registrations/quotes';
import { lockAccount } from '../auth/account-state';
import { Settings } from '../site/settings';
import { OfflinePayments } from '../payments/offline';
import { requireOffline, closePendingPayments } from '../payments/online-boundary';
import { Jobs } from '../../jobs/jobs';
import { Orders, OrderActor } from './orders';
import { OrderConfig } from './quotes';
import { OrderTransitionDto } from './order.dto';
@Injectable()
export class OrderTransitions implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    private readonly orders: Orders,
    private readonly settings: Settings,
    private readonly payments: OfflinePayments,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
  ) {
    jobs.register('order.paymentTimeout', () => this.paymentTimeout());
    jobs.register('order.autoComplete', () => this.autoComplete());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT === 'true') return;
    await this.jobs.schedule('order.paymentTimeout', 600000);
    await this.jobs.schedule('order.autoComplete', 86400000);
  }
  private async lockItems(tx: Prisma.TransactionClient, orderId: string) {
    const items = await tx.orderItem.findMany({ where: { orderId }, orderBy: { skuId: 'asc' } });
    for (const id of [...new Set(items.map((i) => i.productId))].sort())
      await tx.$queryRaw`SELECT id FROM products WHERE id=${id} FOR UPDATE`;
    for (const i of items)
      await tx.$queryRaw`SELECT id FROM product_skus WHERE id=${i.skuId} FOR UPDATE`;
    return items;
  }
  private async inventory(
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
  private async sales(tx: Prisma.TransactionClient, items: OrderItem[], sign: 1 | -1) {
    const quantities = new Map<string, number>();
    for (const i of items)
      quantities.set(i.productId, (quantities.get(i.productId) ?? 0) + i.quantity);
    for (const [id, quantity] of quantities) {
      const product = await tx.product.findUniqueOrThrow({ where: { id } });
      await tx.product.update({
        where: { id },
        data: { salesCount: checkedAmount(product.salesCount + sign * quantity) },
      });
    }
  }
  async apply(
    tx: Prisma.TransactionClient,
    row: Order,
    input: OrderTransitionDto,
    actor: OrderActor,
    online = false,
    refundedAt?: Date,
  ) {
    await requireOffline(tx, 'ORDER', row.id, input, online);
    const allowed = (statuses: string[]) => {
      if (!statuses.includes(row.status)) throw new BizException('INVALID_STATE_TRANSITION');
    };
    const now = new Date();
    let data: Prisma.OrderUpdateInput, key: string | undefined;
    switch (input.action) {
      case 'CONFIRM': {
        allowed(['PENDING_CONFIRM']);
        await lockAccount(tx, row.userId, { active: true });
        if (input.shippingFeeBase === undefined) throw new BizException('VALIDATION_FAILED');
        const config = await this.settings.get<OrderConfig>('order.config', tx),
          items = await this.lockItems(tx, row.id);
        await this.inventory(tx, row, items, 'ORDER_CONFIRM', actor);
        let shipping = input.shippingFeeBase;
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
            input.shippingFeeBase,
            null,
            [{ ...currency, enabled: true }],
            snapshot.rates as Record<string, string>,
            snapshot.asOf,
          ).display[row.displayCurrency];
          if (shipping === undefined) throw new BizException('UPSTREAM_UNAVAILABLE');
        }
        data = {
          status: 'AWAITING_PAYMENT',
          shippingFeeBase: input.shippingFeeBase,
          totalBase: checkedAmount(row.subtotalBase + input.shippingFeeBase - row.discountBase),
          displayTotal: checkedAmount(row.displayTotal + shipping),
          stockLocked: true,
          confirmedAt: now,
          paymentDeadlineAt: new Date(now.getTime() + config.paymentDeadlineDays * 86400000),
        };
        key = 'ORDER_CONFIRMED';
        break;
      }
      case 'MARK_PAID': {
        allowed(['AWAITING_PAYMENT']);
        if (!input.payment) throw new BizException('VALIDATION_FAILED');
        const payment = await this.payments.record(input.payment, tx);
        await this.sales(tx, await this.lockItems(tx, row.id), 1);
        data = { status: 'PAID', ...payment };
        key = 'ORDER_PAID';
        break;
      }
      case 'SHIP': {
        allowed(['PAID']);
        if (!input.shipping) throw new BizException('VALIDATION_FAILED');
        data = {
          status: 'SHIPPED',
          shippingCarrier: input.shipping.carrier,
          trackingNo: input.shipping.trackingNo,
          shippedAt: input.shipping.shippedAt ? new Date(input.shipping.shippedAt) : now,
        };
        key = 'ORDER_SHIPPED';
        break;
      }
      case 'COMPLETE':
        allowed(['SHIPPED']);
        data = { status: 'COMPLETED', completedAt: now };
        break;
      case 'CANCEL': {
        allowed(['PENDING_CONFIRM', 'AWAITING_PAYMENT']);
        await closePendingPayments(tx, 'ORDER', row.id);
        if (actor.type === 'ADMIN' && !input.reason?.trim())
          throw new BizException('VALIDATION_FAILED');
        if (row.stockLocked)
          await this.inventory(tx, row, await this.lockItems(tx, row.id), 'ORDER_CANCEL', actor);
        data = {
          status: 'CANCELLED',
          cancelledAt: now,
          cancelReason: input.reason ?? null,
          cancelledBy: actor.type,
          stockLocked: false,
        };
        key = 'ORDER_CANCELLED';
        break;
      }
      case 'REFUND': {
        allowed(['PAID', 'SHIPPED', 'COMPLETED']);
        const refund = this.payments.refund(input.refund, row, refundedAt),
          items = await this.lockItems(tx, row.id);
        if (input.refund!.restock)
          await this.inventory(tx, row, items, 'ORDER_REFUND_RESTOCK', actor);
        await this.sales(tx, items, -1);
        data = {
          status: 'REFUNDED',
          ...refund,
          restocked: input.refund!.restock,
          stockLocked: false,
        };
        key = 'ORDER_REFUNDED';
        break;
      }
      default:
        throw new BizException('INVALID_STATE_TRANSITION');
    }
    if (input.adminRemark !== undefined) data.adminRemark = input.adminRemark;
    const saved = await tx.order.update({ where: { id: row.id }, data });
    await this.orders.log(
      tx,
      saved,
      row.status,
      actor.type === 'SYSTEM' && input.action === 'CANCEL' ? 'PAYMENT_TIMEOUT' : input.action,
      actor.type,
      actor.id,
      input.reason ?? input.payment?.remark ?? input.refund?.remark,
    );
    if (actor.audit)
      await this.audit.write(
        {
          ...actor.audit,
          action: 'order.transition',
          resourceType: 'orders',
          resourceId: row.id,
          before: { status: row.status },
          after: { status: saved.status, ...input },
        },
        tx,
      );
    if (key) await this.orders.notify(tx, saved, key);
    return saved;
  }
  async transition(id: string, input: OrderTransitionDto, actor: OrderActor, lang: string) {
    const saved = await this.db.client.$transaction(
      async (tx) => this.apply(tx, await this.orders.locked(tx, id, actor), input, actor),
      { isolationLevel: 'ReadCommitted', timeout: 15000 },
    );
    await this.orders.changed(saved.id);
    return this.orders.view(saved, lang, actor.type === 'ADMIN');
  }
  async userAction(
    no: string,
    action: 'CANCEL' | 'COMPLETE',
    req: HttpRequest,
    lang: string,
    reason?: string,
  ) {
    const row = await this.db.client.order.findFirst({
      where: { orderNo: no, userId: req.principal!.id },
    });
    if (!row) throw new BizException('NOT_FOUND');
    return this.transition(
      row.id,
      { action, reason },
      { type: 'USER', id: req.principal!.id, sessionId: req.principal!.sessionId },
      lang,
    );
  }
  async patch(id: string, adminRemark: string, actor: AuditActor, lang: string) {
    const saved = await this.db.client.$transaction(
      async (tx) => {
        const row = await this.orders.locked(tx, id, { type: 'ADMIN', id: actor.adminId });
        const saved = await tx.order.update({ where: { id: row.id }, data: { adminRemark } });
        await this.audit.write(
          {
            ...actor,
            action: 'order.update',
            resourceType: 'orders',
            resourceId: row.id,
            before: { adminRemark: row.adminRemark },
            after: { adminRemark },
          },
          tx,
        );
        return saved;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return this.orders.view(saved, lang, true);
  }
  async paymentTimeout() {
    const now = new Date(),
      rows = await this.db.client.order.findMany({
        where: {
          status: 'AWAITING_PAYMENT',
          paymentDeadlineAt: { lte: new Date(now.getTime() + 86400000) },
          OR: [{ paymentDeadlineAt: { lt: now } }, { paymentRemindedAt: null }],
        },
        orderBy: { paymentDeadlineAt: 'asc' },
        take: 100,
      });
    for (const candidate of rows) {
      const changed = await this.db.client.$transaction(
        async (tx) => {
          const row = await this.orders.locked(tx, candidate.id, { type: 'SYSTEM', id: null });
          if (row.status !== 'AWAITING_PAYMENT' || !row.paymentDeadlineAt) return false;
          const now = new Date();
          if (row.paymentDeadlineAt < now) {
            await this.apply(
              tx,
              row,
              { action: 'CANCEL', reason: 'PAYMENT_TIMEOUT' },
              { type: 'SYSTEM', id: null },
            );
            return true;
          }
          if (
            !row.paymentRemindedAt &&
            row.paymentDeadlineAt.getTime() - now.getTime() <= 86400000
          ) {
            await tx.order.update({ where: { id: row.id }, data: { paymentRemindedAt: now } });
            await this.orders.notify(tx, row, 'ORDER_PAYMENT_REMINDER');
          }
          return false;
        },
        { isolationLevel: 'ReadCommitted', timeout: 15000 },
      );
      if (changed) await this.orders.changed(candidate.id);
    }
  }
  async autoComplete() {
    const config = await this.settings.get<OrderConfig>('order.config'),
      cutoff = new Date(Date.now() - config.autoCompleteDays * 86400000);
    const rows = await this.db.client.order.findMany({
      where: { status: 'SHIPPED', shippedAt: { lte: cutoff } },
      orderBy: { shippedAt: 'asc' },
      take: 100,
    });
    for (const candidate of rows)
      await this.db.client.$transaction(
        async (tx) => {
          const row = await this.orders.locked(tx, candidate.id, { type: 'SYSTEM', id: null });
          if (row.status === 'SHIPPED' && row.shippedAt && row.shippedAt <= cutoff)
            await this.apply(tx, row, { action: 'COMPLETE' }, { type: 'SYSTEM', id: null });
        },
        { isolationLevel: 'ReadCommitted', timeout: 15000 },
      );
  }
}
