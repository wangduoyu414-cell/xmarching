import { PrismaClient } from '../../src/generated/prisma/client';
import { recordActivity, recordTeamChange } from '../../src/domain/ecosystem/activity-facts';
import { demoId, ltext } from './demo-assets';

/** Fixed synthetic facts for local/test demonstrations. Does not enable analytics or overwrite edited rows. */
export async function seedAnalyticsDemo(db: PrismaClient, adminId: string) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  const createdAt = new Date('2026-11-01T00:00:00Z'),
    at = new Date('2026-11-26T08:00:00Z'),
    courseId = demoId('analytics:course'),
    lessonId = demoId('analytics:lesson');
  await db.course.upsert({
    where: { id: courseId },
    update: {},
    create: {
      id: courseId,
      slug: 'demo-analytics-course',
      title: ltext('数据看板演示课', 'Analytics demonstration course'),
      summary: ltext('仅用于本地指标验收的模拟课程', 'Synthetic local analytics fixture'),
      track: 'MARCHING',
      level: 'BEGINNER',
      status: 'PUBLISHED',
      publishedAt: createdAt,
      access: 'LOGIN',
      createdBy: adminId,
      updatedBy: adminId,
      createdAt,
    },
  });
  await db.lesson.upsert({
    where: { id: lessonId },
    update: {},
    create: {
      id: lessonId,
      courseId,
      title: ltext('演示课节', 'Demonstration lesson'),
      video: { provider: 'MOCK', videoId: lessonId, status: 'READY', durationSec: 120 },
      createdBy: adminId,
      updatedBy: adminId,
      createdAt,
    },
  });
  for (const i of [0, 1])
    await db.$transaction(async (tx) => {
      const userId = demoId('analytics:user:' + i),
        teamId = demoId('analytics:team:' + i);
      await tx.user.upsert({
        where: { id: userId },
        update: {},
        create: {
          id: userId,
          nickname: i ? '待活跃乐团成员（指标演示）' : '活跃乐团成员（指标演示）',
          status: 'ACTIVE',
          isMinor: false,
          birthDate: new Date('1990-01-01'),
          locale: 'zh-CN',
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
          createdAt,
        },
      });
      await tx.$queryRaw`SELECT id FROM users WHERE id=${userId} FOR UPDATE`;
      if ((await tx.user.findUnique({ where: { id: userId } }))?.status !== 'ACTIVE') return;
      const hasPrimary = !!(await tx.userPersona.findFirst({
        where: { userId, primary: true, status: { not: 'REVOKED' } },
      }));
      await tx.userPersona.upsert({
        where: { userId_persona: { userId, persona: 'STUDENT' } },
        update: {},
        create: {
          id: demoId('analytics:persona:' + i),
          userId,
          persona: 'STUDENT',
          status: 'SELF_DECLARED',
          primary: !hasPrimary,
          createdAt,
        },
      });
      await tx.team.upsert({
        where: { id: teamId },
        update: {},
        create: {
          id: teamId,
          slug: 'demo-analytics-team-' + i,
          name: ltext(
            i ? '待活跃乐团（指标演示）' : '活跃乐团（指标演示）',
            i ? 'Inactive analytics demo team' : 'Active analytics demo team',
          ),
          country: 'CN',
          city: ltext('北京', 'Beijing'),
          type: 'SCHOOL',
          socials: [],
          status: 'PUBLISHED',
          createdBy: adminId,
          updatedBy: adminId,
          createdAt,
        },
      });
      if ((await tx.team.findUnique({ where: { id: teamId } }))?.deletedAt) return;
      await tx.teamMember.upsert({
        where: { id: demoId('analytics:member:' + i) },
        update: {},
        create: {
          id: demoId('analytics:member:' + i),
          teamId,
          userId,
          role: 'MEMBER',
          status: 'CONFIRMED',
          joinMethod: 'DEMO',
          createdAt,
        },
      });
      await recordTeamChange(tx, {
        teamId,
        kind: 'member',
        dedupeKey: 'demo-analytics-member-v1',
        at,
      });
      if (i === 0)
        for (const type of ['lesson_started', 'lesson_completed'] as const)
          await recordActivity(tx, {
            type,
            userId,
            targetType: 'LESSON',
            targetId: lessonId,
            dedupeKey: 'demo-analytics-lesson-v1',
            context: { courseId },
            at,
          });
    });
  const now = new Date();
  for (const done of [false, true])
    await db.opsTask.upsert({
      where: { id: demoId('analytics:v2-task:' + done) },
      update: {},
      create: {
        id: demoId('analytics:v2-task:' + done),
        source: 'SYSTEM',
        refType: 'MANUAL',
        refId: demoId('analytics:v2-task:' + done),
        title: '[演示] ' + (done ? '已处理的赛季待办' : '待处理的赛季待办'),
        priority: 1,
        slaDueAt: new Date(+now - 3600000),
        status: done ? 'DONE' : 'OPEN',
        createdAt: new Date(+now - 4 * 3600000),
        closedAt: done ? new Date(+now - 2 * 3600000) : null,
      },
    });
}
