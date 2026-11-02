import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Providers } from '../src/infra/providers';
import { Page, Prisma } from '../src/generated/prisma/client';
import { Search } from '../src/domain/search/search';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
import { seedDemo } from '../prisma/seed/demo';
import { demoId } from '../prisma/seed/demo-assets';
describe('Development demo seed', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    adminId: string,
    page: Page;
  const previousFlag = process.env.SEED_DEMO,
    where = { id: { startsWith: '0000000000' } };
  beforeAll(async () => {
    process.env.SEED_DEMO = 'false';
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    await app.init();
    api = contractRequest(app);
    adminId = (
      await db.client.admin.findUniqueOrThrow({
        where: { username: process.env.ADMIN_BOOTSTRAP_USERNAME! },
      })
    ).id;
    page = await db.client.page.findUniqueOrThrow({ where: { key: 'ABOUT_INTRO' } });
    process.env.SEED_DEMO = 'true';
  });
  afterAll(async () => {
    if (previousFlag === undefined) delete process.env.SEED_DEMO;
    else process.env.SEED_DEMO = previousFlag;
    if (db) {
      await db.client.userSession.deleteMany({ where: { userId: { startsWith: '0000000000' } } });
      // Only deterministic demo IDs in the isolated test database are removed.
      for (const delegate of [
        db.client.voteItem,
        db.client.voteCampaign,
        db.client.eventResult,
        db.client.work,
        db.client.team,
        db.client.orderItem,
        db.client.order,
        db.client.registration,
        db.client.inventoryLog,
        db.client.productSku,
        db.client.product,
        db.client.productCategory,
        db.client.banner,
        db.client.partner,
        db.client.base,
        db.client.leader,
        db.client.expert,
        db.client.aboutStat,
        db.client.customerService,
        db.client.article,
        db.client.event,
        db.client.season,
        db.client.statusLog,
        db.client.membership,
        db.client.consent,
        db.client.user,
        db.client.pageVersion,
      ])
        await (delegate as { deleteMany: (args: object) => Promise<unknown> }).deleteMany({
          where,
        });
      if (page)
        await db.client.page.update({
          where: { key: page.key },
          data: {
            ...page,
            title: page.title as Prisma.InputJsonValue,
            content: page.content as Prisma.InputJsonValue,
            translationMeta: page.translationMeta ?? Prisma.DbNull,
          },
        });
      const files = await db.client.file.findMany({ where });
      for (const file of files)
        await app.get(Providers).storage.deleteObject('PUBLIC', file.objectKey);
      await db.client.file.deleteMany({ where });
      await app.get(Search).rebuild();
    }
    if (app) await app.close();
  });
  test('seeds source-based public content, working images and three usable demo accounts', async () => {
    await seedDemo(db.client, adminId);
    expect(await db.client.event.count({ where })).toBe(4);
    expect(await db.client.article.count({ where })).toBe(8);
    expect(await db.client.base.count({ where })).toBe(3);
    expect(await db.client.leader.count({ where })).toBe(8);
    expect(await db.client.expert.count({ where })).toBe(9);
    expect(await db.client.product.count({ where })).toBe(6);
    expect(await db.client.productCategory.count({ where })).toBe(4);
    expect(await db.client.productSku.count({ where })).toBe(12);
    expect(await db.client.partner.count({ where })).toBe(7);
    expect(await db.client.user.count({ where })).toBe(3);
    expect(await db.client.order.count({ where })).toBe(7);
    expect(await db.client.registration.count({ where })).toBe(6);
    expect(await db.client.team.count({ where })).toBe(3);
    expect(await db.client.work.count({ where })).toBe(4);
    expect(await db.client.voteCampaign.count({ where })).toBe(1);
    expect(await db.client.eventResult.count({ where })).toBe(3);
    const home = (await api.get('/api/v1/home?lang=en').expect(200)).body.data;
    expect(home.featuredWorks.length).toBeGreaterThan(0);
    expect(home.currentVote.id).toBe(demoId('vote:favorite-program'));
    expect(home.topRanking.length).toBeGreaterThan(0);
    await api.get('/api/v1/teams/demo-team-1?lang=en').expect(200);
    await api.get('/api/v1/works/' + demoId('work:0') + '?lang=en').expect(200);
    await api.get('/api/v1/events/demo-asia-indoor-2026/results?lang=en').expect(200);
    expect(home.banners.map((b: { id: string }) => b.id)).toEqual(
      expect.arrayContaining([demoId('banner:event'), demoId('banner:news')]),
    );
    expect(
      home.upcomingEvents.find((e: { id: string }) => e.id === demoId('event:future-online-demo'))
        .registrationStatus,
    ).toBe('OPEN');
    const historical = (await api.get('/api/v1/events/demo-asia-indoor-2026?lang=en').expect(200))
      .body.data;
    expect(historical.phase).toBe('ENDED');
    await api.get('/api/v1/seasons/2026').expect(200);
    await api.get('/api/v1/seasons/2027').expect(404);
    const product = (await api.get('/api/v1/products/demo-tshirt?lang=en').expect(200)).body.data;
    expect(product.specs[0].values.map((v: { code: string }) => v.code)).toEqual([
      'S',
      'M',
      'L',
      'XL',
    ]);
    const prices = await db.client.product.findMany({
      where,
      orderBy: { sort: 'asc' },
      select: { minPriceBase: true },
    });
    expect(prices.map((p) => p.minPriceBase)).toEqual([19900, 89900, 7900, 35900, 12900, 49900]);
    await api.get('/api/v1/experts?lang=en').expect(200);
    await api.get('/api/v1/experts/distribution?lang=en').expect(200);
    await api.get('/api/v1/about?lang=en').expect(200);
    await api.get('/api/v1/customer-services?scene=SHOP&lang=en').expect(200);
    const file = await db.client.file.findUniqueOrThrow({
      where: { id: demoId('asset:CONTENT_IMAGE:product-tshirt.jpg') },
    });
    expect(file.objectKey).toBe('content_image/demo/test/v1/product-tshirt.jpg');
    const storage = app.get(Providers).storage;
    expect((await storage.headObject('PUBLIC', file.objectKey))?.size).toBe(file.size);
    const anonymous = new URL(await storage.signGetUrl('PUBLIC', file.objectKey, 60));
    anonymous.search = '';
    const image = await fetch(anonymous);
    expect(image.status).toBe(200);
    expect((await image.arrayBuffer()).byteLength).toBe(file.size);
    for (const kind of ['approved', 'pending', 'minor']) {
      const login = await api
        .post('/api/v1/auth/login')
        .set({ Origin: 'http://localhost:3001', 'X-Requested-With': 'xmarching-web' })
        .send({
          method: 'PASSWORD',
          identifier: { type: 'EMAIL', email: kind + '@demo.example.test' },
          password: 'DemoPass1234!',
        })
        .expect(200);
      const cookies = login.headers['set-cookie'] as unknown as string[];
      const me = (await api.get('/api/v1/me').set('Cookie', cookies).expect(200)).body.data;
      expect(me.isMinor).toBe(kind === 'minor');
      await api.get('/api/v1/me/registrations?lang=en').set('Cookie', cookies).expect(200);
      await api.get('/api/v1/me/orders?lang=en').set('Cookie', cookies).expect(200);
      if (kind === 'approved') expect(me.membership.status).toBe('APPROVED');
    }
  });
  test('repeat seed preserves edited stock, text, current season and account state', async () => {
    const articleId = demoId('article:season-registration'),
      skuId = demoId('sku:tshirt:M');
    await db.client.article.update({
      where: { id: articleId },
      data: { title: { 'zh-CN': '人工编辑保留' }, version: { increment: 1 } },
    });
    await db.client.productSku.update({ where: { id: skuId }, data: { stock: 7 } });
    await db.client.work.update({
      where: { id: demoId('work:0') },
      data: { title: { 'zh-CN': '保留作品标题' } },
    });
    await db.client.eventResult.update({
      where: { id: demoId('result:0') },
      data: { totalScore: 98.321 },
    });
    const user = demoId('user:pending');
    await db.client.user.update({ where: { id: user }, data: { status: 'DISABLED' } });
    const current = await db.client.season.findMany({
      where: { isCurrent: true },
      select: { id: true },
    });
    const files = await db.client.file.count({ where }),
      logs = await db.client.inventoryLog.count({ where });
    await seedDemo(db.client, adminId);
    expect((await db.client.article.findUniqueOrThrow({ where: { id: articleId } })).title).toEqual(
      { 'zh-CN': '人工编辑保留' },
    );
    expect((await db.client.productSku.findUniqueOrThrow({ where: { id: skuId } })).stock).toBe(7);
    expect((await db.client.user.findUniqueOrThrow({ where: { id: user } })).status).toBe(
      'DISABLED',
    );
    expect(await db.client.file.count({ where })).toBe(files);
    expect(await db.client.inventoryLog.count({ where })).toBe(logs);
    expect(
      (await db.client.work.findUniqueOrThrow({ where: { id: demoId('work:0') } })).title,
    ).toEqual({ 'zh-CN': '保留作品标题' });
    expect(
      Number(
        (await db.client.eventResult.findUniqueOrThrow({ where: { id: demoId('result:0') } }))
          .totalScore,
      ),
    ).toBe(98.321);
    expect(await db.client.voteItem.count({ where })).toBe(4);
    expect(
      await db.client.season.findMany({ where: { isCurrent: true }, select: { id: true } }),
    ).toEqual(current);
    expect(await db.client.membership.count({ where })).toBe(2);
  });
});
