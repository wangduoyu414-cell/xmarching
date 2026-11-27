import { Injectable } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { businessRange } from '../../common/date-range';
import { Prisma } from '../../generated/prisma/client';
import { SourceReportQuery, SourceReportRow } from './dto';

@Injectable()
export class SourceReports {
  constructor(private readonly db: Db) {}
  async report(q: SourceReportQuery) {
    const range = businessRange(q);
    // All conversions and financial amounts come directly from the existing business records.
    return this.db.client.$transaction(
      async (tx) => {
        const result = new Map<string | null, SourceReportRow>();
        const row = (code: string | null) => {
          let entry = result.get(code);
          if (!entry) {
            entry = new SourceReportRow();
            entry.code = code;
            result.set(code, entry);
          }
          return entry;
        };
        row(null);
        for (const s of await tx.marketingSource.findMany({
          select: { code: true, name: true, channel: true },
        })) {
          const r = row(s.code);
          r.name = s.name;
          r.channel = s.channel;
        }
        for (const s of await tx.marketingSignal.groupBy({
          by: ['code', 'kind'],
          where: { createdAt: range },
          _count: true,
        })) {
          if (s.kind === 'IMPRESSION') row(s.code).impressions = s._count;
          if (s.kind === 'CLICK') row(s.code).clicks = s._count;
        }
        const visits = await tx.marketingVisit.groupBy({
          by: ['code'],
          where: { createdAt: range },
          _count: true,
        });
        const messages = await tx.message.groupBy({
          by: ['sourceCode'],
          where: { createdAt: range },
          _count: true,
        });
        const registrations = await tx.registration.groupBy({
          by: ['sourceCode'],
          where: { createdAt: range },
          _count: true,
        });
        const orders = await tx.order.groupBy({
          by: ['sourceCode'],
          where: { createdAt: range },
          _count: true,
        });
        for (const v of visits) row(v.code).visits = v._count;
        for (const m of messages) row(m.sourceCode).messages = m._count;
        for (const r of registrations) row(r.sourceCode).registrations = r._count;
        for (const r of orders) row(r.sourceCode).orders = r._count;
        for (const r of await tx.registration.groupBy({
          by: ['sourceCode'],
          where: { approvedAt: { ...range, not: null } },
          _count: true,
        }))
          row(r.sourceCode).accepted = r._count;
        for (const r of await tx.order.groupBy({
          by: ['sourceCode'],
          where: { cancelledAt: { ...range, not: null } },
          _count: true,
        }))
          row(r.sourceCode).cancelledOrders = r._count;
        const parts = [Prisma.sql`l.entity_type='REGISTRATION' AND l.to_status='CANCELLED'`];
        if (range.gte) parts.push(Prisma.sql`l.created_at >= ${range.gte}`);
        if (range.lt) parts.push(Prisma.sql`l.created_at < ${range.lt}`);
        if (range.lte) parts.push(Prisma.sql`l.created_at <= ${range.lte}`);
        for (const r of await tx.$queryRaw<{ code: string | null; cnt: bigint }[]>(
          Prisma.sql`SELECT r.source_code AS code, COUNT(DISTINCT r.id) AS cnt FROM status_logs l JOIN registrations r ON r.id=l.entity_id WHERE ${Prisma.join(parts, ' AND ')} GROUP BY r.source_code`,
        ))
          row(r.code).cancelledRegistrations = Number(r.cnt);
        for (const table of ['orders', 'registrations'])
          for (const kind of ['paid', 'refund'] as const) {
            const at = Prisma.raw(kind === 'paid' ? 'paid_at' : 'refunded_at');
            const amount = Prisma.raw(kind === 'paid' ? 'paid_amount' : 'refund_amount');
            const base = Prisma.raw(kind === 'paid' ? 'paid_amount_base' : 'refund_amount_base');
            const parts = [Prisma.sql`${at} IS NOT NULL`, Prisma.sql`${amount} IS NOT NULL`];
            if (range.gte) parts.push(Prisma.sql`${at} >= ${range.gte}`);
            if (range.lte) parts.push(Prisma.sql`${at} <= ${range.lte}`);
            if (range.lt) parts.push(Prisma.sql`${at} < ${range.lt}`);
            const groups = await tx.$queryRaw<
              {
                code: string | null;
                currency: string;
                cnt: bigint;
                amount: Prisma.Decimal;
                base: Prisma.Decimal;
              }[]
            >(
              Prisma.sql`SELECT source_code AS code, paid_currency AS currency, COUNT(*) AS cnt, SUM(${amount}) AS amount, SUM(${base}) AS base FROM ${Prisma.raw(table)} WHERE ${Prisma.join(parts, ' AND ')} GROUP BY source_code,paid_currency`,
            );
            for (const r of groups) {
              const x = row(r.code);
              let cur = x.byCurrency.find((c) => c.currency === r.currency);
              if (!cur) {
                cur = { currency: r.currency, paid: 0, refunds: 0 };
                x.byCurrency.push(cur);
              }
              if (kind === 'paid') {
                x.payments += Number(r.cnt);
                x.paidBase += Number(r.base);
                cur.paid += Number(r.amount);
              } else {
                x.refunds += Number(r.cnt);
                x.refundBase += Number(r.base);
                cur.refunds += Number(r.amount);
              }
              x.netBase = x.paidBase - x.refundBase;
            }
          }
        return [...result.values()].sort((a, b) => (a.code ?? '').localeCompare(b.code ?? ''));
      },
      { isolationLevel: 'RepeatableRead', timeout: 15000 },
    );
  }
}
