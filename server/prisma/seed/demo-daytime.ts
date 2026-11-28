import { PrismaClient } from '../../src/generated/prisma/client';
import { DemoAssets, daytimeAssets, demoId } from './demo-assets';

export async function upgradeDemoArtwork(db: PrismaClient, assets: DemoAssets) {
  if (
    process.env.SEED_DEMO !== 'true' ||
    !['development', 'test'].includes(process.env.NODE_ENV ?? '')
  )
    throw new Error('Demo artwork upgrade requires explicit development/test demo mode');
  const counts = { articles: 0, bases: 0, banners: 0, products: 0 };
  // Match each record's own original fixture, not any image from the old pack.
  // An editor may deliberately have selected another old demo image.
  for (const [slug, oldName] of [
    ['season-registration', 'news-1.jpg'],
    ['new-experts', 'news-2.jpg'],
    ['summer-study-news', 'news-3.jpg'],
    ['season-notice', 'news-1.jpg'],
    ['demo-notice', 'news-2.jpg'],
    ['basic-training', 'news-3.jpg'],
    ['advanced-workshop', 'news-2.jpg'],
    ['summer-study-tour', 'news-3.jpg'],
  ]) {
    const next = await assets.file(daytimeAssets[oldName]);
    counts.articles += (
      await db.article.updateMany({
        where: {
          id: demoId('article:' + slug),
          slug: 'demo-' + slug,
          deletedAt: null,
          coverFileId: demoId('asset:CONTENT_IMAGE:' + oldName),
        },
        data: { coverFileId: next, version: { increment: 1 } },
      })
    ).count;
  }
  for (const slug of ['shanghai', 'amsterdam', 'indianapolis']) {
    const oldName = 'base-' + slug + '.jpg';
    const next = await assets.file(daytimeAssets[oldName]);
    counts.bases += (
      await db.base.updateMany({
        where: {
          id: demoId('base:' + slug),
          slug: 'demo-' + slug,
          deletedAt: null,
          coverFileId: demoId('asset:CONTENT_IMAGE:' + oldName),
        },
        data: { coverFileId: next, version: { increment: 1 } },
      })
    ).count;
  }
  for (const [key, oldName] of [
    ['event', 'hero.jpg'],
    ['news', 'news-1.jpg'],
  ]) {
    const old = demoId('asset:BANNER_IMAGE:' + oldName);
    const next = await assets.file(daytimeAssets[oldName], 'BANNER_IMAGE');
    for (const field of ['imagePc', 'imageMobile'] as const)
      counts.banners += (
        await db.banner.updateMany({
          where: {
            id: demoId('banner:' + key),
            deletedAt: null,
            [field]: { equals: { 'zh-CN': old, en: old } },
          },
          data: { [field]: { 'zh-CN': next, en: next }, version: { increment: 1 } },
        })
      ).count;
  }
  for (const slug of ['tshirt', 'hoodie', 'baton', 'pins', 'bottle', 'backpack']) {
    const oldName = 'product-' + slug + '.jpg';
    const next = await assets.file(daytimeAssets[oldName]);
    // Native JSON equality retains order/multiplicity; Prisma Json.equals
    // would also match [old, old] and silently remove an editor's extra image.
    counts.products += await db.$executeRaw`
      UPDATE products
      SET images = CAST(${JSON.stringify([next])} AS JSON), version = version + 1, updated_at = NOW(3)
      WHERE id = ${demoId('product:' + slug)} AND slug = ${'demo-' + slug}
        AND deleted_at IS NULL
        AND images = CAST(${JSON.stringify([demoId('asset:CONTENT_IMAGE:' + oldName)])} AS JSON)
    `;
  }
  return counts;
}
