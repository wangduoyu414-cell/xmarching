import { clock, cn, state, subject, type Tx, type Selection } from './row';

export async function commerceRows(
  tx: Tx,
  scene: 'product' | 'drive' | 'order' | 'finance',
  q: Selection,
) {
  switch (scene) {
    case 'product':
      return (
        await tx.product.findMany({
          ...q,
          where: { ...q.where, deletedAt: null },
          select: {
            id: true,
            version: true,
            name: true,
            status: true,
            updatedAt: true,
            images: true,
          },
        })
      ).map((r) => {
        const count = Array.isArray(r.images) ? r.images.length : 0;
        return subject(
          r,
          cn(r.name),
          state(r.status) + ' · 图片 ' + count + ' 张',
          (count ? '核对主图和选项。' : '补充商品展示图。') + '复核规格、库存和销售状态。',
        );
      });
    case 'order':
      return (
        await tx.order.findMany({
          ...q,
          select: {
            id: true,
            orderNo: true,
            updatedAt: true,
            status: true,
            paymentDeadlineAt: true,
            paidAt: true,
            shippedAt: true,
            refundedAt: true,
          },
        })
      ).map((r) => {
        const expired =
          r.status === 'AWAITING_PAYMENT' &&
          r.paymentDeadlineAt &&
          r.paymentDeadlineAt <= new Date();
        return subject(
          r,
          '订单 ' + r.orderNo,
          state(r.status) +
            (expired ? ' · 已过付款截止时间' : '') +
            (r.paidAt ? ' · 有收款记录' : '') +
            (r.shippedAt ? ' · 有发货记录' : ''),
          expired
            ? '核对渠道关单状态，避免重复收款。'
            : r.status === 'PAID'
              ? '核对到账和库存后安排发货。'
              : r.refundedAt
                ? '核对退款回执及库存回补。'
                : '核对订单状态和履约记录。',
        );
      });
    case 'drive':
      return (
        await tx.driveOrder.findMany({
          ...q,
          select: {
            id: true,
            updatedAt: true,
            status: true,
            sizeMiB: true,
            expiresAt: true,
            expiryFailures: true,
            expiryRetryAt: true,
          },
        })
      ).map((r) =>
        subject(
          r,
          '容量包 · ' + r.id.slice(-6),
          state(r.status) +
            ' · ' +
            r.sizeMiB +
            ' MiB · 失败 ' +
            r.expiryFailures +
            ' 次' +
            (r.expiresAt ? ' · 到期 ' + clock(r.expiresAt) : ''),
          r.expiryRetryAt
            ? '下次重试 ' + clock(r.expiryRetryAt) + '，复核渠道回执后再处理。'
            : '核对容量包有效期和订单状态。',
        ),
      );
    case 'finance':
      return (
        await tx.payment.findMany({
          ...q,
          select: {
            id: true,
            updatedAt: true,
            businessType: true,
            status: true,
            exception: true,
            refundedAt: true,
            paidAt: true,
            retryAfter: true,
          },
        })
      ).map((r) =>
        subject(
          r,
          '支付记录 · ' + r.id.slice(-6),
          state(r.status) +
            ' · ' +
            r.businessType +
            (r.exception ? ' · 渠道异常' : '') +
            (r.refundedAt ? ' · 有退款记录' : ''),
          r.exception
            ? '核对异常回执和业务状态，交财务复核。'
            : r.status === 'REFUNDING'
              ? '先查退款回执，避免重复申请。'
              : r.refundedAt
                ? '核对退款回执、原交易和业务冲销。'
                : '逐笔核对业务单、到账状态和渠道流水。',
        ),
      );
  }
}
