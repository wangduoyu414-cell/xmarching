import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { Job } from 'bullmq';
import { Jobs } from '../src/jobs/jobs';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Providers } from '../src/infra/providers';
import { Env } from '../src/config/env';
import { TaggedCache } from '../src/common/redis-tools';
import { encrypt } from '../src/common/crypto';
import { testEnv } from './env';

const redis = {
  client: {
    multi: () => {
      const chain = { hdel: () => chain, del: () => chain, exec: async () => [] };
      return chain;
    },
  },
} as unknown as RedisStore;
describe('P0 active job handlers', () => {
  let server: Server | undefined;
  afterEach(async () => {
    if (server)
      await new Promise<void>((resolve, reject) =>
        server!.close((e) => (e ? reject(e) : resolve())),
      );
    server = undefined;
  });
  test('revalidate.web sends tags and shared secret to the configured frontend', async () => {
    const calls: { tags: string[]; secret: string | undefined }[] = [];
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        calls.push({
          tags: JSON.parse(body).tags,
          secret: req.headers['x-revalidate-secret'] as string | undefined,
        });
        res.writeHead(200);
        res.end('{}');
      });
    });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    Object.assign(process.env, testEnv(), {
      REVALIDATE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/revalidate`,
    });
    const env = new Env();
    const jobs = new Jobs(env, {} as Db, {} as Providers, {} as TaggedCache, redis);
    await jobs.process({ name: 'revalidate.web', data: { tags: ['site'] } } as Job);
    expect(calls).toEqual([{ tags: ['site'], secret: env.get('REVALIDATE_SECRET') }]);
    const invalidate = jest.fn().mockResolvedValue(undefined);
    const publisher = new Jobs(
      env,
      {} as Db,
      {} as Providers,
      { invalidate } as unknown as TaggedCache,
      redis,
    );
    const add = jest.fn().mockResolvedValue({});
    Object.assign(publisher, { queue: { add } });
    const tags = ['website:zh-CN'];
    await publisher.revalidate(tags, { immediate: true });
    expect(invalidate).toHaveBeenCalledWith(tags);
    expect(calls[1]).toEqual({ tags, secret: env.get('REVALIDATE_SECRET') });
    expect(add).not.toHaveBeenCalled();
    server!.removeAllListeners('request');
    server!.on('request', (_req, res) => res.writeHead(503).end());
    await publisher.revalidate(tags, { immediate: true });
    expect(add).toHaveBeenCalledWith(
      'revalidate.web',
      { tags },
      expect.objectContaining({ attempts: 4 }),
    );
  });
  test('notify.deliver records provider success and skips an already sent delivery', async () => {
    Object.assign(process.env, testEnv());
    const env = new Env();
    const delivery = {
      status: 'QUEUED',
      attempts: 0,
      error: null as string | null,
      payloadCipher: null,
      createdAt: new Date(),
      providerMessageId: null as string | null,
    };
    const db = {
      client: {
        notificationDelivery: {
          findUniqueOrThrow: async () => ({ ...delivery }),
          updateMany: async ({
            data,
          }: {
            data: { error?: string; attempts?: { increment: number } };
          }) => {
            if (data.error) delivery.error = data.error;
            if (data.attempts) delivery.attempts += data.attempts.increment;
            return { count: 1 };
          },
          update: async ({
            data,
          }: {
            data: { status?: string; attempts?: { increment: number }; providerMessageId?: string };
          }) => {
            if (data.status) delivery.status = data.status;
            if (data.attempts) delivery.attempts += data.attempts.increment;
            if (data.providerMessageId) delivery.providerMessageId = data.providerMessageId;
          },
        },
      },
    };
    const email = { send: jest.fn().mockResolvedValue({ messageId: 'mailpit-message-id' }) };
    const jobs = new Jobs(
      env,
      db as unknown as Db,
      { email } as unknown as Providers,
      {} as TaggedCache,
      redis,
    );
    const payload = encrypt(
      JSON.stringify({
        key: 'ADMIN_ALERT',
        channel: 'EMAIL',
        locale: 'en',
        to: 'test@example.test',
        subject: 'Test',
        html: '<p>Test</p>',
      }),
      env,
    );
    const job = { name: 'notify.deliver', data: { deliveryId: 'delivery', payload } } as Job;
    await jobs.process(job);
    await jobs.process(job);
    expect(email.send).toHaveBeenCalledTimes(1);
    expect(delivery).toMatchObject({
      status: 'SENT',
      attempts: 1,
      providerMessageId: 'mailpit-message-id',
    });
  });
});
