import { Injectable } from '@nestjs/common';
import { Db } from '../infra/prisma';
import { Prisma } from '../generated/prisma/client';
// Amounts, status, item snapshots and transaction numbers remain available for accounting.
@Injectable()
export class TransactionRetention {
  constructor(private readonly db: Db) {}
  async cleanup(years: number, now = new Date()) {
    const cutoff = new Date(now);
    cutoff.setUTCFullYear(Math.max(1000, cutoff.getUTCFullYear() - years));
    const result = { orders: 0, registrations: 0 };
    const eligibility = {
      orders: Prisma.sql`((status='COMPLETED' AND completed_at < ${cutoff}) OR (status='CANCELLED' AND cancelled_at < ${cutoff}) OR (status='REFUNDED' AND refunded_at < ${cutoff})) AND (JSON_UNQUOTE(JSON_EXTRACT(contact,'$.name')) <> '[匿名]' OR JSON_UNQUOTE(JSON_EXTRACT(contact,'$.phone.number')) <> '' OR JSON_UNQUOTE(JSON_EXTRACT(contact,'$.email')) NOT IN ('null','') OR JSON_UNQUOTE(JSON_EXTRACT(shipping,'$.receiverName')) <> '[匿名]' OR JSON_UNQUOTE(JSON_EXTRACT(shipping,'$.addressLine')) <> '' OR buyer_remark IS NOT NULL OR admin_remark IS NOT NULL OR payment_remark IS NOT NULL OR refund_remark IS NOT NULL)`,
      registrations: Prisma.sql`target_type='EVENT' AND (CASE WHEN status='CONFIRMED' THEN GREATEST((SELECT end_at FROM events WHERE events.id=registrations.target_id),COALESCE(paid_at,approved_at,submitted_at)) WHEN status='REFUNDED' THEN refunded_at WHEN status IN ('CANCELLED','REJECTED') THEN COALESCE((SELECT MAX(created_at) FROM status_logs WHERE entity_type='REGISTRATION' AND entity_id=registrations.id AND to_status=registrations.status),updated_at) ELSE NULL END) < ${cutoff} AND (leader_name <> '[匿名]' OR leader_phone <> '' OR leader_email <> '' OR remark IS NOT NULL OR admin_remark IS NOT NULL OR payment_remark IS NOT NULL OR refund_remark IS NOT NULL)`,
    };
    for (const table of ['orders', 'registrations'] as const)
      for (let batch = 0; batch < 20; batch++) {
        const count = await this.db.client.$transaction(
          async (tx) => {
            const rows = await tx.$queryRaw<{ id: string }[]>(
              Prisma.sql`SELECT id FROM ${Prisma.raw(table)} WHERE ${eligibility[table]} ORDER BY id LIMIT 500 FOR UPDATE SKIP LOCKED`,
            );
            if (!rows.length) return 0;
            const ids = rows.map((r) => r.id);
            if (table === 'orders') {
              const orders = await tx.order.findMany({
                where: { id: { in: ids } },
                select: { id: true, shipping: true },
              });
              for (const row of orders) {
                const country = (row.shipping as { country?: string })?.country ?? '';
                await tx.order.update({
                  where: { id: row.id },
                  data: {
                    contact: {
                      name: '[匿名]',
                      phone: { countryCode: '', number: '' },
                      email: null,
                    },
                    shipping: {
                      receiverName: '[匿名]',
                      phone: { countryCode: '', number: '' },
                      country,
                      province: '',
                      city: '',
                      addressLine: '',
                    },
                    buyerRemark: null,
                    adminRemark: null,
                    paymentRemark: null,
                    refundRemark: null,
                  },
                });
              }
            } else
              await tx.registration.updateMany({
                where: { id: { in: ids } },
                data: {
                  leaderName: '[匿名]',
                  leaderPhoneCountryCode: '',
                  leaderPhone: '',
                  leaderEmail: '',
                  remark: null,
                  adminRemark: null,
                  paymentRemark: null,
                  refundRemark: null,
                },
              });
            await tx.statusLog.updateMany({
              where: {
                entityType: table === 'orders' ? 'ORDER' : 'REGISTRATION',
                entityId: { in: ids },
              },
              data: { remark: null },
            });
            return ids.length;
          },
          { isolationLevel: 'ReadCommitted', timeout: 30000 },
        );
        result[table] += count;
        if (count < 500) break;
      }
    return result;
  }
}
