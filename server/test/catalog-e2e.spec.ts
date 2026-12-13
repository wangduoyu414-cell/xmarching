import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Sessions } from '../src/domain/auth/sessions';
import { Response } from 'express';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { FilePurpose } from '../src/generated/prisma/client';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('P1 marketing, about, experts and customer services', () => {
  let restoreAbout: (() => Promise<void>) | undefined;
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    admin: string[],
    adminId: string;
  const run = randomUUID().replaceAll('-', '').slice(0, 10),
    username = 'catalog_' + run,
    password = 'CatalogPassword123';
  const headers = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const files: Record<string, string> = {},
    ids: string[] = [],
    specialties: string[] = [];
  const create = async (resource: string, input: object) => {
    const r = await api
      .post('/api/admin/v1/' + resource)
      .set(headers)
      .set('Cookie', admin)
      .send(input)
      .expect(201);
    ids.push(r.body.data.id);
    return r.body.data;
  };
  const action = (resource: string, id: string, name: string) =>
    api.post(`/api/admin/v1/${resource}/${id}/${name}`).set(headers).set('Cookie', admin).send({});
  const patch = (resource: string, id: string, input: object) =>
    api.patch(`/api/admin/v1/${resource}/${id}`).set(headers).set('Cookie', admin).send(input);
  const expert = (name: string, extra: object = {}) =>
    create('experts', {
      name: { 'zh-CN': name, en: 'Expert ' + name },
      photoFileId: files.CONTENT_IMAGE,
      country: 'CN',
      city: { 'zh-CN': '北京', en: 'Beijing' },
      lat: 39.9,
      lng: 116.4,
      specialties: ['PERCUSSION'],
      title: { 'zh-CN': '教练' },
      bio: { 'zh-CN': '<p>简介</p>' },
      featured: false,
      ...extra,
    });
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = username;
    process.env.ADMIN_BOOTSTRAP_PASSWORD = password;
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    await app.init();
    api = contractRequest(app);
    const login = await api
      .post('/api/admin/v1/auth/login')
      .set(headers)
      .send({ username, password, captchaTicket: 'dev-pass' })
      .expect(200);
    admin = login.headers['set-cookie'] as unknown as string[];
    adminId = login.body.data.admin.id;
    const page = await db.client.page.findUniqueOrThrow({ where: { key: 'ABOUT_INTRO' } });
    const last = await db.client.pageVersion.aggregate({
      where: { pageKey: page.key },
      _max: { versionNo: true },
    });
    const versionNo = (last._max.versionNo ?? 0) + 1;
    const fixture = await db.client.pageVersion.create({
      data: {
        id: ulid(),
        pageKey: page.key,
        versionNo,
        title: { en: 'About' },
        content: { en: 'QA' },
        publishedBy: adminId,
        publishedAt: new Date(),
        requireReconsent: false,
      },
    });
    await db.client.page.update({
      where: { key: page.key },
      data: { currentVersion: versionNo, publishedAt: fixture.publishedAt },
    });
    restoreAbout = async () => {
      await db.client.$transaction([
        db.client.page.update({
          where: { key: page.key },
          data: { currentVersion: page.currentVersion, publishedAt: page.publishedAt },
        }),
        db.client.pageVersion.delete({ where: { id: fixture.id } }),
      ]);
    };
    await api
      .put('/api/admin/v1/auth/password')
      .set(headers)
      .set('Cookie', admin)
      .send({ oldPassword: password, newPassword: 'ChangedCatalogPassword456' })
      .expect(204);
    for (const purpose of ['CONTENT_IMAGE', 'BANNER_IMAGE', 'QR_CODE'] as FilePurpose[]) {
      const id = ulid();
      await db.client.file.create({
        data: {
          id,
          bucket: 'PUBLIC',
          objectKey: 'test/' + run + '/' + id + '.png',
          purpose,
          originalName: 'fixture.png',
          mime: 'image/png',
          size: 64,
          width: 10,
          height: 10,
          ownerType: 'ADMIN',
          ownerId: adminId,
          status: 'READY',
          readyAt: new Date(),
          alt: { 'zh-CN': '图片', ja: '画像' },
        },
      });
      files[purpose] = id;
    }
  });
  afterAll(async () => {
    if (db) {
      await restoreAbout?.();
      const where = { id: { in: ids } };
      await db.client.lesson.deleteMany({ where });
      await db.client.course.deleteMany({ where });
      await db.client.banner.deleteMany({ where });
      await db.client.partner.deleteMany({ where });
      await db.client.aboutStat.deleteMany({ where });
      await db.client.base.deleteMany({ where });
      await db.client.leader.deleteMany({ where });
      await db.client.expert.deleteMany({ where });
      await db.client.customerService.deleteMany({ where });
      await db.client.expertSpecialty.deleteMany({ where: { code: { in: specialties } } });
      await db.client.file.deleteMany({ where: { id: { in: Object.values(files) } } });
    }
    await app?.close();
  });
  test('lesson covers require content images and can be cleared independently', async () => {
    const title = { 'zh-CN': '滑步练习', en: 'Glide step' };
    const course = await create('courses', {
      slug: 'glide-' + run,
      track: 'MARCHING',
      level: 'BEGINNER',
      title,
    });
    const lesson = await create('lessons', {
      courseId: course.id,
      title,
      coverFileId: files.CONTENT_IMAGE,
    });
    expect(lesson.coverFileId.id).toBe(files.CONTENT_IMAGE);
    await patch('lessons', lesson.id, {
      version: lesson.version,
      coverFileId: files.BANNER_IMAGE,
    }).expect(422);
    const cleared = await patch('lessons', lesson.id, {
      version: lesson.version,
      coverFileId: null,
    }).expect(200);
    expect(cleared.body.data.coverFileId).toBeNull();
    expect(
      await db.client.file.count({ where: { id: files.CONTENT_IMAGE, status: 'READY' } }),
    ).toBe(1);
  });
  test('banner time window, locale-specific image fallback, link mapping and admin query contracts', async () => {
    const body = {
      position: 'HOME_HERO',
      title: { 'zh-CN': '首页轮播', en: 'Hero' },
      imagePc: { 'zh-CN': files.BANNER_IMAGE, en: files.BANNER_IMAGE },
      imageMobile: { 'zh-CN': files.BANNER_IMAGE },
      linkType: 'PAGE',
      linkTarget: 'ABOUT_INTRO',
      openInNewTab: false,
      enabled: true,
    };
    const row = await create('banners', body);
    expect(row.subtitle).toBeNull();
    expect(row.imagePc['zh-CN'].id).toBe(files.BANNER_IMAGE);
    const pub = await api.get('/api/v1/banners?lang=ja').expect(200);
    const item = pub.body.data.find((r: { id: string }) => r.id === row.id);
    expect(item).toMatchObject({
      title: 'Hero',
      isFallback: true,
      imagePc: { id: files.BANNER_IMAGE, alt: '画像' },
      link: { type: 'PAGE', target: 'ABOUT_INTRO' },
    });
    const future = await patch('banners', row.id, {
      version: row.version,
      startAt: new Date(Date.now() + 60000).toISOString(),
    }).expect(200);
    await api
      .get('/api/v1/banners')
      .expect(200)
      .expect((r) => expect(r.body.data.some((x: { id: string }) => x.id === row.id)).toBe(false));
    await api
      .get('/api/admin/v1/banners?active=false&enabled=true&q=Hero')
      .set('Cookie', admin)
      .expect(200)
      .expect((r) =>
        expect(r.body.data.items.some((x: { id: string }) => x.id === row.id)).toBe(true),
      );
    await patch('banners', row.id, {
      version: future.body.data.version,
      startAt: null,
      endAt: new Date(Date.now() - 1000).toISOString(),
    }).expect(200);
    await api
      .get('/api/v1/banners')
      .expect(200)
      .expect((r) => expect(r.body.data.some((x: { id: string }) => x.id === row.id)).toBe(false));
    await api
      .post('/api/admin/v1/banners')
      .set(headers)
      .set('Cookie', admin)
      .send({ ...body, imagePc: { 'zh-CN': files.BANNER_IMAGE, en: '' } })
      .expect(400);
    await api
      .post('/api/admin/v1/banners')
      .set(headers)
      .set('Cookie', admin)
      .send({ ...body, imagePc: { en: files.BANNER_IMAGE } })
      .expect(400);
    await api
      .post('/api/admin/v1/banners')
      .set(headers)
      .set('Cookie', admin)
      .send({ ...body, linkType: 'URL', linkTarget: 'javascript:alert(1)' })
      .expect(400);
    await api
      .post('/api/admin/v1/banners')
      .set(headers)
      .set('Cookie', admin)
      .send({ ...body, imagePc: { 'zh-CN': files.CONTENT_IMAGE } })
      .expect(422);
  });
  test('base publication, localized details, gallery, preview, soft delete, restore and stale version', async () => {
    const row = await create('bases', {
      slug: 'base-' + run,
      name: { 'zh-CN': '基地', en: 'Base' },
      region: { 'zh-CN': '华北' },
      coverFileId: files.CONTENT_IMAGE,
      gallery: [files.CONTENT_IMAGE],
      summary: { 'zh-CN': '摘要' },
      content: { 'zh-CN': '<p onclick="bad()">正文<script>bad()</script></p>' },
      address: { 'zh-CN': '地址' },
      lat: null,
      lng: null,
    });
    expect(row.content['zh-CN']).toBe('<p>正文</p>');
    await api.get('/api/v1/bases/' + row.slug).expect(404);
    const token = await api
      .post('/api/admin/v1/preview-tokens')
      .set(headers)
      .set('Cookie', admin)
      .send({ type: 'base', id: row.id })
      .expect(200);
    await api
      .get(`/api/v1/preview/base/${row.id}?token=${token.body.data.token}`)
      .expect(200)
      .expect((r) => expect(r.headers['cache-control']).toContain('no-store'));
    const published = await action('bases', row.id, 'publish').expect(200);
    await api
      .get('/api/v1/bases/' + row.slug + '?lang=en')
      .expect(200)
      .expect((r) =>
        expect(r.body.data).toMatchObject({
          name: 'Base',
          gallery: [{ id: files.CONTENT_IMAGE }],
          lat: null,
        }),
      );
    await patch('bases', row.id, { version: row.version, name: { en: 'Outdated' } }).expect(409);
    await patch('bases', row.id, {
      version: published.body.data.version,
      name: { 'zh-CN': '新基地' },
    })
      .expect(200)
      .expect((r) => expect(r.body.data.translationStatus.en).toBe('OUTDATED'));
    await api
      .delete('/api/admin/v1/bases/' + row.id)
      .set(headers)
      .set('Cookie', admin)
      .expect(204);
    await api.get('/api/v1/bases/' + row.slug).expect(404);
    await api
      .get('/api/admin/v1/bases?deleted=true&q=新基地')
      .set('Cookie', admin)
      .expect(200)
      .expect((r) => expect(r.body.data.total).toBe(1));
    await action('bases', row.id, 'restore').expect(200);
    await api.get('/api/v1/bases/' + row.slug).expect(200);
    await action('bases', row.id, 'offline').expect(200);
    await api.get('/api/v1/bases/' + row.slug).expect(404);
  });
  test('partners, stats, leaders, sort and about aggregate return concrete DTOs', async () => {
    const partner = await create('partners', {
      name: { 'zh-CN': '合作方' + run },
      logoFileId: files.CONTENT_IMAGE,
      url: 'https://example.test',
      enabled: true,
    });
    const stat = await create('about-stats', {
      label: { 'zh-CN': '成员' + run },
      value: '100+',
      enabled: true,
    });
    const leader = await create('leaders', {
      name: { 'zh-CN': '主席' + run },
      country: 'CN',
      position: 'PRESIDENT',
      enabled: true,
    });
    for (const [resource, row] of [
      ['partners', partner],
      ['about-stats', stat],
      ['leaders', leader],
    ] as const) {
      await api.get(`/api/admin/v1/${resource}/${row.id}`).set('Cookie', admin).expect(200);
      await api
        .put(`/api/admin/v1/${resource}/sort`)
        .set(headers)
        .set('Cookie', admin)
        .send({ items: [{ id: row.id, sort: 7 }] })
        .expect(204);
      await api
        .get(`/api/admin/v1/${resource}?enabled=true&q=${run}`)
        .set('Cookie', admin)
        .expect(200)
        .expect((r) =>
          expect(r.body.data.items.some((x: { id: string }) => x.id === row.id)).toBe(true),
        );
    }
    await api
      .get('/api/v1/leaders?lang=ja')
      .expect(200)
      .expect((r) =>
        expect(r.body.data.find((x: { id: string }) => x.id === leader.id)).toMatchObject({
          positionLabel: '会長',
          avatar: null,
        }),
      );
    await api
      .get('/api/v1/partners')
      .expect(200)
      .expect((r) =>
        expect(r.body.data.some((x: { id: string }) => x.id === partner.id)).toBe(true),
      );
    await api
      .get('/api/v1/about')
      .expect(200)
      .expect((r) =>
        expect(r.body.data.stats).toContainEqual({ label: '成员' + run, value: '100+' }),
      );
    const updated = await api
      .get('/api/admin/v1/leaders/' + leader.id)
      .set('Cookie', admin)
      .expect(200);
    await patch('leaders', leader.id, {
      version: updated.body.data.version,
      positionLabel: { ja: '特別会長' },
    }).expect(200);
    await api
      .get('/api/v1/leaders?lang=ja')
      .expect(200)
      .expect((r) =>
        expect(r.body.data.find((x: { id: string }) => x.id === leader.id).positionLabel).toBe(
          '特別会長',
        ),
      );
  });
  test('A1-26 expert country/city aggregation and missing-coordinate country-center fallback', async () => {
    const a = await expert('甲'),
      b = await expert('乙', { featured: true }),
      c = await expert('丙', { lat: null, lng: null }),
      d = await expert('丁', { country: 'US', city: { en: 'New York' }, lat: 40.7, lng: -74 }),
      draft = await expert('草稿');
    for (const row of [a, b, c, d]) await action('experts', row.id, 'publish').expect(200);
    await api.get('/api/v1/experts/' + draft.id).expect(404);
    const token = await api
      .post('/api/admin/v1/preview-tokens')
      .set(headers)
      .set('Cookie', admin)
      .send({ type: 'expert', id: draft.id })
      .expect(200);
    await api
      .get(`/api/v1/preview/expert/${draft.id}?token=${token.body.data.token}&lang=ja`)
      .expect(200);
    await api
      .get('/api/v1/experts?country=CN&specialty=PERCUSSION')
      .expect(200)
      .expect((r) => expect(r.body.data.items[0].id).toBe(b.id));
    const result = await api.get('/api/v1/experts/distribution?lang=en').expect(200),
      points = result.body.data.points;
    expect(
      points.find((p: { experts: { id: string }[] }) => p.experts.some((e) => e.id === a.id)),
    ).toMatchObject({ city: 'Beijing', count: 2, lat: 39.9, lng: 116.4 });
    const country = await db.client.country.findUniqueOrThrow({ where: { code: 'CN' } });
    expect(
      points.find((p: { experts: { id: string }[] }) => p.experts.some((e) => e.id === c.id)),
    ).toMatchObject({ city: '', count: 1, lat: Number(country.lat), lng: Number(country.lng) });
    expect(result.body.data.totalCountries).toBeGreaterThanOrEqual(2);
    await action('experts', b.id, 'offline').expect(200);
    await api
      .get('/api/v1/experts?featured=true')
      .expect(200)
      .expect((r) =>
        expect(r.body.data.items.some((x: { id: string }) => x.id === b.id)).toBe(false),
      );
  });
  test('specialty CRUD, reference protection including trashed experts, query and public names', async () => {
    const code = 'TEST_' + run.toUpperCase();
    specialties.push(code);
    await api
      .post('/api/admin/v1/expert-specialties')
      .set(headers)
      .set('Cookie', admin)
      .send({ code, name: { 'zh-CN': '测试专业', en: 'Specialty ' + run }, enabled: true })
      .expect(201);
    await api
      .patch('/api/admin/v1/expert-specialties/' + code)
      .set(headers)
      .set('Cookie', admin)
      .send({ name: { ja: '専門' } })
      .expect(200);
    await api
      .get('/api/admin/v1/expert-specialties?enabled=true&q=' + run)
      .set('Cookie', admin)
      .expect(200)
      .expect((r) => expect(r.body.data.total).toBe(1));
    await api
      .put('/api/admin/v1/expert-specialties/sort')
      .set(headers)
      .set('Cookie', admin)
      .send({ items: [{ id: code, sort: 10 }] })
      .expect(204);
    await api
      .get('/api/v1/expert-specialties?lang=ja')
      .expect(200)
      .expect((r) => expect(r.body.data).toContainEqual({ code, name: '専門', track: false }));
    const row = await expert('有引用', { specialties: [code] });
    await api
      .delete('/api/admin/v1/experts/' + row.id)
      .set(headers)
      .set('Cookie', admin)
      .expect(204);
    await api
      .delete('/api/admin/v1/expert-specialties/' + code.toLowerCase())
      .set(headers)
      .set('Cookie', admin)
      .expect(422);
    await api
      .delete('/api/admin/v1/expert-specialties/' + code)
      .set(headers)
      .set('Cookie', admin)
      .expect(422);
    await api
      .patch('/api/admin/v1/expert-specialties/' + code)
      .set(headers)
      .set('Cookie', admin)
      .send({ code: 'RENAMED_' + run.toUpperCase() })
      .expect(422);
    await db.client.expert.delete({ where: { id: row.id } });
    await api
      .delete('/api/admin/v1/expert-specialties/' + code)
      .set(headers)
      .set('Cookie', admin)
      .expect(204);
  });
  test('A1-28 customer service scene fallback, language priority, interpolation and disabling', async () => {
    const basic = {
      name: { 'zh-CN': '客服', en: 'Service' },
      phone: '+123456789',
      email: 'service@example.test',
      wechatId: 'service',
      avatarFileId: files.CONTENT_IMAGE,
      wechatQrFileId: files.QR_CODE,
      languages: ['zh-CN'],
      scenes: ['GENERAL'],
      workingHours: { 'zh-CN': '9–18' },
      autoReply: { 'zh-CN': '{name} {phone} {email} {wechatId}' },
      enabled: true,
    };
    const general = await create('customer-services', basic),
      event = await create('customer-services', { ...basic, scenes: ['EVENT'], sort: 1 }),
      preferred = await create('customer-services', {
        ...basic,
        scenes: ['EVENT'],
        languages: ['ja'],
        sort: 10,
      });
    await api
      .get('/api/v1/customer-services?scene=EVENT&lang=ja')
      .expect(200)
      .expect((r) => {
        expect(r.body.data[0].id).toBe(preferred.id);
        expect(r.body.data.some((x: { id: string }) => x.id === general.id)).toBe(false);
        expect(r.body.data[0].autoReply).toBe('Service +123456789 service@example.test service');
      });
    // No SHOP contact is created in this isolated test database by other suites.
    await api
      .get('/api/v1/customer-services?scene=SHOP')
      .expect(200)
      .expect((r) =>
        expect(r.body.data.some((x: { id: string }) => x.id === general.id)).toBe(true),
      );
    for (const row of [event, preferred])
      await patch('customer-services', row.id, { version: row.version, enabled: false }).expect(
        200,
      );
    await api
      .get('/api/v1/customer-services?scene=EVENT')
      .expect(200)
      .expect((r) =>
        expect(r.body.data.some((x: { id: string }) => x.id === general.id)).toBe(true),
      );
    await api
      .get('/api/admin/v1/customer-services?scene=EVENT&enabled=false')
      .set('Cookie', admin)
      .expect(200)
      .expect((r) =>
        expect(r.body.data.items.some((x: { id: string }) => x.id === event.id)).toBe(true),
      );
  });
  test('customer service links carry public product IDs, enforce templates and respect adult prompting', async () => {
    const product = ulid(),
      categoryId = ulid(),
      adults = [ulid(), ulid()],
      userCookies: string[][] = [[], []];
    const flag = await db.client.featureFlag.findUnique({ where: { key: 'organizations' } });
    const base = 'https://work.weixin.qq.com/kfid/unit-test?enc_scene=unit%2Bvalue';
    const service = await create('customer-services', {
      name: { 'zh-CN': '链接测试' },
      languages: ['zh-CN'],
      scenes: ['SHOP'],
      workingHours: {},
      autoReply: {},
      enabled: true,
      serviceUrl: base,
      sceneParamTemplate: '{scene}:{targetId}',
    });
    try {
      await db.client.productCategory.create({
        data: { id: categoryId, slug: 'cs-' + run, name: { 'zh-CN': '测试' }, enabled: true },
      });
      await db.client.product.create({
        data: {
          id: product,
          slug: 'cs-' + run,
          categoryId,
          name: { 'zh-CN': '客服测试商品' },
          images: [],
          description: {},
          badges: [],
          specs: [],
          status: 'ON_SALE',
          minPriceBase: 100,
          seo: { title: {}, description: {} },
        },
      });
      await db.client.productSku.create({
        data: {
          id: ulid(),
          productId: product,
          skuCode: 'cs-' + run,
          specValues: {},
          specKey: 'default',
          priceBase: 100,
          priceOverrides: {},
          stock: 1,
          enabled: true,
        },
      });
      for (const [i, id] of adults.entries()) {
        await db.client.user.create({
          data: {
            id,
            nickname: '客服提示测试',
            birthDate: new Date(i ? '2014-01-01' : '1990-01-01'),
            isMinor: !!i,
            locale: 'zh-CN',
            status: 'ACTIVE',
            registerChannel: 'EMAIL',
            registeredIp: '127.0.0.1',
          },
        });
        await app.get(Sessions).issue(
          'user',
          id,
          {
            cookie(n: string, v: string) {
              userCookies[i].push(n + '=' + v);
              return this;
            },
          } as Response,
          '127.0.0.1',
          'cs-links-test',
        );
      }
      const url = '/api/v1/customer-services?scene=SHOP&targetId=' + product;
      const result = (await api.get(url).expect(200)).body.data.find(
        (r: { id: string }) => r.id === service.id,
      );
      expect(result.contactUrl).toBe(base + '&scene_param=SHOP%3A' + product);
      expect(result.softPromptAllowed).toBe(false);
      const page = (await api.get('/api/v1/products/cs-' + run).expect(200)).body.data;
      expect(
        page.customerServices.find((r: { id: string }) => r.id === service.id).contactUrl,
      ).toBe(result.contactUrl);
      await api.get('/api/v1/customer-services?scene=SHOP&targetId=' + ulid()).expect(404);
      await patch('customer-services', service.id, {
        version: service.version,
        serviceUrl: 'https://example.test/kfid/test?enc_scene=x',
      }).expect(400);
      await patch('customer-services', service.id, {
        version: service.version,
        sceneParamTemplate: '{userId}',
      }).expect(400);
      await patch('customer-services', service.id, {
        version: service.version,
        sceneParamTemplate: '中'.repeat(20),
      }).expect(400);
      await db.client.featureFlag.upsert({
        where: { key: 'organizations' },
        create: { key: 'organizations', enabled: true },
        update: { enabled: true },
      });
      for (const [i, cookie] of userCookies.entries()) {
        const r = (await api.get(url).set('Cookie', cookie).expect(200)).body.data.find(
          (x: { id: string }) => x.id === service.id,
        );
        expect(r.softPromptAllowed).toBe(i === 0);
      }
      await db.client.product.update({ where: { id: product }, data: { status: 'OFF_SALE' } });
      await api.get(url).expect(404);
      await patch('customer-services', service.id, {
        version: service.version,
        enabled: false,
      }).expect(200);
      expect(
        (await api.get('/api/v1/customer-services?scene=SHOP').expect(200)).body.data.some(
          (r: { id: string }) => r.id === service.id,
        ),
      ).toBe(false);
    } finally {
      await db.client.userSession.deleteMany({ where: { userId: { in: adults } } });
      await db.client.user.deleteMany({ where: { id: { in: adults } } });
      await db.client.productSku.deleteMany({ where: { productId: product } });
      await db.client.product.deleteMany({ where: { id: product } });
      await db.client.productCategory.deleteMany({ where: { id: categoryId } });
      if (flag)
        await db.client.featureFlag.update({
          where: { key: 'organizations' },
          data: { enabled: flag.enabled },
        });
      else await db.client.featureFlag.deleteMany({ where: { key: 'organizations' } });
    }
  });
  test('catalog validation, unauthenticated access and audit mutations', async () => {
    await api.get('/api/admin/v1/experts').expect(401);
    await api.get('/api/admin/v1/banners?active=nonsense').set('Cookie', admin).expect(400);
    await api.get('/api/admin/v1/bases?page=1.2').set('Cookie', admin).expect(400);
    await api.get('/api/admin/v1/leaders?sort=status').set('Cookie', admin).expect(400);
    await api
      .post('/api/admin/v1/leaders')
      .set(headers)
      .set('Cookie', admin)
      .send({ name: { 'zh-CN': '名称' }, country: 'XX', position: 'PRESIDENT', enabled: true })
      .expect(400);
    await api
      .post('/api/admin/v1/experts')
      .set(headers)
      .set('Cookie', admin)
      .send({
        name: { 'zh-CN': '名称' },
        photoFileId: files.CONTENT_IMAGE,
        country: 'CN',
        city: {},
        lat: 1,
        specialties: [],
        title: {},
        featured: false,
      })
      .expect(400);
    await api
      .post('/api/admin/v1/experts')
      .set(headers)
      .set('Cookie', admin)
      .send({
        name: { 'zh-CN': '名称' },
        photoFileId: files.CONTENT_IMAGE,
        country: 'CN',
        city: {},
        specialties: ['percussion'],
        title: {},
        featured: false,
      })
      .expect(400);
    const logs = await db.client.auditLog.findMany({
      where: {
        adminId,
        resourceType: {
          in: ['banners', 'bases', 'experts', 'expert_specialties', 'customer_services'],
        },
      },
    });
    expect(logs.some((r) => r.action === 'expert.publish')).toBe(true);
    expect(logs.some((r) => r.action === 'expert-specialty.delete')).toBe(true);
  });
});
