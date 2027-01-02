import 'reflect-metadata';
import { ulid } from 'ulid';
import { createPrisma } from '../src/infra/prisma';
import {
  NotificationTemplateChannel,
  Prisma,
  StatusLogEntityType,
} from '../src/generated/prisma/client';

const db = createPrisma(process.env.DATABASE_URL!);
afterAll(() => db.$disconnect());

async function inTrial(run: (tx: Prisma.TransactionClient) => Promise<void>) {
  const rollback = new Error('discard isolated migration fixtures');
  await expect(
    db.$transaction(async (tx) => {
      await run(tx);
      throw rollback;
    }),
  ).rejects.toBe(rollback);
}

test.each(['visit', 'signal'])(
  'a marketing %s keeps its original source when the source is in use',
  async (kind) => {
    await inTrial(async (tx) => {
      const code = ulid();
      await tx.marketingSource.create({
        data: {
          code,
          name: '排练季',
          channel: 'web',
          targetId: ulid(),
          targetType: 'EVENT',
          updatedBy: ulid(),
        },
      });
      if (kind === 'visit')
        await tx.marketingVisit.create({ data: { code, tokenHash: code.padEnd(64, '0') } });
      else await tx.marketingSignal.create({ data: { code, instanceId: ulid(), kind: 'VIEW' } });
      await expect(
        tx.marketingSource.update({ where: { code }, data: { code: ulid() } }),
      ).rejects.toMatchObject({ code: 'P2003' });
      await expect(tx.marketingSource.delete({ where: { code } })).rejects.toMatchObject({
        code: 'P2003',
      });
      const row = await tx.marketingSource.findUniqueOrThrow({
        where: { code },
        include: { _count: { select: { signals: true, visits: true } } },
      });
      expect(row._count).toEqual({
        visits: Number(kind === 'visit'),
        signals: Number(kind === 'signal'),
      });
    });
  },
);

test('all notification channels keep their historical MySQL enum positions', async () => {
  await inTrial(async (tx) => {
    const key = ulid();
    const channels = ['SMS', 'EMAIL', 'INBOX', 'WECHAT_SUBSCRIBE'];
    expect(Object.values(NotificationTemplateChannel)).toEqual(channels);
    for (const channel of Object.values(NotificationTemplateChannel)) {
      await tx.notificationTemplate.create({
        data: { id: ulid(), key, channel, locale: 'zh-CN', enabled: false, body: channel },
      });
    }
    const templates = await tx.notificationTemplate.findMany({
      where: { key },
      orderBy: { channel: 'asc' },
      select: { channel: true, body: true },
    });
    expect(templates).toEqual(channels.map((channel) => ({ channel, body: channel })));
  });
});

test('status history round-trips full entity IDs for every order and review type', async () => {
  await inTrial(async (tx) => {
    const id = ulid();
    const types = Object.values(StatusLogEntityType);
    for (const entityType of types) {
      await tx.statusLog.create({
        data: {
          id: ulid(),
          entityType,
          entityId: id,
          toStatus: 'CREATED',
          action: 'CREATE',
          actorType: 'SYSTEM',
        },
      });
      const entry = await tx.statusLog.findFirstOrThrow({ where: { entityType, entityId: id } });
      expect(entry.entityId).toBe(id);
    }
    expect(await tx.statusLog.count({ where: { entityId: id } })).toBe(types.length);
  });
});
