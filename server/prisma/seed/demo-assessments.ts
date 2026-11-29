import { PrismaClient } from '../../src/generated/prisma/client';
import { demoId } from './demo-assets';
export async function seedAssessmentsDemo(db: PrismaClient) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const course = await db.course.findUnique({ where: { slug: 'demo-learning-introduction' } }),
    lesson = course
      ? await db.lesson.findFirst({
          where: { courseId: course.id, deletedAt: null },
          orderBy: { sort: 'asc' },
        })
      : null;
  if (!lesson) return;
  const userId = demoId('assessments:user');
  await db.user.upsert({
    where: { id: userId },
    update: {},
    create: {
      id: userId,
      nickname: '测评示例（虚构）',
      status: 'ACTIVE',
      isMinor: false,
      birthDate: new Date('1990-01-01'),
      locale: 'zh-CN',
      registerChannel: 'EMAIL',
      registeredIp: '127.0.0.1',
    },
  });
  await db.assessment.upsert({
    where: { id: demoId('assessments:rhythm') },
    update: {},
    create: {
      id: demoId('assessments:rhythm'),
      userId,
      lessonId: lesson.id,
      kind: 'RHYTHM',
      score: 88,
      metrics: [
        { key: 'beatCount', value: '8' },
        { key: 'meanOffsetMs', value: '-20' },
        { key: 'meanAbsoluteErrorMs', value: '25' },
      ],
      checkInIds: [],
    },
  });
}
