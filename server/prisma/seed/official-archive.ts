import { Prisma, type PrismaClient } from '../../src/generated/prisma/client';
import { Env } from '../../src/config/env';
import { DemoAssets, demoId, ltext } from './demo-assets';
import source from './jinbao-2026.json';
import { refreshSeedContent } from './refresh-content';
import { seedPublicContent } from './source-content';

/** Complete only untouched catalogue entries. Original transcriptions stay unchanged. */
export async function seedOfficialArchive(db: PrismaClient, adminId: string) {
  await seedPublicContent(db, adminId);
  const env = new Env();
  const { expert } = source;
  const { count } = await db.leader.updateMany({
    where: {
      id: demoId('source:president'),
      position: 'PRESIDENT',
      country: expert.country,
      name: { equals: expert.name },
      enabled: true,
      deletedAt: null,
      version: 0,
      bio: { equals: Prisma.DbNull },
      region: { equals: Prisma.DbNull },
      regionCode: null,
    },
    data: {
      bio: expert.bio,
      region: expert.city,
      regionCode: 'CN-BJ',
      updatedBy: adminId,
      version: { increment: 1 },
    },
  });
  const galleryCount = await completeBaseGallery(db, adminId, env);
  if (count || galleryCount)
    await refreshSeedContent(
      env,
      ['about', 'base:marching-arts-training-base'],
      'public-search-rebuild',
    );
}

async function completeBaseGallery(db: PrismaClient, adminId: string, env: Env) {
  const where = {
    id: demoId('source:training-base'),
    slug: 'marching-arts-training-base',
    status: 'PUBLISHED' as const,
    deletedAt: null,
    version: 0,
  };
  if (!(await db.base.count({ where }))) return 0;
  const assets = new DemoAssets(db, env, adminId);
  try {
    const hall = await assets.sourceFile('base-hall.jpg', ltext('操练室', 'Rehearsal room'));
    const classroom = await assets.sourceFile(
      'base-classroom.jpg',
      ltext('行进多媒体教室', 'Multimedia classroom'),
    );
    const original = { ...where, gallery: { equals: [hall, classroom] } };
    if (!(await db.base.count({ where: original }))) return 0;
    const lecture = await assets.sourceFile(
      'base-lecture.jpg',
      ltext('基地授课现场', 'Teaching at the training base'),
    );
    const plaque = await assets.sourceFile(
      'base-plaque.jpg',
      ltext('行进艺术实训基地铭牌', 'Training base plaque'),
    );
    const { count } = await db.base.updateMany({
      where: original,
      data: {
        gallery: [hall, lecture, classroom, plaque],
        updatedBy: adminId,
        version: { increment: 1 },
      },
    });
    return count;
  } finally {
    assets.close();
  }
}
