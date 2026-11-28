import 'reflect-metadata';
import 'dotenv/config';
import { createPrisma } from '../src/infra/prisma';
import { PrismaClient } from '../src/generated/prisma/client';
import { demoId } from '../prisma/seed/demo-assets';
import { seedCurriculumDemo } from '../prisma/seed/demo-curriculum';
import { seedAnnualDemo } from '../prisma/seed/demo-annual';
import { timelineContent } from '../src/domain/courses/timeline';
import { TimelineCueDto } from '../src/domain/ecosystem/learning.dto';

export function assertLocalPreview(env = process.env) {
  if (
    env.NODE_ENV !== 'development' ||
    !env.DATABASE_URL ||
    !['localhost', '127.0.0.1'].includes(new URL(env.DATABASE_URL).hostname)
  )
    throw new Error('Demo preview requires NODE_ENV=development and a local database');
}
export async function enableLearningPreview(db: PrismaClient) {
  assertLocalPreview();
  if (
    !(await db.team.count({
      where: { id: demoId('graph:team'), status: 'PUBLISHED', deletedAt: null },
    }))
  )
    throw new Error('Run the development demo seed first');
  process.env.SEED_DEMO = 'true';
  await seedCurriculumDemo(db);
  await seedAnnualDemo(db, 2026);
  return db.$transaction(async (tx) => {
    const keys = ['identity', 'schools', 'learning', 'graph', 'claims', 'yearbook'];
    await tx.featureFlag.updateMany({
      where: { key: { in: keys }, enabled: false },
      data: { enabled: true, version: { increment: 1 } },
    });
    const timeline = await tx.lessonTimeline.findUniqueOrThrow({
      where: { id: demoId('learn:joints-timeline') },
    });
    if (!timeline.data || typeof timeline.data !== 'object' || Array.isArray(timeline.data))
      throw new Error('The demo timeline must have valid count data');
    const meta = timelineContent(timeline.cues as unknown as TimelineCueDto[], timeline.data);
    await tx.lessonTimeline.updateMany({
      where: { id: timeline.id, status: 'DRAFT' },
      data: { status: 'PUBLISHED', ...meta, version: { increment: 1 } },
    });
    await tx.lesson.updateMany({
      where: { id: demoId('learn:joints-lesson'), timelineId: null },
      data: { timelineId: timeline.id, durationSec: meta.durationSec, version: { increment: 1 } },
    });
    await tx.course.updateMany({
      where: { id: demoId('learn:joints-course'), status: 'DRAFT', learnAccess: 'FREE' },
      data: { status: 'PUBLISHED', publishedAt: new Date(), version: { increment: 1 } },
    });
    const review = await tx.annualReview.findUniqueOrThrow({
      where: { id: demoId('annual:TEAM:2026') },
    });
    await tx.yearbook.updateMany({
      where: {
        year: 2026,
        version: 1,
        publishedAt: null,
        updatedBy: null,
        entries: { equals: [] },
      },
      data: {
        entries: [
          { id: review.id, caption: '2026 本机联调演示年鉴', coverFileId: review.coverFileId },
        ],
        publishedAt: new Date(),
        version: { increment: 1 },
      },
    });
    const code = demoId('graph:verify').slice(0, 24);
    await tx.verifyCode.upsert({
      where: { code },
      update: {},
      create: { code, targetType: 'TEAM', targetId: demoId('graph:team') },
    });
    return {
      enabledFeatures: keys,
      course: '/courses/demo-joint-activities',
      lessonId: demoId('learn:joints-lesson'),
      yearbook: '/yearbook/2026',
      verify: '/verify/' + code,
    };
  });
}
if (require.main === module) {
  assertLocalPreview();
  const db = createPrisma(process.env.DATABASE_URL!);
  enableLearningPreview(db)
    .then((result) => process.stdout.write(JSON.stringify(result) + '\n'))
    .catch((e) => {
      process.stderr.write(String(e) + '\n');
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}
