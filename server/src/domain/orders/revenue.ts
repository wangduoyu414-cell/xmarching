import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import { resolveText } from '../../common/i18n';
import { redact } from '../../common/logging';
import { exportTime, workbook } from '../../common/exports';
import { pageResult } from '../../common/pagination';
import { businessRange } from '../../common/date-range';
import { OrderContactDto } from './order.dto';
import { MovementQueryDto, MovementDto, RevenueItemDto, RevenueQueryDto } from './revenue.dto';
@Injectable()
export class Revenue {
  constructor(private readonly db: Db) {}
  private tables(q: RevenueQueryDto) {
    return [
      {
        table: 'orders',
        source: 'ORDER',
        status: Prisma.sql`status IN ('PAID','SHIPPED','COMPLETED','REFUNDED')`,
      },
      {
        table: 'registrations',
        source: 'REGISTRATION',
        status: Prisma.sql`status IN ('CONFIRMED','REFUNDED')`,
      },
    ].filter((t) => q.source === 'ALL' || q.source === t.source);
  }
  private range(q: RevenueQueryDto, column: string) {
    const range = businessRange(q),
      col = Prisma.raw(column),
      parts: Prisma.Sql[] = [Prisma.sql`${col} IS NOT NULL`];
    if (range.gte) parts.push(Prisma.sql`${col} >= ${range.gte}`);
    if (range.lt) parts.push(Prisma.sql`${col} < ${range.lt}`);
    if (range.lte) parts.push(Prisma.sql`${col} <= ${range.lte}`);
    return Prisma.join(parts, ' AND ');
  }
  private movements(q: MovementQueryDto) {
    const queries = this.tables(q).flatMap((t) => {
      const col = t.source === 'ORDER' ? Prisma.sql`order_no` : Prisma.sql`no`;
      const currency = q.currency ? Prisma.sql`AND paid_currency=${q.currency}` : Prisma.empty;
      const rows: Prisma.Sql[] = [];
      if (q.direction !== 'REFUND')
        rows.push(
          Prisma.sql`SELECT ${t.source} AS source,${col} AS refNo, paid_at AS movement_at, paid_currency AS currency, paid_amount_base AS paidBase, 0 AS refundBase, paid_amount AS paid, 0 AS refund, 1 AS paidCount FROM ${Prisma.raw(t.table)} WHERE ${t.status} AND ${this.range(q, 'paid_at')} ${currency}`,
        );
      if (q.direction !== 'PAID')
        rows.push(
          Prisma.sql`SELECT ${t.source} AS source,${col} AS refNo, refunded_at AS movement_at, paid_currency AS currency, 0 AS paidBase, refund_amount_base AS refundBase, 0 AS paid, refund_amount AS refund, 0 AS paidCount FROM ${Prisma.raw(t.table)} WHERE ${t.status} AND paid_at IS NOT NULL AND ${this.range(q, 'refunded_at')} ${currency}`,
        );
      return rows;
    });
    return Prisma.join(queries, ' UNION ALL ');
  }
  async totals(q: MovementQueryDto, tx: Prisma.TransactionClient = this.db.client) {
    const rows = await tx.$queryRaw<
      {
        date: string;
        currency: string;
        paidBase: unknown;
        refundBase: unknown;
        paid: unknown;
        refund: unknown;
        paidCount: unknown;
      }[]
    >(
      Prisma.sql`SELECT DATE_FORMAT(DATE_ADD(movement_at,INTERVAL 8 HOUR),${q.groupBy === 'month' ? '%Y-%m' : '%Y-%m-%d'}) AS date, currency, SUM(paidBase) AS paidBase,SUM(refundBase) AS refundBase,SUM(paid) AS paid,SUM(refund) AS refund,SUM(paidCount) AS paidCount FROM (${this.movements(q)}) movements GROUP BY date,currency ORDER BY date,currency`,
    );
    const days = new Map<
        string,
        { date: string; paidBase: number; refundBase: number; netBase: number; paidCount: number }
      >(),
      currencies = new Map<string, { currency: string; paid: number; refund: number }>();
    const summary = {
      paidCount: 0,
      paidBase: 0,
      refundBase: 0,
      netBase: 0,
      byCurrency: [] as { currency: string; paid: number; refund: number }[],
    };
    for (const r of rows) {
      const paid = Number(r.paidBase),
        refund = Number(r.refundBase),
        count = Number(r.paidCount);
      summary.paidCount += count;
      summary.paidBase += paid;
      summary.refundBase += refund;
      const day = days.get(r.date) ?? {
        date: r.date,
        paidBase: 0,
        refundBase: 0,
        netBase: 0,
        paidCount: 0,
      };
      day.paidBase += paid;
      day.refundBase += refund;
      day.paidCount += count;
      day.netBase = day.paidBase - day.refundBase;
      days.set(r.date, day);
      const currency = currencies.get(r.currency) ?? { currency: r.currency, paid: 0, refund: 0 };
      currency.paid += Number(r.paid);
      currency.refund += Number(r.refund);
      currencies.set(r.currency, currency);
    }
    summary.netBase = summary.paidBase - summary.refundBase;
    summary.byCurrency = [...currencies.values()];
    return { summary, series: [...days.values()] };
  }
  private async records(q: RevenueQueryDto, lang: string, take: number, skip: number) {
    const queries = this.tables(q).map(
      (t) =>
        Prisma.sql`SELECT id, ${t.source} AS source, paid_at FROM ${Prisma.raw(t.table)} WHERE ${t.status} AND ${this.range(q, 'paid_at')}`,
    );
    const keys = await this.db.client.$queryRaw<{ id: string; source: string }[]>(
      Prisma.sql`SELECT id,source FROM (${Prisma.join(queries, ' UNION ALL ')}) receipts ORDER BY paid_at DESC,id DESC LIMIT ${take} OFFSET ${skip}`,
    );
    if (take === 50001 && keys.length > 50000) throw new BizException('EXPORT_TOO_LARGE');
    const [orders, registrations, locales] = await Promise.all([
      this.db.client.order.findMany({
        where: { id: { in: keys.filter((k) => k.source === 'ORDER').map((k) => k.id) } },
      }),
      this.db.client.registration.findMany({
        where: { id: { in: keys.filter((k) => k.source === 'REGISTRATION').map((k) => k.id) } },
      }),
      this.db.client.locale.findMany(),
    ]);
    const [items, events] = await Promise.all([
      this.db.client.orderItem.findMany({ where: { orderId: { in: orders.map((o) => o.id) } } }),
      this.db.client.event.findMany({
        where: { id: { in: registrations.map((r) => r.targetId) } },
        select: { id: true, name: true },
      }),
    ]);
    const orderMap = new Map(orders.map((o) => [o.id, o])),
      regMap = new Map(registrations.map((r) => [r.id, r])),
      eventMap = new Map(events.map((e) => [e.id, e]));
    const summaries = new Map<string, string[]>();
    for (const i of items) {
      const list = summaries.get(i.orderId) ?? [];
      list.push(resolveText(i.productName, lang, locales).value + ' × ' + i.quantity);
      summaries.set(i.orderId, list);
    }
    return keys.map((k) => {
      if (k.source === 'ORDER') {
        const r = orderMap.get(k.id)!,
          contact = r.contact as unknown as OrderContactDto;
        return {
          source: k.source,
          refNo: r.orderNo,
          paidAt: r.paidAt!,
          buyerName: contact.name,
          buyerPhoneMasked: String(
            redact(contact.phone.countryCode + contact.phone.number, 'phone'),
          ),
          summary: (summaries.get(r.id) ?? []).join('; '),
          paidAmount: { amount: r.paidAmount!, currency: r.paidCurrency! },
          paidAmountBase: r.paidAmountBase!,
          refundAmountBase: r.refundAmountBase ?? 0,
          status: r.status,
        };
      }
      const r = regMap.get(k.id)!;
      return {
        source: k.source,
        refNo: r.no,
        paidAt: r.paidAt!,
        buyerName: r.leaderName,
        buyerPhoneMasked: String(redact(r.leaderPhoneCountryCode + r.leaderPhone, 'phone')),
        summary:
          resolveText(eventMap.get(r.targetId)?.name, lang, locales).value + ' / ' + r.teamName,
        paidAmount: { amount: r.paidAmount!, currency: r.paidCurrency! },
        paidAmountBase: r.paidAmountBase!,
        refundAmountBase: r.refundAmountBase ?? 0,
        status: r.status,
      };
    }) as RevenueItemDto[];
  }
  private async movementRows(
    tx: Prisma.TransactionClient,
    q: MovementQueryDto,
    take: number,
    offset: number,
  ) {
    const rows = await tx.$queryRaw<MovementDto[]>(
      Prisma.sql`SELECT refNo,source,movement_at AS movementAt,IF(paidCount=1,'PAID','REFUND') AS direction,currency,CAST(paid AS SIGNED)-CAST(refund AS SIGNED) AS amount,CAST(paidBase AS SIGNED)-CAST(refundBase AS SIGNED) AS amountBase FROM (${this.movements(q)}) m ORDER BY movement_at DESC,source,refNo,paidCount DESC LIMIT ${take} OFFSET ${offset}`,
    );
    const currencies = await tx.currency.findMany({ select: { code: true, exponent: true } });
    return rows.map((r) => ({
      ...r,
      amount: Number(r.amount),
      amountBase: Number(r.amountBase),
      exponent: currencies.find((c) => c.code === r.currency)?.exponent ?? 2,
    }));
  }
  async movementView(q: MovementQueryDto) {
    return this.db.client.$transaction(
      async (tx) => {
        const sums = await this.totals(q, tx);
        const [count] = await tx.$queryRaw<{ total: bigint }[]>(
          Prisma.sql`SELECT COUNT(*) AS total FROM (${this.movements(q)}) m`,
        );
        const rows = await this.movementRows(tx, q, q.pageSize, (q.page - 1) * q.pageSize);
        return { ...sums, items: pageResult(rows, Number(count.total), q) };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  async movementExport(q: MovementQueryDto) {
    const rows = await this.movementRows(this.db.client, q, 50001, 0);
    if (rows.length > 50000) throw new BizException('EXPORT_TOO_LARGE');
    const headers =
      q.lang === 'en'
        ? [
            'Source',
            'Reference',
            'Time (UTC+8)',
            'Direction',
            'Currency',
            'Signed amount',
            'Signed CNY',
          ]
        : [
            '来源',
            '单号',
            '发生时间（北京时间）',
            '方向',
            '币种',
            '原币金额（含正负）',
            '折合人民币（含正负）',
          ];
    return {
      count: rows.length,
      buffer: await workbook(
        headers,
        rows.map((r) => [
          r.source,
          r.refNo,
          exportTime(r.movementAt),
          r.direction,
          r.currency,
          r.amount / 10 ** r.exponent,
          r.amountBase / 100,
        ]),
      ),
    };
  }
  async view(q: RevenueQueryDto, lang: string) {
    const [totals, items] = await Promise.all([
      this.totals(q),
      this.records(q, lang, q.pageSize, (q.page - 1) * q.pageSize),
    ]);
    return { ...totals, items: pageResult(items, totals.summary.paidCount, q) };
  }
  async export(q: RevenueQueryDto, lang: string) {
    const rows = await this.records(q, lang, 50001, 0),
      currencies = await this.db.client.currency.findMany();
    const money = (amount: number, code: string) => {
      const exponent = currencies.find((c) => c.code === code)?.exponent ?? 2;
      return code + ' ' + (amount / 10 ** exponent).toFixed(exponent);
    };
    const headers =
      lang === 'en'
        ? [
            'Source',
            'Reference',
            'Paid at',
            'Buyer',
            'Phone (masked)',
            'Summary',
            'Paid amount',
            'Amount (CNY)',
            'Refund (CNY)',
            'Status',
          ]
        : [
            '来源',
            '单号',
            '收款时间',
            '购买人',
            '电话（脱敏）',
            '摘要',
            '收款金额与币种',
            '折合人民币',
            '退款折合人民币',
            '状态',
          ];
    return {
      buffer: await workbook(
        headers,
        rows.map((r) => [
          r.source,
          r.refNo,
          exportTime(r.paidAt),
          r.buyerName,
          r.buyerPhoneMasked,
          r.summary,
          money(r.paidAmount.amount, r.paidAmount.currency),
          (r.paidAmountBase / 100).toFixed(2),
          (r.refundAmountBase / 100).toFixed(2),
          r.status,
        ]),
      ),
      count: rows.length,
    };
  }
}
