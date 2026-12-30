import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scenarioId } from './scenario-records.mjs';

function check(ok, reason) {
  if (!ok) throw new Error(reason);
}

export function target(env) {
  const db = new URL(env.DATABASE_URL);
  check(db.protocol === 'mysql:' && !db.search && !db.hash, '需要独立 MySQL 配置');
  check(env.PAYMENT_MODE === 'OFF', '请先核对支付开关');
  const local =
    env.NODE_ENV === 'development' &&
    ['127.0.0.1:43307', '127.0.0.1:53307'].includes(db.host) &&
    db.pathname === '/xmarching_showcase';
  if (local) return 'showcase';
  check(
    env.ACCEPTANCE_SITE === 'true' &&
      env.USER_WRITE_MODE === 'READ_ONLY' &&
      env.COMMUNITY_READ_ONLY === 'true' &&
      env.STORAGE_PROVIDER === 'MOCK' &&
      env.VOD_PROVIDER === 'MOCK',
    '仅限既有只读验收环境',
  );
  if (db.host === '127.0.0.1:3306' && db.pathname === '/xmarching_trial') return 'trial';
  check(db.host === 'mysql:3306' && db.pathname === '/xmarching', '验收站数据库不匹配');
  return 'acceptance';
}

export function readContent() {
  const input = JSON.parse(
    readFileSync(new URL('./acceptance-content.json', import.meta.url), 'utf8'),
  );
  const { event, articles } = input;
  const from = Date.parse(event.startAt);
  const until = Date.parse(event.endAt);
  let end = from;
  for (const slot of event.slots) {
    const start = Date.parse(slot.startAt);
    check(start >= end, '场次起点或排序异常');
    end = Date.parse(slot.endAt);
    check(end > start && end <= until, '场次时间超出排练范围');
  }
  const slugs = [event, ...articles].map((row) => row.slug);
  check(
    slugs.every((slug) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) &&
      new Set(slugs).size === slugs.length,
    '短链接重复或格式异常',
  );
  for (const body of [event.description, ...articles.map((a) => a.content)]) {
    for (const locale of ['zh-CN', 'en'])
      check(
        body[locale] && !/[<>]/.test(body[locale].replace(/<\/?(?:h2|p|ol|li)>/g, '')),
        '只接受双语正文、标题和有序列表',
      );
  }
  return input;
}

