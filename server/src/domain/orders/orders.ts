import { Env } from '../../config/env';
import { requireOrderIntake } from './intake';
import { acquisitionCode } from '../marketing/sources';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Order, Prisma, StatusLogActorType } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { HttpRequest, validationPipe } from '../../common/http';
import { nextNumber } from '../../common/concurrency';
import { RateLimit } from '../../common/redis-tools';
import { resolveText } from '../../common/i18n';
import { pageResult, parseSort } from '../../common/pagination';
import { lockAccount } from '../auth/account-state';
import { Verification } from '../auth/verification';
import { Consents } from '../auth/consents';
import { Settings } from '../site/settings';
import { Notifications } from '../notifications/notifications';
import { CustomerServices } from '../content/customer-services';
import { ContentPresentation } from '../content/presentation';
import { TranslationStore } from '../content/translation-store';
import { Addresses } from './addresses';
import { confirmOrder } from './confirmation';
import { OrderQuotes, OrderConfig } from './quotes';
import {
  BankTransferDto,
  OrderInputDto,
  OrderAddressDto,
  OrderAddressIdDto,
  OrderContactDto,
  OrderQueryDto,
} from './order.dto';
import { AuditActor } from '../../common/audit';
export type OrderActor = {
  type: 'ADMIN' | 'USER' | 'SYSTEM';
  id: string | null;
  sessionId?: string;
  audit?: AuditActor;
};
@Injectable()
export class Orders {
  constructor(
    private readonly db: Db,
    private readonly quotes: OrderQuotes,
    private readonly addresses: Addresses,
    private readonly verification: Verification,
    private readonly consents: Consents,
    private readonly settings: Settings,
    private readonly notifications: Notifications,
    private readonly cs: CustomerServices,
    private readonly presentation: ContentPresentation,
    private readonly changes: TranslationStore,
    private readonly rate: RateLimit,
    private readonly env: Env,
  ) {}
  async view(row: Order, lang: string, admin = false, detail = false) {
    const [items, locales, logs, config, customerServices] = await Promise.all([
      this.db.client.orderItem.findMany({ where: { orderId: row.id }, orderBy: { id: 'asc' } }),
      this.db.client.locale.findMany(),
      this.db.client.statusLog.findMany({
        where: { entityType: 'ORDER', entityId: row.id },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.settings.get<OrderConfig>('order.config'),
      this.cs.list('SHOP', lang),
    ]);
    const products = await this.db.client.product.findMany({
      where: { id: { in: items.map((i) => i.productId) } },
      select: { id: true, slug: true },
    });
    const timeline = (publicOnly: boolean) =>
      logs.map((l) => ({
        status: l.toStatus,
        action: l.action,
        at: l.createdAt,
        remark: publicOnly && ['MARK_PAID', 'REFUND'].includes(l.action) ? null : l.remark,
      }));
    const payable =
      row.status === 'AWAITING_PAYMENT' &&
      row.paymentDeadlineAt &&
      row.paymentDeadlineAt > new Date();
    const value = {
      paymentRoute: row.paymentRoute,
      bankTransfer:
        detail &&
        payable &&
        row.paymentRoute === 'BANK_TRANSFER' &&
        config.bankTransferEnabled &&
        config.mode !== 'CONTACT_ONLY'
          ? (row.bankTransfer as unknown as BankTransferDto | null)
          : null,
      orderNo: row.orderNo,
      status: row.status,
      items: await Promise.all(
        items.map(async (i) => ({
          productSlug: products.find((p) => p.id === i.productId)?.slug ?? '',
          productName: resolveText(i.productName, lang, locales).value,
          specText: resolveText(i.specText, lang, locales).value,
          image: await this.presentation.image(i.imageFileId, lang, locales),
          unitPriceBase: i.unitPriceBase,
          quantity: i.quantity,
          subtotalBase: i.subtotalBase,
        })),
      ),
      subtotalBase: row.subtotalBase,
      shippingFeeBase: row.shippingFeeBase,
      totalBase: row.totalBase,
      display: { currency: row.displayCurrency, total: row.displayTotal },
      contact: row.contact as unknown as OrderContactDto,
      shipping: row.shipping as unknown as OrderAddressDto,
      buyerRemark: row.buyerRemark,
      paymentDeadlineAt: row.paymentDeadlineAt,
      paymentInstructions:
        payable && (!row.paymentRoute || row.paymentRoute === 'OFFLINE_CONFIRM')
          ? resolveText(config.paymentInstructions, lang, locales).value
          : null,
      paidAmount:
        row.paidAmount !== null && row.paidCurrency
          ? { amount: row.paidAmount, currency: row.paidCurrency }
          : null,
      paidAt: row.paidAt,
      shippingCarrier: row.shippingCarrier,
      trackingNo: row.trackingNo,
      shippedAt: row.shippedAt,
      completedAt: row.completedAt,
      cancelledAt: row.cancelledAt,
      cancelReason: row.cancelReason,
      refundAmount:
        row.refundAmount !== null && row.paidCurrency
          ? { amount: row.refundAmount, currency: row.paidCurrency }
          : null,
      refundedAt: row.refundedAt,
      createdAt: row.createdAt,
      timeline: timeline(true),
      customerServices,
    };
    if (!admin) return value;
    const user = await this.db.client.user.findUniqueOrThrow({
      where: { id: row.userId },
      select: { id: true, nickname: true },
    });
    return {
      ...value,
      id: row.id,
      user,
      adminRemark: row.adminRemark,
      paymentMethod: row.paymentMethod,
      paymentRemark: row.paymentRemark,
      paidAmountBase: row.paidAmountBase,
      refundAmountBase: row.refundAmountBase,
      restocked: row.restocked,
      statusLogs: timeline(false),
    };
  }
  async detail(key: string, lang: string, userId?: string) {
    const row = await this.db.client.order.findFirst({
      where: userId ? { orderNo: key, userId } : { id: key },
    });
    if (!row) throw new BizException('NOT_FOUND');
    return this.view(row, lang, !userId, true);
  }
  filter(q: OrderQueryDto, userId?: string): Prisma.OrderWhereInput {
    const date = (s: string, end = false) =>
      /^\d{4}-\d{2}-\d{2}$/.test(s)
        ? new Date(s + (end ? 'T23:59:59.999+08:00' : 'T00:00:00+08:00'))
        : new Date(s);
    if (
      (q.from && q.from.length > 10 && !/(Z|[+-]\d{2}:\d{2})$/.test(q.from)) ||
      (q.to && q.to.length > 10 && !/(Z|[+-]\d{2}:\d{2})$/.test(q.to)) ||
      (q.from && q.to && date(q.from) > date(q.to, true))
    )
      throw new BizException('VALIDATION_FAILED');
    return {
      userId,
      status: q.status,
      paymentMethod: q.paymentMethod,
      ...(q.from || q.to
        ? {
            createdAt: {
              gte: q.from ? date(q.from) : undefined,
              lte: q.to ? date(q.to, true) : undefined,
            },
          }
        : {}),
      ...(q.q
        ? {
            OR: [
              { orderNo: { contains: q.q } },
              { shipping: { path: '$.receiverName', string_contains: q.q } },
              { shipping: { path: '$.phone.number', string_contains: q.q } },
              { contact: { path: '$.email', string_contains: q.q } },
            ],
          }
        : {}),
    };
  }
  async list(q: OrderQueryDto, lang: string, userId?: string) {
    const where = this.filter(q, userId),
      [rows, total] = await Promise.all([
        this.db.client.order.findMany({
          where,
          orderBy: parseSort(q.sort, ['createdAt', 'paidAt'], '-createdAt'),
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        this.db.client.order.count({ where }),
      ]);
    return pageResult(await Promise.all(rows.map((r) => this.view(r, lang, !userId))), total, q);
  }
  async log(
    tx: Prisma.TransactionClient,
    row: Order,
    from: string | null,
    action: string,
    actorType: StatusLogActorType,
    actorId: string | null,
    remark?: string,
  ) {
    await tx.statusLog.create({
      data: {
        id: ulid(),
        entityType: 'ORDER',
        entityId: row.id,
        fromStatus: from,
        toStatus: row.status,
        action,
        actorType,
        actorId,
        remark,
      },
    });
  }
  async locked(tx: Prisma.TransactionClient, id: string, actor: OrderActor) {
    const row = await tx.order.findUnique({ where: { id } });
    if (!row || (actor.type === 'USER' && row.userId !== actor.id))
      throw new BizException('NOT_FOUND');
    await tx.$queryRaw`SELECT id FROM users WHERE id=${row.userId} FOR UPDATE`;
    if (actor.type === 'USER')
      await lockAccount(tx, row.userId, { active: true, sessionId: actor.sessionId });
    await tx.$queryRaw`SELECT id FROM orders WHERE id=${row.id} FOR UPDATE`;
    return tx.order.findUniqueOrThrow({ where: { id: row.id } });
  }
  async changed(orderId: string) {
    const items = await this.db.client.orderItem.findMany({
      where: { orderId },
      select: { productId: true },
    });
    for (const id of new Set(items.map((i) => i.productId))) {
      const product = await this.db.client.product.findUnique({ where: { id } });
      if (product) await this.changes.changed('PRODUCT', product);
    }
  }
  async notify(tx: Prisma.TransactionClient, row: Order, key: string, admin = false) {
    const [user, locales, currency, config] = await Promise.all([
      tx.user.findUniqueOrThrow({ where: { id: row.userId } }),
      tx.locale.findMany(),
      tx.currency.findUniqueOrThrow({ where: { code: row.displayCurrency } }),
      this.settings.get<OrderConfig>('order.config', tx),
    ]);
    const settleCny = row.paymentRoute === 'BANK_TRANSFER' || row.paymentRoute === 'ONLINE_PAYMENT';
    const params = {
      no: row.orderNo,
      orderNo: row.orderNo,
      amount: new Intl.NumberFormat(user.locale, {
        style: 'currency',
        currency: settleCny ? 'CNY' : currency.code,
      }).format(settleCny ? row.totalBase / 100 : row.displayTotal / 10 ** currency.exponent),
      paymentInstructions:
        !row.paymentRoute || row.paymentRoute === 'OFFLINE_CONFIRM'
          ? resolveText(config.paymentInstructions, user.locale, locales).value
          : user.locale.startsWith('zh')
            ? '请到「我的订单」查看付款详情。'
            : 'See My orders for payment details.',
      paymentDeadlineAt: row.paymentDeadlineAt
        ? new Intl.DateTimeFormat(user.locale, {
            timeZone: 'Asia/Shanghai',
            dateStyle: 'medium',
            timeStyle: 'short',
          }).format(row.paymentDeadlineAt)
        : '',
      carrier: row.shippingCarrier ?? '',
      trackingNo: row.trackingNo ?? '',
      reason: row.cancelReason ?? '',
      link: '/me/orders/' + row.orderNo,
    };
    await this.notifications.user(key, user, params, tx);
    if (admin)
      for (const email of config.adminNotifyEmails)
        await this.notifications.send(
          'ADMIN_NEW_ORDER',
          'EMAIL',
          email,
          'zh-CN',
          params,
          undefined,
          undefined,
          tx,
        );
  }
  async create(input: OrderInputDto, req: HttpRequest, lang: string) {
    requireOrderIntake(this.env.get('ORDER_INTAKE_CLOSED'), 'ORDER');
    await this.quotes.config();
    const p = req.principal!;
    await this.rate.submission('order', p.id);
    await this.verification.target('SMS', input.contact.phone);
    const shipping = (await validationPipe().transform(input.shipping, {
      type: 'body',
      metatype: 'addressId' in input.shipping ? OrderAddressIdDto : OrderAddressDto,
    })) as OrderAddressIdDto | OrderAddressDto;
    if (!('addressId' in shipping)) await this.addresses.validate(shipping);
    const row = await this.db.client.$transaction(
      async (tx) => {
        await lockAccount(tx, p.id, { active: true, sessionId: p.sessionId });
        if ((await this.consents.pending(p.id, lang, tx)).length)
          throw new BizException('CONSENT_REQUIRED');
        const result = await this.quotes.calculate(input, lang, tx, true);
        const bad = result.entries.filter((e) => e.view.issue);
        if (bad.length)
          throw new BizException(
            bad.some((e) => e.view.issue === 'UNAVAILABLE')
              ? 'PRODUCT_UNAVAILABLE'
              : 'OUT_OF_STOCK',
            422,
            {
              items: bad.map((e) => ({
                skuId: e.view.skuId,
                issue: e.view.issue,
                availableStock: e.sku?.stock ?? 0,
              })),
            },
          );
        if (
          result.quote.subtotalBase !== input.expectedSubtotalBase ||
          result.quote.shippingFeeBase !== (input.expectedShippingFeeBase ?? null)
        )
          throw new BizException('PRICE_CHANGED', 409, result.quote);
        const routes = result.quote.paymentRoutes;
        const paymentRoute = input.paymentRoute ?? (routes.length === 1 ? routes[0] : undefined);
        if (!paymentRoute || !routes.includes(paymentRoute))
          throw new BizException('FEATURE_DISABLED', 409, {
            reason: 'ORDER_PAYMENT_ROUTE_UNAVAILABLE',
          });
        let address: OrderAddressDto;
        if ('addressId' in shipping) {
          const saved = await tx.userAddress.findFirst({
            where: { id: shipping.addressId, userId: p.id },
          });
          if (!saved) throw new BizException('NOT_FOUND');
          const { id: _id, isDefault: _isDefault, ...value } = this.addresses.view(saved);
          void _id;
          void _isDefault;
          address = value;
        } else {
          address = shipping;
          if (input.saveAddress) await this.addresses.createInTransaction(tx, p.id, address);
        }
        const row = await tx.order.create({
          data: {
            sourceCode: await acquisitionCode(tx, req),
            id: ulid(),
            orderNo: await nextNumber(tx, 'order', new Date()),
            userId: p.id,
            status: 'PENDING_CONFIRM',
            paymentRoute,
            subtotalBase: result.quote.subtotalBase,
            shippingFeeBase: 0,
            discountBase: 0,
            totalBase: result.quote.subtotalBase,
            displayCurrency: input.displayCurrency,
            displayTotal: result.quote.display.subtotal,
            rateSnapshotId: result.quote.rateSnapshotId,
            contact: {
              name: input.contact.name,
              phone: { ...input.contact.phone },
              email: input.contact.email?.toLowerCase() ?? null,
            },
            shipping: JSON.parse(JSON.stringify(address)) as Prisma.InputJsonValue,
            buyerRemark: input.buyerRemark,
            stockLocked: false,
            restocked: false,
            locale: lang,
          },
        });
        await tx.orderItem.createMany({
          data: result.entries.map((e) => ({
            id: ulid(),
            orderId: row.id,
            productId: e.product!.id,
            skuId: e.sku!.id,
            productName: e.product!.name as Prisma.InputJsonValue,
            specText: e.specText,
            imageFileId: e.imageFileId,
            unitPriceBase: e.sku!.priceBase,
            quantity: e.view.quantity,
            subtotalBase: e.view.subtotalBase,
          })),
        });
        await this.log(tx, row, null, 'SUBMIT', 'USER', p.id);
        if (result.quote.shippingFeeBase !== null) {
          const data = await confirmOrder(
            tx,
            row,
            { type: 'SYSTEM', id: null },
            result.config,
            result.quote.shippingFeeBase,
          );
          const confirmed = await tx.order.update({ where: { id: row.id }, data });
          await this.log(tx, confirmed, row.status, 'CONFIRM', 'SYSTEM', null);
          await this.notify(tx, confirmed, 'ORDER_CONFIRMED', true);
          return confirmed;
        }
        await this.notify(tx, row, 'ORDER_SUBMITTED', true);
        return row;
      },
      { isolationLevel: 'ReadCommitted', timeout: 15000 },
    );
    if (row.stockLocked) await this.changed(row.id);
    return this.view(row, lang);
  }
}
