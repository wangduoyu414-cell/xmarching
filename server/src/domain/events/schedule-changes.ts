import { Injectable } from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { ulid } from 'ulid';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { Locale, resolveText } from '../../common/i18n';
import { PaginationDto, pageResult } from '../../common/pagination';
import {
  Event,
  EventScheduleChange,
  EventScheduleItem,
  EventScheduleReceipt,
  Prisma,
} from '../../generated/prisma/client';
import { Db } from '../../infra/prisma';
import { lockAccount } from '../auth/account-state';
import { Principal } from '../auth/sessions';
import { Notifications } from '../notifications/notifications';
import { Events } from './events';
import {
  receiptState,
  scheduleOpen,
  scheduleRegistrationStatuses,
} from './schedule-changes-policy';

type Tx = Prisma.TransactionClient;
const entryFields = {
  id: true,
  userId: true,
  teamId: true,
  submittedAt: true,
  no: true,
  teamName: true,
};
const active: Prisma.RegistrationWhereInput = {
  targetType: 'EVENT',
  status: { in: scheduleRegistrationStatuses },
};
function snapshot(slot: EventScheduleItem | null) {
  return (
    slot && {
      startAt: slot.startAt.toISOString(),
      endAt: slot.endAt?.toISOString() ?? null,
      title: slot.title,
      description: slot.description,
      teamId: slot.teamId,
    }
  );
}
type Snapshot = ReturnType<typeof snapshot>;
function visible(slot: Snapshot, teamId?: string | null) {
  return !!slot && (teamId === undefined || !slot.teamId || slot.teamId === teamId);
}
function describe(
  change: EventScheduleChange,
  lang: string,
  locales: Locale[],
  teamId?: string | null,
) {
  const view = (raw: Prisma.JsonValue) => {
    const slot = raw as Snapshot;
    if (!slot || !visible(slot, teamId)) return null;
    return {
      startAt: slot.startAt,
      endAt: slot.endAt,
      title: resolveText(slot.title, lang, locales).value,
      description: resolveText(slot.description, lang, locales).value,
    };
  };
  return {
    id: change.id,
    itemId: change.itemId,
    timezone: change.timezone,
    createdAt: change.createdAt,
    before: view(change.before),
    after: view(change.after),
  };
}

@Injectable()
export class EventScheduleChanges {
  constructor(
    private readonly db: Db,
    private readonly events: Events,
    private readonly notifications: Notifications,
    private readonly audit: Audit,
  ) {}

  // EventChildren holds the same event lock used by registration transitions.
  async record(
    tx: Tx,
    event: Event,
    previous: EventScheduleItem | null,
    next: EventScheduleItem | null,
  ) {
    if (!scheduleOpen(event)) return;
    const before = snapshot(previous),
      after = snapshot(next);
    if (isDeepStrictEqual(before, after)) return; // reordering does not change a call time
    const itemId = (next ?? previous)!.id;
    const slots = [before, after].filter((s): s is NonNullable<Snapshot> => !!s);
    const shared = slots.some((s) => !s.teamId);
    const entries = await tx.registration.findMany({
      where: {
        ...active,
        targetId: event.id,
        ...(shared ? {} : { teamId: { in: slots.map((s) => s.teamId!) } }),
      },
      select: { id: true, userId: true, teamId: true },
    });
    const createdAt = new Date();
    // Supersede only overlapping recipients. A team removed from a slot still
    // needs to acknowledge its removal after the replacement's time changes.
    if (entries.length)
      await tx.eventScheduleReceipt.updateMany({
        where: {
          change: { itemId, eventId: event.id },
          supersededAt: null,
          registrationId: { in: entries.map((e) => e.id) },
        },
        data: { supersededAt: createdAt },
      });
    const id = ulid();
    await tx.eventScheduleChange.create({
      data: {
        id,
        eventId: event.id,
        itemId,
        version: event.version + 1,
        createdAt,
        timezone: event.timezone,
        before: before ?? Prisma.DbNull,
        after: after ?? Prisma.DbNull,
      },
    });
    if (entries.length)
      await tx.eventScheduleReceipt.createMany({
        data: entries.map((entry) => ({
          changeId: id,
          registrationId: entry.id,
          userId: entry.userId,
          teamId: entry.teamId,
        })),
      });
  }

  private async owned(tx: Tx, no: string, userId: string) {
    const row = await tx.registration.findFirst({
      where: { no, userId, targetType: 'EVENT' },
      select: { ...entryFields, targetId: true, status: true },
    });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }

  async mine(no: string, userId: string, lang: string) {
    const tx = this.db.client;
    const row = await this.owned(tx, no, userId);
    if (!scheduleRegistrationStatuses.includes(row.status)) return [];
    const event = await this.events.row(row.targetId, tx);
    if (event.deletedAt) return [];
    const [receipts, locales] = await Promise.all([
      tx.eventScheduleReceipt.findMany({
        where: { registrationId: row.id, userId, change: { eventId: row.targetId } },
        include: { change: true },
        orderBy: { change: { version: 'desc' } },
      }),
      tx.locale.findMany(),
    ]);
    return receipts.flatMap((r) => {
      const state = receiptState(event, r, row, r.change.createdAt);
      if (state === 'UNRELATED') return [];
      return [
        {
          ...describe(r.change, lang, locales, row.teamId),
          canAcknowledge: state === 'PENDING',
          acknowledgedAt: r.acknowledgedAt,
          supersededAt: r.supersededAt,
        },
      ];
    });
  }

