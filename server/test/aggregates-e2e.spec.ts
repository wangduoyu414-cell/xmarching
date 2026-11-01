import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { TaggedCache } from '../src/common/redis-tools';
import { Prisma } from '../src/generated/prisma/client';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('P1 home and sitemap aggregates', () => {
  let app: INestApplication, db: Db, api: ReturnType<typeof contractRequest>;
  const run = ulid(),
    ids: string[] = [],
    pageKey = 'AGG_' + run,
    fileId = ulid();
  const id = () => {
    const value = ulid();
    ids.push(value);
    return value;
  };
  const text = { 'zh-CN': '聚合验收', en: 'Aggregate acceptance', it: 'Disabled language' };
  let seasonId: string, newsCode: string, learnCode: string;
  const article = (extra: Partial<Prisma.ArticleCreateInput> = {}) =>
    db.client.article.create({
      data: {
        id: id(),
        slug: 'agg-' + ulid(),
        categoryCode: newsCode,
        title: text,
        summary: {},
        content: { 'zh-CN': '正文', en: 'Content' },
        tags: [],
        pinned: false,
        status: 'PUBLISHED',
        publishedAt: new Date(Date.now() - 1000),
        seo: {},
        ...extra,
      },
    });
  const event = (extra: Partial<Prisma.EventCreateInput> = {}) =>
    db.client.event.create({
      data: {
        id: id(),
        slug: 'agg-' + ulid(),
        seasonId,
        name: text,
        summary: {},
        description: {},
        startAt: new Date(Date.now() + 86400000),
        endAt: new Date(Date.now() + 172800000),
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
        ...extra,
      },
    });
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    await app.init();
    api = contractRequest(app);
    newsCode = (await db.client.articleCategory.findFirstOrThrow({ where: { channel: 'NEWS' } }))
      .code;
    learnCode = (
      await db.client.articleCategory.findFirstOrThrow({ where: { channel: 'LEARNING' } })
    ).code;
    seasonId = id();
    const max = await db.client.season.aggregate({ _max: { year: true } });
    await db.client.season.create({
      data: {
        id: seasonId,
        year: Math.max(2200, (max._max.year ?? 0) + 1),
        name: text,
        isCurrent: false,
        notice: {},
        scheduleNote: {},
        status: 'PUBLISHED',
      },
    });
    await db.client.file.create({
      data: {
        id: fileId,
        bucket: 'PUBLIC',
        objectKey: 'test/agg/' + run + '.png',
        purpose: 'CONTENT_IMAGE',
        originalName: 'fixture.png',
        mime: 'image/png',
        size: 64,
        ownerType: 'ADMIN',
        ownerId: run,
        status: 'READY',
      },
    });
  });
  afterAll(async () => {
    if (app) await app.close();
    if (db) {
      // App shutdown closes Prisma; cleanup uses a fresh explicit connection below.
      const { createPrisma } = await import('../src/infra/prisma');
      const cleanup = createPrisma(process.env.DATABASE_URL!);
      const where = { id: { in: ids } };
      await cleanup.banner.deleteMany({ where });
      await cleanup.expert.deleteMany({ where });
      await cleanup.article.deleteMany({ where });
      await cleanup.event.deleteMany({ where });
      await cleanup.season.deleteMany({ where });
      await cleanup.pageVersion.deleteMany({ where: { pageKey } });
      await cleanup.page.deleteMany({ where: { key: pageKey } });
      await cleanup.file.deleteMany({ where: { id: fileId } });
      await cleanup.$disconnect();
    }
  });
  test('home applies section limits, localized cards, news pinning and learning chronology', async () => {
    const pinned = await article({ pinned: true, publishedAt: new Date('2001-01-01T00:00:00Z') });
    const recent = await article();
    const draft = await article({ status: 'DRAFT' });
    const future = await article({ publishedAt: new Date(Date.now() + 86400000) });
    const oldLearning = await article({
      categoryCode: learnCode,
      pinned: true,
      publishedAt: new Date('2000-01-01T00:00:00Z'),
    });
    const newLearning = await article({ categoryCode: learnCode });
    for (let n = 0; n < 7; n++)
      await article({ publishedAt: new Date(Date.now() - (n + 1) * 60000) });
    const ended = await event({
      startAt: new Date(Date.now() - 86400000),
      endAt: new Date(Date.now() - 1000),
    });
    const upcoming = await event();
    const archived = await event({ status: 'ARCHIVED' });
    for (let n = 0; n < 7; n++)
      await db.client.expert.create({
        data: {
          id: id(),
          name: text,
          photoFileId: fileId,
          country: 'CN',
          city: {},
          specialties: [],
          title: {},
          featured: true,
          status: 'PUBLISHED',
          sort: -1000 + n,
        },
      });
    const r = (await api.get('/api/v1/home?lang=en').expect(200)).body.data;
    expect(r.latestNews).toHaveLength(6);
    expect(r.latestNews.findIndex((a: { id: string }) => a.id === pinned.id)).toBeLessThan(
      r.latestNews.findIndex((a: { id: string }) => a.id === recent.id),
    );
    for (const hiddenId of [draft.id, future.id])
      expect(r.latestNews.map((a: { id: string }) => a.id)).not.toContain(hiddenId);
    expect(r.latestNews.find((a: { id: string }) => a.id === pinned.id).title).toBe(
      'Aggregate acceptance',
    );
    expect(r.latestLearning[0].id).toBe(newLearning.id);
    expect(
      r.latestLearning.findIndex((a: { id: string }) => a.id === oldLearning.id),
    ).toBeGreaterThan(0);
    expect(r.upcomingEvents.map((e: { id: string }) => e.id)).toContain(upcoming.id);
    expect(r.upcomingEvents.map((e: { id: string }) => e.id)).not.toContain(ended.id);
    expect(r.upcomingEvents.map((e: { id: string }) => e.id)).not.toContain(archived.id);
    expect(r.featuredExperts).toHaveLength(6);
    expect(r.featuredWorks).toEqual([]);
    expect(r.currentVote).toBeNull();
    expect(r.topRanking).toEqual([]);
    const zh = (await api.get('/api/v1/home?lang=zh-CN').expect(200)).body.data;
    expect(zh.latestNews.find((a: { id: string }) => a.id === pinned.id).title).toBe('聚合验收');
  });
  test('cached home respects banner and event end boundaries without editor invalidation', async () => {
    const end = new Date(Date.now() + 1800);
    const live = await event({ startAt: new Date(Date.now() - 86400000), endAt: end });
    const banner = await db.client.banner.create({
      data: {
        id: id(),
        position: 'HOME_HERO',
        title: text,
        imagePc: { 'zh-CN': fileId },
        imageMobile: { 'zh-CN': fileId },
        linkType: 'NONE',
        openInNewTab: false,
        endAt: end,
        enabled: true,
      },
    });
    await app.get(TaggedCache).invalidate(['home']);
    const before = (await api.get('/api/v1/home').expect(200)).body.data;
    expect(before.banners.map((r: { id: string }) => r.id)).toContain(banner.id);
    expect(before.upcomingEvents.map((r: { id: string }) => r.id)).toContain(live.id);
    await new Promise((resolve) =>
      setTimeout(resolve, Math.max(0, end.getTime() - Date.now() + 30)),
    );
    const after = (await api.get('/api/v1/home').expect(200)).body.data;
    expect(after.banners.map((r: { id: string }) => r.id)).not.toContain(banner.id);
    expect(after.upcomingEvents.map((r: { id: string }) => r.id)).not.toContain(live.id);
  });
  test('sitemap uses public visibility, enabled actual translations and current page snapshot', async () => {
    const publicArticle = await article();
    const hidden = await article({ deletedAt: new Date() });
    const future = await article({ publishedAt: new Date(Date.now() + 86400000) });
    const publishedAt = new Date('2020-01-01T00:00:00Z');
    await db.client.page.create({
      data: {
        key: pageKey,
        title: { ...text, ja: 'Draft only' },
        content: {},
        requiresConsent: false,
        currentVersion: 1,
        publishedAt,
      },
    });
    await db.client.pageVersion.create({
      data: {
        id: id(),
        pageKey,
        versionNo: 1,
        title: text,
        content: {},
        requireReconsent: false,
        publishedAt,
        publishedBy: run,
      },
    });
    await app.get(TaggedCache).invalidate(['pages', 'articles']);
    const get = async () =>
      (await api.get('/api/v1/sitemap').expect(200)).body.data as {
        type: string;
        key: string;
        updatedAt: string;
        availableLocales: string[];
      }[];
    const rows = await get();
    expect(
      rows.find((r) => r.type === 'ARTICLE' && r.key === publicArticle.slug)?.availableLocales,
    ).toEqual(expect.arrayContaining(['zh-CN', 'en']));
    expect(rows.find((r) => r.key === publicArticle.slug)?.availableLocales).toHaveLength(2);
    expect(rows.some((r) => r.key === hidden.slug || r.key === future.slug)).toBe(false);
    const page = rows.find((r) => r.type === 'PAGE' && r.key === pageKey);
    expect(page?.availableLocales).toHaveLength(2);
    expect(page).toMatchObject({
      updatedAt: publishedAt.toISOString(),
      availableLocales: expect.arrayContaining(['zh-CN', 'en']),
    });
    await db.client.page.update({
      where: { key: pageKey },
      data: { title: { 'zh-CN': 'changed draft' } },
    });
    await app.get(TaggedCache).invalidate(['pages']);
    expect((await get()).find((r) => r.type === 'PAGE' && r.key === pageKey)).toEqual(page);
    await db.client.article.update({ where: { id: publicArticle.id }, data: { status: 'DRAFT' } });
    await app.get(TaggedCache).invalidate(['articles']);
    expect((await get()).some((r) => r.key === publicArticle.slug)).toBe(false);
  });
});
