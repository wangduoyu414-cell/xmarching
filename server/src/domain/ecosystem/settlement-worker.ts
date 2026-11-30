import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Audit, AuditActor } from '../../common/audit';
import { Jobs } from '../../jobs/jobs';
import { Payments } from '../payments/payments';
import { lockConfiguration } from '../site/configuration';
import { Settlements } from './settlements';
@Injectable()
export class SettlementWorker implements OnApplicationBootstrap {
  private readonly logger = new Logger(SettlementWorker.name);
  constructor(
    private readonly settlement: Settlements,
    private readonly payments: Payments,
    private readonly jobs: Jobs,
    private readonly audit: Audit,
  ) {
    jobs.register('matching.settlements', () => this.tick());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('matching.settlements', 60000);
  }
  async refund(id: string, actor?: AuditActor) {
    const db = this.settlement.access.graph.db.client,
      deal = await db.matchingDeal.findUniqueOrThrow({ where: { id } }),
      dispute = await db.matchingDispute.findUnique({ where: { dealId: id } });
    if (deal.status !== 'REFUNDING' || dispute?.decision !== 'REFUND' || !dispute.resolvedBy)
      return;
    return this.payments.refund(
      'MATCHING_DEAL',
      id,
      {
        amount: deal.amount,
        remark: ('Dispute refund: ' + (dispute.resolutionReason ?? 'Approved')).slice(0, 200),
        restock: false,
      },
      actor ?? { adminId: dispute.resolvedBy, ip: '', ua: 'Authorized dispute refund worker' },
    );
  }
  async tick() {
    const db = this.settlement.access.graph.db.client;
    for (const d of await db.matchingDeal.findMany({
      where: { mode: 'PLATFORM_PAY', status: 'REFUNDING' },
      take: 50,
    }))
      try {
        await this.refund(d.id);
      } catch {
        this.logger.warn('Pending authorized refund: ' + d.id);
      }
    if (!(await db.featureFlag.findUnique({ where: { key: 'matching' } }))?.enabled) return;
    const now = new Date(),
      due = await db.matchingDeal.findMany({
        where: {
          mode: 'PLATFORM_PAY',
          OR: [
            { status: 'DELIVERED', autoConfirmAt: { lte: now } },
            { status: 'AWAITING_PAYMENT', paymentDeadlineAt: { lte: now } },
          ],
        },
        select: { id: true },
        take: 50,
      });
    for (const row of due)
      await db.$transaction(
        async (tx) => {
          await lockConfiguration(tx);
          const d = await tx.matchingDeal.findUniqueOrThrow({ where: { id: row.id } });
          if (d.status === 'DELIVERED' && d.autoConfirmAt && d.autoConfirmAt <= now) {
            await this.settlement.confirmTx(tx, d);
            await this.audit.write(
              {
                adminId: null,
                ip: '',
                ua: 'Settlement worker',
                action: 'deal.auto_confirm',
                resourceType: 'matching_deals',
                resourceId: d.id,
                after: { status: 'CONFIRMED' },
              },
              tx,
            );
          } else if (
            d.status === 'AWAITING_PAYMENT' &&
            d.paymentDeadlineAt &&
            d.paymentDeadlineAt <= now
          )
            await this.settlement.cancelUnpaidTx(tx, d, 'Payment deadline expired');
        },
        { timeout: 30000 },
      );
    const pending = await db.matchingSettlement.findMany({
      where: {
        OR: [
          { status: { in: ['PENDING', 'UNCERTAIN'] } },
          { status: 'PROCESSING', leaseUntil: { lte: now } },
        ],
      },
      select: { id: true },
      take: 50,
    });
    for (const row of pending) await this.settlement.process(row.id);
  }
}
