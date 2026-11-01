import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Job } from 'bullmq';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Maintenance } from '../src/jobs/maintenance';
import { ExchangeRates } from '../src/domain/site/fx';
import { Jobs } from '../src/jobs/jobs';
import { Notifications } from '../src/domain/notifications/notifications';
import { businessDate } from '../src/domain/site/settings';
import { Prisma } from '../src/generated/prisma/client';
import { seed } from '../prisma/seed';
describe('P1 retention and scheduled alerts', () => {
  let app: INestApplication, db: Db, redis: RedisStore, maintenance: Maintenance, jobs: Jobs;
  const ids: string[] = [],
    keys = ['retention.config', 'sms.limits', 'fx.config', 'membership.config'];
  let settings: { key: string; value: Prisma.JsonValue }[];
  const id = () => {
    const value = ulid();
    ids.push(value);
    return value;
  };
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    redis = app.get(RedisStore);
    await redis.client.flushdb();
    await seed(db.client);
    await app.init();
    maintenance = app.get(Maintenance);
    jobs = app.get(Jobs);
    settings = await db.client.siteSetting.findMany({
      where: { key: { in: keys } },
      select: { key: true, value: true },
    });
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    if (db) {
      for (const s of settings ?? [])
        await db.client.siteSetting.update({
          where: { key: s.key },
          data: { value: s.value as Prisma.InputJsonValue },
        });
      const where = { id: { in: ids } };
      await db.client.verificationLog.deleteMany({ where });
      await db.client.auditLog.deleteMany({ where });
      await db.client.notification.deleteMany({ where });
      await db.client.notificationDelivery.deleteMany({ where });
      await db.client.exchangeRateSnapshot.deleteMany({ where });
    }
    if (app) await app.close();
  });
  test('retention deletes strictly expired records, preserves retry payloads and current FX, and is repeatable', async () => {
    const now = Date.now(),
      cutoff = new Date(now - 2 * 86400000),
      old = new Date(+cutoff - 1);
    const current = (
      await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'retention.config' } })
    ).value as Prisma.JsonObject;
    await db.client.siteSetting.update({
      where: { key: 'retention.config' },
      data: { value: { ...current, verificationLogDays: 2, auditLogDays: 2, notificationDays: 2 } },
    });
    const dateSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    try {
      const expired: string[] = [],
        kept: string[] = [];
      for (const createdAt of [old, cutoff]) {
        const v = id();
        (createdAt === old ? expired : kept).push(v);
        await db.client.verificationLog.create({
          data: {
            id: v,
            createdAt,
            channel: 'SMS',
            targetMasked: '***',
            targetHash: '0'.repeat(64),
            scene: 'LOGIN',
            ip: '127.0.0.1',
            result: 'SENT',
            provider: 'MOCK',
          },
        });
        const a = id();
        (createdAt === old ? expired : kept).push(a);
        await db.client.auditLog.create({
          data: {
            id: a,
            createdAt,
            action: 'test.retention',
            resourceType: 'test',
            ip: '',
            ua: '',
          },
        });
        const n = id();
        (createdAt === old ? expired : kept).push(n);
        await db.client.notification.create({
          data: { id: n, createdAt, userId: ulid(), key: 'TEST', title: 'Test', body: 'Test' },
        });
        const d = id();
        (createdAt === old ? expired : kept).push(d);
        await db.client.notificationDelivery.create({
          data: {
            id: d,
            createdAt,
            key: 'TEST',
            channel: 'EMAIL',
            locale: 'en',
            toMasked: '***',
            toHash: '0'.repeat(64),
            status: 'SENT',
            sentAt: createdAt,
          },
        });
      }
      const retry = id();
      await db.client.notificationDelivery.create({
        data: {
          id: retry,
          createdAt: old,
          key: 'TEST',
          channel: 'EMAIL',
          locale: 'en',
          toMasked: '***',
          toHash: '0'.repeat(64),
          status: 'FAILED',
          attempts: 4,
          payloadCipher: 'retained-for-reconciliation',
        },
      });
      const latest = await db.client.exchangeRateSnapshot.findFirstOrThrow({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });
      const removed = await maintenance.cleanup();
      expect(removed.verification_logs).toBeGreaterThanOrEqual(1);
      expect(removed.audit_logs).toBeGreaterThanOrEqual(1);
      for (const model of [
        db.client.verificationLog,
        db.client.auditLog,
        db.client.notification,
        db.client.notificationDelivery,
      ]) {
        const delegate = model as { count: (args: object) => Promise<number> };
        expect(await delegate.count({ where: { id: { in: expired } } })).toBe(0);
        expect(await delegate.count({ where: { id: { in: kept } } })).toBe(1);
      }
      expect(
        await db.client.notificationDelivery.findUnique({ where: { id: retry } }),
      ).not.toBeNull();
      expect(
        await db.client.exchangeRateSnapshot.findUnique({ where: { id: latest.id } }),
      ).not.toBeNull();
      expect(Object.values(await maintenance.cleanup()).every((v) => v === 0)).toBe(true);
    } finally {
      dateSpy.mockRestore();
    }
  });
  test('SMS threshold and stale FX share deduplication with foreground checks', async () => {
    const alert = jest.spyOn(app.get(Notifications), 'adminAlert').mockResolvedValue(undefined);
    const sms = (await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'sms.limits' } }))
      .value as Prisma.JsonObject;
    await db.client.siteSetting.update({
      where: { key: 'sms.limits' },
      data: { value: { ...sms, globalDaily: 10, alertRatio: 0.8 } },
    });
    await db.client.siteSetting.update({
      where: { key: 'fx.config' },
      data: { value: { refreshMinutes: 10, staleAfterCycles: 3, locked: false } },
    });
    const snapshot = id();
    await db.client.exchangeRateSnapshot.create({
      data: {
        id: snapshot,
        base: 'CNY',
        rates: {},
        source: 'TEST',
        asOf: new Date(Date.now() - 1900000),
        isManual: false,
      },
    });
    const key = 'code-limit:SMS:global:' + businessDate();
    for (let n = 0; n < 8; n++) await redis.client.zadd(key, Date.now(), String(n));
    await redis.client.del('sms-alert:' + businessDate(), 'fx-stale-alert');
    await maintenance.alerts();
    await maintenance.alerts();
    expect(alert.mock.calls.filter(([s]) => s.startsWith('SMS daily usage'))).toHaveLength(1);
    expect(alert.mock.calls.filter(([s]) => s === 'Exchange rates are stale')).toHaveLength(1);
    await redis.client.del(key);
    await db.client.exchangeRateSnapshot.delete({ where: { id: snapshot } });
    alert.mockRestore();
  });
  test('only exhausted jobs count; successful recovery clears failure streak and allows a later alert', async () => {
    const alert = jest.spyOn(app.get(Notifications), 'adminAlert').mockResolvedValue(undefined);
    const name = 'test.maintenance';
    jobs.register(name, async () => {
      throw new Error('test failure');
    });
    const job = (attemptsMade: number) =>
      ({ id: ulid(), name, data: {}, attemptsMade, opts: { attempts: 4 } }) as Job;
    await expect(jobs.process(job(0))).rejects.toThrow('test failure');
    expect((await jobs.failures())[name]).toBeUndefined();
    for (let n = 0; n < 3; n++) await expect(jobs.process(job(3))).rejects.toThrow('test failure');
    await maintenance.alerts();
    await maintenance.alerts();
    expect(alert.mock.calls.filter(([s]) => s.includes(name))).toHaveLength(1);
    jobs.register(name, async () => undefined);
    await jobs.process(job(0));
    expect((await jobs.failures())[name]).toBeUndefined();
    expect(await redis.client.get('job-alert:' + name)).toBeNull();
    // A corrupt/stale failure entry for revalidation must never generate mail.
    await redis.client.hset('jobs:consecutive-failures', 'revalidate.web', '99');
    await maintenance.alerts();
    expect(alert.mock.calls.some(([s]) => s.includes('revalidate.web'))).toBe(false);
    await redis.client.hdel('jobs:consecutive-failures', 'revalidate.web');
    alert.mockRestore();
  });
  test('a failed source does not suppress other alerts, and failed queueing releases deduplication', async () => {
    const day = businessDate(),
      key = 'code-limit:SMS:global:' + day;
    const alert = jest
      .spyOn(app.get(Notifications), 'adminAlert')
      .mockImplementation(async (message) => {
        if (message.startsWith('SMS')) throw new Error('queue unavailable');
      });
    const fx = jest
      .spyOn(app.get(ExchangeRates), 'current')
      .mockRejectedValue(new Error('snapshot unavailable'));
    for (let n = 0; n < 8; n++) await redis.client.zadd(key, Date.now(), String(n));
    await redis.client.del('sms-alert:' + day, 'job-alert:search.rebuild');
    await redis.client.hset('jobs:consecutive-failures', 'search.rebuild', '1');
    try {
      await expect(maintenance.alerts()).rejects.toThrow('Alert checks failed: sms, fx');
      expect(alert.mock.calls.some(([message]) => message.includes('search.rebuild'))).toBe(true);
      expect(await redis.client.get('sms-alert:' + day)).toBeNull();
      alert.mockResolvedValue(undefined);
      fx.mockRestore();
      await maintenance.alerts();
      expect(alert.mock.calls.filter(([message]) => message.startsWith('SMS'))).toHaveLength(2);
      expect(
        alert.mock.calls.filter(([message]) => message.includes('search.rebuild')),
      ).toHaveLength(1);
      expect(await redis.client.get('sms-alert:' + day)).not.toBeNull();
    } finally {
      alert.mockRestore();
      fx.mockRestore();
      await redis.client.del(key, 'sms-alert:' + day, 'job-alert:search.rebuild');
      await redis.client.hdel('jobs:consecutive-failures', 'search.rebuild');
    }
  });
  test('alert recipients commit atomically and queue recovery does not create duplicate outbox rows', async () => {
    const config = (
      await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'membership.config' } })
    ).value as Prisma.JsonObject;
    await db.client.siteSetting.update({
      where: { key: 'membership.config' },
      data: { value: { ...config, adminNotifyEmails: ['one@example.test', 'two@example.test'] } },
    });
    const notifications = app.get(Notifications),
      key = 'test-alert-atomic',
      start = new Date();
    const original = jobs.prepare.bind(jobs);
    const prepared = jest
      .spyOn(jobs, 'prepare')
      .mockImplementationOnce(original)
      .mockRejectedValueOnce(new Error('database write failed'));
    try {
      await expect(notifications.alertOnce(key, 600, 'Atomic alert')).rejects.toThrow(
        'database write failed',
      );
      expect(
        await db.client.notificationDelivery.count({
          where: { key: 'ADMIN_ALERT', createdAt: { gte: start } },
        }),
      ).toBe(0);
      expect(await redis.client.get(key)).toBeNull();
    } finally {
      prepared.mockRestore();
    }
    await Promise.all([
      notifications.alertOnce(key, 600, 'Atomic alert'),
      notifications.alertOnce(key, 600, 'Atomic alert'),
    ]);
    const rows = await db.client.notificationDelivery.findMany({
      where: { key: 'ADMIN_ALERT', createdAt: { gte: start } },
    });
    ids.push(...rows.map((r) => r.id));
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.status === 'QUEUED' && r.payloadCipher !== null)).toBe(true);
    await notifications.alertOnce(key, 600, 'Atomic alert');
    expect(
      await db.client.notificationDelivery.count({ where: { id: { in: rows.map((r) => r.id) } } }),
    ).toBe(2);
    await redis.client.del(key);
  });
});
