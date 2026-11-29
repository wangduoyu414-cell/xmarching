import 'reflect-metadata';
import 'dotenv/config';
import argon2 from 'argon2';
import { Env } from '../src/config/env';
import { createPrisma } from '../src/infra/prisma';
import { PrismaClient, Prisma } from '../src/generated/prisma/client';
import { encrypt } from '../src/common/crypto';
import { FEATURE_DEFAULTS } from '../src/domain/ecosystem/policy.catalog';
import { generateChecklist } from '../src/domain/ecosystem/checklists';
import { demoId } from '../prisma/seed/demo-assets';
import { seedCommunityDemo } from '../prisma/seed/demo-community';
import { seedGearDemo } from '../prisma/seed/demo-gear';
import { seedMatchingDemo } from '../prisma/seed/demo-matching';
import { seedOpportunitiesDemo } from '../prisma/seed/demo-opportunities';
import { seedChecklistsDemo } from '../prisma/seed/demo-checklists';
import { seedLiveDemo } from '../prisma/seed/demo-live';
import { seedImDemo } from '../prisma/seed/demo-im';
import { seedCompanionDemo } from '../prisma/seed/demo-companion';
import { seedKnowledgeDemo } from '../prisma/seed/demo-knowledge';
import { seedMarketDemo } from '../prisma/seed/demo-market';
import { seedOrgBillingDemo } from '../prisma/seed/demo-org-billing';
import { assertLocalPreview } from './dev-learning-preview';
import { enableTeacherPreview } from './dev-teacher-preview';

/** Retire only the untouched demo-only OFF example; preserve subsequent operator settings. */
export async function enablePreviewTeamDm(db: PrismaClient) {
  assertLocalPreview();
  const schoolId = demoId('identity:school');
  await db.school.findFirstOrThrow({ where: { id: schoolId, source: 'DEMO', status: 'ACTIVE' } });
  return db.policySetting.updateMany({
    where: {
      id: demoId('policy:chat.dm.student'),
      key: 'chat.dm.student',
      scopeType: 'SCHOOL',
      scopeId: schoolId,
      version: 1,
      locked: true,
      value: { path: '$.choice', equals: 'OFF' },
    },
    data: { value: { kind: 'ENUM', choice: 'TEAM' }, locked: false, version: { increment: 1 } },
  });
}

