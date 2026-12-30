import { Injectable, OnModuleInit, OnModuleDestroy, OnApplicationBootstrap } from '@nestjs/common';
import { Queue, Worker, Job, UnrecoverableError } from 'bullmq';
import { createHmac } from 'node:crypto';
import { ulid } from 'ulid';
import { Prisma } from '../generated/prisma/client';
import { Env } from '../config/env';
import { Db } from '../infra/prisma';
import { RedisStore } from '../infra/redis';
import { Providers } from '../infra/providers';
import { encrypt, decrypt } from '../common/crypto';
import { redact, logger } from '../common/logging';
import { TaggedCache } from '../common/redis-tools';
import { DeliveryError } from '../infra/delivery-error';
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
  providerTemplateCode?: string;
}
@Injectable()
export class Jobs implements OnModuleInit, OnModuleDestroy, OnApplicationBootstrap {
  private queue?: Queue;
  private worker?: Worker;
  private readonly handlers = new Map<string, (data: unknown) => Promise<unknown>>();
  register(name: string, handler: (data: unknown) => Promise<unknown>) {
    this.handlers.set(name, handler);
  }
  async kick(name: string, data: object = {}) {
    if (!this.queue || !this.handlers.has(name)) throw new Error('Job handler not started');
    const job = await this.queue.add(name, data, {
      attempts: 4,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: 100,
      removeOnFail: 100,
    });
    return { jobId: job.id! };
  }
  async unschedule(name: string) {
    if (!this.queue) throw new Error('Queue not started');
    await this.queue.removeJobScheduler(name);
  }
  async schedule(name: string, every: number | string) {
    if (!this.queue) throw new Error('Queue not started');
    await this.queue.upsertJobScheduler(
      name,
      typeof every === 'number' ? { every } : { pattern: every, tz: 'Asia/Shanghai' },
      {
        name,
        data: {},
        opts: {
          attempts: 4,
          backoff: { type: 'exponential', delay: 1000 },
          removeOnComplete: 100,
          removeOnFail: 100,
        },
      },
    );
  }
  constructor(
    private readonly env: Env,
    private readonly db: Db,
    private readonly providers: Providers,
    private readonly cache: TaggedCache,
    private readonly redis: RedisStore,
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
    this.queue.on('error', (error) => logger.error({ errorType: error.name }, 'Queue error'));
    this.worker = new Worker('xmarching', (job) => this.process(job), {
      connection,
      concurrency: Number(this.env.get('JOB_CONCURRENCY')),
      lockDuration: 120000,
      lockRenewTime: 30000,
      settings: {
        backoffStrategy: (attempts) => [60000, 300000, 1800000][attempts - 1] ?? 1800000,
      },
    });
    this.worker.on('error', (error) => logger.error({ errorType: error.name }, 'Worker error'));
    this.worker.on('stalled', (jobId) => logger.warn({ jobId }, 'Job stalled'));
    this.worker.on('failed', (job) =>
      logger.error({ jobId: job?.id, name: job?.name }, 'Job failed'),
    );
  }
  async revalidate(tags: string[], options: { immediate?: boolean } = {}) {
    await this.cache.invalidate(tags);
    const data = { tags: [...new Set(tags)] };
    if (options.immediate) {
      try {
        await this.refreshWeb(data, 1500);
        return;
      } catch {
        // Saving has already committed. Keep the normal retry path when the site is busy.
        logger.warn({ tags: data.tags }, 'Web refresh deferred to worker');
      }
    }
    if (!this.queue) throw new Error('Queue not started');
    await this.queue.add('revalidate.web', data, {
      attempts: 4,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: 100,
      removeOnFail: 100,
    });
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true') await this.schedule('notify.deliver', 60000);
  }
  async prepare(p: NotificationInput, tx: Prisma.TransactionClient = this.db.client) {
    const id = ulid();
    await tx.notificationDelivery.create({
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
        payloadCipher: encrypt(JSON.stringify(p), this.env),
      },
    });
    return { jobId: id };
  }
  private async enqueue(id: string) {
    if (!this.queue) throw new Error('Queue not started');
    await this.queue.add(
      'notify.deliver',
      { deliveryId: id },
      {
        jobId: id,
        attempts: 4,
        backoff: { type: 'custom' },
        removeOnComplete: true,
        removeOnFail: { age: 86400, count: 1000 },
      },
    );
  }
  async notify(p: NotificationInput) {
    const prepared = await this.prepare(p);
    try {
      await this.enqueue(prepared.jobId);
    } catch (error) {
      if (p.key === 'AUTH_CODE')
        await this.db.client.notificationDelivery.update({
          where: { id: prepared.jobId },
          data: { status: 'FAILED', error: 'ENQUEUE_FAILED', payloadCipher: null },
        });
      throw error;
    }
    return prepared;
  }
  async recoverNotifications() {
    if (!this.queue) throw new Error('Queue not started');
    const pending = await this.db.client.notificationDelivery.findMany({
      where: {
        status: { in: ['QUEUED', 'FAILED'] },
        attempts: { lt: 4 },
        payloadCipher: { not: null },
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    for (const row of pending) if (!(await this.queue.getJob(row.id))) await this.enqueue(row.id);
  }
  async failures() {
    const values = await this.redis.client.hgetall('jobs:consecutive-failures');
    return Object.fromEntries(Object.entries(values).map(([name, count]) => [name, Number(count)]));
  }
  async process(job: Job) {
    const track =
      job.name !== 'revalidate.web' &&
      (job.name !== 'notify.deliver' || Boolean(job.data?.deliveryId));
    try {
      const result = await this.execute(job);
      if (track) {
        try {
          await this.redis.client
            .multi()
            .hdel('jobs:consecutive-failures', job.name)
            .del('job-alert:' + job.name)
            .exec();
        } catch {
          logger.error({ name: job.name }, 'Job success counter unavailable');
        }
      }
      return result;
    } catch (error) {
      if (
        track &&
        (error instanceof UnrecoverableError || job.attemptsMade + 1 >= (job.opts?.attempts ?? 1))
      ) {
        try {
          await this.redis.client.hincrby('jobs:consecutive-failures', job.name, 1);
        } catch {
          logger.error({ name: job.name }, 'Job failure counter unavailable');
        }
      }
      throw error;
    }
  }
  private async refreshWeb(data: { tags: string[] }, timeout: number) {
    const res = await fetch(this.env.get('REVALIDATE_URL'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Revalidate-Secret': this.env.get('REVALIDATE_SECRET'),
      },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(timeout),
    });
    if (!res.ok) throw new Error('Revalidation upstream unavailable');
  }
  private async execute(job: Job) {
    if (job.name === 'revalidate.web') return this.refreshWeb(job.data as { tags: string[] }, 5000);
    const handler = this.handlers.get(job.name);
    if (handler) return handler(job.data);
    if (job.name !== 'notify.deliver') throw new Error('Job has no active handler in this phase');
    const { deliveryId, payload } = job.data as { deliveryId?: string; payload?: string };
    if (!deliveryId) return this.recoverNotifications();
    const d = await this.db.client.notificationDelivery.findUniqueOrThrow({
      where: { id: deliveryId },
    });
    if (d.status === 'SENT') return;
    if (d.error === 'DELIVERY_IN_PROGRESS') {
      // A previous worker may have submitted to the provider before losing its
      // connection/process. None of these providers guarantees idempotent sends.
      await this.db.client.notificationDelivery.updateMany({
        where: { id: deliveryId, error: 'DELIVERY_IN_PROGRESS', status: { not: 'SENT' } },
        data: { status: 'FAILED', error: 'DELIVERY_UNCERTAIN', payloadCipher: null },
      });
      throw new UnrecoverableError('DELIVERY_UNCERTAIN');
    }
    const encrypted = d.payloadCipher ?? (d.status === 'QUEUED' ? payload : undefined);
    if (d.status === 'FAILED' && !encrypted) return;
    const snapshot = {
      id: deliveryId,
      status: d.status,
      attempts: d.attempts,
      error: d.error,
      payloadCipher: d.payloadCipher,
    };
    if (
      !encrypted ||
      d.attempts >= 4 ||
      (d.key === 'AUTH_CODE' && Date.now() - d.createdAt.getTime() >= 300000)
    ) {
      await this.db.client.notificationDelivery.updateMany({
        where: snapshot,
        data: {
          status: 'FAILED',
          error: d.attempts >= 4 ? 'DELIVERY_ATTEMPTS_EXHAUSTED' : 'PAYLOAD_EXPIRED',
          payloadCipher: null,
        },
      });
      return;
    }
    const p = JSON.parse(decrypt(encrypted, this.env)) as NotificationInput;
    const claimed = await this.db.client.notificationDelivery.updateMany({
      where: snapshot,
      data: { attempts: { increment: 1 }, error: 'DELIVERY_IN_PROGRESS' },
    });
    if (!claimed.count) return;
    let accepted: { messageId: string } | undefined;
    try {
      accepted =
        p.channel === 'EMAIL'
          ? await this.providers.email.send({
              to: p.to,
              subject: p.subject ?? p.key,
              html: p.html ?? '',
              text: p.text,
            })
          : await this.providers.sms.send({
              phoneE164: p.to,
              templateKey: p.providerTemplateCode ?? p.key,
              locale: p.locale,
              params: p.params ?? {},
              text: p.text,
              businessKey: p.key,
              deliveryId,
              validitySeconds: Math.max(
                1,
                Math.floor((d.createdAt.getTime() + 300000 - Date.now()) / 1000),
              ),
            });
      await this.db.client.notificationDelivery.update({
        where: { id: deliveryId },
        data: {
          status: 'SENT',
          sentAt: new Date(),
          providerMessageId: accepted.messageId,
          error: null,
          payloadCipher: null,
        },
      });
    } catch (error) {
      const safe = accepted
        ? new DeliveryError('DELIVERY_UNCERTAIN')
        : error instanceof DeliveryError
          ? error
          : new DeliveryError('DELIVERY_UNCERTAIN');
      const retry = safe.retryable && d.attempts + 1 < 4;
      const recorded = await this.db.client.notificationDelivery.updateMany({
        where: { id: deliveryId, error: 'DELIVERY_IN_PROGRESS', status: { not: 'SENT' } },
        data: {
          status: 'FAILED',
          error: safe.message,
          payloadCipher: retry ? encrypted : null,
          ...(accepted ? { providerMessageId: accepted.messageId } : {}),
        },
      });
      // A successful database commit can lose its acknowledgement. Never replace
      // the already committed SENT record with FAILED or send the message again.
      if (
        !recorded.count &&
        (await this.db.client.notificationDelivery.findUniqueOrThrow({ where: { id: deliveryId } }))
          .status === 'SENT'
      )
        return;
      if (!retry) throw new UnrecoverableError(safe.message);
      throw new Error(safe.message);
    }
  }
  async onModuleDestroy() {
    await this.worker?.close();
    await this.queue?.close();
  }
}
