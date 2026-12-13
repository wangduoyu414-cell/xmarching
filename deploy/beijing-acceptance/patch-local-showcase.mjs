#!/usr/bin/env node
// Only for the existing local preview. No seed imports, uploads, account or schedule changes.
// node deploy/beijing-acceptance/patch-local-showcase.mjs [--apply]
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const args = process.argv.slice(2);
const apply = args.length === 1 && args[0] === '--apply';
if ((!apply && args.length) || process.env.NODE_ENV === 'production') {
  throw new Error('Local preview only. Omit arguments to preview, or pass --apply.');
}
const fromServer = createRequire(new URL('../../server/package.json', import.meta.url));
const env = fromServer('dotenv').parse(await readFile(new URL('../../.local/qa/qa.env', import.meta.url)));
// Match .local/preview/app.cjs exactly. Never fall back to DATABASE_URL or accept a remote target.
const url = new URL(env.TEST_DATABASE_URL);
if (url.protocol !== 'mysql:' || url.host !== '127.0.0.1:43307' || url.pathname !== '/xmarching_test') {
  throw new Error('Unexpected preview configuration.');
}
url.pathname = '/xmarching_showcase';
const { createPrisma } = fromServer('./dist/src/infra/prisma.js');
const db = createPrisma(url.href);
const eventId = '014BT0HQETYMC4D3GYAP1D3AGM';
const eventSlug = 'jinbao-winter-indoor-championship-2026';
const eventName = {
  'zh-CN': '2026 津宝国际行进艺术冬季室内锦标赛',
  en: '2026 Jinbao International Winter Indoor Marching Championship',
};
const field = '01V43GZA625GE50FD1AEN9RQBD';
const venue = '0186NN8TE4CXCX9VS1MQDTND2R';
const awards = '01872FKPB87R6D08HSMV4KFFCS';
const tenors = '0175H9XB0Y7HYNDZ18Y1PYER0Z';
const lab = '01VQZ2W4K61H30PHX9MCKYXB7N';

async function patch(tx) {
  const event = { id: eventId, slug: eventSlug, name: { equals: eventName }, status: 'PUBLISHED', deletedAt: null };
  if (!(await tx.event.count({ where: event }))) throw new Error('Expected showcase event missing.');
  for (const [id, file] of [[field, 'banner-championship'], [venue, 'season-wide'], [awards, 'awards'], [tenors, 'gear-tenors']]) {
    const where = { id, bucket: 'PUBLIC', status: 'READY', objectKey: `content_image/showcase/v2/${file}.webp` };
    if (!(await tx.file.count({ where }))) throw new Error(`Missing preview image: ${file}`);
  }
  const counts = {};
  async function change(label, model, expected, replacement) {
    // Repeat the full old-value predicate in UPDATE, including entire JSON fields and locale sets.
    const where = { ...expected, deletedAt: null };
    counts[label] = apply
      ? (await model.updateMany({ where, data: { ...replacement, version: { increment: 1 } } })).count
      : await model.count({ where });
  }
  const en = 'Featuring Indoor Marching Percussion, Winter Guard, and Winds Ensemble divisions.';
  await change('summary', tx.event, {
    ...event,
    summary: { equals: { en, 'zh-CN': '涵盖室内行进打击乐（WGI 赛制）、室内旗舞与校园管乐队列展演三大组别，面向全国大中小学与社会乐团开放报名。' } },
  }, { summary: { en, 'zh-CN': '面向全国大中小学与社会乐团，设室内行进打击乐、室内旗舞与校园管乐队列展演三个组别。' } });
  await change('venue', tx.event, { ...event, coverFileId: field }, { coverFileId: venue });
  await change('banner', tx.banner, {
    id: '01HTKZSNZS1GJT10BHRRAH4AAT', position: 'HOME_HERO', linkType: 'URL', linkTarget: '/season',
    title: { equals: { 'zh-CN': eventName['zh-CN'] + '开放报名', en: '2026 Jinbao Winter Indoor Marching Championship' } },
  }, { title: eventName, linkType: 'EVENT', linkTarget: eventId });
  await change('pins', tx.product, {
    id: '01FRF9C44Z1T0ZT2XH37797AVX', slug: 'season-2026-enamel-pins', images: { equals: [awards] },
  }, { images: [] });
  await change('trailer', tx.work, {
    id: '01BS8MBTJQ7DECC7DMG643A7FJ', eventId, coverFileId: '01EM5N9TK2KJ3QMQAS23DBRRXB',
  }, { coverFileId: awards });
  await change('drumline', tx.work, {
    id: '01XM0QQY4VW5HWE16B96W4XY2C', eventId, coverFileId: '01WSGHDV712C54QACAHB46E6FT',
  }, { coverFileId: tenors });
  await change('lab', tx.course, {
    id: lab, slug: 'interactive-drill-3d-lab', coverFileId: '01K42G8G9Y80PR4W3Z843YPE3W',
  }, { coverFileId: field });
  const rotate = '可拖动 3D 场景旋转观察步幅与队形间距';
  await change('tips', tx.lesson, {
    id: { in: ['0111VNFYFRTYXNQ4ZWXZGVW7JN', '015W6Q816S705TZ3TXYFV4PNS2', '01M37KZGAW6ZFPK53S6JKVS63K'] },
    courseId: lab, tips: { equals: [rotate, '点击下方倍速按钮切换 0.5x 慢速跟练'] },
  }, { tips: [rotate, '点击下方倍速按钮切换慢速跟练'] });
  return counts;
}
try {
  const counts = apply ? await db.$transaction(patch, { timeout: 15000 }) : await patch(db);
  console.log('xmarching_showcase', apply ? 'updated' : 'preview only', counts);
} finally {
  await db.$disconnect();
}
