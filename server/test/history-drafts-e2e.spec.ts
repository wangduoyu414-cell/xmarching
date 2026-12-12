import 'reflect-metadata';
import { ulid } from 'ulid';
import { createPrisma } from '../src/infra/prisma';
import { archiveDrafts } from '../src/domain/ecosystem/history-drafts';

test('historical conversion previews, links only unambiguous records and preserves operator edits on replay', async () => {
  const db = createPrisma(process.env.DATABASE_URL!);
  const rollback = new Error('rollback successful fixture');
  try {
    await expect(
      db.$transaction(
        async (tx) => {
          const teamId = ulid(),
            seasonId = ulid(),
            eventId = ulid(),
            registrationId = ulid(),
            workId = ulid(),
            resultId = ulid(),
            expertId = ulid(),
            partnerId = ulid(),
            baseId = ulid();
          const years = (await tx.season.findMany()).map((s) => s.year);
          await tx.season.create({
            data: {
              id: seasonId,
              year: Array.from({ length: 150 }, (_, i) => i + 2050).find(
                (y) => !years.includes(y),
              )!,
              name: {},
              notice: {},
              scheduleNote: {},
              isCurrent: false,
              status: 'PUBLISHED',
            },
          });
          await tx.team.create({
            data: {
              id: teamId,
              slug: 'history-' + teamId.toLowerCase(),
              name: { 'zh-CN': '历史演示乐团' },
              country: 'CN',
              city: {},
              type: 'OTHER',
              socials: [],
              status: 'PUBLISHED',
            },
          });
          await tx.expert.create({
            data: {
              id: expertId,
              name: { 'zh-CN': '历史演示老师' },
              photoFileId: ulid(),
              country: 'CN',
              city: {},
              specialties: [],
              title: {},
              featured: false,
              status: 'PUBLISHED',
            },
          });
          await tx.partner.create({
            data: {
              id: partnerId,
              name: { 'zh-CN': '历史合作方' },
              logoFileId: ulid(),
              enabled: true,
            },
          });
          await tx.base.create({
            data: {
              id: baseId,
              slug: 'history-' + baseId.toLowerCase(),
              name: { 'zh-CN': '历史基地' },
              region: {},
              coverFileId: ulid(),
              gallery: [],
              summary: {},
              content: {},
              address: {},
              status: 'PUBLISHED',
            },
          });
          await tx.event.create({
            data: {
              id: eventId,
              slug: 'history-' + eventId.toLowerCase(),
              seasonId,
              name: {},
              summary: {},
              description: {},
              startAt: new Date(),
              endAt: new Date(),
              timezone: 'Asia/Shanghai',
              country: 'CN',
              city: {},
              venue: {},
              divisions: [],
              priceOverrides: {},
              allowInvitationLetter: false,
              notes: {},
              featured: false,
              status: 'PUBLISHED',
              seo: {},
            },
          });
          await tx.registration.create({
            data: {
              id: registrationId,
              no: 'H' + registrationId.slice(-15),
              targetType: 'EVENT',
              targetId: eventId,
              userId: ulid(),
              teamId,
              teamName: '历史演示乐团',
              teamNameKey: '历史演示乐团',
              country: 'CN',
              city: '北京',
              leaderName: '领队',
              leaderPhoneCountryCode: '+86',
              leaderPhone: '13800000000',
              leaderEmail: 'history@example.test',
              memberCount: 20,
              programTitle: '历史节目',
              needInvitationLetter: false,
              attachments: [],
              quote: {},
              status: 'CONFIRMED',
              locale: 'zh-CN',
              submittedAt: new Date(),
            },
          });
          await tx.work.create({
            data: {
              id: workId,
              title: { 'zh-CN': '历史录像' },
              teamId,
              seasonId,
              video: {},
              featured: false,
              status: 'PUBLISHED',
            },
          });
          await tx.eventResult.create({
            data: {
              id: resultId,
              eventId,
              teamId,
              place: 1,
              totalScore: 90,
              captions: [],
              published: true,
            },
          });
          const draftRow = {
            eventId,
            id: ulid(),
            teamId,
            divisionCode: null,
            totalScore: 93.25,
            showId: null,
            published: false,
          };
          const draftOnly = { ...draftRow, id: ulid(), divisionCode: 'OPEN' };
          const editor = ulid();
          await tx.resultDraft.create({
            data: { eventId, updatedBy: editor, items: [draftRow, draftOnly] },
          });
          const before = await tx.show.count();
          const preview = await archiveDrafts(tx);
          expect(preview.applied).toBe(false);
          expect(await tx.show.count()).toBe(before);
          expect((await tx.resultDraft.findUniqueOrThrow({ where: { eventId } })).items).toEqual([
            draftRow,
            draftOnly,
          ]);
          const first = await archiveDrafts(tx, true);
          expect(first.created.people).toBeGreaterThanOrEqual(1);
          const person = await tx.person.findUniqueOrThrow({ where: { expertId } });
          expect(person).toMatchObject({
            status: 'DRAFT',
            visibility: 'PRIVATE',
            isMinor: true,
            userId: null,
          });
          const org = await tx.organization.findUniqueOrThrow({ where: { partnerId } });
          expect(org).toMatchObject({
            status: 'DRAFT',
            regionCode: 'UNASSIGNED',
            claimStatus: 'UNCLAIMED',
          });
          expect(await tx.organization.count({ where: { baseId, status: 'DRAFT' } })).toBe(1);
          const registration = await tx.registration.findUniqueOrThrow({
            where: { id: registrationId },
          });
          const show = await tx.show.findUniqueOrThrow({ where: { id: registration.showId! } });
          expect(show).toMatchObject({
            status: 'DRAFT',
            title: { 'zh-CN': '历史节目' },
            teamId,
            seasonId,
          });
          expect(await tx.work.findUnique({ where: { id: workId } })).toMatchObject({
            status: 'PUBLISHED',
            showId: show.id,
          });
          expect(await tx.eventResult.findUnique({ where: { id: resultId } })).toMatchObject({
            published: true,
            showId: show.id,
          });
          expect(await tx.resultDraft.findUnique({ where: { eventId } })).toMatchObject({
            updatedBy: editor,
            items: [{ ...draftRow, showId: show.id }, draftOnly],
          });
          // An intentional unlink in an independent revision must survive replay.
          await tx.resultDraft.update({
            where: { eventId },
            data: { items: [draftRow, draftOnly] },
          });
          await tx.person.update({
            where: { id: person.id },
            data: { displayName: '人工核实后的姓名', visibility: 'TEAM' },
          });
          await tx.show.update({
            where: { id: show.id },
            data: { title: { 'zh-CN': '人工节目标题' }, status: 'PUBLISHED' },
          });
          const stable = JSON.stringify(await tx.show.findUnique({ where: { id: show.id } }));
          const second = await archiveDrafts(tx, true);
          expect(second.created).toEqual({ people: 0, organizations: 0, shows: 0 });
          expect((await tx.resultDraft.findUniqueOrThrow({ where: { eventId } })).items).toEqual([
            draftRow,
            draftOnly,
          ]);
          expect(second.linked).toEqual({ registrations: 0, works: 0, results: 0 });
          expect(JSON.stringify(await tx.show.findUnique({ where: { id: show.id } }))).toBe(stable);
          expect(await tx.person.findUnique({ where: { id: person.id } })).toMatchObject({
            displayName: '人工核实后的姓名',
            visibility: 'TEAM',
          });
          const ambiguousWork = ulid();
          await tx.show.create({
            data: {
              id: ulid(),
              teamId,
              seasonId,
              title: { 'zh-CN': '另一个节目' },
              source: 'ADMIN',
            },
          });
          await tx.work.create({
            data: {
              id: ambiguousWork,
              title: {},
              teamId,
              seasonId,
              video: {},
              featured: false,
              status: 'DRAFT',
            },
          });
          const ambiguous = await archiveDrafts(tx, true);
          expect(ambiguous.warnings).toContainEqual({
            kind: 'work',
            id: ambiguousWork,
            message: '同队同赛季有多个节目，未猜测归属',
          });
          expect(await tx.work.findUnique({ where: { id: ambiguousWork } })).toMatchObject({
            showId: null,
          });
          throw rollback;
        },
        { timeout: 60000 },
      ),
    ).rejects.toBe(rollback);
  } finally {
    await db.$disconnect();
  }
});
