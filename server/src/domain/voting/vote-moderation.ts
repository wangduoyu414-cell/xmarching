import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Db } from '../../infra/prisma';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { Jobs } from '../../jobs/jobs';
import { Settings } from '../site/settings';
@Injectable()
export class VoteModeration implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
    private readonly jobs: Jobs,
    private readonly settings: Settings,
  ) {
    jobs.register('vote.detectAnomaly', () => this.detect());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('vote.detectAnomaly', 600000);
  }
  async flag(ids: string[], reason: string, actor?: AuditActor) {
    const campaigns = await this.db.client.voteRecord.findMany({
      where: { id: { in: ids } },
      select: { campaignId: true },
    });
    if (actor && campaigns.length !== new Set(ids.map((id) => id.toUpperCase())).size)
      throw new BizException('NOT_FOUND');
    let affected = 0;
    for (const campaignId of [...new Set(campaigns.map((c) => c.campaignId))].sort())
      affected += await this.db.client.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM vote_campaigns WHERE id=${campaignId} FOR UPDATE`;
          const rows = await tx.voteRecord.findMany({
            where: {
              id: { in: ids },
              campaignId,
              status: 'VALID',
              ...(!actor ? { reviewedAt: null } : {}),
            },
            orderBy: [{ itemId: 'asc' }, { id: 'asc' }],
          });
          for (const row of rows) {
            await tx.voteRecord.update({
              where: { id: row.id },
              data: {
                status: 'FLAGGED',
                flagReason: reason,
                reviewedBy: actor?.adminId ?? null,
                reviewedAt: actor ? new Date() : null,
              },
            });
            await tx.voteItem.update({
              where: { id: row.itemId },
              data: { voteCount: { decrement: 1 }, flaggedCount: { increment: 1 } },
            });
          }
          if (rows.length)
            await this.audit.write(
              {
                adminId: actor?.adminId ?? null,
                ip: actor?.ip ?? '',
                ua: actor?.ua ?? 'vote.detectAnomaly',
                action: 'vote_record.flag',
                resourceType: 'vote_records',
                resourceId: campaignId,
                reason,
                after: { ids: rows.map((r) => r.id) },
              },
              tx,
            );
          return rows.length;
        },
        { isolationLevel: 'ReadCommitted', timeout: 30000 },
      );
    if (affected) await this.jobs.revalidate(['votes', 'rankings', 'works', 'home']);
    return { affected };
  }
  async review(ids: string[], action: 'invalidate' | 'restore', actor: AuditActor) {
    const records = await this.db.client.voteRecord.findMany({
      where: { id: { in: ids } },
      select: { campaignId: true },
    });
    if (records.length !== new Set(ids.map((id) => id.toUpperCase())).size)
      throw new BizException('NOT_FOUND');
    let affected = 0;
    for (const campaignId of [...new Set(records.map((r) => r.campaignId))].sort())
      affected += await this.db.client.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM vote_campaigns WHERE id=${campaignId} FOR UPDATE`;
          const rows = await tx.voteRecord.findMany({
            where: {
              id: { in: ids },
              campaignId,
              status: action === 'invalidate' ? 'FLAGGED' : { in: ['FLAGGED', 'INVALIDATED'] },
            },
            orderBy: [{ itemId: 'asc' }, { id: 'asc' }],
          });
          for (const row of rows) {
            await tx.voteRecord.update({
              where: { id: row.id },
              data: {
                status: action === 'invalidate' ? 'INVALIDATED' : 'VALID',
                reviewedBy: actor.adminId,
                reviewedAt: new Date(),
              },
            });
            // 04 §17.5: invalidation leaves candidate counters unchanged; only FLAGGED restoration subtracts flaggedCount.
            if (action === 'restore')
              await tx.voteItem.update({
                where: { id: row.itemId },
                data: {
                  voteCount: { increment: 1 },
                  ...(row.status === 'FLAGGED' ? { flaggedCount: { decrement: 1 } } : {}),
                },
              });
          }
          if (rows.length)
            await this.audit.write(
              {
                ...actor,
                action: 'vote_record.' + action,
                resourceType: 'vote_records',
                resourceId: campaignId,
                after: { ids: rows.map((r) => r.id) },
              },
              tx,
            );
          return rows.length;
        },
        { isolationLevel: 'ReadCommitted', timeout: 30000 },
      );
    if (affected) await this.jobs.revalidate(['votes', 'rankings', 'works', 'home']);
    return { affected };
  }
  async detect() {
    const { anomaly } = await this.settings.get<{
      anomaly: {
        ipDailyVotes: number;
        ipDistinctUsers: number;
        deviceDistinctUsers: number;
        newAccountHours: number;
      };
    }>('vote.config');
    const campaigns = await this.db.client.voteCampaign.findMany({
      where: {
        status: 'PUBLISHED',
        deletedAt: null,
        startAt: { lte: new Date() },
        endAt: { gte: new Date(Date.now() - 86400000) },
      },
    });
    let affected = 0;
    for (const c of campaigns) {
      const rows = await this.db.client.voteRecord.findMany({
        where: { campaignId: c.id },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      const ips = new Map<string, typeof rows>(),
        devices = new Map<string, typeof rows>(),
        badIps = new Set<string>(),
        badDevices = new Set<string>();
      for (const r of rows) {
        const day = r.voteDate.toISOString().slice(0, 10);
        if (r.ip) {
          const key = day + ':' + r.ip;
          ips.set(key, [...(ips.get(key) ?? []), r]);
          if (r.status !== 'VALID') badIps.add(r.ip);
        }
        if (r.deviceId) {
          const key = day + ':' + r.deviceId;
          devices.set(key, [...(devices.get(key) ?? []), r]);
          if (r.status !== 'VALID') badDevices.add(r.deviceId);
        }
      }
      const flagged = new Map<string, string>();
      for (const group of ips.values()) {
        if (new Set(group.map((r) => r.userId)).size > anomaly.ipDistinctUsers) {
          for (const r of group) flagged.set(r.id, 'IP_MULTI_ACCOUNT');
          if (group[0].ip) badIps.add(group[0].ip);
        } else if (group.length > anomaly.ipDailyVotes) {
          for (const r of group.slice(anomaly.ipDailyVotes)) flagged.set(r.id, 'IP_VOLUME');
          if (group[0].ip) badIps.add(group[0].ip);
        }
      }
      for (const group of devices.values())
        if (new Set(group.map((r) => r.userId)).size > anomaly.deviceDistinctUsers) {
          for (const r of group) if (!flagged.has(r.id)) flagged.set(r.id, 'DEVICE_MULTI_ACCOUNT');
          if (group[0].deviceId) badDevices.add(group[0].deviceId);
        }
      const users = await this.db.client.user.findMany({
          where: { id: { in: [...new Set(rows.map((r) => r.userId))] } },
          select: { id: true, createdAt: true },
        }),
        created = new Map(users.map((u) => [u.id, +u.createdAt]));
      for (const r of rows)
        if (
          !flagged.has(r.id) &&
          +r.createdAt - (created.get(r.userId) ?? 0) < anomaly.newAccountHours * 3600000 &&
          ((r.ip && badIps.has(r.ip)) || (r.deviceId && badDevices.has(r.deviceId)))
        )
          flagged.set(r.id, 'NEW_ACCOUNT');
      for (const reason of [...new Set(flagged.values())]) {
        const ids = rows
          .filter((r) => r.status === 'VALID' && !r.reviewedAt && flagged.get(r.id) === reason)
          .map((r) => r.id);
        for (let start = 0; start < ids.length; start += 500)
          affected += (await this.flag(ids.slice(start, start + 500), reason)).affected;
      }
    }
    return { affected };
  }
}
