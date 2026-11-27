import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Prisma, Product } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { Audit, AuditActor } from '../../common/audit';
import { pageResult } from '../../common/pagination';
import { Prices } from '../site/prices';
import { TranslationStore } from '../content/translation-store';
import { Products } from './products';
import {
  ProductSkuInputDto,
  ProductSkuPatchDto,
  StockAdjustDto,
  InventoryQueryDto,
} from './product.dto';
import { ProductSpec, specKey } from './specs';
@Injectable()
export class ProductSkus {
  constructor(
    private readonly db: Db,
    private readonly products: Products,
    private readonly prices: Prices,
    private readonly audit: Audit,
    private readonly changes: TranslationStore,
  ) {}
  async list(productId: string) {
    const product = await this.products.row(productId);
    return this.db.client.productSku.findMany({
      where: { productId: product.id },
      orderBy: [{ sort: 'asc' }, { id: 'asc' }],
    });
  }
  private async product(tx: Prisma.TransactionClient, id: string) {
    const row = await this.products.row(id, tx, true);
    if (row.deletedAt) throw new BizException('INVALID_STATE_TRANSITION');
    return row;
  }
  private async sku(tx: Prisma.TransactionClient, productId: string, id: string) {
    await tx.$queryRaw`SELECT id FROM product_skus WHERE id=${id} FOR UPDATE`;
    const row = await tx.productSku.findFirst({ where: { id, productId } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  private async recalculate(tx: Prisma.TransactionClient, product: Product, actor: AuditActor) {
    const enabled = await tx.productSku.findMany({
      where: { productId: product.id, enabled: true },
      select: { priceBase: true },
    });
    if (product.status === 'ON_SALE' && !enabled.length)
      throw new BizException('INVALID_STATE_TRANSITION');
    return tx.product.update({
      where: { id: product.id },
      data: {
        minPriceBase: enabled.length ? Math.min(...enabled.map((s) => s.priceBase)) : 0,
        version: { increment: 1 },
        updatedBy: actor.adminId,
      },
    });
  }
  async save(
    productId: string,
    input: ProductSkuInputDto | ProductSkuPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    const data = Object.fromEntries(
      Object.entries(input).filter(([k, v]) => k !== 'version' && v !== undefined),
    );
    if (Object.values(data).some((v) => v === null)) throw new BizException('VALIDATION_FAILED');
    await this.prices.validate(input.priceBase, input.priceOverrides);
    let result;
    try {
      result = await this.db.client.$transaction(
        async (tx) => {
          const product = await this.product(tx, productId),
            old = id ? await this.sku(tx, product.id, id) : null;
          if (old && old.version !== (input as ProductSkuPatchDto).version)
            throw new BizException('VERSION_CONFLICT', 409, { version: old.version });
          const values = (input.specValues ?? old?.specValues) as Record<string, string>;
          const key = specKey(product.specs as unknown as ProductSpec[], values);
          const row = old
            ? await tx.productSku.update({
                where: { id: old.id },
                data: { ...data, specKey: key, version: { increment: 1 } },
              })
            : await tx.productSku.create({
                data: {
                  ...data,
                  id: ulid(),
                  productId: product.id,
                  specKey: key,
                  stock: 0,
                } as Prisma.ProductSkuCreateInput,
              });
          const updated = await this.recalculate(tx, product, actor);
          await this.audit.write(
            {
              ...actor,
              action: old ? 'product-sku.update' : 'product-sku.create',
              resourceType: 'product_skus',
              resourceId: row.id,
              before: old ?? undefined,
              after: row,
            },
            tx,
          );
          return { row, product: updated };
        },
        { isolationLevel: 'ReadCommitted' },
      );
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002')
        throw new BizException('VALIDATION_FAILED', 400, [
          {
            field: 'skuCode/specValues',
            message: 'SKU code or specification combination already exists',
          },
        ]);
      throw e;
    }
    await this.changes.changed('PRODUCT', result.product);
    return result.row;
  }
  async remove(productId: string, id: string, actor: AuditActor) {
    const product = await this.db.client.$transaction(
      async (tx) => {
        const parent = await this.product(tx, productId),
          old = await this.sku(tx, parent.id, id);
        // Historical orders and stock movements must retain a resolvable SKU.
        if (
          (await tx.orderItem.count({ where: { skuId: old.id } })) ||
          (await tx.inventoryLog.count({ where: { skuId: old.id } }))
        )
          throw new BizException('INVALID_STATE_TRANSITION');
        await tx.productSku.delete({ where: { id: old.id } });
        const updated = await this.recalculate(tx, parent, actor);
        await this.audit.write(
          {
            ...actor,
            action: 'product-sku.delete',
            resourceType: 'product_skus',
            resourceId: old.id,
            before: old,
          },
          tx,
        );
        return updated;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changes.changed('PRODUCT', product);
  }
  async adjust(id: string, input: StockAdjustDto, actor: AuditActor, key?: string) {
    if (!input.remark.trim()) throw new BizException('VALIDATION_FAILED');
    if (
      key !== undefined &&
      !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(key)
    )
      throw new BizException('VALIDATION_FAILED');
    const found = await this.db.client.productSku.findUnique({ where: { id } });
    if (!found) throw new BizException('NOT_FOUND');
    const result = await this.db.client.$transaction(
      async (tx) => {
        const product = await this.product(tx, found.productId),
          old = await this.sku(tx, product.id, id),
          stock = old.stock + input.delta;
        if (key) {
          const previous = await tx.inventoryLog.findFirst({
            where: { skuId: id, adminId: actor.adminId, adjustmentKey: key },
          });
          if (previous) {
            if (previous.delta !== input.delta || previous.remark !== input.remark)
              throw new BizException('IDEMPOTENCY_CONFLICT');
            return { stock: previous.stockAfter, product };
          }
        }
        if (stock < 0) throw new BizException('OUT_OF_STOCK');
        if (stock > 2147483647) throw new BizException('VALIDATION_FAILED');
        const row = await tx.productSku.update({
          where: { id: old.id },
          data: { stock, version: { increment: 1 } },
        });
        await tx.inventoryLog.create({
          data: {
            id: ulid(),
            skuId: row.id,
            delta: input.delta,
            stockAfter: stock,
            reason: 'ADMIN_ADJUST',
            adjustmentKey: key,
            adminId: actor.adminId,
            remark: input.remark,
          },
        });
        const updated = await tx.product.update({
          where: { id: product.id },
          data: { version: { increment: 1 }, updatedBy: actor.adminId },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'inventory.adjust',
            resourceType: 'product_skus',
            resourceId: row.id,
            before: { stock: old.stock },
            after: { stock, delta: input.delta, remark: input.remark },
          },
          tx,
        );
        return { stock, product: updated };
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.changes.changed('PRODUCT', result.product);
    return { stock: result.stock };
  }
  async logs(q: InventoryQueryDto) {
    const skus = q.productId
      ? await this.db.client.productSku.findMany({
          where: { productId: q.productId },
          select: { id: true },
        })
      : null;
    const where: Prisma.InventoryLogWhereInput = {
      reason: q.reason,
      ...(q.skuId ? { skuId: q.skuId } : {}),
      ...(skus ? { AND: [{ skuId: { in: skus.map((s) => s.id) } }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.client.inventoryLog.findMany({
        where,
        omit: { adjustmentKey: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.inventoryLog.count({ where }),
    ]);
    return pageResult(rows, total, q);
  }
}
