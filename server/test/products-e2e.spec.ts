import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Prisma } from '../src/generated/prisma/client';
import { RedisStore } from '../src/infra/redis';
import { Search } from '../src/domain/search/search';
import { ProductSkuInputDto } from '../src/domain/products/product.dto';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('P1 products, stock and search', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    admin: string[],
    adminId: string,
    imageId: string,
    categoryId: string,
    otherCategoryId: string,
    search: Search;
  const articleIds: string[] = [];
  const run = randomUUID().replaceAll('-', '').slice(0, 8),
    username = 'product_' + run,
    password = 'ProductsPassword123';
  const headers = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' },
    productIds: string[] = [];
  const post = (path: string, body: object = {}) =>
    api
      .post('/api/admin/v1/' + path)
      .set(headers)
      .set('Cookie', admin)
      .send(body);
  const get = (path: string) => api.get('/api/admin/v1/' + path).set('Cookie', admin);
  const patch = (path: string, body: object) =>
    api
      .patch('/api/admin/v1/' + path)
      .set(headers)
      .set('Cookie', admin)
      .send(body);
  const remove = (path: string) =>
    api
      .delete('/api/admin/v1/' + path)
      .set(headers)
      .set('Cookie', admin);
  const body = (suffix: string, extra: object = {}) => ({
    slug: 'product-' + run + '-' + suffix,
    categoryId,
    name: { 'zh-CN': '行进鼓' + run, ja: 'マーチングドラム' + run, en: 'Marching drum ' + run },
    subtitle: { 'zh-CN': '<鼓> & 声音', ja: '太鼓' },
    images: [imageId.toLowerCase()],
    description: { 'zh-CN': '<p>产品说明</p><script>evil()</script>' },
    badges: ['NEW'],
    specs: [
      {
        code: 'SIZE',
        name: { 'zh-CN': '尺寸' },
        values: [
          { code: 'S', name: { 'zh-CN': '小' } },
          { code: 'L', name: { 'zh-CN': '大' } },
        ],
      },
    ],
    seo: { title: {}, description: {} },
    ...extra,
  });
  const create = async (suffix: string, extra: object = {}) => {
    const r = await post('products', body(suffix, extra)).expect(201);
    productIds.push(r.body.data.id);
    return r.body.data;
  };
  const sku = async (id: string, key: string, extra: Partial<ProductSkuInputDto> = {}) =>
    (
      await post('products/' + id + '/skus', {
        skuCode: run + '_' + key,
        specValues: { SIZE: key },
        priceBase: key === 'S' ? 10000 : 20000,
        priceOverrides: { USD: key === 'S' ? 3000 : 2500 },
        enabled: true,
        ...extra,
      }).expect(201)
    ).body.data;
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = username;
    process.env.ADMIN_BOOTSTRAP_PASSWORD = password;
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    await app.init();
    api = contractRequest(app);
    search = app.get(Search);
    await search.rebuild();
    const r = await api
      .post('/api/admin/v1/auth/login')
      .set(headers)
      .send({ username, password, captchaTicket: 'dev-pass' })
      .expect(200);
    admin = r.headers['set-cookie'] as unknown as string[];
    adminId = r.body.data.admin.id;
    await api
      .put('/api/admin/v1/auth/password')
      .set(headers)
      .set('Cookie', admin)
      .send({ oldPassword: password, newPassword: 'ChangedProductsPassword456' })
      .expect(204);
    imageId = ulid();
    await db.client.file.create({
      data: {
        id: imageId,
        bucket: 'PUBLIC',
        objectKey: 'test/' + run + '/cover.png',
        purpose: 'CONTENT_IMAGE',
        originalName: 'cover.png',
        mime: 'image/png',
        size: 64,
        ownerType: 'ADMIN',
        ownerId: adminId,
        status: 'READY',
        readyAt: new Date(),
        alt: { 'zh-CN': '鼓' },
      },
    });
    categoryId = (
      await post('product-categories', {
        slug: 'instruments-' + run,
        name: { 'zh-CN': '乐器', ja: '楽器' },
        enabled: true,
      }).expect(201)
    ).body.data.id;
    otherCategoryId = (
      await post('product-categories', {
        slug: 'other-' + run,
        name: { 'zh-CN': '其他' },
        enabled: true,
      }).expect(201)
    ).body.data.id;
  });
  afterAll(async () => {
    if (app) await app.close();
    // Use a new client after application shutdown so active search jobs cannot race fixture removal.
    if (db) {
      await db.client.$connect();
      await db.client.article.deleteMany({ where: { id: { in: articleIds } } });
      const ids = (
        await db.client.productSku.findMany({
          where: { productId: { in: productIds } },
          select: { id: true },
        })
      ).map((s) => s.id);
      await db.client.inventoryLog.deleteMany({ where: { skuId: { in: ids } } });
      await db.client.productSku.deleteMany({ where: { productId: { in: productIds } } });
      await db.client.product.deleteMany({ where: { id: { in: productIds } } });
      await db.client.productCategory.deleteMany({
        where: { id: { in: [categoryId, otherCategoryId].filter(Boolean) } },
      });
      if (imageId) await db.client.file.deleteMany({ where: { id: imageId } });
      await db.client.$disconnect();
    }
  });
  it('validates references and specs; preserves draft privacy, version, preview and deletion', async () => {
    await post('products', body('bad', { categoryId: ulid() })).expect(400);
    await post(
      'products',
      body('duplicates', {
        specs: [
          { code: 's', name: { 'zh-CN': 'a' }, values: [{ code: 'x', name: { 'zh-CN': 'a' } }] },
          { code: 'S', name: { 'zh-CN': 'b' }, values: [{ code: 'y', name: { 'zh-CN': 'b' } }] },
        ],
      }),
    ).expect(400);
    const p = await create('draft');
    expect(p.images[0].id).toBe(imageId);
    expect(p.description['zh-CN']).not.toContain('script');
    await api.get('/api/v1/products/' + p.slug).expect(404);
    await post('products/' + p.id + '/on-sale').expect(400);
    const preview = (await post('preview-tokens', { type: 'product', id: p.id }).expect(200)).body
      .data;
    const view = await api
      .get('/api/v1/preview/product/' + p.id)
      .query({ token: preview.token })
      .expect(200);
    expect(view.headers['cache-control']).toContain('no-store');
    await patch('products/' + p.id, { version: p.version, name: { en: 'Edited' } }).expect(200);
    expect(
      (await patch('products/' + p.id, { version: p.version, name: { en: 'Stale' } }).expect(409))
        .body.error.code,
    ).toBe('VERSION_CONFLICT');
    await remove('product-categories/' + categoryId).expect(422);
    await remove('products/' + p.id).expect(204);
    await post('products', body('draft')).expect(409);
    await post('products/' + p.id + '/restore').expect(200);
  });
  it('A1-24 shows all currencies, fixed overrides and per-currency minimum prices', async () => {
    const p = await create('prices'),
      s = await sku(p.id, 'S'),
      l = await sku(p.id, 'L');
    await post('product-skus/' + s.id + '/stock-adjust', { delta: 2, remark: '到货' }).expect(200);
    await post('products/' + p.id + '/on-sale').expect(200);
    const view = (
      await api
        .get('/api/v1/products/' + p.slug)
        .query({ lang: 'ja' })
        .expect(200)
    ).body.data;
    expect(view.name).toContain('マーチング');
    expect(view.price.base.amount).toBe(10000);
    expect(view.price.display.USD).toBe(2500);
    expect(view.hasMultiplePrices).toBe(true);
    expect(view.inStock).toBe(true);
    const currencies = await db.client.currency.findMany({ where: { enabled: true } });
    expect(Object.keys(view.price.display).sort()).toEqual(currencies.map((c) => c.code).sort());
    expect(view.skus.find((x: { id: string }) => x.id === s.id).price.display.USD).toBe(3000);
    expect(view.skus.find((x: { id: string }) => x.id === l.id).available).toBe(false);
    const cached = await api.get('/api/v1/products/' + p.slug).expect(200);
    expect(cached.body.data.inStock).toBe(true);
    await post('product-skus/' + s.id + '/stock-adjust', { delta: -2, remark: '出库' }).expect(200);
    expect((await api.get('/api/v1/products/' + p.slug).expect(200)).body.data.inStock).toBe(false);
    await post('products/' + p.id + '/off-sale').expect(200);
    await api.get('/api/v1/products/' + p.slug).expect(404);
  });
  it('SKU combinations are unique and stock writes are confined to atomic audited adjustments', async () => {
    const p = await create('stock'),
      s = await sku(p.id, 'S', { skuCode: run + '_stock' });
    await post('products/' + p.id + '/skus', {
      skuCode: run + '_dup',
      specValues: { SIZE: 'S' },
      priceBase: 100,
      priceOverrides: {},
      enabled: true,
    }).expect(400);
    await post('products/' + p.id + '/skus', {
      skuCode: run + '_invalid',
      specValues: { SIZE: 'XL' },
      priceBase: 100,
      priceOverrides: {},
      enabled: true,
    }).expect(400);
    await patch('products/' + p.id + '/skus/' + s.id, { version: s.version, stock: 50 }).expect(
      400,
    );
    const adjustment = randomUUID();
    const add = (delta: number) =>
      post('product-skus/' + s.id + '/stock-adjust', { delta, remark: '入库' }).set(
        'Idempotency-Key',
        adjustment,
      );
    for (const response of await Promise.all([add(1), add(1)])) {
      expect(response.status).toBe(200);
      expect(response.body.data.stock).toBe(1);
    }
    await add(2).expect(409);
    const attempts = await Promise.all(
      [1, 2].map(() =>
        post('product-skus/' + s.id + '/stock-adjust', { delta: -1, remark: '并发出库' }),
      ),
    );
    expect(attempts.map((r) => r.status).sort()).toEqual([200, 422]);
    expect((await get('products/' + p.id + '/skus').expect(200)).body.data[0].stock).toBe(0);
    const logs = (await get('inventory-logs').query({ productId: p.id }).expect(200)).body.data;
    expect(logs.total).toBe(2);
    expect(logs.items.map((r: { delta: number }) => r.delta).sort()).toEqual([-1, 1]);
    await remove('products/' + p.id + '/skus/' + s.id).expect(422);
    expect(
      await db.client.auditLog.count({ where: { action: 'inventory.adjust', resourceId: s.id } }),
    ).toBe(2);
    await post('products/' + p.id + '/on-sale').expect(200);
    const current = (await get('products/' + p.id + '/skus').expect(200)).body.data[0];
    await patch('products/' + p.id + '/skus/' + s.id, {
      version: current.version,
      enabled: false,
    }).expect(422);
    await post('products/' + p.id + '/off-sale').expect(200);
    await patch('products/' + p.id + '/skus/' + s.id, {
      version: current.version,
      enabled: false,
    }).expect(200);
  });
  it('protects SKU identity across parents and rejects spec removals used by a SKU', async () => {
    const p = await create('parent'),
      other = await create('other'),
      s = await sku(p.id, 'S', { skuCode: run + '_parent' });
    await patch('products/' + other.id + '/skus/' + s.id, { version: 0, priceBase: 1 }).expect(404);
    const v = (await get('products/' + p.id).expect(200)).body.data.version;
    await patch('products/' + p.id, { version: v, specs: [] }).expect(400);
    await remove('products/' + p.id + '/skus/' + s.id).expect(204);
    await patch('products/' + p.id, {
      version: (await get('products/' + p.id).expect(200)).body.data.version,
      specs: [],
    }).expect(200);
  });
  it('specification and value reordering preserve translation provenance and removed fields clear stale status', async () => {
    const color = {
        code: 'COLOR',
        name: { 'zh-CN': '颜色', en: 'Color' },
        values: [
          { code: 'RED', name: { 'zh-CN': '红', en: 'Red' } },
          { code: 'BLUE', name: { 'zh-CN': '蓝', en: 'Blue' } },
        ],
      },
      size = {
        code: 'SIZE',
        name: { 'zh-CN': '尺寸', en: 'Size' },
        values: [{ code: 'S', name: { 'zh-CN': '小', en: 'Small' } }],
      };
    const p = await create('metadata', { specs: [color, size] });
    const stored = await db.client.product.findUniqueOrThrow({ where: { id: p.id } }),
      meta = stored.translationMeta as unknown as Record<
        string,
        {
          source: string;
          reviewed: boolean;
          fields: Record<
            string,
            { source: string; reviewed: boolean; outdated: boolean; updatedAt: string }
          >;
        }
      >;
    meta.en.fields['specs.0.values.0.name'] = {
      source: 'MACHINE',
      reviewed: false,
      outdated: false,
      updatedAt: new Date().toISOString(),
    };
    meta.en.source = 'MACHINE';
    meta.en.reviewed = false;
    await db.client.product.update({
      where: { id: p.id },
      data: { translationMeta: meta as unknown as Prisma.InputJsonValue },
    });
    let row = (
      await patch('products/' + p.id, {
        version: p.version,
        specs: [size, { ...color, values: [color.values[1], color.values[0]] }],
      }).expect(200)
    ).body.data;
    expect(row.translationMeta.en.fields['specs.1.values.1.name']).toMatchObject({
      source: 'MACHINE',
      reviewed: false,
      outdated: false,
    });
    row = (
      await patch('products/' + p.id, {
        version: row.version,
        specs: [
          size,
          { ...color, values: [color.values[1], { code: 'RED', name: { 'zh-CN': '新红色' } }] },
        ],
      }).expect(200)
    ).body.data;
    expect(row.translationStatus.en).toBe('OUTDATED');
    row = (await patch('products/' + p.id, { version: row.version, specs: [size] }).expect(200))
      .body.data;
    expect(row.translationStatus.en).toBe('REVIEWED');
    expect(row.translationMeta.en.fields).not.toHaveProperty('specs.1.values.1.name');
  });
  it('A1-27 real multilingual search, facets, category isolation, safe highlighting, and removal', async () => {
    const p = await create('search'),
      o = await create('search-other', { categoryId: otherCategoryId });
    await sku(p.id, 'S', { skuCode: run + '_search' });
    await sku(o.id, 'S', { skuCode: run + '_search_other' });
    await post('products/' + p.id + '/on-sale').expect(200);
    await post('products/' + o.id + '/on-sale').expect(200);
    await search.sync('PRODUCT', p.id);
    await search.sync('PRODUCT', o.id);
    for (const [lang, q] of [
      ['zh-CN', '行进鼓' + run],
      ['ja', 'マーチングドラム' + run],
    ]) {
      const r = (await api.get('/api/v1/search').query({ lang, q, type: 'PRODUCT' }).expect(200))
        .body.data;
      expect(r.items.map((i: { id: string }) => i.id)).toEqual(
        expect.arrayContaining([p.id, o.id]),
      );
      expect(r.facets.types.PRODUCT).toBeGreaterThanOrEqual(2);
      expect(r.items[0].highlight.title).toContain('<mark>');
      expect(r.items[0].highlight.summary).not.toContain('<鼓>');
    }
    const filtered = (
      await api
        .get('/api/v1/products')
        .query({ q: '行进鼓' + run, category: 'instruments-' + run })
        .expect(200)
    ).body.data;
    expect(filtered.items.map((i: { id: string }) => i.id)).toEqual([p.id]);
    await api.get('/api/v1/search').query({ q: '   ' }).expect(400);
    await api
      .get('/api/v1/search')
      .query({ q: 'x', category: 'NEWS OR type = PRODUCT' })
      .expect(400);
    await post('products/' + p.id + '/off-sale').expect(200);
    // Guard against stale documents before the asynchronous delete has caught up.
    expect(
      (
        await api
          .get('/api/v1/search')
          .query({ q: '行进鼓' + run, type: 'PRODUCT' })
          .expect(200)
      ).body.data.items.map((i: { id: string }) => i.id),
    ).not.toContain(p.id);
    await search.sync('PRODUCT', p.id);
    for (const locale of await db.client.locale.findMany({ where: { enabled: true } }))
      expect(
        (
          await search.client
            .index(search.prefix + locale.code)
            .search(run, { filter: 'type = PRODUCT', limit: 100 })
        ).hits.map((h) => h.entityId),
      ).not.toContain(p.id);
  }, 120000);
  it('A1-27 article category facets and async edit synchronization preserve safe highlighted text', async () => {
    const ids: string[] = [];
    for (const categoryCode of ['NEWS', 'TRAINING']) {
      const a = (
        await post('articles', {
          slug: 'search-article-' + run + '-' + categoryCode.toLowerCase(),
          categoryCode,
          title: {
            'zh-CN': '行进乐团' + run + '<img src=x onerror=alert(1)>',
            ja: 'マーチング' + run,
          },
          summary: { 'zh-CN': '<正文> & 文本' },
          content: { 'zh-CN': '<p>正文</p>' },
          tags: ['articlefixture' + run],
          pinned: false,
          seo: { title: {}, description: {} },
        }).expect(201)
      ).body.data;
      articleIds.push(a.id);
      ids.push(a.id);
      await post('articles/' + a.id + '/publish').expect(200);
      await search.sync('ARTICLE', a.id);
    }
    const r = (
      await api
        .get('/api/v1/search')
        .query({ q: 'articlefixture' + run, type: 'ARTICLE', category: 'NEWS' })
        .expect(200)
    ).body.data;
    expect(r.items.map((i: { id: string }) => i.id)).toEqual([ids[0]]);
    expect(r.facets.categories).toEqual({ NEWS: 1 });
    expect(r.facets.types).toEqual({ ARTICLE: 1 });
    expect(r.items[0].highlight.title).toContain('&lt;img');
    expect(r.items[0].highlight.title).not.toContain('<img');
    const current = (await get('articles/' + ids[0]).expect(200)).body.data;
    await patch('articles/' + ids[0], {
      version: current.version,
      title: { ja: '日本太鼓' + run },
    }).expect(200);
    let synced = false;
    for (let i = 0; i < 100; i++) {
      const hit = await search.client.index(search.prefix + 'ja').getDocument('ARTICLE_' + ids[0]);
      if (hit.title === '日本太鼓' + run) {
        synced = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(synced).toBe(true);
    expect(
      (
        await api
          .get('/api/v1/search')
          .query({ q: '日本太鼓' + run, type: 'ARTICLE', lang: 'ja' })
          .expect(200)
      ).body.data.items.map((i: { id: string }) => i.id),
    ).toContain(ids[0]);
  }, 120000);
  it('rebuild swaps all languages and prunes disabled indexes', async () => {
    await search.rebuild();
    const active = await db.client.locale.findMany({ where: { enabled: true } }),
      indexes = await search.client.getIndexes({ limit: 1000 });
    expect(
      indexes.results
        .filter((i) => i.uid.startsWith(search.prefix))
        .map((i) => i.uid)
        .sort(),
    ).toEqual(active.map((l) => search.prefix + l.code).sort());
    const settings = await search.client.index(search.prefix + 'ja').getSettings();
    expect(settings.localizedAttributes?.[0].locales).toEqual(['jpn']);
    await post('search/rebuild').expect(200);
  }, 120000);
});
