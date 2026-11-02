import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { BizException } from '../../common/errors/biz.exception';
import { exportTime, workbook } from '../../common/exports';
import { resolveText } from '../../common/i18n';
import { Orders } from './orders';
import { OrderQueryDto, OrderAddressDto, OrderContactDto } from './order.dto';
@Injectable()
export class OrderReports {
  constructor(
    private readonly db: Db,
    private readonly orders: Orders,
  ) {}
  async export(q: OrderQueryDto, lang: string) {
    const rows = await this.db.client.order.findMany({
      where: this.orders.filter(q),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50001,
    });
    if (rows.length > 50000) throw new BizException('EXPORT_TOO_LARGE');
    const [items, locales, currencies] = await Promise.all([
      this.db.client.orderItem.findMany({
        where: { orderId: { in: rows.map((r) => r.id) } },
        orderBy: { id: 'asc' },
      }),
      this.db.client.locale.findMany(),
      this.db.client.currency.findMany(),
    ]);
    const groups = new Map<string, typeof items>();
    for (const i of items) {
      const list = groups.get(i.orderId) ?? [];
      list.push(i);
      groups.set(i.orderId, list);
    }
    const money = (n: number | null, currency: string | null) =>
      n === null || !currency
        ? ''
        : currency +
          ' ' +
          (n / 10 ** (currencies.find((c) => c.code === currency)?.exponent ?? 2)).toFixed(
            currencies.find((c) => c.code === currency)?.exponent ?? 2,
          );
    const headers =
      lang === 'en'
        ? [
            'Order number',
            'Created',
            'Status',
            'Items',
            'Subtotal (CNY)',
            'Shipping (CNY)',
            'Total (CNY)',
            'Display total',
            'Receiver',
            'Phone',
            'Email',
            'Address',
            'Buyer remark',
            'Paid amount',
            'Paid at',
            'Payment method',
            'Carrier',
            'Tracking number',
            'Shipped at',
            'Refund',
            'Admin remark',
          ]
        : [
            '订单号',
            '下单时间',
            '状态',
            '商品明细（名称 × 数量）',
            '商品小计',
            '运费',
            '合计',
            '展示币种金额',
            '收货人',
            '电话',
            '邮箱',
            '收货地址',
            '买家备注',
            '收款金额与币种',
            '收款时间',
            '收款方式',
            '承运商',
            '运单号',
            '发货时间',
            '退款金额',
            '后台备注',
          ];
    const data = rows.map((r) => {
      const shipping = r.shipping as unknown as OrderAddressDto,
        contact = r.contact as unknown as OrderContactDto;
      return [
        r.orderNo,
        exportTime(r.createdAt),
        r.status,
        (groups.get(r.id) ?? [])
          .map((i) => resolveText(i.productName, lang, locales).value + ' × ' + i.quantity)
          .join('; '),
        (r.subtotalBase / 100).toFixed(2),
        (r.shippingFeeBase / 100).toFixed(2),
        (r.totalBase / 100).toFixed(2),
        money(r.displayTotal, r.displayCurrency),
        shipping.receiverName,
        shipping.phone.countryCode + shipping.phone.number,
        contact.email,
        [
          shipping.country,
          shipping.province,
          shipping.city,
          shipping.district,
          shipping.addressLine,
          shipping.postcode,
        ]
          .filter(Boolean)
          .join(' '),
        r.buyerRemark,
        money(r.paidAmount, r.paidCurrency),
        exportTime(r.paidAt),
        r.paymentMethod,
        r.shippingCarrier,
        r.trackingNo,
        exportTime(r.shippedAt),
        money(r.refundAmount, r.paidCurrency),
        r.adminRemark,
      ];
    });
    return { buffer: await workbook(headers, data), count: rows.length };
  }
}
