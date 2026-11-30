import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { createPrisma } from '../src/infra/prisma';
import { PrismaClient } from '../src/generated/prisma/client';
import { demoId } from '../prisma/seed/demo-assets';
import { assertLocalPreview } from './dev-learning-preview';
import { encrypt } from '../src/common/crypto';
import { Env } from '../src/config/env';

/** Additive, explicitly fictional local fixtures. Never restore edited/revoked records. */
export async function seedCommunityFinishPreview(db: PrismaClient, env: Env) {
  assertLocalPreview();
  return db.$transaction(
    async (tx) => {
      const now = new Date(),
        id = (key: string) => demoId('community-finish:' + key);
      const teacher = demoId('user:approved'),
        expert = demoId('market:user'),
        person = demoId('market:person');
      const team = await tx.team.findFirstOrThrow({
        where: { id: demoId('identity:team'), status: 'PUBLISHED', deletedAt: null },
      });
      await tx.school.findFirstOrThrow({ where: { id: team.schoolId!, source: 'ADMIN' } });
      const admin = team.createdBy!;
      const work = await tx.work.findUniqueOrThrow({ where: { id: demoId('graph:preview-work') } });
      const originalShow = await tx.show.findUniqueOrThrow({ where: { id: work.showId! } });
      const seasonId = id('past-season');
      const existing = await tx.season.findUnique({ where: { year: 2001 } });
      assert(
        !existing || existing.id === seasonId,
        'Year 2001 belongs to other content; do not overwrite',
      );
      await tx.season.upsert({
        where: { id: seasonId },
        update: {},
        create: {
          id: seasonId,
          year: 2001,
          name: { 'zh-CN': '2001 历史赛季（虚构联调）' },
          isCurrent: false,
          notice: {},
          scheduleNote: {},
          status: 'PUBLISHED',
          createdBy: admin,
        },
      });
      for (const past of [true, false]) {
        const key = past ? 'past' : 'current',
          eventId = id(key + '-event'),
          showId = id(key + '-show');
        const startAt = past ? new Date('2001-08-01T00:00:00Z') : new Date(+now - 2 * 86400000);
        const endAt = new Date(+startAt + 3600000);
        await tx.show.upsert({
          where: { id: showId },
          update: {},
          create: {
            id: showId,
            title: { 'zh-CN': (past ? '历史参演' : '赛后复盘') + '（虚构联调）' },
            teamId: team.id,
            seasonId: past ? seasonId : originalShow.seasonId,
            status: 'PUBLISHED',
            coverFileId: work.coverFileId,
            source: 'ADMIN',
          },
        });
        await tx.event.upsert({
          where: { id: eventId },
          update: {},
          create: {
            id: eventId,
            slug: 'demo-community-' + key,
            seasonId: past ? seasonId : originalShow.seasonId,
            name: { 'zh-CN': (past ? '历史问询汇总' : '成绩冷静期') + '（虚构演示赛事）' },
            summary: { 'zh-CN': '仅本机联调，不代表真实比赛或成绩。' },
            description: {},
            coverFileId: work.coverFileId,
            startAt,
            endAt,
            timezone: 'Asia/Shanghai',
            country: 'CN',
            city: { 'zh-CN': '北京' },
            venue: { name: { 'zh-CN': '演示场地' }, address: {}, lng: 116.4, lat: 39.9 },
            divisions: [],
            priceOverrides: {},
            allowInvitationLetter: false,
            notes: {},
            featured: false,
            status: 'PUBLISHED',
            publishedAt: startAt,
            seo: {},
            resultsPublishedAt: past ? endAt : now,
            judgeNames: ['演示评委'],
            scoringExplanation: { 'zh-CN': '演示：音乐、视觉与整体效果；不对应真实评分。' },
            createdBy: admin,
          },
        });
        await tx.eventResult.upsert({
          where: { id: id(key + '-result') },
          update: {},
          create: {
            id: id(key + '-result'),
            eventId,
            teamId: team.id,
            showId,
            place: 1,
            totalScore: 80,
            captions: [],
            published: true,
          },
        });
        await tx.registration.upsert({
          where: { id: id(key + '-registration') },
          update: {},
          create: {
            id: id(key + '-registration'),
            no: 'DEMO-FINISH-' + key.toUpperCase(),
            targetType: 'EVENT',
            targetId: eventId,
            userId: teacher,
            teamId: team.id,
            showId,
            teamName: '示范学校乐团（演示）',
            teamNameKey: 'finish-' + key,
            country: 'CN',
            city: '北京',
            leaderName: '演示领队',
            leaderPhoneCountryCode: '+86',
            leaderPhone: '13800000000',
            leaderEmail: 'demo@example.test',
            memberCount: 4,
            needInvitationLetter: false,
            attachments: [],
            quote: {},
            status: 'CONFIRMED',
            locale: 'zh-CN',
            submittedAt: startAt,
          },
        });
      }
      await tx.verification.upsert({
        where: { id: id('leader-proof') },
        update: {},
        create: {
          id: id('leader-proof'),
          subjectType: 'TEAM',
          subjectId: team.id,
          applicantId: teacher,
          type: 'TEAM_OFFICIAL',
          evidenceFileIds: [],
          evidenceTextCipher: encrypt('本机模拟领队认证；非真实资质。', env),
          status: 'APPROVED',
          reviewerId: admin,
          reviewedAt: now,
          validTo: new Date(+now + 180 * 86400000),
        },
      });
      await tx.resultsInquiry.upsert({
        where: { id: id('answered-inquiry') },
        update: {},
        create: {
          id: id('answered-inquiry'),
          eventId: id('past-event'),
          teamId: team.id,
          registrationId: id('past-registration'),
          submittedBy: teacher,
          item: '预备拍评价（演示）',
          question: '想了解拍点对齐的评价依据（虚构演示）。',
          evidenceFileIds: [],
          answerDueAt: now,
          status: 'ANSWERED',
          answer: '已说明以稳定拍点与合奏配合为依据（演示答复）。',
          answeredBy: admin,
          answeredAt: now,
          publishAnonymized: true,
          publicSummary: '演示问询：解释预备拍的观察依据，未涉及改分。仅虚构场景。',
        },
      });
      await tx.credit.upsert({
        where: { id: id('credit') },
        update: {},
        create: {
          id: id('credit'),
          showId: id('past-show'),
          subjectType: 'PERSON',
          subjectId: person,
          role: 'PERFORMER',
          status: 'CONFIRMED',
          initiatedBy: 'TEAM',
          initiatorUserId: teacher,
          confirmedAt: now,
        },
      });
      await tx.contentPack.upsert({
        where: { eventId: id('past-event') },
        update: {},
        create: {
          eventId: id('past-event'),
          status: 'PUBLISHED',
          items: [],
          newsDrafts: {},
          provider: 'MOCK',
          aiGenerated: false,
          publishedAt: now,
          publishedBy: admin,
        },
      });
      await tx.participationCard.upsert({
        where: { id: id('participation') },
        update: {},
        create: {
          id: id('participation'),
          eventId: id('past-event'),
          teamId: team.id,
          showId: id('past-show'),
          creditId: id('credit'),
          userId: expert,
        },
      });
      await tx.clinicSession.upsert({
        where: { id: id('clinic') },
        update: {},
        create: {
          id: id('clinic'),
          title: '预备拍典型片段（本机演示）',
          date: now,
          mode: 'ASYNC',
          expertPersonIds: [person],
          audience: 'PUBLIC',
          status: 'PUBLISHED',
        },
      });
      await tx.clinicSubmission.upsert({
        where: { id: id('submission') },
        update: {},
        create: {
          id: id('submission'),
          sessionId: id('clinic'),
          workId: work.id,
          showId: work.showId,
          teamId: work.teamId!,
          submittedBy: teacher,
          questions: '第八拍如何稳住重音？（演示）',
          anchors: [{ startMs: 3000, endMs: 6000, count: 8 }],
          status: 'PUBLISHED',
          visibility: 'PUBLIC',
          publishedAt: now,
        },
      });
      await tx.comment.upsert({
        where: { id: id('comment') },
        update: {},
        create: {
          id: id('comment'),
          targetType: 'WORK',
          targetId: work.id,
          authorUserId: expert,
          personaSnapshot: {
            userId: expert,
            displayName: '演示专家',
            persona: 'EXPERT',
            verificationStatus: 'VERIFIED',
            scopeRoles: [],
            capturedAt: now.toISOString(),
          },
          body: '先以慢速八拍检查重音落点，再逐渐加速。（本机模拟点评）',
          anchor: { startMs: 3000, endMs: 6000, count: 8 },
          skillTags: ['demo.joints'],
          visibility: 'PUBLIC',
          clinicSessionId: id('clinic'),
        },
      });
      await tx.knowledgeCard.upsert({
        where: { id: id('card') },
        update: {},
        create: {
          id: id('card'),
          slug: 'demo-question-linked-card',
          title: '预备拍的慢速练习（演示）',
          summary: '由演示问答整理；先听稳拍点，再短段慢练。',
          keyPoints: ['先听四小节预备拍'],
          mistakes: ['抢拍'],
          demoAnchors: [],
          sourcePostIds: [demoId('experience:answer:0')],
          authorPersonIds: [person],
          skillTags: ['demo.joints'],
          gearIds: [],
          courseIds: [],
          status: 'PUBLISHED',
          expertCheckedBy: expert,
          reviewerUserId: expert,
          lastCheckedAt: now,
          nextReviewAt: new Date(+now + 180 * 86400000),
          createdBy: admin,
        },
      });
      await tx.disclosure.upsert({
        where: { id: id('disclosure') },
        update: {},
        create: {
          id: id('disclosure'),
          relationType: 'SPONSOR',
          public: true,
          statement: { 'zh-CN': '本机虚构赞助关系：仅用于页面联调，无真实商业合作。' },
          targets: [
            { targetType: 'GEAR', targetId: demoId('gear:model') },
            { targetType: 'EVENT', targetId: id('current-event') },
          ],
        },
      });
      for (const [key, title, content] of [
        [
          'COMMUNITY_RULES',
          '社区公约（本机演示稿）',
          '<p>本机联调用稿，正式版需运营与种子老师审核发布。</p><p>讨论具体片段，尊重他人；不公开未成年人隐私，不刷屏，不进行未经标注的商业推广。成绩讨论遵守冷静期，领队可按流程问询；对处理结果有异议可申诉。</p>',
        ],
        [
          'COMMUNITY_GOVERNANCE',
          '季度治理报告（本机演示稿）',
          '<p>本机联调用稿，非真实运营统计。</p><p>2026 第四季度：报告范围、审核与申诉处理说明、规则调整及下一季度改进。当前尚无经运营核对的公开统计，数字不展示。</p>',
        ],
      ]) {
        await tx.page.upsert({
          where: { key },
          update: {},
          create: { key, title: { 'zh-CN': title }, content: {}, requiresConsent: false },
        });
        const changed = await tx.page.updateMany({
          where: { key, version: 0, currentVersion: 0, content: { equals: {} } },
          data: {
            title: { 'zh-CN': title },
            content: { 'zh-CN': content },
            currentVersion: 1,
            version: 1,
            publishedAt: now,
            updatedBy: admin,
          },
        });
        if (changed.count)
          await tx.pageVersion.create({
            data: {
              id: id(key),
              pageKey: key,
              versionNo: 1,
              title: { 'zh-CN': title },
              content: { 'zh-CN': content },
              requireReconsent: false,
              publishedAt: now,
              publishedBy: admin,
            },
          });
      }
      await tx.customerService.upsert({
        where: { id: id('customer-service') },
        update: {},
        create: {
          id: id('customer-service'),
          name: { 'zh-CN': '本机模拟客服（链接不可联系真人）' },
          serviceUrl: 'https://work.weixin.qq.com/kfid/LOCAL_DEMO?enc_scene=LOCAL_DEMO',
          sceneParamTemplate: '{scene}:{targetId}:{lang}',
          languages: ['zh-CN'],
          scenes: ['EVENT', 'COURSE', 'ORG', 'SHOP', 'TRAINING'],
          workingHours: {},
          autoReply: { 'zh-CN': '仅校验场景参数；真实客服账号尚未接入。' },
          enabled: true,
          createdBy: admin,
        },
      });
      return {
        teamId: team.id,
        clinicId: id('clinic'),
        submissionId: id('submission'),
        workId: work.id,
        questionId: demoId('experience:question:0'),
        cardSlug: 'demo-question-linked-card',
        seasonYear: 2001,
        currentEventId: id('current-event'),
        currentShowId: id('current-show'),
        pastEventId: id('past-event'),
        inquiryId: id('answered-inquiry'),
        participationId: id('participation'),
        resultId: id('past-result'),
        participantUserId: expert,
        personId: person,
        gearId: demoId('gear:model'),
        orgId: demoId('graph:org'),
      };
    },
    { timeout: 30000 },
  );
}
if (require.main === module) {
  assertLocalPreview();
  const db = createPrisma(process.env.DATABASE_URL!);
  seedCommunityFinishPreview(db, new Env())
    .then((result) => process.stdout.write(JSON.stringify(result) + '\n'))
    .catch((error: unknown) => {
      process.stderr.write((error instanceof Error ? error.message : 'Preview failed') + '\n');
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}
