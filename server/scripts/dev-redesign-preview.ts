import 'reflect-metadata';
import 'dotenv/config';
import assert from 'node:assert/strict';
import { createPrisma } from '../src/infra/prisma';
import { PrismaClient } from '../src/generated/prisma/client';
import { demoId } from '../prisma/seed/demo-assets';
import { assertLocalPreview } from './dev-learning-preview';
import { checklistDate } from '../src/domain/ecosystem/checklists';

/** Only add this local preview's rows; preserve edits, completed tasks and prior chat history. */
export async function seedRedesignPreview(db: PrismaClient) {
  assertLocalPreview();
  return db.$transaction(
    async (tx) => {
      const teacher = demoId('user:approved'),
        student = demoId('user:minor'),
        id = (key: string) => demoId('redesign-preview:' + key),
        now = new Date();
      const team = await tx.team.findFirstOrThrow({
        where: { id: demoId('identity:team'), deletedAt: null },
      });
      await tx.school.findFirstOrThrow({ where: { id: team.schoolId! } });
      for (const userId of [teacher, student])
        await tx.user.findFirstOrThrow({ where: { id: userId, status: 'ACTIVE' } });
      const show = await tx.show.findUniqueOrThrow({ where: { id: demoId('graph:show') } });
      const season = await tx.season.findFirstOrThrow({
        where: { id: show.seasonId, status: 'PUBLISHED', deletedAt: null },
      });
      const event = await tx.event.upsert({
        where: { id: id('event') },
        update: {},
        create: {
          id: id('event'),
          slug: 'demo-school-upcoming',
          seasonId: season.id,
          name: { 'zh-CN': '学校行进交流日（本机演示）', en: 'School marching day (local demo)' },
          summary: { 'zh-CN': '仅用于报名截止与赛季清单联调。' },
          description: {},
          coverFileId: show.coverFileId,
          startAt: new Date(+now + 14 * 86400000),
          endAt: new Date(+now + 14 * 86400000 + 7200000),
          timezone: 'Asia/Shanghai',
          country: 'CN',
          city: { 'zh-CN': '北京' },
          venue: { name: { 'zh-CN': '演示学校操场' }, address: {} },
          divisions: [],
          priceOverrides: {},
          registrationMode: 'CONTACT',
          registrationClosesAt: new Date(+now + 7 * 86400000),
          allowInvitationLetter: false,
          notes: {},
          featured: false,
          status: 'PUBLISHED',
          publishedAt: now,
          seo: {},
          createdBy: team.createdBy,
        },
      });
      await tx.registration.upsert({
        where: { id: id('registration') },
        update: {},
        create: {
          id: id('registration'),
          no: 'DEMO-UX-UPCOMING',
          targetType: 'EVENT',
          targetId: event.id,
          userId: teacher,
          teamId: team.id,
          teamName: '示范学校行进乐团（演示）',
          teamNameKey: 'redesign-preview-school',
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
          submittedAt: now,
        },
      });
      const checklist = await tx.seasonChecklist.upsert({
        where: { teamId_eventId: { teamId: team.id, eventId: event.id } },
        update: {},
        create: {
          id: id('checklist'),
          teamId: team.id,
          eventId: event.id,
          eventDate: checklistDate(event.startAt, 0),
        },
      });
      for (const [key, title, lead, dependsOn, assignee] of [
        ['DEMO_ROSTER', '核对参赛名单（老师负责）', 11, [], teacher],
        ['DEMO_CONFIRM', '确认出发安排（先完成名单核对）', 9, ['DEMO_ROSTER'], null],
      ] as const)
        await tx.seasonChecklistItem.upsert({
          where: { checklistId_itemKey: { checklistId: checklist.id, itemKey: key } },
          update: {},
          create: {
            id: id(key),
            checklistId: checklist.id,
            itemKey: key,
            title,
            dueDate: checklistDate(event.startAt, lead),
            dependsOn: [...dependsOn],
            cardIds: [],
            assigneeUserId: assignee,
          },
        });
      const [userA, userB] = [teacher, student].sort();
      const chat = await tx.imConversation.findUniqueOrThrow({
        where: { userA_userB: { userA, userB } },
      });
      assert.equal(chat.status, 'ACTIVE', 'Existing demo chat must already be accepted');
      let added = 0;
      for (const [key, senderId, receiverId, text] of [
        ['teacher-message', teacher, student, '本机演示：交流日名单已准备好，请核对自己的声部。'],
        [
          'student-message',
          student,
          teacher,
          '本机演示：收到，我会在截止前确认，聊天预览显示这条。',
        ],
      ]) {
        if (await tx.imMessage.findUnique({ where: { id: id(key) } })) continue;
        await tx.imMessage.create({
          data: {
            id: id(key),
            conversationId: chat.id,
            senderId,
            receiverId,
            kind: 'TEXT',
            text,
            status: 'SENT',
            provider: 'MOCK',
            safety: { provider: 'MOCK', verdict: 'PASS', reason: 'Local preview fixture' },
            vendorMessageId: 'MOCK:' + id(key),
            expiresAt: new Date(+now + 30 * 86400000),
            createdAt: new Date(+now + added),
          },
        });
        added++;
      }
      if (added)
        await tx.imConversation.update({
          where: { id: chat.id },
          data: { lastMessageAt: new Date(+now + added - 1), version: { increment: 1 } },
        });
      await tx.featureFlag.updateMany({
        where: { key: { in: ['season', 'matching', 'im'] }, enabled: false },
        data: { enabled: true, version: { increment: 1 } },
      });
      return {
        eventId: event.id,
        eventSlug: event.slug,
        startAt: event.startAt,
        registrationId: id('registration'),
        checklistId: checklist.id,
        assignedItemId: id('DEMO_ROSTER'),
        dependentItemId: id('DEMO_CONFIRM'),
        teacherId: teacher,
        conversationId: chat.id,
        addedMessages: added,
      };
    },
    { timeout: 30000 },
  );
}
if (require.main === module) {
  assertLocalPreview();
  const db = createPrisma(process.env.DATABASE_URL!);
  seedRedesignPreview(db)
    .then((value) => process.stdout.write(JSON.stringify(value) + '\n'))
    .catch(() => {
      process.stderr.write('Local redesign preview failed; existing records were not reset.\n');
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}