  async acknowledge(no: string, id: string, principal: Principal) {
    await this.db.client.$transaction(
      async (tx) => {
        await lockAccount(tx, principal.id, { active: true, sessionId: principal.sessionId });
        const entry = await this.owned(tx, no, principal.id);
        const event = await this.events.row(entry.targetId, tx, true);
        const current = await tx.registration.findFirst({
          where: { ...active, id: entry.id, userId: principal.id, targetId: event.id },
          select: entryFields,
        });
        if (!current || !scheduleOpen(event)) throw new BizException('INVALID_STATE_TRANSITION');
        const receipt = await tx.eventScheduleReceipt.findFirst({
          where: {
            registrationId: entry.id,
            changeId: id,
            userId: principal.id,
            change: { eventId: event.id },
          },
          include: { change: true },
        });
        if (!receipt) throw new BizException('NOT_FOUND');
        const state = receiptState(event, receipt, current, receipt.change.createdAt);
        if (state === 'UNRELATED') throw new BizException('NOT_FOUND');
        if (state === 'ACKNOWLEDGED') return;
        if (state !== 'PENDING') throw new BizException('INVALID_STATE_TRANSITION');
        await tx.eventScheduleReceipt.update({
          where: { changeId_registrationId: { changeId: id, registrationId: entry.id } },
          data: { acknowledgedAt: new Date() },
        });
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  private async recipients(tx: Tx, eventId: string, receipts: EventScheduleReceipt[]) {
    const entries = await tx.registration.findMany({
      where: { ...active, targetId: eventId, id: { in: receipts.map((r) => r.registrationId) } },
      select: entryFields,
    });
    return new Map(entries.map((e) => [e.id, e]));
  }

  async list(eventId: string, q: PaginationDto, lang: string) {
    const event = await this.events.row(eventId);
    if (event.deletedAt) throw new BizException('NOT_FOUND');
    const tx = this.db.client;
    const where = { eventId };
    const [changes, total, locales] = await Promise.all([
      tx.eventScheduleChange.findMany({
        where,
        orderBy: { version: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          receipts: { where: { supersededAt: null }, orderBy: { registrationId: 'asc' } },
        },
      }),
      tx.eventScheduleChange.count({ where }),
      tx.locale.findMany(),
    ]);
    const entries = await this.recipients(
      tx,
      eventId,
      changes.flatMap((c) => c.receipts),
    );
    return pageResult(
      changes.map((c) => ({
        ...describe(c, lang, locales),
        recipients: c.receipts.flatMap((r) => {
          const row = entries.get(r.registrationId);
          const state = receiptState(event, r, row, c.createdAt);
          if (!row || state === 'UNRELATED') return [];
          return [
            {
              no: row.no,
              teamName: row.teamName,
              canAcknowledge: state === 'PENDING',
              notifiedAt: r.notifiedAt,
              acknowledgedAt: r.acknowledgedAt,
            },
          ];
        }),
      })),
      total,
      q,
    );
  }

  async notify(eventId: string, id: string, actor: AuditActor) {
    return this.db.client.$transaction(
      async (tx) => {
        const event = await this.events.row(eventId, tx, true);
        if (!scheduleOpen(event)) throw new BizException('INVALID_STATE_TRANSITION');
        const change = await tx.eventScheduleChange.findFirst({
          where: { id, eventId },
          include: {
            receipts: {
              where: { notifiedAt: null, acknowledgedAt: null, supersededAt: null },
              orderBy: { registrationId: 'asc' },
            },
          },
        });
        if (!change) throw new BizException('NOT_FOUND');
        const entries = await this.recipients(tx, eventId, change.receipts);
        const users = await tx.user.findMany({
          where: { id: { in: [...entries.values()].map((e) => e.userId) }, status: 'ACTIVE' },
          select: { id: true, locale: true },
        });
        const byId = new Map(users.map((u) => [u.id, u]));
        const locales = await tx.locale.findMany();
        const sent: string[] = [];
        const unavailable = new Set<string>();
        for (const receipt of change.receipts) {
          const row = entries.get(receipt.registrationId),
            user = byId.get(receipt.userId);
          if (!row || !user || receiptState(event, receipt, row, change.createdAt) !== 'PENDING')
            continue;
          if (unavailable.has(user.locale)) continue;
          const view = describe(change, user.locale, locales, row.teamId);
          const delivered = await this.notifications.send(
            'EVENT_SCHEDULE_CHANGED',
            'INBOX',
            user.id,
            user.locale,
            {
              eventName: resolveText(event.name, user.locale, locales).value,
              title: (view.after ?? view.before)!.title,
              no: row.no,
              link: '/me/registrations/' + row.no + '#schedule-changes',
            },
            user.id,
            undefined,
            tx,
          );
          if (delivered) sent.push(row.id);
          else unavailable.add(user.locale); // disabled inbox channel or no enabled template
          if (sent.length >= 50) break;
        }
        if (sent.length)
          await tx.eventScheduleReceipt.updateMany({
            where: { changeId: id, registrationId: { in: sent } },
            data: { notifiedAt: new Date() },
          });
        await this.audit.write(
          {
            ...actor,
            action: 'event.schedule.notify',
            resourceType: 'event_schedule_changes',
            resourceId: id,
            after: { eventId, sent: sent.length },
          },
          tx,
        );
        return { sent: sent.length };
      },
      { isolationLevel: 'ReadCommitted', timeout: 15000 },
    );
  }
}
