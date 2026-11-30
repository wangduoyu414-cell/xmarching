import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { createPrisma } from '../src/infra/prisma';
import { PrismaClient } from '../src/generated/prisma/client';
import { demoId } from '../prisma/seed/demo-assets';
import { assertLocalPreview } from './dev-learning-preview';
import { certifiedCommunityUser } from '../src/domain/ecosystem/community-scope';

const examples = [
  ['如何听稳预备拍？', '先听四小节节拍，再跟着呼吸做预备动作。慢速练稳之后，再逐步加速。'],
  [
    '走动时怎样保持八拍稳定？',
    '先原地数拍，再走直线；用同一段节拍对照前后两次练习，找出抢拍的位置。',
  ],
  [
    '铜管换气怎样和步点配合？',
    '先不持乐器慢速走位，标出乐句中的换气点，再加入吹奏；短段反复，避免憋气。',
  ],
  [
    '多人转向为什么容易散开？',
    '先明确每个人的终点和转向拍，再分组慢走。用地面标记检查间距，熟练后移除标记。',
  ],
  [
    '小鼓左右手音量怎样接近？',
    '先慢速交替单击，录下短段比较左右手。放松握持，保持相近击打高度，不用加大力度追赶。',
  ],
  ['旗舞交接怎样减少碰撞？', '先分开检查握持与交接位置，留足练习间距，再在老师观察下低速合练。'],
  [
    '合奏前五分钟可以练什么？',
    '依次检查站姿、呼吸和共同拍点。选一个短乐句慢速对齐，不在热身时追求极限速度。',
  ],
  [
    '怎样安排一周的分部练习？',
    '每次只选一个明确目标，记录起始速度和完成情况。周末用同一段材料复查，再安排下一周。',
  ],
  [
    '练队形时先看指挥还是看点位？',
    '先认识路径和目标点，在慢速练习中建立位置感，再加入抬头观察指挥的要求。',
  ],
  [
    '怎样让练习录像方便老师点评？',
    '镜头固定并拍到全身，开头说清片段和拍速。一次提交一个短段，保留原声，避免剪掉问题发生处。',
  ],
  [
    '第一次参加乐团合练要准备什么？',
    '提前确认集合地点、谱面和服装要求，带好水和必要器材；不确定的动作先向带队老师确认。',
  ],
  [
    '怎样复盘一次演出而不互相指责？',
    '先记录具体片段和可观察的情况，再讨论下一次能做的一个改进。把个人感受与可核对的事实分开。',
  ],
] as const;

