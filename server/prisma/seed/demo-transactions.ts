import {
  PrismaClient,
  Prisma,
  RegistrationStatus,
  OrderStatus,
} from '../../src/generated/prisma/client';
import { nextNumber } from '../../src/common/concurrency';
import { demoId } from './demo-assets';
export async function seedDemoTransactions(db: PrismaClient, now: Date) {
  const snapshot = await db.exchangeRateSnapshot.findFirstOrThrow({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }),
    event = await db.event.findUnique({ where: { slug: 'demo-future-online-demo' } });
  const users = await Promise.all(
    ['approved', 'pending', 'minor'].map((kind) =>
      db.user.findUnique({ where: { id: demoId('user:' + kind) } }),
    ),
  );
  const ago = (days: number) => new Date(+now - days * 86400000);
  if (event && event.status === 'PUBLISHED' && !event.deletedAt)
    for (const [index, status] of (
      [
        'SUBMITTED',
        'AWAITING_PAYMENT',
        'CONFIRMED',
        'REJECTED',
        'CANCELLED',
        'REFUNDED',
      ] as RegistrationStatus[]
    ).entries()) {
      const user = users[index % users.length];
      if (!user || user.status !== 'ACTIVE') continue;
      await db.$transaction(async (tx) => {
        const id = demoId('registration:' + status);
        if (await tx.registration.findUnique({ where: { id } })) return;
        const active = ['SUBMITTED', 'AWAITING_PAYMENT', 'CONFIRMED'].includes(status),
          teamName = '演示乐团 ' + status;
        if (
          active &&
          (await tx.registration.count({ where: { activeKey: `EVENT:${event.id}:${user.id}` } }))
        )
          return;
        const member = await tx.membership.findFirst({
            where: {
              userId: user.id,
              status: 'APPROVED',
              validFrom: { lte: now },
              OR: [{ validTo: null }, { validTo: { gt: now } }],
            },
          }),
          price = event.priceBase ?? 100000;
        const level = member
            ? await tx.membershipLevel.findUniqueOrThrow({ where: { id: member.levelId } })
            : null,
          rate = member ? (event.memberDiscountRate ?? level?.registrationDiscountRate) : null,
          amount = Math.round(price * (rate ? Number(rate) : 1));
        const paid = ['CONFIRMED', 'REFUNDED'].includes(status),
          approved = ['AWAITING_PAYMENT', 'CONFIRMED', 'REFUNDED'].includes(status);
        await tx.registration.create({
          data: {
            id,
            no: await nextNumber(tx, 'registration', now),
            targetType: 'EVENT',
            targetId: event.id,
            userId: user.id,
            teamName,
            teamNameKey: teamName.toLowerCase(),
            organization: '开发演示',
            country: 'CN',
            city: '上海',
            leaderName: '演示领队',
            leaderPhoneCountryCode: '+86',
            leaderPhone: '13800000000',
            leaderEmail: user.email ?? 'demo@example.test',
            memberCount: 30,
            needInvitationLetter: false,
            attachments: [],
            memberNo: member?.memberNo,
            membershipId: member?.id,
            quote: {
              feeUnit: 'PER_TEAM',
              unitPriceBase: price,
              quantity: 1,
              subtotalBase: price,
              discountRate: rate ? Number(rate) : null,
              discountSource: rate ? 'OWN' : 'NONE',
              finalBase: amount,
              display: { currency: 'CNY', amount },
              rateSnapshotId: snapshot.id,
              rateUpdatedAt: snapshot.asOf.toISOString(),
            },
            status,
            activeKey: active ? `EVENT:${event.id}:${user.id}` : null,
            teamActiveKey: active ? `EVENT:${event.id}:${teamName.toLowerCase()}` : null,
            approvedAt: approved ? ago(2) : null,
            paymentDeadlineAt: status === 'AWAITING_PAYMENT' ? new Date(+now + 7 * 86400000) : null,
            ...(paid
              ? {
                  paidAmount: amount,
                  paidCurrency: 'CNY',
                  paidAmountBase: amount,
                  paymentMethod: 'BANK_TRANSFER',
                  paidAt: ago(1),
                }
              : {}),
            ...(status === 'REFUNDED'
              ? {
                  refundAmount: amount,
                  refundAmountBase: amount,
                  refundRemark: '开发演示退款',
                  refundedAt: now,
                }
              : {}),
            rejectReason: status === 'REJECTED' ? '请补充演示资料' : null,
            cancelReason: status === 'CANCELLED' ? '开发演示取消' : null,
            cancelledBy: status === 'CANCELLED' ? 'USER' : null,
            remark: '开发演示记录，不代表真实报名或交易',
            locale: 'zh-CN',
            submittedAt: ago(3),
          },
        });
        await tx.statusLog.create({
          data: {
            id: demoId('registration-log:' + status),
            entityType: 'REGISTRATION',
            entityId: id,
            toStatus: status,
            action: 'DEMO_SEED',
            actorType: 'SYSTEM',
            remark: 'Development demo fixture',
          },
        });
      });
    }
  const product = await db.product.findFirst({
    where: { id: { startsWith: '0000000000' }, status: 'ON_SALE', deletedAt: null },
    orderBy: { id: 'asc' },
  });
  if (!product || !users[0] || users[0].status !== 'ACTIVE') return;
  const sku = await db.productSku.findFirst({
    where: { productId: product.id, enabled: true },
    orderBy: { id: 'asc' },
  });
  if (!sku) return;
  for (const status of [
    'PENDING_CONFIRM',
    'AWAITING_PAYMENT',
    'PAID',
    'SHIPPED',
    'COMPLETED',
    'CANCELLED',
    'REFUNDED',
  ] as OrderStatus[])
    await db.$transaction(async (tx) => {
      const id = demoId('order:' + status);
      if (await tx.order.findUnique({ where: { id } })) return;
      await tx.$queryRaw`SELECT id FROM products WHERE id=${product.id} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM product_skus WHERE id=${sku.id} FOR UPDATE`;
      const current = await tx.productSku.findUniqueOrThrow({ where: { id: sku.id } }),
        locked = ['AWAITING_PAYMENT', 'PAID', 'SHIPPED', 'COMPLETED'].includes(status),
        paid = ['PAID', 'SHIPPED', 'COMPLETED', 'REFUNDED'].includes(status),
        shipped = ['SHIPPED', 'COMPLETED'].includes(status);
      if (locked && current.stock < 1) return;
      const unit = current.priceBase,
        shipping = locked || paid ? 1000 : 0,
        total = unit + shipping;
      await tx.order.create({
        data: {
          id,
          orderNo: await nextNumber(tx, 'order', now),
          userId: users[0]!.id,
          status,
          subtotalBase: unit,
          shippingFeeBase: shipping,
          discountBase: 0,
          totalBase: total,
          displayCurrency: 'CNY',
          displayTotal: total,
          rateSnapshotId: snapshot.id,
          contact: {
            name: '演示买家',
            phone: { countryCode: '+86', number: '13800000000' },
            email: users[0]!.email,
          },
          shipping: {
            receiverName: '演示收货人',
            phone: { countryCode: '+86', number: '13800000000' },
            country: 'CN',
            province: '上海',
            city: '上海',
            addressLine: '开发演示地址，请勿发货',
          },
          buyerRemark: '开发演示记录，不代表真实订单',
          stockLocked: locked,
          confirmedAt: locked || paid ? ago(2) : null,
          paymentDeadlineAt: status === 'AWAITING_PAYMENT' ? new Date(+now + 3 * 86400000) : null,
          ...(paid
            ? {
                paymentMethod: 'BANK_TRANSFER',
                paidAmount: total,
                paidAmountBase: total,
                paidCurrency: 'CNY',
                paidAt: ago(1),
              }
            : {}),
          ...(shipped
            ? { shippingCarrier: '演示物流', trackingNo: 'DEMO-TRACK', shippedAt: ago(1) }
            : {}),
          completedAt: status === 'COMPLETED' ? now : null,
          cancelledAt: status === 'CANCELLED' ? now : null,
          cancelReason: status === 'CANCELLED' ? '开发演示取消' : null,
          cancelledBy: status === 'CANCELLED' ? 'USER' : null,
          ...(status === 'REFUNDED'
            ? {
                refundAmount: total,
                refundAmountBase: total,
                refundedAt: now,
                refundRemark: '开发演示退款',
              }
            : {}),
          restocked: status === 'REFUNDED',
          locale: 'zh-CN',
        },
      });
      await tx.orderItem.create({
        data: {
          id: demoId('order-item:' + status),
          orderId: id,
          productId: product.id,
          skuId: sku.id,
          productName: product.name as Prisma.InputJsonValue,
          specText: { 'zh-CN': '演示规格', en: 'Demo option' },
          imageFileId: (product.images as string[])[0] ?? null,
          unitPriceBase: unit,
          quantity: 1,
          subtotalBase: unit,
        },
      });
      if (locked) {
        await tx.productSku.update({
          where: { id: sku.id },
          data: { stock: { decrement: 1 }, version: { increment: 1 } },
        });
        await tx.inventoryLog.create({
          data: {
            id: demoId('order-stock:' + status),
            skuId: sku.id,
            delta: -1,
            stockAfter: current.stock - 1,
            reason: 'ORDER_CONFIRM',
            refType: 'ORDER',
            refId: id,
            remark: 'Development demo fixture',
          },
        });
      }
      if (['PAID', 'SHIPPED', 'COMPLETED'].includes(status))
        await tx.product.update({
          where: { id: product.id },
          data: { salesCount: { increment: 1 } },
        });
      await tx.statusLog.create({
        data: {
          id: demoId('order-log:' + status),
          entityType: 'ORDER',
          entityId: id,
          toStatus: status,
          action: 'DEMO_SEED',
          actorType: 'SYSTEM',
          remark: 'Development demo fixture',
        },
      });
    });
}
