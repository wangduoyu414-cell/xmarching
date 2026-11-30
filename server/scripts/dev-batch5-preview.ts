import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { createPrisma } from '../src/infra/prisma';
import { PrismaClient, Prisma } from '../src/generated/prisma/client';
import { demoId } from '../prisma/seed/demo-assets';
import { assertLocalPreview } from './dev-learning-preview';
import { timelineContent } from '../src/domain/courses/timeline';
import { TimelineCueDto } from '../src/domain/ecosystem/learning.dto';
import { encrypt } from '../src/common/crypto';
import { Env } from '../src/config/env';

export async function seedBatch5Preview(db: PrismaClient, env: Env) {
  assertLocalPreview();
  assert.equal(env.get('VOD_PROVIDER'), 'MOCK');
  const teacherId = demoId('user:approved'),
    studentId = demoId('user:minor'),
    teamId = demoId('identity:team'),
    courseId = demoId('batch5:course');
  return db.$transaction(
    async (tx) => {
      const team = await tx.team.findFirstOrThrow({ where: { id: teamId, deletedAt: null } });
      await tx.school.findFirstOrThrow({ where: { id: team.schoolId!, source: 'DEMO' } });
      await tx.user.findFirstOrThrow({
        where: { id: teacherId, status: 'ACTIVE', isMinor: false },
      });
      const admin = await tx.admin.findFirstOrThrow({
          where: { id: team.createdBy!, status: 'ACTIVE' },
        }),
        now = new Date();
      const proof = demoId('batch5:teacher-proof');
      await tx.verification.upsert({
        where: { id: proof },
        update: {},
        create: {
          id: proof,
          subjectType: 'USER',
          subjectId: teacherId,
          applicantId: teacherId,
          type: 'TEACHER',
          evidenceFileIds: [],
          evidenceTextCipher: encrypt('第 5 批本机模拟教师认证，不代表真实资质。', env),
          status: 'APPROVED',
          reviewerId: admin.id,
          reviewedAt: now,
          validTo: new Date(+now + 365 * 86400000),
        },
      });
      // Only the untouched self-declared demo persona is promoted; revoked/edited proof stays revoked.
      await tx.userPersona.updateMany({
        where: {
          userId: teacherId,
          persona: 'TEACHER',
          status: 'SELF_DECLARED',
          version: 1,
          verificationId: null,
        },
        data: { status: 'VERIFIED', verificationId: proof, version: { increment: 1 } },
      });
      const person = await tx.person.findUnique({ where: { userId: teacherId } }),
        expertId = person?.expertId ?? demoId('batch5:teacher-expert');
      const cover = (
        await tx.work.findUniqueOrThrow({ where: { id: demoId('graph:preview-work') } })
      ).coverFileId!;
      await tx.expert.upsert({
        where: { id: expertId },
        update: {},
        create: {
          id: expertId,
          name: { 'zh-CN': '带团老师（本机模拟认证）' },
          photoFileId: cover,
          country: 'CN',
          city: { 'zh-CN': '北京' },
          specialties: ['PERCUSSION'],
          title: { 'zh-CN': '演示教师' },
          featured: false,
          status: 'PUBLISHED',
        },
      });
      if (person)
        await tx.person.updateMany({
          where: { id: person.id, expertId: null },
          data: { expertId, version: { increment: 1 } },
        });
      else
        await tx.person.create({
          data: {
            id: demoId('batch5:teacher-person'),
            userId: teacherId,
            expertId,
            slug: 'demo-batch5-teacher',
            displayName: '带团老师（本机模拟认证）',
            isMinor: false,
            status: 'DRAFT',
            visibility: 'PRIVATE',
          },
        });
      await tx.course.upsert({
        where: { id: courseId },
        update: {},
        create: {
          id: courseId,
          slug: 'demo-batch5-practice',
          title: { 'zh-CN': '第 5 批 · 八拍与队形（演示）' },
          summary: { 'zh-CN': '预备拍、慢速走位、录音复盘；只供本机联调，不是正式教材。' },
          description: {
            'zh-CN':
              '先听四小节预备拍，逐日安排短段练习，录下八拍检查抢拍；每周回顾已完成片段并向老师求助。',
          },
          track: 'PERCUSSION',
          level: 'BEGINNER',
          access: 'LOGIN',
          learnAccess: 'FREE',
          status: 'PUBLISHED',
          publishedAt: now,
          teacherId: expertId,
          coverFileId: cover,
          skillNodeIds: [demoId('learn:joints-skill')],
          avatarId: 'drummer-01',
        },
      });
      const lessons = [];
      for (const [key, kind, title] of [
        ['avatar', 'AVATAR_3D', '单人八拍示范'],
        ['drill', 'DRILL_3D', '四人队形转换'],
        ['quiz', 'QUIZ', '预备拍自测'],
      ] as const) {
        const id = demoId('batch5:lesson:' + key),
          timelineId = demoId('batch5:timeline:' + key);
        const data = {
          lesson: 'batch5-' + key,
          bpm: 80,
          meter: '4/4',
          avatar: 'drummer-01',
          field: { width: 24, depth: 16, unit: 'm' },
          sets: [
            { id: 'A', count: 0 },
            { id: 'B', count: 32 },
          ],
          segments: [
            {
              from: 0,
              to: 32,
              type: 'exercise',
              id: 'march_in_place',
              cue: { 'zh-CN': '先听预备拍，再按八拍移动' },
              camera: [
                { at: 0, preset: 'front' },
                { at: 16, preset: 'top' },
              ],
            },
          ],
          tracks: {
            performers: Array.from({ length: key === 'drill' ? 4 : 1 }, (_, i) => ({
              id: 'p' + i,
              section: 'PERCUSSION',
              positions: { A: [i * 2 - 3, 0], B: [i * 2 - 3, 4] },
              actions: [{ from: 0, to: 32, clip: 'march_in_place' }],
            })),
            narration: [{ from: 0, to: 8, text: { 'zh-CN': '听稳拍点，保持间距' } }],
            practice: [{ from: 0, to: 32, type: 'follow_along' }],
          },
        };
        const cues: TimelineCueDto[] =
          key === 'quiz'
            ? [
                {
                  atMs: 0,
                  durationMs: 24000,
                  kind: 'QUIZ',
                  label: '预备拍自测',
                  payload: [
                    { key: 'question', value: '4/4 拍每小节有几拍？' },
                    { key: 'options', value: '["三拍","四拍"]' },
                    { key: 'correctIndex', value: '1' },
                    { key: 'explanation', value: '每小节四拍。此自测答案公开，不用于证书考试。' },
                  ],
                },
              ]
            : [];
        const meta = timelineContent(cues, data);
        await tx.lesson.upsert({
          where: { id },
          update: {},
          create: {
            id,
            courseId,
            kind,
            title: { 'zh-CN': title + '（本机演示）' },
            summary: {
              'zh-CN':
                '预备拍练习：诊断先比较拍点；计划每天慢速练八拍；陪练按预备拍开始；周报回顾完成片段并转给老师。',
            },
            tips: ['先听稳预备拍再起步', '保持四人间距，分段慢练'],
            mistakes: ['抢拍进入动作', '没完成慢速动作就加速'],
            video: {},
            freePreview: true,
            durationSec: meta.durationSec,
            timelineId,
            sort: lessons.length,
          },
        });
        await tx.lessonTimeline.upsert({
          where: { id: timelineId },
          update: {},
          create: {
            id: timelineId,
            lessonId: id,
            format: 'XM_TIMELINE_V1',
            cues: cues as unknown as Prisma.InputJsonValue,
            data: data as Prisma.InputJsonValue,
            ...meta,
            status: 'PUBLISHED',
          },
        });
        lessons.push({ key, id, timelineId });
      }
      const sessions = [];
      for (const [i, key] of ['upcoming', 'ongoing', 'replay'].entries()) {
        const id = demoId('batch5:live:' + key),
          startAt = new Date(+now + (key === 'upcoming' ? 86400000 : -300000)),
          endAt = new Date(+startAt + 2 * 3600000);
        await tx.liveSession.upsert({
          where: { id },
          update: {},
          create: {
            id,
            title: [
              '预备拍直播 · 待开始（演示）',
              '队形同步跟练 · 进行中（演示）',
              '回放转课时流程（演示）',
            ][i],
            hostUserId: teacherId,
            assistantIds: [],
            scopeType: 'TEAM',
            scopeId: teamId,
            courseId,
            startAt,
            endAt,
            status: key === 'ongoing' ? 'LIVE' : 'SCHEDULED',
            startedAt: key === 'ongoing' ? now : null,
            quizzes: [
              {
                id: 'beat',
                question: '4/4 拍每小节有几拍？',
                options: ['三拍', '四拍'],
                correctIndex: 1,
                skillCode: 'demo.joints',
              },
            ],
            presentation: {
              kind: 'TIMELINE',
              resourceId: lessons[1].timelineId,
              positionSeconds: 0,
              playing: false,
            },
            createdBy: admin.id,
          },
        });
        sessions.push({ key, id });
      }
      return {
        courseId,
        courseSlug: 'demo-batch5-practice',
        teacherId,
        studentId,
        teamId,
        lessons,
        sessions,
      };
    },
    { timeout: 30000 },
  );
}
if (require.main === module) {
  assertLocalPreview();
  const env = new Env(),
    db = createPrisma(process.env.DATABASE_URL!);
  seedBatch5Preview(db, env)
    .then((r) => process.stdout.write(JSON.stringify(r) + '\n'))
    .catch((e) => {
      process.stderr.write(e.message + '\n');
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}
