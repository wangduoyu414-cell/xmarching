import { Prisma, PrismaClient } from '../../src/generated/prisma/client';
import { timelineContent } from '../../src/domain/courses/timeline';
import { demoId } from './demo-assets';
export async function seedCurriculumDemo(db: PrismaClient) {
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
  const id = demoId('learn:joints-course'),
    stageId = demoId('learn:joints-stage'),
    lessonId = demoId('learn:joints-lesson'),
    timelineId = demoId('learn:joints-timeline'),
    skillId = demoId('learn:joints-skill');
  const data = {
    lesson: 'demo-joints',
    bpm: 80,
    avatar: 'drummer-01',
    segments: [
      {
        from: 0,
        to: 4,
        type: 'prep',
        stance: 'feet_together_hands_on_hips',
        cue: { 'zh-CN': '并脚、叉腰、背挺直' },
      },
      {
        from: 4,
        to: 68,
        type: 'exercise',
        id: 'neck_stretch',
        pattern: [
          { dir: 'front', counts: 8 },
          { dir: 'back', counts: 8 },
          { dir: 'left', counts: 8 },
          { dir: 'right', counts: 8 },
        ],
        repeat: 2,
        count_breakdown: { reach: [1, 2], hold: [3, 6], return: [7, 8] },
        camera: [
          { at: 4, preset: 'front' },
          { at: 12, preset: 'side' },
        ],
        check: { pose: 'head_pitch_roll', tolerance: 'medium' },
      },
    ],
  };
  const meta = timelineContent([], data);
  await db.$transaction(async (tx) => {
    await tx.skillNode.upsert({
      where: { id: skillId },
      update: {},
      create: {
        id: skillId,
        code: 'demo.joints',
        name: '关节活动（演示）',
        level: 'L1',
        sectionCode: track.code,
        prerequisites: [],
      },
    });
    await tx.course.upsert({
      where: { id },
      update: {},
      create: {
        id,
        slug: 'demo-joint-activities',
        track: track.code,
        level: 'BEGINNER',
        title: { 'zh-CN': '关节活动 · 课程工坊演示', en: 'Joint activities · Workshop demo' },
        summary: { 'zh-CN': '仅含方案中的开头片段，用于演示时间轴，非完整教研课程。' },
        status: 'DRAFT',
        learnAccess: 'FREE',
        learningSystem: '行进基础（演示）',
        skillNodeIds: [skillId],
        avatarId: 'drummer-01',
      },
    });
    await tx.courseStage.upsert({
      where: { id: stageId },
      update: {},
      create: {
        id: stageId,
        courseId: id,
        title: '准备与颈部活动（演示）',
        sort: 0,
        unlockRule: 'OPEN',
      },
    });
    await tx.lesson.upsert({
      where: { id: lessonId },
      update: {},
      create: {
        id: lessonId,
        courseId: id,
        stageId,
        kind: 'AVATAR_3D',
        title: { 'zh-CN': '关节活动开头（演示）' },
        summary: { 'zh-CN': '按拍点提示完成开头片段，仅用于播放器演示。' },
        tips: ['先看示范，再跟随拍点（演示要领）'],
        mistakes: ['拍点未开始就提前进入下一段（演示错误）'],
        video: {},
        durationSec: meta.durationSec,
      },
    });
    await tx.lessonTimeline.upsert({
      where: { id: timelineId },
      update: {},
      create: {
        id: timelineId,
        lessonId,
        format: 'XM_TIMELINE_V1',
        cues: [],
        data: data as Prisma.InputJsonValue,
        ...meta,
        status: 'DRAFT',
      },
    });
    // An existing video course remains visible while the new learning switch is off.
    const videoCourse = demoId('learn:video-course'),
      videoLesson = demoId('learn:video-lesson');
    await tx.course.upsert({
      where: { id: videoCourse },
      update: {},
      create: {
        id: videoCourse,
        slug: 'demo-learning-introduction',
        track: track.code,
        level: 'BEGINNER',
        title: { 'zh-CN': '学堂入门（演示）', en: 'Learning introduction (demo)' },
        summary: { 'zh-CN': '开发环境演示课程；视频使用 MOCK 适配，不代表正式教学内容。' },
        status: 'PUBLISHED',
        publishedAt: new Date('2026-11-01T00:00:00Z'),
      },
    });
    await tx.lesson.upsert({
      where: { id: videoLesson },
      update: {},
      create: {
        id: videoLesson,
        courseId: videoCourse,
        title: { 'zh-CN': '演示课时' },
        freePreview: true,
        video: {
          provider: 'MOCK',
          videoId: demoId('learn:mock-video'),
          status: 'READY',
          durationSec: 4,
        },
      },
    });
  });
}
