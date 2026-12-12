import { Prisma, PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';
export async function seedInquiriesDemo(db: PrismaClient) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const event = await db.event.findUnique({ where: { slug: 'demo-europe-marching-2026' } }),
    teamId = demoId('graph:team'),
    userId = demoId('user:approved');
  if (
    !event ||
    !(await db.team.count({ where: { id: teamId } })) ||
    !(await db.user.count({ where: { id: userId } }))
  )
    return;
  await db.event.updateMany({
    where: {
      id: event.id,
      judgeNames: { equals: Prisma.DbNull },
      scoringExplanation: { equals: Prisma.DbNull },
    },
    data: {
      judgeNames: ['演示评委'],
      scoringExplanation: {
        'zh-CN': '演示评分说明：音乐、视觉与整体效果。正式发布前请替换。',
        en: 'Demo scoring notes: music, visual and overall effect. Replace before publication.',
      },
    },
  });
  const registrationId = demoId('inquiry:registration'),
    id = demoId('inquiry:sample');
  const snapshot = await db.exchangeRateSnapshot.findFirstOrThrow({
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  const memberCount = 30,
    unitPriceBase = event.priceBase ?? 0,
    quantity = event.feeUnit === 'PER_PERSON' ? memberCount : 1,
    subtotalBase = unitPriceBase * quantity;
  const quote = {
    feeUnit: event.feeUnit,
    unitPriceBase,
    quantity,
    subtotalBase,
    discountRate: null,
    discountSource: 'NONE',
    finalBase: subtotalBase,
    display: { currency: 'CNY', amount: subtotalBase },
    rateSnapshotId: snapshot.id,
    rateUpdatedAt: snapshot.asOf.toISOString(),
  };
  // Older inquiry fixtures used an empty quote. Preserve any edited registration.
  await db.registration.updateMany({
    where: { id: registrationId, no: 'DEMO-INQUIRY', quote: { equals: {} } },
    data: { quote },
  });
  await db.registration.upsert({
    where: { id: registrationId },
    update: {},
    create: {
      id: registrationId,
      no: 'DEMO-INQUIRY',
      targetType: 'EVENT',
      targetId: event.id,
      userId,
      teamId,
      teamName: '演示乐团',
      teamNameKey: 'demo-inquiry',
      country: 'CN',
      city: '北京',
      leaderName: '演示领队',
      leaderPhoneCountryCode: '+86',
      leaderPhone: '13800000000',
      leaderEmail: 'inquiry@example.test',
      memberCount,
      needInvitationLetter: false,
      attachments: [],
      quote,
      status: 'CONFIRMED',
      locale: 'zh-CN',
      submittedAt: new Date(),
    },
  });
  await db.resultsInquiry.upsert({
    where: { id },
    update: {},
    create: {
      id,
      eventId: event.id,
      teamId,
      registrationId,
      submittedBy: userId,
      item: '音乐分项说明（演示）',
      question: '想了解这一项的评价依据。此条仅供后台演示。',
      evidenceFileIds: [],
      answerDueAt: new Date(Date.now() + 15 * 86400000),
    },
  });
  await db.opsTask.upsert({
    where: { source_refType_refId: { source: 'INQUIRY', refType: 'RESULTS_INQUIRY', refId: id } },
    update: {},
    create: {
      id: demoId('inquiry:task'),
      source: 'INQUIRY',
      refType: 'RESULTS_INQUIRY',
      refId: id,
      title: '成绩问询（演示）',
      priority: 2,
      slaDueAt: new Date(Date.now() + 15 * 86400000),
    },
  });
}
