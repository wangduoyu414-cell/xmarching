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
    const keys = [
      'identity',
      'schools',
      'learning',
      'graph',
      'claims',
      'yearbook',
      'organizations',
    ];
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
    const show = await tx.show.findUniqueOrThrow({ where: { id: demoId('graph:show') } });
    if (
      !(await tx.season.count({
        where: { id: show.seasonId, status: 'PUBLISHED', deletedAt: null },
      }))
    )
      throw new Error('The graph demo requires its published season');
    // Publish only untouched demo drafts; reruns never republish an operator's withdrawn record.
    await tx.show.updateMany({
      where: {
        id: show.id,
        status: 'DRAFT',
        version: 1,
        deletedAt: null,
        sourceKey: 'demo:graph:show',
      },
      data: { status: 'PUBLISHED', version: { increment: 1 } },
    });
    await tx.person.updateMany({
      where: {
        id: demoId('graph:person'),
        status: 'DRAFT',
        version: 1,
        isMinor: false,
        visibility: 'PUBLIC',
        deletedAt: null,
      },
      data: { status: 'PUBLISHED', version: { increment: 1 } },
    });
    await tx.organization.updateMany({
      where: { id: demoId('graph:org'), status: 'DRAFT', version: 1, deletedAt: null },
      data: { status: 'PUBLISHED', version: { increment: 1 } },
    });
    await tx.musicPiece.updateMany({
      where: { id: demoId('graph:music'), status: 'DRAFT', version: 1, deletedAt: null },
      data: { status: 'PUBLISHED', version: { increment: 1 } },
    });
    await tx.credit.updateMany({
      where: { id: demoId('graph:credit'), status: 'INVITED', version: 1 },
      data: { status: 'CONFIRMED', confirmedAt: new Date(), version: { increment: 1 } },
    });
    const video = await tx.work.findUniqueOrThrow({ where: { id: demoId('work:0') } });
    const event = await tx.event.findFirstOrThrow({
      where: {
        id: demoId('event:asia-indoor-2026'),
        seasonId: show.seasonId,
        status: 'PUBLISHED',
        deletedAt: null,
      },
    });
    await tx.work.upsert({
      where: { id: demoId('graph:preview-work') },
      update: {},
      create: {
        id: demoId('graph:preview-work'),
        showId: show.id,
        teamId: show.teamId,
        seasonId: show.seasonId,
        eventId: event.id,
        title: { 'zh-CN': '行进·同拍演示片段', en: 'Demo marching excerpt' },
        description: { 'zh-CN': '虚构联调资料，播放四秒测试图与提示音。' },
        video: {
          provider: 'MOCK',
          videoId: demoId('graph:preview-video'),
          status: 'READY',
          duration: 4,
          uploadStartedAt: new Date().toISOString(),
        },
        coverFileId: video.coverFileId,
        featured: false,
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    });
    await tx.eventResult.upsert({
      where: {
        eventId_divisionCode_teamId: { eventId: event.id, divisionCode: '', teamId: show.teamId },
      },
      update: {},
      create: {
        id: demoId('graph:preview-result'),
        showId: show.id,
        teamId: show.teamId,
        eventId: event.id,
        divisionCode: '',
        place: 1,
        totalScore: 90,
        captions: [],
        published: true,
      },
    });
    return {
      enabledFeatures: keys,
      course: '/courses/demo-joint-activities',
      lessonId: demoId('learn:joints-lesson'),
      yearbook: '/yearbook/2026',
      verify: '/verify/' + code,
      show: '/shows/' + show.id,
      person: '/people/demo-graph-arranger',
      organization: '/orgs/demo-graph-studio',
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