/** FR-53: local, additive fixtures only. Reruns never overwrite edited questions, answers or offers. */
export async function seedExperiencePreview(db: PrismaClient) {
  assertLocalPreview();
  return db.$transaction(
    async (tx) => {
      const teacherId = demoId('user:approved'),
        expertId = demoId('market:user'),
        personId = demoId('market:person');
      const teacher = await tx.user.findFirstOrThrow({
        where: { id: teacherId, status: 'ACTIVE', isMinor: false },
      });
      const expert = await tx.user.findFirstOrThrow({
        where: { id: expertId, status: 'ACTIVE', isMinor: false },
      });
      assert(
        await certifiedCommunityUser(tx, expertId, true),
        'Run the existing ecosystem preview first',
      );
      const team = await tx.team.findFirstOrThrow({
        where: { id: demoId('identity:team'), status: 'PUBLISHED', deletedAt: null },
      });
      await tx.school.findFirstOrThrow({ where: { id: team.schoolId!, source: 'DEMO' } });
      const show = await tx.show.findFirstOrThrow({
        where: { id: demoId('graph:show'), status: 'PUBLISHED', deletedAt: null },
      });
      await tx.season.findFirstOrThrow({
        where: { id: show.seasonId, status: 'PUBLISHED', deletedAt: null },
      });
      const work = await tx.work.findUniqueOrThrow({ where: { id: demoId('graph:preview-work') } });
      const cover = await tx.file.findFirstOrThrow({
        where: {
          id: work.coverFileId!,
          bucket: 'PUBLIC',
          status: 'READY',
          mime: { startsWith: 'image/' },
        },
      });
      const space = await tx.space.findUniqueOrThrow({ where: { code: 'general' } });
      const now = new Date(),
        future = new Date(+now + 30 * 86400000);
      const snapshot = (
        userId: string,
        displayName: string,
        persona: string,
        verificationStatus: string,
      ) => ({
        userId,
        displayName,
        persona,
        verificationStatus,
        scopeRoles: [],
        capturedAt: now.toISOString(),
      });
      for (const [i, [title, answer]] of examples.entries()) {
        const questionId = demoId('experience:question:' + i),
          answerId = demoId('experience:answer:' + i);
        await tx.communityPost.upsert({
          where: { id: questionId },
          update: {},
          create: {
            id: questionId,
            spaceId: space.id,
            authorUserId: teacherId,
            type: 'QUESTION',
            title: title + '（本机演示）',
            body: '演示提问：' + title + '请分享适合初学者的具体练习步骤。',
            structured: {},
            fileIds: [],
            visibility: 'PUBLIC',
            status: 'PUBLISHED',
            acceptedAnswerId: answerId,
            personaSnapshot: snapshot(teacherId, teacher.nickname, 'TEACHER', 'SELF_DECLARED'),
            createdAt: new Date(+now - i * 3600000),
          },
        });
        await tx.communityPost.upsert({
          where: { id: answerId },
          update: {},
          create: {
            id: answerId,
            spaceId: space.id,
            authorUserId: expertId,
            type: 'ANSWER',
            parentId: questionId,
            body: answer + '（本机联调示例，非真实专家答复。）',
            structured: {},
            fileIds: [],
            visibility: 'PUBLIC',
            status: 'PUBLISHED',
            personaSnapshot: snapshot(expertId, expert.nickname, 'EXPERT', 'VERIFIED'),
          },
        });
      }
      for (const [i, title] of ['晨光中的同拍', '操场上的队形转换'].entries())
        await tx.show.upsert({
          where: { id: demoId('experience:show:' + i) },
          update: {},
          create: {
            id: demoId('experience:show:' + i),
            teamId: show.teamId,
            seasonId: show.seasonId,
            title: { 'zh-CN': title + '（本机演示）', en: 'Daytime practice demo ' + (i + 1) },
            description: { 'zh-CN': '用于内容流与节目详情的虚构演示，不代表真实参赛记录。' },
            coverFileId: cover.id,
            status: 'PUBLISHED',
            source: 'DEMO',
            sourceKey: 'demo:experience:show:' + i,
          },
        });
      for (const [i, title] of [
        '校园铜管组招募',
        '周末行进基础体验营',
        '社区打击乐队招募',
      ].entries())
        await tx.opportunity.upsert({
          where: { id: demoId('experience:opportunity:' + i) },
          update: {},
          create: {
            id: demoId('experience:opportunity:' + i),
            posterType: 'TEAM',
            posterId: team.id,
            createdBy: teacherId,
            type: i === 1 ? 'AUDITION_CAMP' : 'BAND_RECRUIT',
            title: title + '（本机演示）',
            description:
              '虚构的本机页面联调活动，欢迎了解练习安排、参与条件和家长同意流程；不收取真实费用。',
            requirements: '愿意参加基础训练；未成年人需取得家长同意。',
            regionCode: 'CN-BJ',
            startsAt: new Date(+future + 86400000),
            endsAt: new Date(+future + 2 * 86400000),
            deadline: future,
            acceptsMinors: true,
            needsGuardianConsent: true,
            status: 'OPEN',
          },
        });
      for (const [i, [title, answer]] of examples.slice(0, 3).entries())
        await tx.knowledgeCard.upsert({
          where: { id: demoId('experience:card:' + i) },
          update: {},
          create: {
            id: demoId('experience:card:' + i),
            slug: 'demo-experience-card-' + (i + 1),
            title: title + '（知识卡·本机演示）',
            summary: answer,
            keyPoints: [answer],
            mistakes: ['不要在尚未掌握动作时直接加速。'],
            demoAnchors: [],
            sourcePostIds: [],
            authorPersonIds: [personId],
            skillTags: ['基础练习'],
            gearIds: [],
            courseIds: [],
            status: 'PUBLISHED',
            expertCheckedBy: expertId,
            reviewerUserId: expertId,
            lastCheckedAt: now,
            nextReviewAt: new Date(+now + 180 * 86400000),
            createdBy: team.createdBy!,
          },
        });
      return {
        questions: examples.map((_, i) => demoId('experience:question:' + i)),
        shows: [0, 1].map((i) => demoId('experience:show:' + i)),
        opportunities: [0, 1, 2].map((i) => demoId('experience:opportunity:' + i)),
        cards: [0, 1, 2].map((i) => 'demo-experience-card-' + (i + 1)),
      };
    },
    { timeout: 30000 },
  );
}
if (require.main === module) {
  assertLocalPreview();
  const db = createPrisma(process.env.DATABASE_URL!);
  seedExperiencePreview(db)
    .then((result) => process.stdout.write(JSON.stringify(result) + '\n'))
    .catch((error: unknown) => {
      process.stderr.write(
        (error instanceof Error ? error.message : 'Local preview failed') + '\n',
      );
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}
