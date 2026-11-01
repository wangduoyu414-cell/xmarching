import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { Queue, Worker, Job } from 'bullmq';
import { createHmac } from 'node:crypto';
import { ulid } from 'ulid';
import { Env } from '../config/env';
import { Db } from '../infra/prisma';
import { Providers } from '../infra/providers';
import { encrypt, decrypt } from '../common/crypto';
import { redact, logger } from '../common/logging';
import { TaggedCache } from '../common/redis-tools';
export interface NotificationInput {
  key: string;
  channel: 'EMAIL' | 'SMS';
  locale: string;
  userId?: string;
  to: string;
  subject?: string;
  html?: string;
  text?: string;
  params?: Record<string, string>;
}
@Injectable()
export class Jobs implements OnModuleInit, OnModuleDestroy {
  private queue?: Queue;
  private worker?: Worker;
  constructor(
    private readonly env: Env,
    private readonly db: Db,
    private readonly providers: Providers,
    private readonly cache: TaggedCache,
  ) {}
  async onModuleInit() {
    if (process.env.OPENAPI_EXPORT === 'true') return;
    const u = new URL(this.env.get('REDIS_URL'));
    const connection = {
      host: u.hostname,
      port: Number(u.port || 6379),
      username: u.username || undefined,
      password: u.password || undefined,
      db: Number(u.pathname.slice(1) || 0),
      ...(u.protocol === 'rediss:' ? { tls: {} } : {}),
    };
    this.queue = new Queue('xmarching', { connection });
    this.worker = new Worker('xmarching', (job) => this.process(job), {
      connection,
      concurrency: 4,
      settings: {
        backoffStrategy: (attempts) => [60000, 300000, 1800000][attempts - 1] ?? 1800000,
      },
    });
    this.worker.on('failed', (job) =>
      logger.error({ jobId: job?.id, name: job?.name }, 'Job failed'),
    );
  }
  async revalidate(tags: string[]) {
    await this.cache.invalidate(tags);
    if (!this.queue) throw new Error('Queue not started');
    await this.queue.add(
      'revalidate.web',
      { tags: [...new Set(tags)] },
      {
        attempts: 4,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: 100,
        removeOnFail: 100,
      },
    );
  }
  async notify(p: NotificationInput) {
    if (!this.queue) throw new Error('Queue not started');
    const id = ulid();
    await this.db.client.notificationDelivery.create({
      data: {
        id,
        key: p.key,
        channel: p.channel,
        locale: p.locale,
        userId: p.userId,
        toMasked: String(redact(p.to, p.channel === 'SMS' ? 'phone' : 'email')),
        toHash: createHmac('sha256', this.env.get('HASH_PEPPER')).update(p.to).digest('hex'),
        status: 'QUEUED',
        attempts: 0,
      },
    });
    await this.queue.add(
      'notify.deliver',
      { deliveryId: id, payload: encrypt(JSON.stringify(p), this.env) },
      {
        jobId: id,
        attempts: 4,
        backoff: { type: 'custom' },
        removeOnComplete: true,
        removeOnFail: { age: 86400, count: 1000 },
      },
    );
    return { jobId: id };
  }
  async process(job: Job) {
    if (job.name === 'revalidate.web') {
      const data = job.data as { tags: string[] };
      const res = await fetch(this.env.get('REVALIDATE_URL'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Revalidate-Secret': this.env.get('REVALIDATE_SECRET'),
        },
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error('Revalidation upstream unavailable');
      return;
    }
    if (job.name !== 'notify.deliver') throw new Error('Job has no active handler in this phase');
    const { deliveryId, payload } = job.data as { deliveryId: string; payload: string };
    const d = await this.db.client.notificationDelivery.findUniqueOrThrow({
      where: { id: deliveryId },
    });
    if (d.status === 'SENT') return;
    const p = JSON.parse(decrypt(payload, this.env)) as NotificationInput;
    await this.db.client.notificationDelivery.update({
      where: { id: deliveryId },
      data: { attempts: { increment: 1 } },
    });
    try {
      const sent =
        p.channel === 'EMAIL'
          ? await this.providers.email.send({
              to: p.to,
              subject: p.subject ?? p.key,
              html: p.html ?? '',
              text: p.text,
            })
          : await this.providers.sms.send({
              phoneE164: p.to,
              templateKey: p.key,
              locale: p.locale,
              params: p.params ?? {},
            });
      await this.db.client.notificationDelivery.update({
        where: { id: deliveryId },
        data: {
          status: 'SENT',
          sentAt: new Date(),
          providerMessageId: sent.messageId,
          error: null,
        },
      });
    } catch {
      await this.db.client.notificationDelivery.update({
        where: { id: deliveryId },
        data: { status: 'FAILED', error: 'PROVIDER_UNAVAILABLE' },
      });
      throw new Error('Notification provider unavailable');
    }
  }
  async onModuleDestroy() {
    await this.worker?.close();
    await this.queue?.close();
  }
}
