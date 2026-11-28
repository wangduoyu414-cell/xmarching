import { randomBytes } from 'node:crypto';
import { PrismaClient, Prisma } from '../../src/generated/prisma/client';
import { Env } from '../../src/config/env';
import { encrypt, sha256 } from '../../src/common/crypto';
import {
  packageSnapshot,
  addLearningMonths,
  syncGroup,
} from '../../src/domain/courses/learning-grants';
import { demoId } from './demo-assets';
export async function seedLearningCommerceDemo(db: PrismaClient) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const track = await db.expertSpecialty.findFirst({
    where: { enabled: true, track: true },
    orderBy: { sort: 'asc' },
  });
  if (!track) return;
  const env = new Env(),
    start = new Date(),
    end = addLearningMonths(start, 3);
  await db.$transaction(async (tx) => {
    const course = await tx.course.upsert({
      where: { id: demoId('learn:paid-course') },
      update: {},
      create: {
        id: demoId('learn:paid-course'),
        slug: 'demo-learning-access',
        track: track.code,
        level: 'BEGINNER',
        title: { 'zh-CN': '课程开通练习（演示）', en: 'Learning access demo' },
        summary: { 'zh-CN': '演示兑换、团体开通与模拟付款，价格与视频均非正式教学产品。' },
        status: 'PUBLISHED',
        publishedAt: start,
        learnAccess: 'PAID',
      },
    });
    await tx.lesson.upsert({
      where: { id: demoId('learn:paid-lesson') },
      update: {},
      create: {
        id: demoId('learn:paid-lesson'),
        courseId: course.id,
        title: { 'zh-CN': '开通后观看（演示）' },
        freePreview: false,
        video: {
          provider: 'MOCK',
          videoId: demoId('learn:mock-video'),
          status: 'READY',
          durationSec: 4,
        },
      },
    });
    const pkg = await tx.learnPackage.upsert({
      where: { id: demoId('learn:sample-package') },
      update: {},
      create: {
        id: demoId('learn:sample-package'),
        code: 'demo-learning-access',
        name: '基础练习包（演示）',
        resourceType: 'COURSE',
        resourceIds: [course.id],
        monthlyPrice: 1000,
        currency: 'CNY',
        enabled: true,
      },
    });
    const snapshot = packageSnapshot(pkg) as unknown as Prisma.InputJsonValue;
    const batch = await tx.redeemCodeBatch.upsert({
      where: { id: demoId('learn:sample-batch') },
      update: {},
      create: {
        id: demoId('learn:sample-batch'),
        packageId: pkg.id,
        snapshot,
        count: 3,
        months: 3,
        validTo: end,
        channel: '本机演示',
      },
    });
    // Preserve redeemed/revoked codes and their original validity on replay.
    for (let i = 0; i < 3; i++) {
      const code = randomBytes(16).toString('hex').toUpperCase();
      await tx.redeemCode.upsert({
        where: { id: demoId('learn:sample-code:' + i) },
        update: {},
        create: {
          id: demoId('learn:sample-code:' + i),
          batchId: batch.id,
          codeHash: sha256(code),
          codeCipher: encrypt(code, env),
        },
      });
    }
    const team = await tx.team.findFirst({
      where: { deletedAt: null, id: demoId('identity:team') },
    });
    if (team) {
      const group = await tx.groupActivation.upsert({
        where: { id: demoId('learn:sample-group') },
        update: {},
        create: {
          id: demoId('learn:sample-group'),
          buyerType: 'TEAM',
          buyerId: team.id,
          packageId: pkg.id,
          snapshot,
          seats: 60,
          validFrom: start,
          validTo: end,
          status: 'ACTIVE',
          grantReason: '本机演示人工授权，未登记真实收款',
        },
      });
      await syncGroup(tx, group.id);
    }
  });
}
