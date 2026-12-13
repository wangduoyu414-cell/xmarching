// Optional local archive import for the isolated XMarching showcase. Dry run by default.
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const args = process.argv.slice(2);
const apply = args.length === 1 && args[0] === '--apply';
if ((!apply && args.length) || process.env.NODE_ENV === 'production')
  throw Error('Local preview only');
const server = new URL('../../server/', import.meta.url);
const req = createRequire(new URL('package.json', server));
const env = req('dotenv').parse(await readFile(new URL('../../.local/qa/qa.env', import.meta.url)));
const url = new URL(env.TEST_DATABASE_URL);
assert.equal(url.protocol, 'mysql:');
assert.equal(url.host, '127.0.0.1:43307');
assert.equal(url.pathname, '/xmarching_test');
assert.equal(env.NODE_ENV, 'development');
assert.equal(env.STORAGE_PUBLIC_BUCKET, 'xmarching-public');
assert.equal(env.STORAGE_ENDPOINT, 'http://127.0.0.1:49000');
assert.equal(env.STORAGE_PUBLIC_ENDPOINT, env.STORAGE_ENDPOINT);
assert.equal(env.MEILI_HOST, 'http://127.0.0.1:47700');
assert.equal(env.REDIS_URL, 'redis://127.0.0.1:46379/0');
url.pathname = '/xmarching_showcase';
process.chdir(fileURLToPath(server));
Object.assign(process.env, env, {
  DATABASE_URL: url.href,
  REDIS_URL: 'redis://127.0.0.1:46379/13',
  REVALIDATE_URL: 'http://127.0.0.1:37603/api/revalidate',
  WEB_ORIGIN: 'http://127.0.0.1:37603',
  ADMIN_ORIGIN: 'http://127.0.0.1:3002',
  APP_BASE_URL: 'http://127.0.0.1:43000',
  SEED_DEMO: 'false',
  SEED_PUBLIC_CONTENT: 'false',
});
req('reflect-metadata');
req('tsx/cjs');
const { createPrisma } = req('./src/infra/prisma.ts');
const { demoId } = req('./prisma/seed/demo-assets.ts');
const { seedOfficialArchive } = req('./prisma/seed/official-archive.ts');
const source = req('./prisma/seed/jinbao-2026.json');
const { imageSize } = req('image-size');
const db = createPrisma(url.href);
try {
  const course = await db.course.findUniqueOrThrow({
    where: { slug: 'glide-step-and-brass-foundation' },
  });
  assert.equal(course.id, '01Z3Q6QM71G3X7MN1WFTYDMJX8');
  const admin = await db.admin.findUniqueOrThrow({ where: { id: course.createdBy } });
  assert.equal(
    await db.season.count({ where: { year: 2026, status: 'PUBLISHED', deletedAt: null } }),
    1,
  );
  const event = await db.event.findUnique({ where: { slug: source.event.slug } });
  if (event) assert.equal(event.id, source.event.id);
  // Some local previews share the object store. Reuse exact matches without rewriting them.
  const files = [
    ['liu-xinbo.jpg', source.expert.name],
    ['jinbao-cover.jpg', source.event.name],
    ...source.gallery.map((item) => [item.filename, item.caption]),
    ['base-entrance.jpg', { 'zh-CN': '行进艺术培训基地', en: 'Marching arts training base' }],
    ['base-hall.jpg', { 'zh-CN': '操练室', en: 'Rehearsal room' }],
    ['base-classroom.jpg', { 'zh-CN': '行进多媒体教室', en: 'Multimedia classroom' }],
    ['base-lecture.jpg', { 'zh-CN': '基地授课现场', en: 'Teaching at the training base' }],
    ['base-plaque.jpg', { 'zh-CN': '行进艺术实训基地铭牌', en: 'Training base plaque' }],
    [
      'alliance-wechat.jpg',
      { 'zh-CN': '联盟企业微信客服', en: 'Alliance WeCom contact' },
      'QR_CODE',
    ],
    [
      'jinbao-cover.jpg',
      { 'zh-CN': '天津宝坻体育馆全景', en: 'Panorama of Baodi District Gymnasium' },
      'BANNER_IMAGE',
    ],
    ['base-hall.jpg', { 'zh-CN': '行进艺术培训基地操练室', en: 'Rehearsal room' }, 'BANNER_IMAGE'],
  ];
  const reuse = [];
  for (const [name, alt, purpose = 'CONTENT_IMAGE'] of files) {
    const id = demoId('asset:' + purpose + ':' + name);
    const key = purpose.toLowerCase() + '/source/v1/' + name;
    const bytes = await readFile(new URL('prisma/seed/assets/' + name, server));
    const stored = await fetch(env.STORAGE_ENDPOINT + '/' + env.STORAGE_PUBLIC_BUCKET + '/' + key);
    const row = await db.file.findFirst({ where: { OR: [{ id }, { objectKey: key }] } });
    if (!stored.ok) {
      assert.ok(stored.status === 404 && !row, 'Missing or unavailable file ' + name);
      continue;
    }
    assert.ok(bytes.equals(Buffer.from(await stored.arrayBuffer())), 'Source mismatch ' + name);
    if (row) {
      assert.ok(
        row.id === id &&
          row.objectKey === key &&
          row.status === 'READY' &&
          row.bucket === 'PUBLIC' &&
          row.purpose === purpose,
      );
      continue;
    }
    const { width, height } = imageSize(bytes);
    reuse.push({
      id,
      objectKey: key,
      purpose,
      originalName: name,
      alt,
      width,
      height,
      bucket: 'PUBLIC',
      mime: 'image/jpeg',
      size: bytes.length,
      ownerType: 'ADMIN',
      ownerId: admin.id,
      status: 'READY',
      readyAt: new Date(),
    });
  }
  console.log('Verified source assets', files.length, 'existing objects to link', reuse.length);
  if (apply) {
    if (reuse.length) await db.file.createMany({ data: reuse });
    await seedOfficialArchive(db, admin.id);
  }
  console.log('Showcase archive', {
    expert: await db.expert.count({
      where: { id: source.expert.id, status: 'PUBLISHED', deletedAt: null },
    }),
    president: await db.leader.count({
      where: { id: demoId('source:president'), enabled: true, regionCode: 'CN-BJ' },
    }),
    services: await db.customerService.count({
      where: { id: demoId('source:contact'), enabled: true },
    }),
    archivePhotos: await db.eventMedia.count({ where: { eventId: source.event.id } }),
    articles: await db.article.count({ where: { status: 'PUBLISHED', deletedAt: null } }),
  });
} finally {
  await db.$disconnect();
}
