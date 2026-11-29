import { PrismaClient } from '../../src/generated/prisma/client';
import { EVENT_DUTIES } from '../../src/domain/ecosystem/event-operations';
import { demoId } from './demo-assets';
export async function seedEventOperationsDemo(db: PrismaClient, adminId: string) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const event = await db.event.findUnique({ where: { slug: 'demo-europe-marching-2026' } });
  if (!event) return;
  await db.eventBroadcast.upsert({
    where: { eventId: event.id },
    update: {},
    create: {
      eventId: event.id,
      notice: { 'zh-CN': '演示赛事：直播尚未开启', en: 'Demonstration event: broadcast is off' },
      escalation: '演示值守清单；正式活动前填写负责人及升级联系人。',
      updatedBy: adminId,
    },
  });
  for (const d of EVENT_DUTIES)
    await db.opsTask.upsert({
      where: {
        source_refType_refId: {
          source: 'SYSTEM',
          refType: 'MANUAL',
          refId: 'event:' + event.id + ':' + d.key,
        },
      },
      update: {},
      create: {
        id: demoId('event-duty:' + d.key),
        source: 'SYSTEM',
        refType: 'MANUAL',
        refId: 'event:' + event.id + ':' + d.key,
        title: '[演示] 赛事值守 · ' + d.title,
        priority: 1,
        slaDueAt: new Date(+(d.anchor === 'start' ? event.startAt : event.endAt) + d.offset),
      },
    });
}