/** FR-33: explicit local preview; no production defaults or provider modes are changed. */
export async function enableEcosystemPreview(db: PrismaClient, env: Env) {
  assertLocalPreview();
  const teacher = await enableTeacherPreview(db, env);
  await enablePreviewTeamDm(db);
  const team = await db.team.findUniqueOrThrow({ where: { id: teacher.teamId } });
  if (!team.createdBy) throw new Error('Run the development demo seed first');
  const adminId = team.createdBy;
  await seedCommunityDemo(db);
  await seedGearDemo(db);
  await seedMatchingDemo(db);
  await seedOpportunitiesDemo(db);
  await seedChecklistsDemo(db);
  await seedLiveDemo(db, adminId);
  await seedImDemo(db, adminId);
  await seedCompanionDemo(db, adminId);
  await seedKnowledgeDemo(db, adminId);
  await seedMarketDemo(db);
  await seedOrgBillingDemo(db);

  const now = new Date(),
    until = new Date(+now + 30 * 86400000),
    reviewUntil = new Date(+now + 180 * 86400000),
    creatorUserId = demoId('market:user'),
    creatorPersonId = demoId('market:person'),
    requestId = demoId('preview:request'),
    quoteId = demoId('preview:quote'),
    questionId = demoId('community:question'),
    answerId = demoId('preview:answer'),
    postId = demoId('preview:post');
  const creator = await db.user.findUniqueOrThrow({ where: { id: creatorUserId } });
  if (!creator.email && !creator.passwordHash)
    await db.user.updateMany({
      where: { id: creatorUserId, email: null, passwordHash: null, status: 'ACTIVE' },
      data: {
        email: 'creator@demo.example.test',
        verifiedEmailKey: 'creator@demo.example.test',
        emailVerifiedAt: now,
        passwordHash: await argon2.hash('DemoPass1234!', { type: argon2.argon2id }),
      },
    });
  await db.user.updateMany({
    where: {
      id: creatorUserId,
      email: 'creator@demo.example.test',
      verifiedEmailKey: null,
      status: 'ACTIVE',
    },
    data: { verifiedEmailKey: 'creator@demo.example.test' },
  });

  const checklist = await db.$transaction(
    async (tx) => {
      // Promote only untouched seed drafts. Replays never restore withdrawn content or revoked proof.
      await tx.person.updateMany({
        where: { id: creatorPersonId, version: 1, status: 'DRAFT', deletedAt: null },
        data: { status: 'PUBLISHED', visibility: 'PUBLIC', version: { increment: 1 } },
      });
      for (const type of ['EXPERT', 'REAL_NAME'])
        await tx.verification.upsert({
          where: { id: demoId('preview:verification:' + type) },
          update: {},
          create: {
            id: demoId('preview:verification:' + type),
            subjectType: 'USER',
            subjectId: creatorUserId,
            applicantId: creatorUserId,
            type,
            evidenceFileIds: [],
            evidenceTextCipher: encrypt('仅本机联调的模拟认证，不代表真实资质。', env),
            status: 'APPROVED',
            reviewerId: adminId,
            reviewedAt: now,
            validTo: reviewUntil,
          },
        });
      await tx.userPersona.upsert({
        where: { userId_persona: { userId: creatorUserId, persona: 'EXPERT' } },
        update: {},
        create: {
          id: demoId('preview:expert-persona'),
          userId: creatorUserId,
          persona: 'EXPERT',
          primary: true,
          status: 'VERIFIED',
          verificationId: demoId('preview:verification:EXPERT'),
        },
      });
      for (const docKey of ['USER_AGREEMENT', 'PRIVACY_POLICY'] as const) {
        const page = await tx.page.findUniqueOrThrow({ where: { key: docKey } });
        await tx.consent.upsert({
          where: { id: demoId('preview:consent:' + docKey) },
          update: {},
          create: {
            id: demoId('preview:consent:' + docKey),
            userId: creatorUserId,
            docKey,
            version: page.currentVersion,
            locale: 'zh-CN',
            acceptedAt: now,
            ip: '127.0.0.1',
            ua: 'local-preview',
          },
        });
      }
      await tx.creatorProfile.updateMany({
        where: { id: demoId('market:creator'), version: 1, status: 'ACTIVE' },
        data: { displayName: '创作者与专家（本机模拟认证）', version: { increment: 1 } },
      });
      await tx.marketItem.updateMany({
        where: { id: demoId('market:item'), version: 1, status: 'DRAFT' },
        data: {
          status: 'PUBLISHED',
          title: '八拍训练计划（本机演示）',
          description: '仅本机联调：模拟认证创作者与演示 PDF，不是正式商品。',
          reviewedBy: adminId,
          reviewedAt: now,
          version: { increment: 1 },
        },
      });
      await tx.communityPost.updateMany({
        where: { id: questionId, version: 1, status: 'DRAFT' },
        data: {
          status: 'PUBLISHED',
          title: '如何保持行进时的预备拍稳定？（演示）',
          version: { increment: 1 },
        },
      });
      const space = await tx.space.findUniqueOrThrow({ where: { code: 'general' } });
      const snapshot = {
        userId: creatorUserId,
        displayName: '演示专家',
        persona: 'EXPERT',
        verificationStatus: 'VERIFIED',
        scopeRoles: [],
        capturedAt: now.toISOString(),
      };
      for (const [id, type, title, body, parentId] of [
        [
          postId,
          'UPDATE',
          '本周训练记录（演示）',
          '从慢速八拍开始，记录本周练习中的一次进步。',
          null,
        ],
        [
          answerId,
          'ANSWER',
          null,
          '先听四小节稳定节拍，再配合呼吸完成预备动作。此内容仅用于本机联调。',
          questionId,
        ],
      ] as const)
        await tx.communityPost.upsert({
          where: { id },
          update: {},
          create: {
            id,
            spaceId: space.id,
            authorUserId: creatorUserId,
            type,
            title,
            body,
            parentId,
            structured: {},
            fileIds: [],
            visibility: 'PUBLIC',
            status: 'PUBLISHED',
            personaSnapshot: snapshot,
          },
        });
      await tx.gearModel.updateMany({
        where: { id: demoId('gear:model'), status: 'DRAFT', version: 1, deletedAt: null },
        data: {
          status: 'PUBLISHED',
          name: { 'zh-CN': '行进小鼓（演示）', en: 'Marching snare (demo)' },
          version: { increment: 1 },
        },
      });
      await tx.knowledgeCard.updateMany({
        where: { id: demoId('knowledge:beat'), version: 1, status: 'DRAFT' },
        data: {
          status: 'PUBLISHED',
          title: '预备拍练习（本机演示）',
          summary: '先听稳拍，再随呼吸做预备动作。仅供本机页面联调，专家核对为模拟数据。',
          authorPersonIds: [creatorPersonId],
          reviewerUserId: creatorUserId,
          expertCheckedBy: creatorUserId,
          lastCheckedAt: now,
          nextReviewAt: reviewUntil,
          version: { increment: 1 },
        },
      });
      await tx.knowledgeTopic.updateMany({
        where: { id: demoId('knowledge:topic'), version: 1, status: 'DRAFT' },
        data: {
          status: 'PUBLISHED',
          title: '赛前基础训练（演示）',
          items: [
            { targetType: 'CARD', targetId: demoId('knowledge:beat'), sort: 0 },
            { targetType: 'COURSE', targetId: demoId('learn:joints-course'), sort: 1 },
          ],
          version: { increment: 1 },
        },
      });
      for (const type of ['BAND_RECRUIT', 'COMMERCIAL_GIG', 'USED_EQUIPMENT', 'RENTAL_EQUIPMENT'])
        await tx.opportunity.updateMany({
          where: { id: demoId('opportunity:' + type), version: 1, status: 'CLOSED' },
          data: {
            status: 'OPEN',
            createdBy: teacher.teacherId,
            description: '仅本机联调的模拟机会，不接受真实投递。',
            deadline: until,
            startsAt: new Date(+until + 86400000),
            endsAt: new Date(+until + 2 * 86400000),
            version: { increment: 1 },
          },
        });
      for (const code of ['DEMO_FLAGS', 'DEMO_COSTUMES', 'DEMO_ARRANGEMENT'])
        await tx.rfqTemplate.updateMany({
          where: { categoryCode: code, version: 1, enabled: false },
          data: { enabled: true, version: { increment: 1 } },
        });
      const template = await tx.rfqTemplate.findUniqueOrThrow({
        where: { categoryCode: 'DEMO_ARRANGEMENT' },
      });
      await tx.matchingRequest.upsert({
        where: { id: requestId },
        update: {},
        create: {
          id: requestId,
          buyerType: 'TEAM',
          buyerId: teacher.teamId,
          createdBy: teacher.teacherId,
          categoryCode: template.categoryCode,
          templateVersion: template.version,
          templateSnapshot: {
            fields: template.fields,
            requiredAttachments: template.requiredAttachments,
          } as Prisma.InputJsonObject,
          fields: [
            { key: 'duration', number: 3 },
            { key: 'requirements', text: '三分钟基础编配，仅用于本机联调。' },
          ],
          quantity: 1,
          deliveryDate: until,
          budgetMin: 10000,
          budgetMax: 20000,
          currency: 'CNY',
          regionCode: 'CN-BJ',
          attachments: [],
          audience: 'ALL',
          selectedOrgIds: [],
          anonymous: false,
          displayName: '示范学校行进乐团（演示）',
          status: 'OPEN',
          expiresAt: until,
          publishedAt: now,
        },
      });
      await tx.matchingQuote.upsert({
        where: { id: quoteId },
        update: {},
        create: {
          id: quoteId,
          requestId,
          providerType: 'PERSON',
          providerId: creatorPersonId,
          createdBy: creatorUserId,
          amount: 15000,
          currency: 'CNY',
          leadTimeDays: 14,
          sampleOffered: true,
          notes: '本机演示报价，不构成真实交易。',
          attachments: [],
          validUntil: until,
        },
      });
      await tx.orgPlan.updateMany({
        where: { id: demoId('org:plan'), version: 1, enabled: false },
        data: { enabled: true, version: { increment: 1 } },
      });
      const templateIds = ['DEMO_PROGRAM', 'DEMO_FLAGS', 'DEMO_COSTUMES'].map((k) =>
        demoId('checklist:' + k),
      );
      await tx.checklistTemplate.updateMany({
        where: { id: { in: templateIds }, version: 1, enabled: false },
        data: { enabled: true, version: { increment: 1 } },
      });
      const event = await tx.event.findFirstOrThrow({
        where: { slug: 'demo-future-online-demo', deletedAt: null },
      });
      const checklist = await generateChecklist(tx, teacher.teamId, event.id, templateIds);
      await tx.featureFlag.updateMany({
        where: { key: { in: Object.keys(FEATURE_DEFAULTS) }, enabled: false },
        data: { enabled: true, version: { increment: 1 } },
      });
      return checklist;
    },
    { timeout: 30000 },
  );
  return {
    ...teacher,
    creatorUserId,
    creatorEmail: 'creator@demo.example.test',
    liveId: demoId('live:sample'),
    channelId: demoId('im:team-channel'),
    postId,
    questionId,
    answerId,
    requestId,
    quoteId,
    gearSlug: 'demo-marching-snare',
    marketItemId: demoId('market:item'),
    cardSlug: 'demo-preparation-beat',
    topicSlug: 'demo-preseason-training',
    checklistId: checklist?.id,
    enabledFeatures: Object.keys(FEATURE_DEFAULTS),
  };
}
if (require.main === module) {
  assertLocalPreview();
  const env = new Env(),
    db = createPrisma(env.get('DATABASE_URL'));
  enableEcosystemPreview(db, env)
    .then((result) => process.stdout.write(JSON.stringify(result) + '\n'))
    .catch((error) => {
      process.stderr.write(String(error) + '\n');
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}
