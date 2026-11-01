import { Injectable, OnModuleInit, OnModuleDestroy, OnApplicationBootstrap } from '@nestjs/common';
import { Queue, Worker, Job } from 'bullmq';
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
export class Jobs
  implements OnModuleInit, OnModuleDestroy, OnApplicationBootstrap, OnApplicationBootstrap
{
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
      if (track && job.attemptsMade + 1 >= (job.opts?.attempts ?? 1)) {
        try {
          await this.redis.client.hincrby('jobs:consecutive-failures', job.name, 1);
        } catch {
          logger.error({ name: job.name }, 'Job failure counter unavailable');
        }
      }
      throw error;
    }
  }
  private async execute(job: Job) {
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
    const handler = this.handlers.get(job.name);
    if (handler) return handler(job.data);
    if (job.name !== 'notify.deliver') throw new Error('Job has no active handler in this phase');
    const { deliveryId, payload } = job.data as { deliveryId?: string; payload?: string };
    if (!deliveryId) return this.recoverNotifications();
    const d = await this.db.client.notificationDelivery.findUniqueOrThrow({
      where: { id: deliveryId },
    });
    if (d.status === 'SENT') return;
    const encrypted = d.payloadCipher ?? payload;
    if (!encrypted || (d.key === 'AUTH_CODE' && Date.now() - d.createdAt.getTime() >= 300000)) {
      await this.db.client.notificationDelivery.update({
        where: { id: deliveryId },
        data: { status: 'FAILED', error: 'PAYLOAD_EXPIRED', payloadCipher: null },
      });
      return;
    }
    const p = JSON.parse(decrypt(encrypted, this.env)) as NotificationInput;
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
              templateKey: p.providerTemplateCode ?? p.key,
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
          payloadCipher: null,
        },
      });
    } catch {
      await this.db.client.notificationDelivery.update({
        where: { id: deliveryId },
        data: {
          status: 'FAILED',
          error: 'PROVIDER_UNAVAILABLE',
          ...(job.attemptsMade >= 3 ? { payloadCipher: null } : {}),
        },
      });
      throw new Error('Notification provider unavailable');
    }
  }
  async onModuleDestroy() {
    await this.worker?.close();
    await this.queue?.close();
  }
}
