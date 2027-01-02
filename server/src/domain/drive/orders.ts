import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { BizException } from '../../common/errors/biz.exception';
import { logger } from '../../common/logging';
import { PaginationDto } from '../../common/pagination';
import { Env } from '../../config/env';
import { intakeSnapshot } from '../../config/intake';
import { DriveOrder, Payment } from '../../generated/prisma/client';
import { Db } from '../../infra/prisma';
import { Jobs } from '../../jobs/jobs';
import { lockAccount, requireStudentName } from '../auth/account-state';
import { Principal } from '../auth/sessions';
import { iosWechat } from '../courses/learning-grants';
import { EcosystemPolicies, policyMinor } from '../ecosystem/policies';
import { orderIntakeClosed, requireOrderIntake } from '../orders/intake';
import { OrderActor } from '../orders/orders';
import { PaymentChannels } from '../payments/channels';
import { closePendingPayments } from '../payments/online-boundary';
import { lockConfigurationForRead } from '../site/configuration';
import { DriveCheckoutDto, DriveQueryDto, DriveSettingsDto } from './drive.dto';
import { DriveSettings, DriveTx } from './settings';

function view(row: DriveOrder, hidden = false) {
  const {
    id,
    packName,
    days,
    sizeMiB,
    createdAt,
    paymentDeadlineAt,
    expiresAt,
    paidAt,
    refundedAt,
  } = row;
  const status =
    row.status === 'PAID' && expiresAt && expiresAt <= new Date()
      ? 'EXPIRED'
      : row.status === 'AWAITING_PAYMENT' && paymentDeadlineAt <= new Date()
        ? 'CANCELLED'
        : row.status;
  return {
    id,
    packName,
    days,
    sizeMiB,
    createdAt,
    paymentDeadlineAt,
    expiresAt,
    paidAt,
    refundedAt,
    status,
    amount: hidden ? null : row.amount,
  };
}
@Injectable()
export class DriveOrders {
  constructor(
    private readonly db: Db,
    private readonly config: DriveSettings,
    private readonly env: Env,
    private readonly policies: EcosystemPolicies,
    private readonly channels: PaymentChannels,
    jobs: Jobs,
  ) {
    jobs.register('drive.expire', () => this.expire());
  }
  async hidden(tx: DriveTx, ua: string) {
    return (
      iosWechat(ua) &&
      (
        await this.policies.forScope(tx, 'pay.iosWechatHidePrice', {
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
        })
      ).value.boolean === true
    );
  }
  private async eligible(tx: DriveTx, userId: string) {
    const user = await tx.user.findUnique({ where: { id: userId } });
    return (
      user?.status === 'ACTIVE' &&
      !policyMinor(user) &&
      (await this.policies.forDomain(tx, 'purchase.virtual', userId)).value.choice === 'ON'
    );
  }
  async offers(tx: DriveTx, userId: string, ua: string, config: DriveSettingsDto) {
    const simulation = this.channels.mode === 'MOCK';
    const blocked = { simulation, methods: [] as string[], packs: [] as DriveSettingsDto['packs'] };
    if (await this.hidden(tx, ua)) return { ...blocked, saleState: 'HIDDEN' };
    if (!config.enabled) return { ...blocked, saleState: 'PAUSED' };
    const { methods } = await this.channels.options('DRIVE_ORDER', tx);
    if (methods.length && !(await this.eligible(tx, userId)))
      return { ...blocked, saleState: 'INELIGIBLE' };
    if (!methods.length) return { ...blocked, saleState: 'UNAVAILABLE' };
    const intake = intakeSnapshot(this.env, userId);
    if (!intake.writeEnabled) return { ...blocked, saleState: 'READ_ONLY' };
    if (
      !config.salesEnabled ||
      orderIntakeClosed(this.env.get('ORDER_INTAKE_CLOSED'), 'DRIVE_ORDER')
    )
      return { simulation, methods, packs: [], saleState: 'CLOSED' };
    return { simulation, methods, packs: config.packs, saleState: 'AVAILABLE' };
  }
  async create(p: Principal, input: DriveCheckoutDto, ua: string) {
    return this.db.client.$transaction(
      async (tx) => {
        await lockConfigurationForRead(tx);
        const user = await lockAccount(tx, p.id, { active: true, sessionId: p.sessionId });
        const config = await this.config.get(tx);
        const pack = config.packs[input.packIndex];
        requireOrderIntake(this.env.get('ORDER_INTAKE_CLOSED'), 'DRIVE_ORDER');
        if (!config.enabled || !config.salesEnabled) throw new BizException('FEATURE_DISABLED');
        if (input.version !== config.version || !pack || pack.amount !== input.expectedAmount)
          throw new BizException('VERSION_CONFLICT');
        requireStudentName(user);
        if ((await this.offers(tx, p.id, ua, config)).saleState !== 'AVAILABLE')
          throw new BizException('POLICY_DENIED');
        if (
          await tx.driveOrder.count({
            where: {
              userId: p.id,
              status: 'AWAITING_PAYMENT',
              paymentDeadlineAt: { gt: new Date() },
            },
          })
        )
          throw new BizException('INVALID_STATE_TRANSITION', 409, {
            reason: 'DRIVE_PENDING_ORDER',
          });
        return view(
          await tx.driveOrder.create({
            data: {
              id: ulid(),
              userId: p.id,
              packName: pack.name,
              amount: pack.amount,
              sizeMiB: pack.sizeMiB,
              days: pack.days,
              paymentDeadlineAt: new Date(Date.now() + 30 * 60000),
            },
          }),
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
  async list(q: DriveQueryDto | PaginationDto, userId?: string, ua = '') {
    const id = 'q' in q ? q.q?.trim() || undefined : undefined;
    return this.db.publicRead(async (tx) => {
      const where = { userId, id };
      const hidden = userId ? await this.hidden(tx, ua) : false;
      const rows = await tx.driveOrder.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: q.pageSize,
        skip: (q.page - 1) * q.pageSize,
      });
      return {
        items: rows.map((row) => view(row, hidden)),
        total: await tx.driveOrder.count({ where }),
      };
    });
  }
  async locked(tx: DriveTx, id: string, actor: OrderActor, ua?: string) {
    await lockConfigurationForRead(tx);
    const [order] = await tx.$queryRaw<
      { user_id: string }[]
    >`SELECT user_id FROM drive_orders WHERE id=${id}`;
    if (!order || (actor.type === 'USER' && actor.id !== order.user_id))
      throw new BizException('NOT_FOUND');
    await tx.$queryRaw`SELECT id FROM users WHERE id=${order.user_id} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM drive_orders WHERE id=${id} FOR UPDATE`;
    const row = await tx.driveOrder.findUniqueOrThrow({ where: { id } });
    if (actor.type === 'USER') {
      await lockAccount(tx, row.userId, { active: true, sessionId: actor.sessionId });
      if (ua !== undefined && !(await this.config.get(tx)).enabled)
        throw new BizException('FEATURE_DISABLED');
      if (
        ua !== undefined &&
        ((await this.hidden(tx, ua)) || !(await this.eligible(tx, row.userId)))
      )
        throw new BizException('POLICY_DENIED');
    }
    return row;
  }
  async authorizeReceipt(tx: DriveTx, row: DriveOrder) {
    return this.eligible(tx, row.userId);
  }
  async paid(tx: DriveTx, row: DriveOrder, p: Payment, paidAt: Date) {
    if (p.amount !== row.amount || p.currency !== 'CNY' || p.userId !== row.userId)
      throw new BizException('VALIDATION_FAILED');
    await tx.driveOrder.update({
      where: { id: row.id },
      data: {
        status: 'PAID',
        expiryRetryAt: null,
        paidAt,
        paymentId: p.id,
        expiresAt: new Date(+paidAt + row.days * 86400000),
      },
    });
  }
  async refunded(tx: DriveTx, row: DriveOrder, p: Payment, refundedAt = new Date()) {
    if (row.status !== 'PAID' || row.paymentId !== p.id || p.refundAmount !== row.amount)
      throw new BizException('INVALID_STATE_TRANSITION');
    await tx.driveOrder.update({
      where: { id: row.id },
      data: { status: 'REFUNDED', refundedAt, expiryRetryAt: null },
    });
  }
  async cancel(id: string, p?: Principal, ua = '') {
    return this.db.client.$transaction(
      async (tx) => {
        const row = await this.locked(
          tx,
          id,
          p ? { type: 'USER', id: p.id, sessionId: p.sessionId } : { type: 'SYSTEM', id: null },
        );
        const now = new Date();
        if (
          row.status !== 'AWAITING_PAYMENT' ||
          (!p && (row.paymentDeadlineAt > now || (row.expiryRetryAt && row.expiryRetryAt > now)))
        ) {
          if (p && row.status !== 'CANCELLED') throw new BizException('INVALID_STATE_TRANSITION');
          return view(row, await this.hidden(tx, ua));
        }
        await closePendingPayments(tx, 'DRIVE_ORDER', id);
        return view(
          await tx.driveOrder.update({
            where: { id },
            data: { status: 'CANCELLED', expiryRetryAt: null },
          }),
          await this.hidden(tx, ua),
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
  async expire() {
    const now = new Date();
    const table = this.db.client.driveOrder;
    const where = { status: 'AWAITING_PAYMENT', paymentDeadlineAt: { lte: now } } as const;
    const select = { id: true, expiryFailures: true, expiryRetryAt: true } as const;
    const limit = 100;
    const retries = await table.findMany({
      where: { ...where, expiryRetryAt: { lte: now } },
      orderBy: [{ expiryRetryAt: 'asc' }, { paymentDeadlineAt: 'asc' }, { id: 'asc' }],
      take: limit,
      select,
    });
    // Reserve retry capacity even when fresh expirations always fill the queue.
    const fresh = await table.findMany({
      where: { ...where, expiryRetryAt: null },
      orderBy: [{ paymentDeadlineAt: 'asc' }, { id: 'asc' }],
      take: limit - Math.min(retries.length, 20),
      select,
    });
    for (const row of [...fresh, ...retries.slice(0, limit - fresh.length)]) {
      try {
        await this.cancel(row.id);
      } catch {
        const minutes = Math.min(360, 10 * 2 ** Math.min(6, row.expiryFailures));
        const expiryRetryAt = new Date(Date.now() + minutes * 60000);
        try {
          const saved = await table.updateMany({
            where: { ...where, ...row },
            data: { expiryRetryAt, expiryFailures: { increment: 1 } },
          });
          if (saved.count)
            logger.warn(
              { orderId: row.id, failures: row.expiryFailures + 1, expiryRetryAt },
              'Drive order expiry deferred',
            );
        } catch {
          logger.error({ orderId: row.id }, 'Drive order expiry retry could not be scheduled');
        }
      }
    }
  }
}
