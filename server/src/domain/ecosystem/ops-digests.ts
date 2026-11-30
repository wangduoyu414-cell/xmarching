import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Jobs } from '../../jobs/jobs';
import { Prisma } from '../../generated/prisma/client';
import { lockConfiguration } from '../site/configuration';
import { opsJson, requireOperator } from './operations';
import {
  OpsDigestSettingDto,
  OpsDigestPreferenceDto,
  OpsDigestSummaryDto,
  OpsDigestDeliveryDto,
} from './operations.dto';
import { PlanListQueryDto } from './shared.dto';
import { OpsDigestAdapter } from '../../infra/ops-digest';
import { DeliveryError } from '../../infra/delivery-error';
export { OpsDigestAdapter } from '../../infra/ops-digest';

export function minuteOfDay(time: string) {
  if (typeof time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    throw new BizException('VALIDATION_FAILED');
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}
export function inQuietHours(minute: number, start: string, end: string) {
  const a = minuteOfDay(start),
    b = minuteOfDay(end);
  return a < b ? minute >= a && minute < b : a > b && (minute >= a || minute < b);
}
export function shanghaiClock(now: Date) {
  const local = new Date(+now + 8 * 3600000);
  return {
    day: local.toISOString().slice(0, 10),
    minute: local.getUTCHours() * 60 + local.getUTCMinutes(),
  };
}
export interface OpsDigestProvider {
  send(input: {
    idempotencyKey: string;
    channel: 'EMAIL' | 'WECOM';
    recipientAdminId: string;
    day: string;
    summary: OpsDigestSummaryDto;
  }): Promise<{ provider: string; messageId: string | null; simulated: boolean }>;
}
const defaults: OpsDigestSettingDto = {
  enabled: false,
  time: '08:00',
  timezone: 'Asia/Shanghai',
  channels: ['EMAIL'],
  recipientAdminIds: [],
  quietStart: '22:00',
  quietEnd: '08:00',
  version: 0,
};
const preferenceDefaults: OpsDigestPreferenceDto = {
  subscribed: true,
  quietStart: '22:00',
  quietEnd: '08:00',
  version: 0,
};

@Injectable()
export class OpsDigests implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
    private readonly provider: OpsDigestAdapter,
  ) {
    jobs.register('ops.dailyDigest', () => this.tick());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true') await this.jobs.schedule('ops.dailyDigest', 60000);
  }
  async settings(tx: Prisma.TransactionClient = this.db.client): Promise<OpsDigestSettingDto> {
    const row = await tx.opsDigestSetting.findUnique({ where: { key: 'DAILY' } });
    return row
      ? {
          enabled: row.enabled,
          time: row.time,
          timezone: row.timezone,
          channels: row.channels as string[],
          recipientAdminIds: row.recipientAdminIds as string[],
          version: row.version,
          quietStart: row.quietStart,
          quietEnd: row.quietEnd,
        }
      : { ...defaults };
  }
  async saveSettings(input: OpsDigestSettingDto, actor: AuditActor) {
    this.provider.validateSettings(input);
    minuteOfDay(input.time);
    minuteOfDay(input.quietStart);
    minuteOfDay(input.quietEnd);
    if (
      input.timezone !== 'Asia/Shanghai' ||
      input.channels.length !== 1 ||
      !['EMAIL', 'WECOM'].includes(input.channels[0]) ||
      new Set(input.recipientAdminIds).size !== input.recipientAdminIds.length ||
      (input.enabled && !input.recipientAdminIds.length)
    )
      throw new BizException('VALIDATION_FAILED');
    return this.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      await requireOperator(tx, actor.adminId, true);
      const old = await this.settings(tx);
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      for (const id of input.recipientAdminIds) await requireOperator(tx, id);
      const { version: _version, ...data } = input;
      const row = await tx.opsDigestSetting.upsert({
        where: { key: 'DAILY' },
        create: { key: 'DAILY', ...data },
        update: { ...data, version: { increment: 1 } },
      });
      await this.audit.write(
        {
          ...actor,
          action: 'ops.digest_settings',
          resourceType: 'ops_digest_settings',
          resourceId: 'DAILY',
          before: old,
          after: row,
        },
        tx,
      );
      return this.settings(tx);
    });
  }
  async preference(
    adminId: string,
    tx: Prisma.TransactionClient = this.db.client,
  ): Promise<OpsDigestPreferenceDto> {
    const row = await tx.opsDigestPreference.findUnique({ where: { adminId } });
    return row
      ? {
          subscribed: row.subscribed,
          quietStart: row.quietStart,
          quietEnd: row.quietEnd,
          version: row.version,
        }
      : { ...preferenceDefaults };
  }
  async savePreference(input: OpsDigestPreferenceDto, actor: AuditActor) {
    minuteOfDay(input.quietStart);
    minuteOfDay(input.quietEnd);
    return this.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      await requireOperator(tx, actor.adminId);
      const old = await this.preference(actor.adminId, tx);
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      const { version: _version, ...data } = input;
      const row = await tx.opsDigestPreference.upsert({
        where: { adminId: actor.adminId },
        create: { adminId: actor.adminId, ...data },
        update: { ...data, version: { increment: 1 } },
      });
      await this.audit.write(
        {
          ...actor,
          action: 'ops.digest_preference',
          resourceType: 'ops_digest_preferences',
          resourceId: actor.adminId,
          before: old,
          after: row,
        },
        tx,
      );
      return this.preference(actor.adminId, tx);
    });
  }
  async summary(
    now = new Date(),
    tx: Prisma.TransactionClient = this.db.client,
  ): Promise<OpsDigestSummaryDto> {
    const [open, overdue] = await Promise.all([
      tx.opsTask.groupBy({ by: ['source'], where: { status: 'OPEN' }, _count: { id: true } }),
      tx.opsTask.groupBy({
        by: ['source'],
        where: { status: 'OPEN', slaDueAt: { lte: now } },
        _count: { id: true },
      }),
    ]);
    const sources = open.map((g) => ({
      source: g.source,
      open: g._count.id,
      overdue: overdue.find((o) => o.source === g.source)?._count.id ?? 0,
    }));
    return {
      open: sources.reduce((a, b) => a + b.open, 0),
      overdue: sources.reduce((a, b) => a + b.overdue, 0),
      sources,
    };
  }
  async deliveries(query: PlanListQueryDto) {
    const [rows, total] = await Promise.all([
      this.db.client.opsDigestDelivery.findMany({
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        orderBy: [{ day: 'desc' }, { id: 'desc' }],
      }),
      this.db.client.opsDigestDelivery.count(),
    ]);
    return pageResult(
      rows.map((r): OpsDigestDeliveryDto => ({
        id: r.id,
        day: r.day,
        channel: r.channel as 'EMAIL' | 'WECOM',
        recipientAdminId: r.recipientAdminId,
        status: r.status,
        provider: r.provider,
        summary: r.summary as unknown as OpsDigestSummaryDto,
        createdAt: r.createdAt.toISOString(),
        ...(r.sentAt ? { sentAt: r.sentAt.toISOString() } : {}),
      })),
      total,
      query,
    );
  }
  async tick(time: Date | (() => Date) = () => new Date()) {
    if (!this.provider.enabled) return { prepared: 0, accepted: 0 };
    const clock = typeof time === 'function' ? time : () => time;
    const now = clock();
    const { day, minute } = shanghaiClock(now);
    const prepared = await this.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      const settings = await this.settings(tx);
      if (
        !settings.enabled ||
        !(await tx.featureFlag.findUnique({ where: { key: 'operations' } }))?.enabled ||
        minute < minuteOfDay(settings.time) ||
        inQuietHours(minute, settings.quietStart, settings.quietEnd)
      )
        return 0;
      this.provider.validateSettings(settings);
      if (
        settings.channels[0] === 'WECOM' &&
        (await tx.opsDigestDelivery.count({
          where: {
            day,
            channel: 'WECOM',
            status: { in: ['SENDING', 'SENT', 'UNCERTAIN', 'MOCK_ACCEPTED'] },
          },
        }))
      )
        return 0;
      const summary = await this.summary(now, tx);
      let count = 0;
      for (const id of settings.recipientAdminIds) {
        try {
          await requireOperator(tx, id);
        } catch (error) {
          if (error instanceof BizException) continue;
          throw error;
        }
        const pref = await this.preference(id, tx);
        if (!pref.subscribed || inQuietHours(minute, pref.quietStart, pref.quietEnd)) continue;
        const exists = await tx.opsDigestDelivery.findUnique({
          where: { day_recipientAdminId: { day, recipientAdminId: id } },
        });
        if (exists) continue;
        await tx.opsDigestDelivery.create({
          data: {
            id: ulid(),
            day,
            channel: settings.channels[0],
            recipientAdminId: id,
            settingsVersion: settings.version,
            summary: opsJson(summary),
          },
        });
        count++;
      }
      return count;
    });
    const pending = await this.db.client.opsDigestDelivery.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
    let accepted = 0;
    for (const pendingRow of pending) {
      const claimed = await this.db.client.$transaction(async (tx) => {
        await lockConfiguration(tx);
        const row = await tx.opsDigestDelivery.findUnique({ where: { id: pendingRow.id } });
        if (!row || row.status !== 'PENDING') return null;
        const settings = await this.settings(tx),
          pref = await this.preference(row.recipientAdminId, tx);
        let allowed = true;
        try {
          await requireOperator(tx, row.recipientAdminId);
        } catch (error) {
          if (error instanceof BizException) allowed = false;
          else throw error;
        }
        const active = !!(await tx.featureFlag.findUnique({ where: { key: 'operations' } }))
          ?.enabled;
        const current = shanghaiClock(clock());
        if (
          row.day !== current.day ||
          !allowed ||
          !settings.enabled ||
          !settings.recipientAdminIds.includes(row.recipientAdminId) ||
          !pref.subscribed ||
          !active
        ) {
          await tx.opsDigestDelivery.update({
            where: { id: row.id },
            data: { status: 'CANCELLED' },
          });
          return null;
        }
        if (
          current.minute < minuteOfDay(settings.time) ||
          inQuietHours(current.minute, settings.quietStart, settings.quietEnd) ||
          inQuietHours(current.minute, pref.quietStart, pref.quietEnd)
        )
          return null;
        return tx.opsDigestDelivery.update({
          where: { id: row.id },
          data: {
            status: 'SENDING',
            channel: settings.channels[0],
            settingsVersion: settings.version,
          },
        });
      });
      if (!claimed) continue;
      try {
        const receipt = await this.provider.send({
          idempotencyKey: claimed.id,
          channel: claimed.channel as 'EMAIL' | 'WECOM',
          recipientAdminId: claimed.recipientAdminId,
          day: claimed.day,
          summary: claimed.summary as unknown as OpsDigestSummaryDto,
        });
        await this.db.client.opsDigestDelivery.update({
          where: { id: claimed.id },
          data: {
            status: receipt.simulated ? 'MOCK_ACCEPTED' : 'SENT',
            provider: receipt.provider,
            providerMessageId: receipt.messageId,
            sentAt: clock(),
          },
        });
        accepted++;
      } catch (error) {
        // Never blindly retry an external write with an unknown delivery outcome.
        await this.db.client.opsDigestDelivery.updateMany({
          where: { id: claimed.id, status: 'SENDING' },
          data:
            error instanceof DeliveryError && error.message !== 'DELIVERY_UNCERTAIN'
              ? { status: 'FAILED', error: error.message }
              : { status: 'UNCERTAIN', error: 'DELIVERY_UNCERTAIN' },
        });
      }
    }
    return { prepared, accepted };
  }
}
