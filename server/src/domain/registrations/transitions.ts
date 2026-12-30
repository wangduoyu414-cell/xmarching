import { generateChecklist } from '../ecosystem/checklists';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { Prisma, Registration } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { HttpRequest } from '../../common/http';
import { lockAccount } from '../auth/account-state';
import { lockConfigurationForRead } from '../site/configuration';
import { Settings } from '../site/settings';
import { OfflinePayments } from '../payments/offline';
import { requireOffline, closePendingPayments } from '../payments/online-boundary';
import { Jobs } from '../../jobs/jobs';
import { Registrations, RegistrationConfig } from './registrations';
import { hasPublicationDecision } from './publication';
import { Files } from '../files/files';
import { TranslationStore } from '../content/translation-store';
import { ulid } from 'ulid';
import {
  RegistrationAdminPatchDto,
  RegistrationQuoteDto,
  RegistrationTransitionDto,
  RegistrationPublicationDto,
} from './registration.dto';
type Actor = {
  type: 'ADMIN' | 'USER' | 'SYSTEM';
  id: string | null;
  sessionId?: string;
  audit?: AuditActor;
};
@Injectable()
export class RegistrationTransitions implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    private readonly registrations: Registrations,
    private readonly settings: Settings,
    private readonly payments: OfflinePayments,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
    private readonly files: Files,
    private readonly changes: TranslationStore,
  ) {
    jobs.register('registration.paymentTimeout', () => this.paymentTimeout());
  }
  /** Approval links a private, minimal archive; publication and team roles need separate decisions. */
  private async ensureTeam(tx: Prisma.TransactionClient, row: Registration, adminId: string) {
    if (row.teamId) {
      const existing = await tx.team.findFirst({ where: { id: row.teamId, deletedAt: null } });
      if (!existing) throw new BizException('NOT_FOUND');
      return existing;
    }
    const locale = (await tx.locale.findFirstOrThrow({ where: { isDefault: true } })).code;
    const text = (value: string) => ({ [locale]: value, [row.locale]: value });
    return tx.team.create({
      data: {
        id: ulid(),
        slug: 'team-' + ulid().toLowerCase(),
        name: text(row.teamName),
        country: row.country,
        city: text(row.city),
        type: 'OTHER',
        intro: Prisma.DbNull,
        socials: [],
        status: 'DRAFT',
        createdBy: adminId,
        updatedBy: adminId,
      },
    });
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('registration.paymentTimeout', 600000);
  }
  async locked(tx: Prisma.TransactionClient, id: string, actor: Actor) {
    await lockConfigurationForRead(tx);
    const found = await tx.registration.findFirst({ where: { id, targetType: 'EVENT' } });
    if (!found || (actor.type === 'USER' && found.userId !== actor.id))
      throw new BizException('NOT_FOUND');
    await tx.$queryRaw`SELECT id FROM users WHERE id=${found.userId} FOR UPDATE`;
    if (actor.type === 'USER')
      await lockAccount(tx, found.userId, { active: true, sessionId: actor.sessionId });
    await tx.$queryRaw`SELECT id FROM events WHERE id=${found.targetId} FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM registrations WHERE id=${found.id} FOR UPDATE`;
    return tx.registration.findUniqueOrThrow({ where: { id: found.id } });
  }
  async apply(
    tx: Prisma.TransactionClient,
    row: Registration,
    input: RegistrationTransitionDto,
    actor: Actor,
    online = false,
    refundedAt?: Date,
  ) {
    await requireOffline(tx, 'REGISTRATION', row.id, input, online);
    const now = new Date();
    let data: Prisma.RegistrationUpdateInput;
    let key: string;
    const allowed = (states: string[]) => {
      if (!states.includes(row.status)) throw new BizException('INVALID_STATE_TRANSITION');
    };
    const reason = () => {
      if (!input.reason?.trim())
        throw new BizException('VALIDATION_FAILED', 400, [
          { field: 'reason', message: 'Reason required' },
        ]);
      return input.reason;
    };
    switch (input.action) {
      case 'APPROVE': {
        allowed(['SUBMITTED']);
        await lockAccount(tx, row.userId, { active: true });
        const event = await tx.event.findUniqueOrThrow({ where: { id: row.targetId } }),
          config = await this.settings.get<RegistrationConfig>('registration.config', tx);
        const occupied = await tx.registration.count({
          where: {
            id: { not: row.id },
            targetType: 'EVENT',
            targetId: event.id,
            status: {
              in: config.quotaCountsSubmitted
                ? ['SUBMITTED', 'AWAITING_PAYMENT', 'CONFIRMED']
                : ['AWAITING_PAYMENT', 'CONFIRMED'],
            },
          },
        });
        if (event.quota !== null && occupied >= event.quota)
          throw new BizException('REGISTRATION_FULL');
        const free = (row.quote as unknown as RegistrationQuoteDto).finalBase === 0;
        data = {
          status: free ? 'CONFIRMED' : 'AWAITING_PAYMENT',
          approvedAt: now,
          paymentDeadlineAt: free
            ? null
            : new Date(now.getTime() + config.paymentDeadlineDays * 86400000),
          paymentRemindedAt: null,
        };
        key = 'REGISTRATION_APPROVED';
        break;
      }
      case 'REJECT':
        allowed(['SUBMITTED']);
        data = { status: 'REJECTED', rejectReason: reason(), activeKey: null, teamActiveKey: null };
        key = 'REGISTRATION_REJECTED';
        break;
      case 'CONFIRM_PAYMENT':
        allowed(['AWAITING_PAYMENT']);
        if (!input.payment) throw new BizException('VALIDATION_FAILED');
        data = { status: 'CONFIRMED', ...(await this.payments.record(input.payment, tx)) };
        key = 'REGISTRATION_CONFIRMED';
        break;
      case 'CANCEL':
        allowed(['SUBMITTED', 'AWAITING_PAYMENT']);
        await closePendingPayments(tx, 'REGISTRATION', row.id);
        if (actor.type === 'ADMIN') reason();
        data = {
          status: 'CANCELLED',
          cancelReason: input.reason ?? null,
          cancelledBy: actor.type,
          activeKey: null,
          teamActiveKey: null,
        };
        key = 'REGISTRATION_CANCELLED';
        break;
      case 'REFUND': {
        allowed(['CONFIRMED']);
        data = {
          status: 'REFUNDED',
          ...this.payments.refund(input.refund, row, refundedAt),
          activeKey: null,
          teamActiveKey: null,
        };
        key = 'REGISTRATION_REFUNDED';
        break;
      }
      default:
        throw new BizException('INVALID_STATE_TRANSITION');
    }
    if (input.action === 'APPROVE' && actor.type === 'ADMIN' && actor.id) {
      const team = await this.ensureTeam(tx, row, actor.id);
      if ((await tx.featureFlag.findUnique({ where: { key: 'matching' } }))?.enabled)
        await generateChecklist(tx, team.id, row.targetId);
      data = {
        ...data,
        teamId: team.id,
        publication: row.publication ?? { mode: 'NONE' },
      };
    }
    const saved = await tx.registration.update({ where: { id: row.id }, data });
    await this.registrations.log(
      tx,
      saved,
      row.status,
      actor.type === 'SYSTEM' && input.action === 'CANCEL' ? 'PAYMENT_TIMEOUT' : input.action,
      actor.type,
      actor.id,
      input.reason ?? input.payment?.remark ?? input.refund?.remark,
    );
    if (actor.audit)
      await this.audit.write(
        {
          ...actor.audit,
          action: 'registration.transition',
          resourceType: 'registrations',
          resourceId: row.id,
          before: { status: row.status },
          after: {
            status: saved.status,
            action: input.action,
            payment: input.payment,
            refund: input.refund,
          },
        },
        tx,
      );
    await this.registrations.notify(tx, saved, key);
    return saved;
  }
  async transition(id: string, input: RegistrationTransitionDto, actor: Actor, lang: string) {
    const saved = await this.db.client.$transaction(
      async (tx) => this.apply(tx, await this.locked(tx, id, actor), input, actor),
      { isolationLevel: 'ReadCommitted', timeout: 30000, maxWait: 10000 },
    );
    await this.registrations.changed(saved.targetId);
    if (input.action === 'APPROVE' && saved.teamId) {
      const team = await this.db.client.team.findUnique({ where: { id: saved.teamId } });
      if (team) await this.changes.changed('TEAM', team);
    }
    return this.registrations.view(saved, lang, actor.type === 'ADMIN');
  }
  async cancel(no: string, req: HttpRequest, reason: string | undefined, lang: string) {
    const row = await this.db.client.registration.findFirst({
      where: { no, userId: req.principal!.id, targetType: 'EVENT' },
    });
    if (!row) throw new BizException('NOT_FOUND');
    return this.transition(
      row.id,
      { action: 'CANCEL', reason },
      { type: 'USER', id: req.principal!.id, sessionId: req.principal!.sessionId },
      lang,
    );
  }
  async patch(id: string, input: RegistrationAdminPatchDto, actor: AuditActor, lang: string) {
    const saved = await this.db.client.$transaction(
      async (tx) => {
        const row = await this.locked(tx, id, { type: 'ADMIN', id: actor.adminId });
        const teamChanged =
          input.teamId !== undefined && input.teamId?.toUpperCase() !== row.teamId?.toUpperCase();
        if (teamChanged && (row.showId || hasPublicationDecision(row.publication)))
          throw new BizException('INVALID_STATE_TRANSITION');
        let teamId = teamChanged ? input.teamId : undefined;
        if (teamId) {
          await tx.$queryRaw`SELECT id FROM teams WHERE id=${teamId} FOR UPDATE`;
          const team = await tx.team.findFirst({ where: { id: teamId, deletedAt: null } });
          if (!team)
            throw new BizException('VALIDATION_FAILED', 400, [
              { field: 'teamId', message: 'Existing team required' },
            ]);
          teamId = team.id;
        }
        const saved = await tx.registration.update({
          where: { id: row.id },
          data: {
            adminRemark: input.adminRemark,
            teamId,
            ...(teamChanged ? { publication: { mode: 'NONE' } } : {}),
          },
        });
        await this.audit.write(
          {
            ...actor,
            action: 'registration.update',
            resourceType: 'registrations',
            resourceId: row.id,
            before: { adminRemark: row.adminRemark, teamId: row.teamId },
            after: { adminRemark: saved.adminRemark, teamId: saved.teamId },
          },
          tx,
        );
        return saved;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return this.registrations.view(saved, lang, true);
  }
  async publication(
    id: string,
    input: RegistrationPublicationDto,
    actor: AuditActor,
    lang: string,
  ) {
    const saved = await this.db.client.$transaction(
      async (tx) => {
        const row = await this.locked(tx, id, { type: 'ADMIN', id: actor.adminId });
        if (row.updatedAt.toISOString() !== input.expectedUpdatedAt)
          throw new BizException('VERSION_CONFLICT');
        if (
          !row.teamId ||
          (input.mode === 'NAME' && !['AWAITING_PAYMENT', 'CONFIRMED'].includes(row.status))
        )
          throw new BizException('INVALID_STATE_TRANSITION');
        const reference = input.reference.trim();
        if (reference.length < 2) throw new BizException('VALIDATION_FAILED');
        const publication = {
          mode: input.mode,
          reference,
          decidedBy: actor.adminId,
          decidedAt: new Date().toISOString(),
        };
        const saved = await tx.registration.update({ where: { id }, data: { publication } });
        await this.audit.write(
          {
            ...actor,
            action: 'registration.publication',
            resourceType: 'registrations',
            resourceId: id,
            before: row.publication,
            after: publication,
          },
          tx,
        );
        return saved;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.registrations.changed(saved.targetId);
    await this.jobs.revalidate([
      'rankings',
      'works',
      'teams',
      'events',
      'home',
      'archive',
      'community',
      'seasons',
    ]);
    return this.registrations.view(saved, lang, true);
  }
  async paymentTimeout() {
    const now = new Date();
    const rows = await this.db.client.registration.findMany({
      where: {
        targetType: 'EVENT',
        status: 'AWAITING_PAYMENT',
        paymentDeadlineAt: { lte: new Date(now.getTime() + 86400000) },
        OR: [{ paymentDeadlineAt: { lt: now } }, { paymentRemindedAt: null }],
      },
      orderBy: { paymentDeadlineAt: 'asc' },
      take: 100,
    });
    for (const candidate of rows) {
      const saved = await this.db.client.$transaction(
        async (tx) => {
          const row = await this.locked(tx, candidate.id, { type: 'SYSTEM', id: null });
          if (row.status !== 'AWAITING_PAYMENT' || !row.paymentDeadlineAt) return null;
          const now = new Date();
          if (row.paymentDeadlineAt < now)
            return this.apply(
              tx,
              row,
              { action: 'CANCEL', reason: 'PAYMENT_TIMEOUT' },
              { type: 'SYSTEM', id: null },
            );
          if (
            !row.paymentRemindedAt &&
            row.paymentDeadlineAt.getTime() - now.getTime() <= 86400000
          ) {
            await tx.registration.update({
              where: { id: row.id },
              data: { paymentRemindedAt: now },
            });
            await this.registrations.notify(tx, row, 'REGISTRATION_PAYMENT_REMINDER');
          }
          return null;
        },
        { isolationLevel: 'ReadCommitted', timeout: 15000 },
      );
      if (saved) await this.registrations.changed(saved.targetId);
    }
  }
}
