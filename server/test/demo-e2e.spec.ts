import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Providers } from '../src/infra/providers';
import { Page, PageVersion, Prisma } from '../src/generated/prisma/client';
import { Search } from '../src/domain/search/search';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
import { seedDemo } from '../prisma/seed/demo';
import { DemoAssets, demoId } from '../prisma/seed/demo-assets';
import { upgradeDemoArtwork } from '../prisma/seed/demo-daytime';
import { Env } from '../src/config/env';
import source from '../prisma/seed/jinbao-2026.json';
describe('Development demo seed', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    adminId: string,
    page: Page,
    versions: PageVersion[];
  const previousFlag = process.env.SEED_DEMO,
    where = { id: { startsWith: '0000000000' } };
  // These records retain the original public IDs. The rest of the fixture uses the demo prefix.
  async function clearSourceFixture() {
    const event = await db.client.event.findFirst({
      where: { id: source.event.id, coverFileId: demoId('asset:CONTENT_IMAGE:jinbao-cover.jpg') },
    });
    if (event)
      await db.client.$transaction([
        db.client.eventMedia.deleteMany({ where: { eventId: event.id } }),
        db.client.eventScheduleItem.deleteMany({ where: { eventId: event.id } }),
        db.client.event.delete({ where: { id: event.id } }),
      ]);
    await db.client.expert.deleteMany({
      where: { id: source.expert.id, photoFileId: demoId('asset:CONTENT_IMAGE:liu-xinbo.jpg') },
    });
  }
  beforeAll(async () => {
    process.env.SEED_DEMO = 'false';
    app = await createApp();
    db = app.get(Db);
    await clearSourceFixture();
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
    // This suite exercises the first demo publication, independent of prior runs of the test DB.
    versions = await db.client.pageVersion.findMany({ where: { pageKey: page.key } });
    await db.client.$transaction([
      db.client.pageVersion.deleteMany({ where: { pageKey: page.key } }),
      db.client.page.update({
        where: { key: page.key },
        data: { currentVersion: 0, version: 0, publishedAt: null },
      }),
    ]);
    process.env.SEED_DEMO = 'true';
  });
  afterAll(async () => {
    if (previousFlag === undefined) delete process.env.SEED_DEMO;
    else process.env.SEED_DEMO = previousFlag;
    if (db) {
      await clearSourceFixture();
      await db.client.userSession.deleteMany({ where: { userId: { startsWith: '0000000000' } } });
      // Keep foreign keys active. The extended demo seeds include team gear, the
      // community and other domain records in addition to the original storefront.
      // Only deterministic demo IDs in the isolated test database are removed.
      await db.client.$transaction([
        db.client.voteItem.deleteMany({ where }),
        db.client.voteCampaign.deleteMany({ where }),
        db.client.eventResult.deleteMany({ where }),
        db.client.work.deleteMany({ where }),
        db.client.annualElection.deleteMany({ where }),
        db.client.annualReview.deleteMany({ where }),
        db.client.assessment.deleteMany({ where }),
        db.client.automationRule.deleteMany({ where }),
        db.client.campEnrollment.deleteMany({ where }),
        db.client.camp.deleteMany({ where }),
        db.client.challenge.deleteMany({ where }),
        db.client.checkIn.deleteMany({ where }),
        db.client.checklistTemplate.deleteMany({ where }),
        db.client.claim.deleteMany({ where }),
        db.client.claimIntent.deleteMany({ where }),
        db.client.clinicSession.deleteMany({ where }),
        db.client.comment.deleteMany({ where }),
        db.client.communityPost.deleteMany({ where }),
        db.client.communityTerm.deleteMany({ where }),
        db.client.space.deleteMany({ where }),
        db.client.creatorProfile.deleteMany({ where }),
        db.client.credit.deleteMany({ where }),
        db.client.disclosure.deleteMany({ where }),
        db.client.groupActivation.deleteMany({ where }),
        db.client.guardianBinding.deleteMany({ where }),
        db.client.guardianRequest.deleteMany({ where }),
        db.client.homeworkSubmission.deleteMany({ where }),
        db.client.homework.deleteMany({ where }),
        db.client.imChannel.deleteMany({ where }),
        db.client.industryReport.deleteMany({ where }),
        db.client.knowledgeCard.deleteMany({ where }),
        db.client.knowledgeTopic.deleteMany({ where }),
        db.client.lessonTimeline.deleteMany({ where }),
        db.client.lesson.deleteMany({ where }),
        db.client.course.deleteMany({ where }),
        db.client.courseStage.deleteMany({ where }),
        db.client.learnPackage.deleteMany({ where }),
        db.client.leaveRequest.deleteMany({ where }),
        db.client.liveSession.deleteMany({ where }),
        db.client.marketItem.deleteMany({ where }),
        db.client.musicPiece.deleteMany({ where }),
        db.client.opportunity.deleteMany({ where }),
        db.client.opsReplyTemplate.deleteMany({ where }),
        db.client.opsTask.deleteMany({ where }),
        db.client.orgMember.deleteMany({ where }),
        db.client.orgPlan.deleteMany({ where }),
        db.client.orgPromotion.deleteMany({ where }),
        db.client.organization.deleteMany({ where }),
        db.client.orgCategory.deleteMany({ where }),
        db.client.person.deleteMany({ where }),
        db.client.policySetting.deleteMany({ where }),
        db.client.redeemCode.deleteMany({ where }),
        db.client.redeemCodeBatch.deleteMany({ where }),
        db.client.resultsInquiry.deleteMany({ where }),
        db.client.resumeCertificate.deleteMany({ where }),
        db.client.revenueShareRule.deleteMany({ where }),
        db.client.rfqTemplate.deleteMany({ where }),
        db.client.schoolAffiliation.deleteMany({ where }),
        db.client.schoolRequest.deleteMany({ where }),
        db.client.school.deleteMany({ where }),
        db.client.scopeRole.deleteMany({ where }),
        db.client.seasonPhase.deleteMany({ where }),
        db.client.seedProgramEntry.deleteMany({ where }),
        db.client.showMusic.deleteMany({ where }),
        db.client.show.deleteMany({ where }),
        db.client.skillNode.deleteMany({ where }),
        db.client.stampDef.deleteMany({ where }),
        db.client.tabConfig.deleteMany({ where }),
        db.client.teamGear.deleteMany({ where }),
        db.client.gearModel.deleteMany({ where }),
        db.client.gearCategory.deleteMany({ where }),
        db.client.teamInvite.deleteMany({ where }),
        db.client.teamMember.deleteMany({ where }),
        db.client.userPersona.deleteMany({ where }),
        db.client.verification.deleteMany({ where }),
        db.client.orderItem.deleteMany({ where }),
        db.client.order.deleteMany({ where }),
        db.client.registration.deleteMany({ where }),
        db.client.team.deleteMany({ where }),
        db.client.inventoryLog.deleteMany({ where }),
        db.client.productSku.deleteMany({ where }),
        db.client.product.deleteMany({ where }),
        db.client.productCategory.deleteMany({ where }),
        db.client.banner.deleteMany({ where }),
        db.client.partner.deleteMany({ where }),
        db.client.base.deleteMany({ where }),
        db.client.leader.deleteMany({ where }),
        db.client.expert.deleteMany({ where }),
        db.client.aboutStat.deleteMany({ where }),
        db.client.customerService.deleteMany({ where }),
        db.client.article.deleteMany({ where }),
        db.client.event.deleteMany({ where }),
        db.client.season.deleteMany({ where }),
        db.client.statusLog.deleteMany({ where }),
        db.client.membership.deleteMany({ where }),
        db.client.consent.deleteMany({ where }),
        db.client.user.deleteMany({ where }),
      ]);
      if (page && versions)
        await db.client.$transaction([
          db.client.pageVersion.deleteMany({ where: { pageKey: page.key } }),
          db.client.pageVersion.createMany({
            data: versions.map((v) => ({
              ...v,
              title: v.title as Prisma.InputJsonValue,
              content: v.content as Prisma.InputJsonValue,
              translationMeta: v.translationMeta ?? Prisma.DbNull,
            })),
          }),
          db.client.page.update({
            where: { key: page.key },
            data: {
              ...page,
              title: page.title as Prisma.InputJsonValue,
              content: page.content as Prisma.InputJsonValue,
              translationMeta: page.translationMeta ?? Prisma.DbNull,
            },
          }),
        ]);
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
    const banner = await db.client.banner.findUniqueOrThrow({
      where: { id: demoId('banner:event') },
    });
    const imageId = (banner.imagePc as Record<string, string>)['zh-CN'];
    const daytimeImage = await db.client.file.findUniqueOrThrow({ where: { id: imageId } });
    expect(daytimeImage).toMatchObject({
      mime: 'image/webp',
      objectKey: 'banner_image/demo/test/v1/daytime-x-field.webp',
    });
    const response = await fetch(app.get(Env).get('CDN_BASE_URL') + '/' + daytimeImage.objectKey);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/webp');
    expect((await response.arrayBuffer()).byteLength).toBe(daytimeImage.size);
    expect(await db.client.event.count({ where })).toBe(4);
    expect(await db.client.article.count({ where })).toBe(9);
    expect(await db.client.base.count({ where })).toBe(3);
    expect(await db.client.leader.count({ where })).toBe(8);
    const leaders = await db.client.leader.findMany({ where });
    expect(new Set(leaders.map((row) => row.regionCode)).size).toBe(5);
    expect(
      leaders.every((row) => row.country === 'CN' && JSON.stringify(row.name).includes('演示')),
    ).toBe(true);
    const online = (await api.get('/api/v1/articles/demo-online-training?lang=zh-CN').expect(200))
      .body.data;
    expect(online.activity).toMatchObject({
      registrationMode: 'ONLINE',
      registrationStatus: 'OPEN',
      collectParticipants: true,
      maxPerEnrollment: 5,
      quota: 50,
    });

    const editedId = demoId('leader:Zhang Wei');
    await db.client.leader.update({
      where: { id: editedId },
      data: { regionCode: 'CN-BJ', version: { increment: 1 } },
    });
    await seedDemo(db.client, adminId);
    expect((await db.client.leader.findUniqueOrThrow({ where: { id: editedId } })).regionCode).toBe(
      'CN-BJ',
    );
    expect(await db.client.article.count({ where: { slug: 'demo-online-training' } })).toBe(1);
    expect(await db.client.expert.count({ where })).toBe(9);
    expect(await db.client.product.count({ where })).toBe(6);
    expect(await db.client.productCategory.count({ where })).toBe(4);
    expect(await db.client.productSku.count({ where })).toBe(12);
    expect(await db.client.partner.count({ where: { ...where, enabled: true } })).toBe(0);
    expect(
      (await api.get('/api/v1/events/jinbao-2026?lang=zh-CN').expect(200)).body.data,
    ).toMatchObject({
      registrationMode: 'CONTACT',
      memberDiscountRate: null,
      allianceRole: 'CO_ORGANIZER',
    });
    const sourceEvent = (await api.get('/api/v1/events/jinbao-2026?lang=en').expect(200)).body.data;
    expect(sourceEvent.scheduleItems).toHaveLength(4);
    expect(sourceEvent.gallery).toHaveLength(4);
    expect(sourceEvent.cover.id).toBe(demoId('asset:CONTENT_IMAGE:jinbao-cover.jpg'));
    await app.get(Search).sync('EXPERT', source.expert.id);
    const people = (
      await api
        .get('/api/v1/search')
        .query({ q: '刘新波', type: 'EXPERT', lang: 'zh-CN' })
        .expect(200)
    ).body.data;
    expect(people.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: source.expert.id,
          type: 'EXPERT',
          title: '刘新波',
          date: null,
          summary: source.expert.title['zh-CN'],
          cover: expect.objectContaining({ id: demoId('asset:CONTENT_IMAGE:liu-xinbo.jpg') }),
        }),
      ]),
    );
    expect(
      await db.client.user.count({
        where: {
          id: { in: ['approved', 'pending', 'minor'].map((kind) => demoId('user:' + kind)) },
        },
      }),
    ).toBe(3);
    expect(await db.client.order.count({ where })).toBe(7);
    const registrations = await db.client.registration.findMany({ where, select: { id: true } });
    expect(registrations.map((row) => row.id).sort()).toEqual(
      [
        ...['SUBMITTED', 'AWAITING_PAYMENT', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'REFUNDED'].map(
          (status) => demoId('registration:' + status),
        ),
        demoId('inquiry:registration'),
      ].sort(),
    );
    expect(
      await db.client.team.count({
        where: { id: { in: [0, 1, 2].map((i) => demoId('team:' + i)) } },
      }),
    ).toBe(3);
    expect(await db.client.work.count({ where })).toBe(4);
    expect(await db.client.voteCampaign.count({ where })).toBe(1);
    expect(await db.client.eventResult.count({ where })).toBe(3);
    const home = (await api.get('/api/v1/home?lang=en').expect(200)).body.data;
    expect(home.featuredWorks.length).toBeGreaterThan(0);
    expect(home.currentVote.id).toBe(demoId('vote:favorite-program'));
    expect(home.topRanking).toEqual([]);
    const ballot = (await api.get('/api/v1/vote-campaigns/' + home.currentVote.id).expect(200)).body
      .data;
    expect(ballot.items).toHaveLength(4);
    for (const item of ballot.items) expect(item).toMatchObject({ voteCount: 0, rank: null });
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
      where: { id: demoId('asset:CONTENT_IMAGE:daytime-poster-field.webp') },
    });
    expect(file.objectKey).toBe('content_image/demo/test/v1/daytime-poster-field.webp');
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
  test('upgrades original seed artwork once, preserving editorial images, content and stock', async () => {
    const articleId = demoId('article:season-registration');
    const productId = demoId('product:tshirt');
    const baseId = demoId('base:shanghai');
    const customId = demoId('asset:CONTENT_IMAGE:jinbao-cover.jpg');
    const swappedArticleId = demoId('article:new-experts');
    const swappedProductId = demoId('product:hoodie');
    const swappedBaseId = demoId('base:amsterdam');
    const swappedArticleImage = demoId('asset:CONTENT_IMAGE:news-3.jpg');
    const swappedProductImage = demoId('asset:CONTENT_IMAGE:product-baton.jpg');
    const swappedBaseImage = demoId('asset:CONTENT_IMAGE:base-shanghai.jpg');
    const duplicatedProductId = demoId('product:bottle');
    const duplicateImage = demoId('asset:CONTENT_IMAGE:product-bottle.jpg');
    await db.client.product.update({
      where: { id: duplicatedProductId },
      data: { images: [duplicateImage, duplicateImage] },
    });
    await db.client.article.update({
      where: { id: swappedArticleId },
      data: { coverFileId: swappedArticleImage },
    });
    await db.client.product.update({
      where: { id: swappedProductId },
      data: { images: [swappedProductImage] },
    });
    await db.client.base.update({
      where: { id: swappedBaseId },
      data: { coverFileId: swappedBaseImage },
    });
    await db.client.article.update({
      where: { id: articleId },
      data: {
        title: { 'zh-CN': '保留人工标题' },
        coverFileId: demoId('asset:CONTENT_IMAGE:news-1.jpg'),
      },
    });
    await db.client.base.update({ where: { id: baseId }, data: { coverFileId: customId } });
    await db.client.product.update({ where: { id: productId }, data: { images: [customId] } });
    const old = demoId('asset:BANNER_IMAGE:hero.jpg');
    await db.client.banner.update({
      where: { id: demoId('banner:event') },
      data: {
        imagePc: { 'zh-CN': old, en: old },
        imageMobile: { 'zh-CN': customId, en: customId },
      },
    });
    const assets = new DemoAssets(db.client, app.get(Env), adminId);
    try {
      expect(await upgradeDemoArtwork(db.client, assets)).toEqual({
        articles: 1,
        bases: 0,
        banners: 1,
        products: 0,
      });
      expect(
        (await db.client.article.findUniqueOrThrow({ where: { id: swappedArticleId } }))
          .coverFileId,
      ).toBe(swappedArticleImage);
      expect(
        (await db.client.product.findUniqueOrThrow({ where: { id: swappedProductId } })).images,
      ).toEqual([swappedProductImage]);
      expect(
        (await db.client.base.findUniqueOrThrow({ where: { id: swappedBaseId } })).coverFileId,
      ).toBe(swappedBaseImage);
      expect(
        (await db.client.product.findUniqueOrThrow({ where: { id: duplicatedProductId } })).images,
      ).toEqual([duplicateImage, duplicateImage]);
      const row = await db.client.article.findUniqueOrThrow({ where: { id: articleId } });
      expect(row.title).toEqual({ 'zh-CN': '保留人工标题' });
      expect(row.coverFileId).toBe(demoId('asset:CONTENT_IMAGE:daytime-x-field.webp'));
      expect((await db.client.base.findUniqueOrThrow({ where: { id: baseId } })).coverFileId).toBe(
        customId,
      );
      expect(
        (await db.client.product.findUniqueOrThrow({ where: { id: productId } })).images,
      ).toEqual([customId]);
      expect(
        (await db.client.banner.findUniqueOrThrow({ where: { id: demoId('banner:event') } }))
          .imageMobile,
      ).toEqual({ 'zh-CN': customId, en: customId });
      expect(await upgradeDemoArtwork(db.client, assets)).toEqual({
        articles: 0,
        bases: 0,
        banners: 0,
        products: 0,
      });
    } finally {
      assets.close();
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
