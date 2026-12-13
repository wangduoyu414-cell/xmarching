import { Videos } from '../domain/review/videos';
import { TransactionRetention } from './transaction-retention';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { Db } from '../infra/prisma';
import { RedisStore } from '../infra/redis';
import { Prisma } from '../generated/prisma/client';
import { logger } from '../common/logging';
import { Settings, businessDate } from '../domain/site/settings';
import { ExchangeRates } from '../domain/site/fx';
import { Notifications } from '../domain/notifications/notifications';
import { Jobs } from './jobs';
interface RetentionConfig {
  verificationLogDays: number;
  auditLogDays: number;
  notificationDays: number;
  transactionPiiYears: number;
  voteIpDaysAfterEnd: number;
}
@Injectable()
export class Maintenance implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    private readonly redis: RedisStore,
    private readonly settings: Settings,
    private readonly fx: ExchangeRates,
    private readonly notifications: Notifications,
    private readonly jobs: Jobs,
    private readonly transactions: TransactionRetention,
    private readonly videos: Videos,
  ) {
    jobs.register('retention.cleanup', () => this.cleanup());
    jobs.register('alerts.check', () => this.alerts());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT === 'true') return;
    await this.jobs.schedule('retention.cleanup', '0 4 * * *');
    await this.jobs.schedule('alerts.check', 600000);
  }
  async cleanup() {
    const config = await this.settings.get<RetentionConfig>('retention.config'),
      now = Date.now();
    const removed: Record<string, number> = {};
    // Static table names only; short bounded batches avoid holding a large delete transaction.
    const tables = [
      ['verification_logs', config.verificationLogDays],
      ['audit_logs', config.auditLogDays],
      ['notifications', config.notificationDays],
      ['notification_deliveries', config.notificationDays],
    ] as const;
    for (const [table, days] of tables) {
      const cutoff = new Date(now - days * 86400000);
      removed[table] = 0;
      for (let batch = 0; batch < 20; batch++) {
        const count = await this.db.client.$executeRaw(
          Prisma.sql`DELETE FROM ${Prisma.raw('`' + table + '`')} WHERE created_at < ${cutoff} ${table === 'notification_deliveries' ? Prisma.sql`AND status IN ('SENT','FAILED') AND payload_cipher IS NULL` : Prisma.empty} LIMIT 500`,
        );
        removed[table] += count;
        if (count < 500) break;
      }
    }
    const voteCutoff = new Date(now - config.voteIpDaysAfterEnd * 86400000);
    removed.vote_pii = await this.db.client
      .$executeRaw`UPDATE vote_records r INNER JOIN vote_campaigns c ON c.id=r.campaign_id SET r.ip=NULL,r.device_id=NULL,r.ua=NULL WHERE c.end_at<${voteCutoff} AND (r.ip IS NOT NULL OR r.device_id IS NOT NULL OR r.ua IS NOT NULL)`;
    removed.videos = await this.videos.cleanup();
    const anonymized = await this.transactions.cleanup(config.transactionPiiYears, new Date(now));
    removed.orders_anonymized = anonymized.orders;
    removed.registrations_anonymized = anonymized.registrations;
    removed.exchange_rate_snapshots = (await this.fx.cleanup()).removed;
    logger.info({ removed }, 'Retention cleanup completed');
    return removed;
  }
  async alerts() {
    const errors: string[] = [];
    let used = 0,
      failures: Record<string, number> = {};
    const check = async (name: string, action: () => Promise<void>) => {
      try {
        await action();
      } catch {
        errors.push(name);
        logger.error({ source: name }, 'Alert check failed');
      }
    };
    await check('sms', async () => {
      const limits = await this.settings.get<{ globalDaily: number; alertRatio: number }>(
          'sms.limits',
        ),
        day = businessDate();
      used = await this.redis.client.zcard(`code-limit:SMS:global:${day}`);
      if (used >= limits.globalDaily * limits.alertRatio) {
        logger.warn({ day, used, limit: limits.globalDaily }, 'SMS daily usage threshold reached');
        await this.notifications.alertOnce(
          'sms-alert:' + day,
          129600,
          `SMS daily usage: ${used}/${limits.globalDaily}`,
        );
      }
    });
    if (this.fx.enabled)
      await check('fx', async () => {
        await this.fx.current();
      });
    await check('job-counters', async () => {
      failures = await this.jobs.failures();
    });
    for (const [name, count] of Object.entries(failures)) {
      const threshold = ['search.rebuild', 'auth.completeDeletion'].includes(name) ? 1 : 3;
      if (name === 'revalidate.web' || name === 'fx.refresh' || count < threshold) continue;
      await check(name, async () => {
        logger.error({ name, consecutiveFailures: count }, 'Job failure threshold reached');
        await this.notifications.alertOnce(
          'job-alert:' + name,
          3600,
          `Job ${name} failed ${count} consecutive times after retries`,
        );
      });
    }
    if (errors.length) throw new Error('Alert checks failed: ' + errors.join(', '));
    return { smsUsed: used, failures };
  }
}
