import { PrismaClient } from '../../src/generated/prisma/client';
import { ContentPackProviders } from '../../src/infra/content-pack-provider';
import type { Env } from '../../src/config/env';
import { demoId } from './demo-assets';
export async function seedContentPacksDemo(db: PrismaClient) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const event = await db.event.findUnique({ where: { slug: 'demo-europe-marching-2026' } });
  if (!event) return;
  const draft = await new ContentPackProviders({ get: () => 'MOCK' } as unknown as Env).news.draft({
    eventId: event.id,
    eventNames: event.name as Record<string, string>,
    results: 0,
    works: 0,
    facts: [],
  });
  await db.contentPack.upsert({
    where: { eventId: event.id },
    update: {},
    create: { eventId: event.id, items: [], ...draft },
  });
  await db.opsTask.upsert({
    where: {
      source_refType_refId: { source: 'CONTENT', refType: 'CONTENT_PACK', refId: event.id },
    },
    update: {},
    create: {
      id: demoId('content-pack:task'),
      source: 'CONTENT',
      refType: 'CONTENT_PACK',
      refId: event.id,
      title: '赛后内容包（演示）',
      priority: 2,
      slaDueAt: new Date(+event.endAt + 48 * 3600000),
    },
  });
}