export async function append(tx, mode, rememberArticle, validateEventTiming) {
  const { event, articles, season: year } = readContent();
  const key = (name) => scenarioId('acceptance-content:' + name);
  const {
    slots,
    photos,
    cover,
    slug,
    name,
    summary,
    description,
    city,
    venue,
    organizer,
    notes,
    divisions,
  } = event;
  const season = await tx.season.findFirstOrThrow({
    where: { year, status: 'PUBLISHED', deletedAt: null },
    select: { id: true },
  });
  const media = new Map();
  for (const originalName of new Set([
    cover,
    ...photos.map((item) => item.image),
    ...articles.map((item) => item.cover),
  ])) {
    const images = await tx.file.findMany({
      where: { originalName, bucket: 'PUBLIC', purpose: 'CONTENT_IMAGE', status: 'READY' },
      select: { id: true },
      take: 2,
    });
    check(images.length === 1, '封面缺失或重名：' + originalName);
    media.set(originalName, images[0].id);
  }
  const eventId = key(event.slug);
  const now = new Date();
  const shared = { seasonId: season.id, publishedAt: now, status: 'PUBLISHED', seo: {} };
  const row = {
    ...shared,
    slug,
    name,
    summary,
    description,
    city,
    venue,
    organizer,
    notes,
    divisions,
    id: eventId,
    coverFileId: media.get(cover),
    startAt: new Date(event.startAt),
    endAt: new Date(event.endAt),
    country: 'CN',
    timezone: 'Asia/Shanghai',
    allianceRole: 'LISTED',
    priceOverrides: {},
    registrationMode: 'CONTACT',
    registrationOpensAt: null,
    registrationClosesAt: null,
    registrationStatusOverride: 'CLOSED',
    quota: null,
    allowInvitationLetter: false,
    featured: false,
  };
  validateEventTiming(row, true);
  const entries = [];
  for (const { cover, categoryCode, slug, title, summary, content } of articles) {
    check(
      (await tx.articleCategory.count({ where: { code: categoryCode, enabled: true } })) === 1,
      '栏目不可用',
    );
    entries.push({
      ...shared,
      id: key(slug),
      slug,
      title,
      summary,
      content,
      categoryCode,
      coverFileId: media.get(cover),
      pinned: false,
      tags: [],
    });
  }
  const present = [];
  for (const [model, data] of [['event', row], ...entries.map((article) => ['article', article])]) {
    const hits = await tx[model].findMany({
      where: { OR: [{ slug: data.slug }, { id: data.id }] },
      select: { id: true, slug: true, deletedAt: true, status: true },
    });
    if (!hits.length) continue;
    check(
      hits.length === 1 &&
        hits[0].id === data.id &&
        hits[0].slug === data.slug &&
        !hits[0].deletedAt,
      '短链接冲突或已撤下，请保留人工操作',
    );
    present.push(hits[0].status);
  }
  const expected = 1 + entries.length + slots.length + photos.length;
  if (present.length) {
    check(present.length === 1 + entries.length, '仅存在部分内容，保留原记录');
    const count = [
      await tx.eventScheduleItem.count({ where: { eventId } }),
      await tx.eventMedia.count({ where: { eventId } }),
    ];
    return {
      mode,
      inserted: 0,
      existing: present.length,
      states: present,
      slots: count[0],
      photos: count[1],
    };
  }
  check(mode !== 'verify', '尚未导入');
  if (mode === 'apply') {
    await tx.event.create({ data: row });
    for (const [sort, item] of slots.entries())
      await tx.eventScheduleItem.create({
        data: {
          id: key(event.slug + ':slot:' + sort),
          eventId,
          sort,
          title: item.title,
          description: item.description,
          startAt: new Date(item.startAt),
          endAt: new Date(item.endAt),
        },
      });
    for (const [sort, item] of photos.entries())
      await tx.eventMedia.create({
        data: {
          id: key(event.slug + ':photo:' + sort),
          eventId,
          sort,
          type: 'PHOTO',
          caption: item.caption,
          fileId: media.get(item.image),
        },
      });
    for (const data of entries) {
      const article = await tx.article.create({ data });
      await rememberArticle(tx, null, article, 'create', null);
    }
  }
  return { mode, expected, inserted: mode === 'apply' ? expected : 0 };
}

async function main() {
  const mode = process.argv[2]?.slice(2) ?? 'preview';
  check(
    process.argv.length <= 3 &&
      (!process.argv[2] || ['--apply', '--verify'].includes(process.argv[2])),
    '仅支持预览、--apply 或 --verify',
  );
  const destination = target(process.env);
  const req = createRequire(resolve('package.json'));
  req('reflect-metadata');
  const { createPrisma } = req('./dist/src/infra/prisma.js');
  const { rememberArticle } = req('./dist/src/domain/content/article-versions.js');
  const { validateEventTiming } = req('./dist/src/domain/events/event-state.js');
  const db = createPrisma(process.env.DATABASE_URL);
  try {
    const result = await db.$transaction(
      (tx) => append(tx, mode, rememberArticle, validateEventTiming),
      { timeout: 30000 },
    );
    console.log(JSON.stringify({ destination, ...result }));
  } finally {
    await db.$disconnect();
  }
}
if (import.meta.main)
  main().catch((error) => {
    console.error(
      '未导入，保留原记录。',
      error.code ??
        (error.name === 'Error' && !/[\/\n@]/.test(error.message)
          ? error.message.slice(0, 90)
          : '请核对环境与资料'),
    );
    process.exitCode = 1;
  });
