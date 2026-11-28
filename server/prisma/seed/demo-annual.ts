import { PrismaClient, Prisma } from '../../src/generated/prisma/client';
import { annualData, annualSources } from '../../src/domain/ecosystem/annual-data';
import { demoId } from './demo-assets';

export async function seedAnnualDemo(db: PrismaClient, year: number) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    return;
  if (!(await db.user.count({ where: { id: demoId('user:approved'), status: 'ACTIVE' } }))) return;
  await db.$transaction(async (tx) => {
    const sources = await annualSources(tx, year);
    for (const [subjectType, subjectId] of [
      ['USER', demoId('user:approved')],
      ['TEAM', demoId('graph:team')],
      ['PERSON', demoId('graph:person')],
      ['ORG', demoId('graph:org')],
    ] as const) {
      const data = await annualData(tx, subjectType, subjectId, year, sources);
      await tx.annualReview.upsert({
        where: { subjectType_subjectId_year: { subjectType, subjectId, year } },
        update: {},
        create: {
          id: demoId('annual:' + subjectType + ':' + year),
          subjectType,
          subjectId,
          year,
          data: data as unknown as Prisma.InputJsonObject,
          generatedAt: new Date(),
          ...(subjectType === 'TEAM' ? { caption: '演示年鉴寄语，尚未发布。' } : {}),
        },
      });
    }
    await tx.yearbook.upsert({ where: { year }, create: { year, entries: [] }, update: {} });
  });
}
