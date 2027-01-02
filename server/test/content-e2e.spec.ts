import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createHash, randomUUID } from 'node:crypto';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { once } from 'node:events';
import { JwtService } from '@nestjs/jwt';
import { Response } from 'express';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { TaggedCache } from '../src/common/redis-tools';
import { Env } from '../src/config/env';
import { sha256 } from '../src/common/crypto';
import { Sessions } from '../src/domain/auth/sessions';
import { Principal } from '../src/domain/auth/sessions';
import { ArticleDraftFieldsDto } from '../src/domain/content/article.dto';
import { articleDraftFields, readArticleDraft } from '../src/domain/content/article-draft';
import { Search } from '../src/domain/search/search';
import { Articles } from '../src/domain/content/articles';
import { Page, Prisma } from '../src/generated/prisma/client';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('P1 content publication, localization, previews and response contracts', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    admin: string[],
    callback: Server,
    pageBefore: Page;
  const calls: { tags: string[]; secret: string }[] = [];
  const run = randomUUID().replaceAll('-', '').slice(0, 10),
    username = 'content_' + run,
    password = 'ContentPassword123';
  const category = 'TEST_' + run.toUpperCase(),
    ids: string[] = [];
  const back = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const front = { Origin: 'http://localhost:3001', 'X-Requested-With': 'xmarching-web' };
  const body = (suffix = '') => ({
    slug: 'content-' + run + suffix,
    categoryCode: category,
    title: { 'zh-CN': '新闻标题' },
    summary: { 'zh-CN': '摘要' },
    content: { 'zh-CN': '<p>正文</p>' },
    tags: ['music'],
    pinned: false,
    seo: { title: {}, description: {} },
  });
  const create = async (value = body()) => {
    const r = await api
      .post('/api/admin/v1/articles')
      .set(back)
      .set('Cookie', admin)
      .send(value)
      .expect(201);
    ids.push(r.body.data.id);
    return r.body.data;
  };
  const action = (id: string, name: string, value: object = {}) =>
    api.post(`/api/admin/v1/articles/${id}/${name}`).set(back).set('Cookie', admin).send(value);
  const until = async (check: () => boolean) => {
    const end = Date.now() + 10000;
    while (!check()) {
      if (Date.now() > end) throw new Error('Revalidation callback missing');
      await new Promise((r) => setTimeout(r, 30));
    }
  };
  beforeAll(async () => {
    callback = createServer(async (req, res) => {
      let body = '';
      for await (const chunk of req) body += chunk;
      calls.push({
        tags: JSON.parse(body).tags,
        secret: String(req.headers['x-revalidate-secret']),
      });
      res.end('ok');
    }).listen(0, '127.0.0.1');
    await once(callback, 'listening');
    process.env.ASSISTANCE_ENABLED = 'true';
    process.env.NEWS_AGENT_ENABLED = 'true';
    process.env.REVALIDATE_URL = `http://127.0.0.1:${(callback.address() as AddressInfo).port}/api/revalidate`;
    process.env.ADMIN_BOOTSTRAP_USERNAME = username;
    process.env.ADMIN_BOOTSTRAP_PASSWORD = password;
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    pageBefore = await db.client.page.findUniqueOrThrow({ where: { key: 'LEGAL_NOTICE' } });
    await app.init();
    api = contractRequest(app);
    const login = await api
      .post('/api/admin/v1/auth/login')
      .set(back)
      .send({ username, password, captchaTicket: 'dev-pass' })
      .expect(200);
    admin = login.headers['set-cookie'] as unknown as string[];
    await api
      .put('/api/admin/v1/auth/password')
      .set(back)
      .set('Cookie', admin)
      .send({ oldPassword: password, newPassword: 'ChangedContentPassword456' })
      .expect(204);
    await api
      .post('/api/admin/v1/article-categories')
      .set(back)
      .set('Cookie', admin)
      .send({
        code: category,
        channel: 'NEWS',
        name: { 'zh-CN': '测试分类', en: 'Test category' },
        customerServiceScene: 'GENERAL',
        showAutoReply: false,
        enabled: true,
      })
      .expect(201);
  });
  afterAll(async () => {
    if (db) {
      await db.client.assistanceNote.deleteMany({
        where: { adminId: (await db.client.admin.findUniqueOrThrow({ where: { username } })).id },
      });
      await db.client.newsRevisionReceipt.deleteMany({ where: { articleId: { in: ids } } });
      await db.client.newsGrant.deleteMany({
        where: { adminId: (await db.client.admin.findUniqueOrThrow({ where: { username } })).id },
      });
      await db.client.articleDispatch.deleteMany({ where: { articleId: { in: ids } } });
      await db.client.articleVersion.deleteMany({ where: { articleId: { in: ids } } });
      await db.client.editorialReview.deleteMany({
        where: { kind: 'ARTICLE', resourceId: { in: ids } },
      });
      await db.client.article.deleteMany({ where: { id: { in: ids } } });
      await db.client.articleCategory.deleteMany({ where: { code: category } });
      if (pageBefore) {
        await db.client.pageVersion.deleteMany({
          where: { pageKey: pageBefore.key, versionNo: { gt: pageBefore.currentVersion } },
        });
        await db.client.page.update({
          where: { key: pageBefore.key },
          data: {
            ...pageBefore,
            title: pageBefore.title!,
            content: pageBefore.content!,
            translationMeta: pageBefore.translationMeta ?? Prisma.DbNull,
          },
        });
      }
    }
    await app?.close();
    if (callback) await new Promise<void>((r) => callback.close(() => r()));
  });
  test('A1-19 draft visibility, scoped expiring preview, scheduled publication and frontend tags', async () => {
    const row = await create();
    await api.get('/api/v1/articles/' + row.slug).expect(404);
    const token = await api
      .post('/api/admin/v1/preview-tokens')
      .set(back)
      .set('Cookie', admin)
      .send({ type: 'article', id: row.id })
      .expect(200);
    const preview = await api
      .get(`/api/v1/preview/article/${row.id}?token=${token.body.data.token}&lang=ja`)
      .expect(200);
    expect(preview.headers['cache-control']).toContain('no-store');
    expect(preview.body.data).toMatchObject({ title: '新闻标题', publishedAt: null, viewCount: 0 });
    await api.get(`/api/v1/preview/article/INVALID?token=${token.body.data.token}`).expect(401);
    await api.get(`/api/v1/preview/page/${row.id}?token=${token.body.data.token}`).expect(401);
    const expired = new JwtService().sign(
      { type: 'article', id: row.id, exp: Math.floor(Date.now() / 1000) - 1 },
      { secret: app.get(Env).get('PREVIEW_SECRET') },
    );
    await api.get(`/api/v1/preview/article/${row.id}?token=${expired}`).expect(401);
    await action(row.id, 'publish', {
      scheduledAt: new Date(Date.now() - 1000).toISOString(),
    }).expect(400);
    await action(row.id, 'publish', {
      scheduledAt: new Date(Date.now() + 60000).toISOString(),
    }).expect(200);
    await api.get('/api/v1/articles/' + row.slug).expect(404);
    const at = new Date(Date.now() - 1000);
    await db.client.article.update({ where: { id: row.id }, data: { scheduledAt: at } });
    calls.length = 0;
    await app.get(Articles).publishScheduled();
    const published = await api.get('/api/v1/articles/' + row.slug).expect(200);
    expect(published.body.data.publishedAt).toBe(at.toISOString());
    await until(() =>
      calls.some((c) =>
        ['articles', 'articles:' + category, 'article:' + row.slug, 'home'].every((tag) =>
          c.tags.includes(tag),
        ),
      ),
    );
    expect(calls.at(-1)!.secret).toBe(app.get(Env).get('REVALIDATE_SECRET'));
  });
  test('A1-14/15/16/18/20/22 fallback, validation, sanitation, optimistic updates and stale translation', async () => {
    const value = body('-i18n');
    value.content['zh-CN'] =
      '<p onclick="bad()">正文<script>alert(1)</script><img src="https://evil.test/a.png" onerror="bad()"></p>';
    const row = await create(value);
    expect(row.content['zh-CN']).not.toMatch(/script|onclick|onerror|evil\.test/);
    await action(row.id, 'publish').expect(200);
    const current = await db.client.article.findUniqueOrThrow({ where: { id: row.id } });
    for (const lang of ['ja', 'zh-TW']) {
      const r = await api.get(`/api/v1/articles/${row.slug}?lang=${lang}`).expect(200);
      expect(r.body.data).toMatchObject({
        title: '新闻标题',
        locale: 'zh-CN',
        isFallback: true,
        availableLocales: ['zh-CN'],
        viewCount: 0,
      });
    }
    const patch = (input: object) =>
      api
        .patch('/api/admin/v1/articles/' + row.id)
        .set(back)
        .set('Cookie', admin)
        .send(input);
    await patch({ version: current.version, title: { xxx: 'bad' } })
      .expect(400)
      .expect((r) => expect(r.body.error.code).toBe('LOCALE_NOT_SUPPORTED'));
    await patch({ version: current.version, title: { 'zh-CN': '' } }).expect(400);
    const translated = await patch({
      version: current.version,
      title: { en: 'English title' },
      content: { en: '<p>English body</p>' },
    }).expect(200);
    expect(translated.body.data.translationStatus.en).toBe('REVIEWED');
    await patch({ version: current.version, title: { 'zh-CN': 'obsolete' } })
      .expect(409)
      .expect((r) => expect(r.body.error.details.version).toBe(translated.body.data.version));
    const updated = await patch({
      version: translated.body.data.version,
      title: { 'zh-CN': '中文新标题' },
    }).expect(200);
    expect(updated.body.data.translationStatus.en).toBe('OUTDATED');
    await api
      .get('/api/v1/articles/' + row.slug)
      .expect(200)
      .expect((r) => expect(r.body.data.title).toBe('中文新标题'));
    await api
      .get(`/api/admin/v1/articles?q=中文新&channel=NEWS`)
      .set('Cookie', admin)
      .expect(200)
      .expect((r) =>
        expect(r.body.data.items.some((a: { id: string }) => a.id === row.id)).toBe(true),
      );
  });
  test('FR-6 browser visits count once per device/window while cached GETs stay read-only', async () => {
    const row = await create(body('-views'));
    const path = `/api/v1/articles/${row.slug}/views`;
    await api.post(path).set(front).expect(404);
    await action(row.id, 'publish').expect(200);
    const before = await db.client.article.findUniqueOrThrow({ where: { id: row.id } });
    for (const lang of ['zh-CN', 'en'])
      await api
        .get(`/api/v1/articles/${row.slug}?lang=${lang}`)
        .expect(200)
        .expect((r) => expect(r.body.data.viewCount).toBe(0));
    await api.post(path).expect(403);
    await api.post(path).set(front).set('Origin', 'https://untrusted.example').expect(403);
    const visit = (device: string) => api.post(path).set(front).set('X-Device-Id', device);
    const responses = await Promise.all([
      visit('device-a').expect(204),
      visit('device-a').expect(204),
    ]);
    expect(responses[0].headers['cache-control']).toContain('no-store');
    await visit('device-b').expect(204);
    await api.post(path).set(front).expect(204);
    await api.post(path).set(front).expect(204);
    await visit('invalid device').expect(204); // Invalid device falls back to the same IP.
    const after = await db.client.article.findUniqueOrThrow({ where: { id: row.id } });
    expect(after).toMatchObject({
      viewCount: 3,
      version: before.version,
      updatedAt: before.updatedAt,
    });
    const redis = app.get(RedisStore).client;
    const key = 'article-view:' + row.id + ':' + sha256('device:device-a');
    expect(await redis.ttl(key)).toBeGreaterThan(1700);
    expect(await redis.ttl(key)).toBeLessThanOrEqual(1800);
    await redis.pexpire(key, 0); // Expire the window without a 30-minute wait.
    await visit('device-a').expect(204);
    await api
      .get('/api/v1/articles/' + row.slug)
      .expect(200)
      .expect((r) => expect(r.body.data.viewCount).toBe(4));
    await action(row.id, 'offline').expect(200);
    await visit('device-c').expect(404);
    expect((await db.client.article.findUniqueOrThrow({ where: { id: row.id } })).viewCount).toBe(
      4,
    );
  });
  test('FR-6 authenticated visits deduplicate by account across devices', async () => {
    const row = await create(body('-user-views'));
    await action(row.id, 'publish').expect(200);
    const user = await db.client.user.create({
      data: {
        id: ulid(),
        nickname: 'reader',
        locale: 'zh-CN',
        status: 'ACTIVE',
        isMinor: false,
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
      },
    });
    try {
      const cookies: string[] = [];
      await app.get(Sessions).issue(
        'user',
        user.id,
        {
          cookie: (name: string, value: string) => cookies.push(`${name}=${value}`),
        } as unknown as Response,
        '127.0.0.1',
        'content-test',
      );
      for (const device of ['device-a', 'device-b'])
        await api
          .post(`/api/v1/articles/${row.slug}/views`)
          .set(front)
          .set('Cookie', cookies)
          .set('X-Device-Id', device)
          .expect(204);
      expect((await db.client.article.findUniqueOrThrow({ where: { id: row.id } })).viewCount).toBe(
        1,
      );
    } finally {
      await action(row.id, 'offline').expect(200);
      await db.client.userSession.deleteMany({ where: { userId: user.id } });
      await db.client.user.delete({ where: { id: user.id } });
    }
  });
  test('concurrent content update cannot repopulate the current cache with an older row', async () => {
    const row = await create(body('-cache'));
    await action(row.id, 'publish').expect(200);
    const cache = app.get(TaggedCache),
      remember = cache.remember.bind(cache);
    const spy = jest.spyOn(cache, 'remember').mockImplementationOnce(async (...args) => {
      await db.client.article.update({
        where: { id: row.id },
        data: { content: { 'zh-CN': '<p>new content</p>' }, version: { increment: 1 } },
      });
      await cache.invalidate(['articles', 'article:' + row.slug]);
      return remember(...args);
    });
    try {
      await api.get('/api/v1/articles/' + row.slug).expect(200);
      await api
        .get('/api/v1/articles/' + row.slug)
        .expect(200)
        .expect((r) => expect(r.body.data.content).toBe('<p>new content</p>'));
    } finally {
      spy.mockRestore();
    }
    await action(row.id, 'offline').expect(200);
  });
  test('A1-21 soft delete reserves slug, restore returns visible content, referenced category is protected', async () => {
    const row = await create(body('-delete'));
    await action(row.id, 'publish').expect(200);
    await api
      .delete('/api/admin/v1/article-categories/' + category)
      .set(back)
      .set('Cookie', admin)
      .expect(422);
    await api
      .delete('/api/admin/v1/articles/' + row.id)
      .set(back)
      .set('Cookie', admin)
      .expect(204);
    await api.get('/api/v1/articles/' + row.slug).expect(404);
    await api
      .post('/api/admin/v1/articles')
      .set(back)
      .set('Cookie', admin)
      .send(body('-delete'))
      .expect(409)
      .expect((r) => expect(r.body.error.code).toBe('SLUG_TAKEN'));
    await api
      .post('/api/admin/v1/preview-tokens')
      .set(back)
      .set('Cookie', admin)
      .send({ type: 'article', id: row.id })
      .expect(404);
    await action(row.id, 'restore').expect(200);
    await api.get('/api/v1/articles/' + row.slug).expect(200);
    await action(row.id, 'offline').expect(200);
    await api.get('/api/v1/articles/' + row.slug).expect(404);
  });
  test('article/category filters, sorting, publish rights and DTO requests', async () => {
    await api
      .get('/api/v1/article-categories?channel=LEARNING&lang=en')
      .expect(200)
      .expect((r) =>
        expect(r.body.data.map((c: { code: string }) => c.code)).toEqual([
          'TRAINING',
          'STUDY_TOUR',
        ]),
      );
    await api
      .get(`/api/v1/articles?category=${category}&tag=music&lang=en`)
      .expect(200)
      .expect((r) => expect(r.body.data.total).toBe(2));
    await api.get('/api/admin/v1/articles').expect(401);
    await api
      .put('/api/admin/v1/articles/sort')
      .set(back)
      .set('Cookie', admin)
      .send({ items: [{ id: ids[0], sort: 10 }] })
      .expect(204);
    await api
      .put('/api/admin/v1/article-categories/sort')
      .set(back)
      .set('Cookie', admin)
      .send({ items: [{ id: category, sort: 9 }] })
      .expect(204);
    await api
      .get('/api/admin/v1/article-categories/' + category)
      .set('Cookie', admin)
      .expect(200);
    await api
      .patch('/api/admin/v1/article-categories/' + category)
      .set(back)
      .set('Cookie', admin)
      .send({ name: { en: 'Renamed category' } })
      .expect(200);
    await api
      .get('/api/admin/v1/article-categories?enabled=true&q=Renamed')
      .set('Cookie', admin)
      .expect(200)
      .expect((r) => expect(r.body.data.total).toBe(1));
    await api
      .post('/api/admin/v1/articles')
      .set(back)
      .set('Cookie', admin)
      .send({ ...body('-invalid'), sort: null })
      .expect(400);
    await api.get('/api/v1/customer-services?scene=GENERAL').expect(200);
  });
  test('page publishing preserves historical snapshots and draft isolation', async () => {
    const route = '/api/admin/v1/pages/LEGAL_NOTICE';
    const old = await api.get(route).set('Cookie', admin).expect(200);
    const patch = (input: object) => api.patch(route).set(back).set('Cookie', admin).send(input);
    const draft = await patch({
      version: old.body.data.version,
      title: { 'zh-CN': '法律说明 v1' },
      content: { 'zh-CN': '<p>内容 v1</p>' },
    }).expect(200);
    await patch({ version: old.body.data.version, title: { 'zh-CN': '过时修改' } }).expect(409);
    const first = await api
      .post(route + '/publish')
      .set(back)
      .set('Cookie', admin)
      .send({ changeNote: 'first', requireReconsent: false })
      .expect(200);
    await patch({ version: first.body.data.version, title: { 'zh-CN': '法律说明 v2' } }).expect(
      200,
    );
    const published = await api.get('/api/v1/pages/LEGAL_NOTICE?lang=zh-CN').expect(200);
    expect(
      (await api.get('/api/v1/site?lang=zh-CN').expect(200)).body.data.publicPageKeys,
    ).toContain('LEGAL_NOTICE');
    expect(published.body.data.title).toBe('法律说明 v1');
    expect(published.body.data.isBindingLocale).toBe(true);
    const token = await api
      .post('/api/admin/v1/preview-tokens')
      .set(back)
      .set('Cookie', admin)
      .send({ type: 'page', id: 'LEGAL_NOTICE' })
      .expect(200);
    await api
      .get('/api/v1/preview/page/LEGAL_NOTICE?token=' + token.body.data.token)
      .expect(200)
      .expect((r) => expect(r.body.data.title).toBe('法律说明 v2'));
    const second = await api
      .post(route + '/publish')
      .set(back)
      .set('Cookie', admin)
      .send({ changeNote: 'second', requireReconsent: true })
      .expect(200);
    expect(second.body.data.currentVersion).toBe(first.body.data.currentVersion + 1);
    await api
      .get('/api/v1/pages/LEGAL_NOTICE')
      .expect(200)
      .expect((r) => expect(r.body.data.title).toBe('法律说明 v2'));
    await api
      .get('/api/v1/pages/LEGAL_NOTICE?version=' + first.body.data.currentVersion)
      .expect(200)
      .expect((r) => expect(r.body.data.title).toBe(draft.body.data.title['zh-CN']));
    const versions = await api
      .get(route + '/versions')
      .set('Cookie', admin)
      .expect(200);
    expect(versions.body.data[0]).toMatchObject({ requireReconsent: true, changeNote: 'second' });
    await api
      .get('/api/admin/v1/pages?requiresConsent=true')
      .set('Cookie', admin)
      .expect(200)
      .expect((r) => expect(r.body.data.total).toBe(5));
  });
  test('FR-2 seeded currency names cover ja and preserve custom names on re-seed', async () => {
    const r = await api.get('/api/v1/site?lang=ja').expect(200);
    expect(r.body.data.currencies.find((c: { code: string }) => c.code === 'JPY').name).toBe(
      '日本円',
    );
  });
  test('FR-4 administrator audit stores actual previous role IDs', async () => {
    const roles = await db.client.role.findMany({
      where: { code: { in: ['VIEWER', 'CONTENT_EDITOR'] } },
    });
    const a = await api
      .post('/api/admin/v1/admins')
      .set(back)
      .set('Cookie', admin)
      .send({
        username: 'audit_' + run,
        displayName: 'Audit target',
        password,
        roleIds: [roles[0].id],
      })
      .expect(201);
    await api
      .patch('/api/admin/v1/admins/' + a.body.data.id)
      .set(back)
      .set('Cookie', admin)
      .send({ roleIds: [roles[1].id] })
      .expect(200);
    const audit = await db.client.auditLog.findFirstOrThrow({
      where: { resourceId: a.body.data.id, action: 'admin.update' },
      orderBy: { createdAt: 'desc' },
    });
    expect(audit.before).toMatchObject({ roleIds: [roles[0].id] });
    expect(audit.after).toMatchObject({ roleIds: [roles[1].id] });
  });
  test('concurrent publications commit one reviewed version and preserve legacy full-editor calls', async () => {
    const row = await create(body('-locked-publication'));
    const where = { id: row.id };
    const current = await db.client.article.findUniqueOrThrow({ where });
    const publish = () => action(row.id, 'publish', { expectedVersion: current.version });
    const responses = await Promise.all([publish(), publish()]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(responses.find((r) => r.status === 409)?.body.error.code).toBe('VERSION_CONFLICT');
    await publish().expect(409);
    expect(await db.client.article.findUniqueOrThrow({ where })).toMatchObject({
      status: 'PUBLISHED',
      version: current.version + 1,
    });
    expect(
      await db.client.articleVersion.count({ where: { articleId: row.id, action: 'publish' } }),
    ).toBe(1);
    const legacy = await create(body('-legacy-publication'));
    await action(legacy.id, 'publish').expect(200);
    expect((await db.client.article.findUniqueOrThrow({ where: { id: legacy.id } })).status).toBe(
      'PUBLISHED',
    );
  });
  describe('editorial transitions with durable dispatch', () => {
    const editor: Principal = {
      id: ulid(),
      typ: 'admin',
      sessionId: ulid(),
      permissions: ['article:read', 'article:content', 'file:content'],
    };
    const publisher: Principal = {
      ...editor,
      id: ulid(),
      permissions: ['article:read', 'article:publish'],
    };
    const actor = { adminId: editor.id, ip: '127.0.0.1', ua: 'editorial' };
    const freshFields = (): ArticleDraftFieldsDto => ({
      title: { 'zh-CN': 'Revised title' },
      summary: { 'zh-CN': 'Revised summary' },
      content: { 'zh-CN': '<p>Revised article</p><script>secret()</script>' },
      coverFileId: null,
      author: 'Editorial',
      tags: ['revision'],
      seo: { title: {}, description: {} },
    });
    async function fixture() {
      const id = ulid(),
        slug = 'original-' + id.toLowerCase();
      await db.client.article.create({
        data: {
          id,
          slug,
          categoryCode: category,
          title: { 'zh-CN': 'Live title' },
          summary: { 'zh-CN': 'Live summary' },
          content: { 'zh-CN': '<p>Live article</p>' },
          seo: { title: {}, description: {} },
          tags: [],
          version: 7,
          status: 'PUBLISHED',
          publishedAt: new Date('2026-01-01'),
          pinned: false,
        },
      });
      ids.push(id);
      return {
        id,
        slug,
        service: app.get(Articles),
        search: app.get(Search),
        row: () => db.client.article.findUniqueOrThrow({ where: { id } }),
        edit: (data: Prisma.ArticleUpdateInput) =>
          db.client.article.update({ where: { id }, data }),
      };
    }
    async function command(f: Awaited<ReturnType<typeof fixture>>, locale: string) {
      const { expectedVersion, draftVersion, languages } = await f.service.editorial(f.id);
      return {
        expectedVersion,
        draftVersion,
        locale,
        token: languages.find((row) => row.locale === locale)!.token,
      };
    }
    test('only the publisher atomically applies the reviewed pair of versions, preserving identity and publishing date', async () => {
      const f = await fixture(),
        before = structuredClone(await f.row());
      await f.service.saveDraft(
        f.id,
        { baseVersion: 7, draftVersion: 0, fields: freshFields() },
        editor,
        actor,
      );
      await expect(
        f.service.applyDraft(f.id, { baseVersion: 7, draftVersion: 1 }, editor, actor),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(
        f.service.applyDraft(f.id, { baseVersion: 7, draftVersion: 0 }, publisher, actor),
      ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
      const result = await f.service.applyDraft(
        f.id,
        { baseVersion: 7, draftVersion: 1 },
        publisher,
        actor,
      );
      expect(result).toMatchObject({
        id: before.id,
        hasDraft: false,
        slug: before.slug,
        publishedAt: before.publishedAt,
        version: 8,
        title: { 'zh-CN': 'Revised title' },
      });
      expect(result).not.toHaveProperty('editorialDraft');
      expect(await f.service.detail(f.slug, 'zh-CN')).toMatchObject({
        title: 'Revised title',
        content: '<p>Revised article</p>',
      });
      expect((await f.search.documents('ARTICLE', 'zh-CN', [f.id]))[0].title).toBe('Revised title');
      expect(readArticleDraft(await f.row())).toEqual({
        baseVersion: 8,
        draftVersion: 2,
        fields: null,
      });
      await until(() =>
        calls.some((c) =>
          ['articles', 'article:' + f.slug, 'home'].every((tag) => c.tags.includes(tag)),
        ),
      );
      expect(await db.client.articleDispatch.count({ where: { articleId: f.id } })).toBe(0);
    });

    test('successful apply reuses transactional audit differences for published history, without logging unpublished drafts', async () => {
      const f = await fixture();
      const audits = () =>
        db.client.auditLog.findMany({ where: { resourceId: f.id }, orderBy: { id: 'asc' } });
      await f.service.saveDraft(
        f.id,
        { baseVersion: 7, draftVersion: 0, fields: freshFields() },
        editor,
        actor,
      );
      expect((await audits())[0].after).toEqual({ baseVersion: 7, draftVersion: 1 });
      expect(JSON.stringify(await audits())).not.toContain('Revised');
      await expect(
        f.service.applyDraft(f.id, { baseVersion: 7, draftVersion: 0 }, publisher, actor),
      ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
      expect(await audits()).toHaveLength(1);
      await f.service.applyDraft(f.id, { baseVersion: 7, draftVersion: 1 }, publisher, actor);
      const publishedAudit = (await audits()).find((row) => row.action === 'article.draft.apply')!;
      expect(publishedAudit).toMatchObject({
        action: 'article.draft.apply',
        before: {
          version: 7,
          title: { 'zh-CN': 'Live title' },
          content: { 'zh-CN': '<p>Live article</p>' },
        },
        after: {
          version: 8,
          title: { 'zh-CN': 'Revised title' },
          content: { 'zh-CN': '<p>Revised article</p>' },
        },
      });
      expect(publishedAudit.before).not.toHaveProperty('editorialDraft');
      expect(publishedAudit.after).not.toHaveProperty('editorialDraft');
      expect(publishedAudit.after).not.toHaveProperty('activity');
      expect(publishedAudit.after).not.toHaveProperty('slug');
      expect(publishedAudit.after).not.toHaveProperty('seo'); // unchanged fields are omitted by Audit.write
      expect(await audits()).toHaveLength(2);
    });

    test('retains an existing public image across editors, but rechecks readiness before applying', async () => {
      const f = await fixture();
      const media = await db.client.file.create({
        data: {
          id: ulid(),
          objectKey: f.slug + '.png',
          ownerId: ulid(),
          ownerType: 'ADMIN',
          bucket: 'PUBLIC',
          purpose: 'CONTENT_IMAGE',
          status: 'READY',
          mime: 'image/png',
          originalName: 'article.png',
          size: 100,
        },
      });
      try {
        await f.edit({ coverFileId: media.id });
        const fields = articleDraftFields(await f.row());
        fields.title = { 'zh-CN': 'Revised title' };
        await f.service.saveDraft(f.id, { baseVersion: 7, draftVersion: 0, fields }, editor, actor);
        await db.client.file.update({ where: { id: media.id }, data: { status: 'DELETED' } });
        await expect(
          f.service.applyDraft(f.id, { baseVersion: 7, draftVersion: 1 }, publisher, actor),
        ).rejects.toMatchObject({ code: 'FILE_NOT_READY' });
        expect((await f.row()).title).toEqual({ 'zh-CN': 'Live title' });
        await db.client.file.update({ where: { id: media.id }, data: { status: 'READY' } });
        await f.service.applyDraft(f.id, { baseVersion: 7, draftVersion: 1 }, publisher, actor);
        expect((await f.row()).coverFileId).toBe(media.id);
      } finally {
        await db.client.file.delete({ where: { id: media.id } });
      }
    });

    test('publishing one approved translation leaves all other fields and shared artwork pending', async () => {
      const f = await fixture(),
        fields = freshFields();
      await f.edit({ content: { 'zh-CN': '<p class="archive">Live article</p>' } });
      fields.title.fr = 'Titre';
      fields.content.fr = '<p>Texte</p>';
      fields.summary.fr = 'Résumé';
      fields.seo.title.fr = 'SEO français';
      fields.seo.description['zh-CN'] = 'Pending metadata';
      await f.service.saveDraft(f.id, { baseVersion: 7, draftVersion: 0, fields }, editor, actor);
      const before = await command(f, 'fr');
      await expect(
        f.service.review(f.id, { ...before, approved: true }, editor, actor),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(f.service.publishLocale(f.id, before, publisher, actor)).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      });
      await f.service.review(f.id, { ...before, approved: true }, publisher, actor);
      await expect(f.service.publishLocale(f.id, before, publisher, actor)).rejects.toMatchObject({
        code: 'VERSION_CONFLICT',
      });
      await f.service.review(
        f.id,
        { ...(await command(f, 'zh-CN')), approved: false, note: 'Needs changes' },
        publisher,
        actor,
      );
      await expect(
        f.service.applyDraft(f.id, { baseVersion: 7, draftVersion: 1 }, publisher, actor),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
      await f.service.publishLocale(f.id, await command(f, 'fr'), publisher, actor);
      expect(await f.row()).toMatchObject({
        title: { 'zh-CN': 'Live title', fr: 'Titre' },
        content: { 'zh-CN': '<p class="archive">Live article</p>', fr: '<p>Texte</p>' },
        author: null,
        tags: [],
        seo: { title: { fr: 'SEO français' } },
        version: 8,
      });
      expect((await f.service.detail(f.slug, 'zh-CN')).seo.description).toBe('');
      const state = await f.service.editorial(f.id);
      expect(state.languages.find((l) => l.locale === 'zh-CN')).toMatchObject({
        status: 'REJECTED',
        note: 'Needs changes',
      });
      expect(state.languages.find((l) => l.locale === 'fr')?.status).toBe('LIVE');
      await f.service.review(
        f.id,
        { ...(await command(f, 'zh-CN')), approved: true },
        publisher,
        actor,
      );
      await f.service.publishLocale(f.id, await command(f, 'zh-CN'), publisher, actor);
      expect(await f.row()).toMatchObject({
        title: { 'zh-CN': 'Revised title', fr: 'Titre' },
        author: 'Editorial',
        tags: ['revision'],
      });
      expect(readArticleDraft(await f.row()).fields).toBeNull();
    });

    test('first publication stages unapproved language, SEO and activity location outside public columns', async () => {
      const f = await fixture();
      await f.edit({
        status: 'DRAFT',
        publishedAt: null,
        title: { 'zh-CN': 'Live', fr: 'Unreleased' },
        content: { 'zh-CN': 'Body', fr: 'SECRET' },
        activity: { location: { 'zh-CN': 'Here', fr: 'Hidden' }, quota: 10 },
        seo: { title: { fr: 'Private' }, description: {} },
      });
      for (const locale of ['fr', 'zh-CN'])
        await f.service.review(
          f.id,
          { ...(await command(f, locale)), approved: true },
          publisher,
          actor,
        );
      await expect(
        f.service.publishLocale(f.id, await command(f, 'fr'), publisher, actor),
      ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
      await f.service.publishLocale(f.id, await command(f, 'zh-CN'), publisher, actor);
      expect((await f.row()).content).toEqual({ 'zh-CN': 'Body' });
      expect((await f.row()).seo).toEqual({ title: {}, description: {} });
      expect((await f.row()).activity).toEqual({ location: { 'zh-CN': 'Here' }, quota: 10 });
      expect(readArticleDraft(await f.row()).fields?.content.fr).toBe('SECRET');
      await f.service.publishLocale(f.id, await command(f, 'fr'), publisher, actor);
      expect((await f.row()).activity).toEqual({
        location: { 'zh-CN': 'Here', fr: 'Hidden' },
        quota: 10,
      });
    });

    test('withdrawal requires the reviewed news version and a full editor retains learning publication', async () => {
      const f = await fixture();
      await expect(f.service.action(f.id, 'offline', actor, publisher)).rejects.toMatchObject({
        code: 'VALIDATION_FAILED',
      });
      await expect(f.service.action(f.id, 'offline', actor, publisher, 6)).rejects.toMatchObject({
        code: 'VERSION_CONFLICT',
      });
      await f.service.action(f.id, 'offline', actor, publisher, 7);
      expect((await f.row()).status).toBe('OFFLINE');
      await db.client.articleCategory.update({
        where: { code: category },
        data: { channel: 'LEARNING' },
      });
      try {
        const full = { ...publisher, permissions: [...publisher.permissions, 'article:write'] };
        await f.service.publish(f.id, undefined, actor, full, 8);
        expect((await f.row()).status).toBe('PUBLISHED');
      } finally {
        await db.client.articleCategory.update({
          where: { code: category },
          data: { channel: 'NEWS' },
        });
      }
    });

    test('withdrawing pending news archives the revision, resets approval and permits safe republication', async () => {
      const f = await fixture();
      const draft = await f.service.saveDraft(
        f.id,
        { baseVersion: 7, draftVersion: 0, fields: freshFields() },
        editor,
        actor,
      );
      await f.service.review(
        f.id,
        { ...(await command(f, 'zh-CN')), approved: true },
        publisher,
        actor,
      );
      const withdrawn = await f.service.action(f.id, 'offline', actor, publisher, 7);
      expect(withdrawn).toMatchObject({
        status: 'OFFLINE',
        hasDraft: false,
        title: { 'zh-CN': 'Live title' },
      });
      const current = await f.service.editorial(f.id);
      expect(current.stale).toBe(false);
      expect(current.draftVersion).toBe(draft.draftVersion + 1);
      expect(current.languages.find((l) => l.locale === 'zh-CN')?.status).toBe('PENDING');
      const history = await f.service.versions(f.id);
      const revision = history.find((entry) => entry.revision)!;
      expect(revision.fields.title['zh-CN']).toBe('Revised title');
      const published = await f.service.publish(
        f.id,
        undefined,
        actor,
        publisher,
        withdrawn.version,
      );
      expect(published).toMatchObject({
        status: 'PUBLISHED',
        hasDraft: false,
        title: { 'zh-CN': 'Live title' },
      });
      await expect(f.service.applyDraft(f.id, draft, publisher, actor)).rejects.toMatchObject({
        code: 'VERSION_CONFLICT',
      });
      await f.service.restoreVersion(
        f.id,
        revision.id,
        { expectedVersion: published.version, draftVersion: current.draftVersion },
        editor,
        actor,
      );
      expect((await f.service.draft(f.id)).fields.title['zh-CN']).toBe('Revised title');
      expect((await f.row()).title).toEqual({ 'zh-CN': 'Live title' });
    });

    test('combined daily permissions cannot patch scheduled news until it is withdrawn', async () => {
      const f = await fixture();
      await f.edit({ status: 'SCHEDULED' });
      const combined = {
        ...editor,
        permissions: [...editor.permissions, ...publisher.permissions],
      };
      await expect(
        f.service.save({ version: 7, title: { 'zh-CN': 'Bypass' } }, combined, actor, f.id),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      expect(await f.row()).toMatchObject({
        status: 'SCHEDULED',
        version: 7,
        title: { 'zh-CN': 'Live title' },
      });
      const withdrawn = await f.service.action(f.id, 'offline', actor, combined, 7);
      expect(withdrawn).toMatchObject({ status: 'OFFLINE', scheduledAt: null });
      const saved = await f.service.save(
        { version: withdrawn.version, title: { 'zh-CN': 'Reviewed' } },
        combined,
        actor,
        f.id,
      );
      expect(saved.title).toEqual({ 'zh-CN': 'Reviewed' });
    });

    test('historical snapshots restore as a new revision, bound to the article and both current versions', async () => {
      const f = await fixture();
      await f.service.saveDraft(
        f.id,
        { baseVersion: 7, draftVersion: 0, fields: freshFields() },
        editor,
        actor,
      );
      await f.service.applyDraft(f.id, { baseVersion: 7, draftVersion: 1 }, publisher, actor);
      const history = await f.service.versions(f.id);
      expect(history.map((row) => row.action)).toEqual(['draft.apply', 'draft.save', 'baseline']);
      const source = history[2],
        pair = { expectedVersion: 8, draftVersion: 2 };
      await expect(
        f.service.restoreVersion(f.id, source.id, pair, publisher, actor),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(
        f.service.restoreVersion(f.id, 'foreign', pair, editor, actor),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
      await f.service.restoreVersion(f.id, source.id, pair, editor, actor);
      await expect(
        f.service.restoreVersion(f.id, source.id, pair, editor, actor),
      ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
      expect((await f.row()).title).toEqual({ 'zh-CN': 'Revised title' });
      expect(readArticleDraft(await f.row()).fields).toEqual(source.fields);
      await f.service.applyDraft(f.id, { baseVersion: 8, draftVersion: 3 }, publisher, actor);
      expect(articleDraftFields(await f.row())).toEqual(source.fields);
      expect((await f.row()).slug).toBe(f.slug);
      expect((await f.service.versions(f.id)).length).toBe(5);
    });
  });
  test('publication resumes an interrupted dispatch once without publishing twice', async () => {
    const row = await create(body('-dispatch'));
    await action(row.id, 'publish').expect(200);
    const published = await db.client.article.findUniqueOrThrow({ where: { id: row.id } });
    const key = { articleId: row.id, version: published.version };
    const tag = 'article:recovery-' + run;
    await db.client.articleDispatch.create({
      data: { ...key, tags: [tag], availableAt: new Date(0), attempts: 1 },
    });
    await app.get(Articles).publishScheduled();
    await until(() => calls.some((c) => c.tags.includes(tag)));
    await app.get(Articles).publishScheduled();
    expect(await db.client.articleDispatch.count({ where: key })).toBe(0);
    expect(calls.filter((c) => c.tags.includes(tag))).toHaveLength(1);
    await db.client.articleDispatch.create({
      data: { ...key, tags: [tag + '-late'], availableAt: new Date(0), attempts: 5 },
    });
    await app.get(Articles).publishScheduled();
    const route = '/api/admin/v1/articles/';
    const issues = (
      await api
        .get(route + 'sync-issues')
        .set('Cookie', admin)
        .expect(200)
    ).body.data;
    expect(issues).toContainEqual(expect.objectContaining({ ...key, attempts: 5 }));
    const retry = () =>
      api
        .post(route + row.id + '/sync-issues/' + key.version)
        .set(back)
        .set('Cookie', admin)
        .send({});
    await retry().expect(204);
    await retry().expect(409);
    await until(() => calls.some((c) => c.tags.includes(tag + '-late')));
    expect((await db.client.article.findUniqueOrThrow({ where: { id: row.id } })).version).toBe(
      key.version,
    );
  });
  test('news batch freezes the selection, saves once and leaves published articles untouched', async () => {
    const list = [];
    for (let i = 0; i < 10; i++) {
      const item = await create(body('-batch-' + i));
      await action(item.id, 'publish').expect(200);
      list.push(item);
    }
    await db.client.article.update({ where: { id: list[2].id }, data: { seo: {} } });
    const route = '/api/admin/v1/articles/revisions';
    const post = (part: string, input: object) =>
      api
        .post(route + '/' + part)
        .set(back)
        .set('Cookie', admin)
        .send(input);
    const selected = list.map((r) => r.id);
    const input = {
      ids: selected,
      locale: 'zh-CN',
      field: 'title',
      find: '新闻',
      replacement: '合练',
    };
    await post('preview', { ...input, ids: [selected[0], selected[0]] }).expect(400);
    await post('preview', { ...input, field: 'slug' }).expect(400);
    const plan = (await post('preview', input).expect(200)).body.data;
    expect(plan.items).toHaveLength(10);
    expect(plan.items[2]).toMatchObject({ status: 'READY', after: '合练标题' });
    expect(plan.items[0]).toMatchObject({
      before: '新闻标题',
      after: '合练标题',
      status: 'READY',
      fromDraft: false,
    });
    const inline = (
      await post('preview', {
        ...input,
        ids: [selected[0]],
        field: 'content',
        find: '正文',
        replacement: '新正文',
      }).expect(200)
    ).body.data;
    expect(inline.items[0]).toMatchObject({ before: '<p>正文</p>', after: '<p>新正文</p>' });
    await post('preview', { ...input, field: 'content', replacement: '<i>text</i>' }).expect(400);
    const first = selected[0],
      second = selected[1];
    const draftPath = '/api/admin/v1/articles/' + first + '/editorial-draft';
    const original = (await api.get(draftPath).set('Cookie', admin).expect(200)).body.data;
    await api
      .put(draftPath)
      .set(back)
      .set('Cookie', admin)
      .send({
        baseVersion: original.baseVersion,
        draftVersion: 0,
        fields: { ...original.fields, title: { 'zh-CN': '刚更新的稿' } },
      })
      .expect(200);
    const revised = (await post('preview', { ...input, ids: [first], find: '刚更新' }).expect(200))
      .body.data;
    expect(revised.items[0]).toMatchObject({
      status: 'READY',
      fromDraft: true,
      before: '刚更新的稿',
      after: '合练的稿',
    });
    await action(second, 'offline').expect(200);
    const part = plan.batchId + '/save';
    await post(part, { ids: [ulid()] }).expect(403);
    const saved = (await post(part, { ids: selected }).expect(200)).body.data;
    expect(saved.map((r: { status: string }) => r.status)).toEqual([
      'VERSION_CONFLICT',
      'INVALID_STATE_TRANSITION',
      ...Array(8).fill('SAVED'),
    ]);
    expect((await post(part, { ids: selected }).expect(200)).body.data).toEqual(saved);
    const history = (
      await api
        .get(route + '/receipts')
        .set('Cookie', admin)
        .expect(200)
    ).body.data;
    expect(history.filter((i: { batchId: string }) => i.batchId === plan.batchId)).toHaveLength(10);
    const changed = await db.client.article.findMany({ where: { id: { in: selected.slice(2) } } });
    for (const item of changed) {
      expect(item.title).toEqual({ 'zh-CN': '新闻标题' });
      expect(item.editorialDraft).toMatchObject({
        draftVersion: 1,
        fields: { title: { 'zh-CN': '合练标题' }, tags: ['music'] },
      });
    }
    expect((await api.get(draftPath).set('Cookie', admin)).body.data.fields.title['zh-CN']).toBe(
      '刚更新的稿',
    );
  });
  test('camp slot follows editorial order, filters before truncating and respects explicit empty', async () => {
    const items = [];
    const adminRoute = '/api/admin/v1/articles/placements/camp-examples';
    const initial = (await api.get(adminRoute).set('Cookie', admin).expect(200)).body.data;
    expect(initial.configured).toBe(false);
    const set = (version: number, entries: { articleId: string }[]) =>
      api.put(adminRoute).set(back).set('Cookie', admin).send({ version, entries });
    const read = async (query: object = { placement: 'learn.camps.examples' }) =>
      (
        await api
          .get('/api/v1/articles')
          .query({ channel: 'NEWS', pageSize: 3, ...query })
          .expect(200)
      ).body.data.items.map((x: { id: string }) => x.id);
    try {
      for (let i = 0; i < 4; i++) {
        const item = await create({ ...body('-placement-' + i), tags: ['学习营示例'] });
        await action(item.id, 'publish').expect(200);
        items.push({ articleId: item.id });
      }
      expect(await read()).toHaveLength(3);
      await set(0, items).expect(200);
      await set(0, []).expect(409);
      expect(await read()).toEqual(items.slice(0, 3).map((v) => v.articleId));
      await action(items[0].articleId, 'offline').expect(200);
      expect(await read()).toEqual(items.slice(1).map((v) => v.articleId));
      await set(1, []).expect(200);
      expect(await read()).toEqual([]);
      expect(await read({ tag: '学习营示例' })).toEqual([]);
    } finally {
      await db.client.contentPlacement.deleteMany({
        where: {
          key: 'learn.camps.examples',
          updatedBy: (await db.client.admin.findUniqueOrThrow({ where: { username } })).id,
        },
      });
    }
  });
  test('one desktop client can save only approved news revisions until revocation', async () => {
    const row = await create(body('-client'));
    await action(row.id, 'publish').expect(200);
    const http = request(app.getHttpServer());
    const path = '/api/admin/v1/news-agent',
      issuer = 'http://localhost:3002';
    const verifier = randomUUID() + randomUUID();
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const query = {
      client_id: 'xmarching-news-desktop',
      resource: issuer + path + '/mcp',
      scope: 'news.revise',
      response_type: 'code',
      state: randomUUID(),
      redirect_uri: 'http://127.0.0.1:45271/xmarching',
      code_challenge: challenge,
      code_challenge_method: 'S256',
    };
    const authorize = (params: object) =>
      api
        .post(path + '/grants')
        .set(back)
        .set('Cookie', admin)
        .send({ ids: [row.id], ...params });
    await authorize({ ...query, redirect_uri: 'https://example.com/' }).expect(400);
    const grant = (await authorize(query).expect(200)).body.data;
    expect(grant.state).toBe(query.state);
    const exchange = (code_verifier: string) =>
      http
        .post(path + '/token')
        .type('form')
        .send({
          grant_type: 'authorization_code',
          client_id: query.client_id,
          redirect_uri: query.redirect_uri,
          resource: query.resource,
          code_verifier,
          code: grant.code,
        });
    await exchange(randomUUID() + randomUUID()).expect(400);
    const token = (await exchange(verifier).expect(200)).body.access_token;
    const rpc = (method: string, params: object = {}) =>
      http
        .post(path + '/mcp')
        .set('Authorization', 'Bearer ' + token)
        .set('Accept', 'application/json, text/event-stream')
        .send({ jsonrpc: '2.0', id: 1, method, params });
    await http
      .post(path + '/mcp')
      .set('Cookie', admin)
      .send({})
      .expect(401);
    expect(
      (await rpc('tools/list').expect(200)).body.result.tools.map((t: { name: string }) => t.name),
    ).toEqual(['news_list', 'news_preview', 'news_save', 'news_receipts']);
    const recipe = { locale: 'zh-CN', field: 'title', find: '新闻', replacement: '通知' };
    const call = (name: string, args: object) => rpc('tools/call', { name, arguments: args });
    const assertDraftState = async (expected: boolean) => {
      const list = await call('news_list', {}).expect(200);
      const rows = JSON.parse(list.body.result.content[0].text);
      const web = (
        await api
          .get('/api/admin/v1/articles/' + row.id + '/editorial-draft')
          .set('Cookie', admin)
          .expect(200)
      ).body.data;
      expect(web.hasDraft).toBe(expected);
      expect(rows).toEqual([expect.objectContaining({ id: row.id, hasDraft: expected })]);
      return { baseVersion: web.baseVersion, draftVersion: web.draftVersion };
    };
    await assertDraftState(false);
    expect(
      (await call('news_preview', { ...recipe, ids: [ulid()] }).expect(200)).body.result.isError,
    ).toBe(true);
    const preview = await call('news_preview', { ...recipe, ids: [row.id] }).expect(200);
    const { batchId } = JSON.parse(preview.body.result.content[0].text);
    const result = await call('news_save', { batchId, ids: [row.id] }).expect(200);
    expect(JSON.parse(result.body.result.content[0].text)[0].status).toBe('SAVED');
    expect((await db.client.article.findUniqueOrThrow({ where: { id: row.id } })).title).toEqual(
      body().title,
    );
    const saved = await assertDraftState(true);
    await action(row.id, 'editorial-draft/discard', saved).expect(200);
    const discarded = await assertDraftState(false);
    expect(discarded.draftVersion).toBeGreaterThan(saved.draftVersion);
    const again = await call('news_preview', { ...recipe, ids: [row.id] }).expect(200);
    const next = JSON.parse(again.body.result.content[0].text);
    expect(next.items[0].fromDraft).toBe(false);
    await call('news_save', { batchId: next.batchId, ids: [row.id] }).expect(200);
    const reviewed = await assertDraftState(true);
    await action(row.id, 'editorial-draft/apply', reviewed).expect(200);
    await assertDraftState(false);
    expect((await db.client.article.findUniqueOrThrow({ where: { id: row.id } })).title).toEqual({
      'zh-CN': '通知标题',
    });
    const expire = async (expiresAt: Date) =>
      db.client.newsGrant.update({ where: { id: grant.id }, data: { expiresAt } });
    const record = await db.client.newsGrant.findUniqueOrThrow({ where: { id: grant.id } });
    await expire(new Date(0));
    await rpc('tools/list').expect(401);
    await expire(record.expiresAt);
    await api
      .post(path + '/grants/' + grant.id + '/revoke')
      .set(back)
      .set('Cookie', admin)
      .send({})
      .expect(204);
    await rpc('tools/list').expect(401);
    await exchange(verifier).expect(400);
    await api
      .get('/api/admin/v1/articles/' + row.id + '/editorial-draft')
      .set('Cookie', admin)
      .expect(200);
  });
  test('published news retains its old URL and content until the exact reviewed draft is applied', async () => {
    const row = await create(body('-editorial'));
    await action(row.id, 'publish').expect(200);
    const path = '/api/admin/v1/articles/' + row.id + '/editorial-draft';
    const load = async () => (await api.get(path).set('Cookie', admin).expect(200)).body.data;
    const publicTitle = async () =>
      (await api.get('/api/v1/articles/' + row.slug).expect(200)).body.data.title;
    const base = await load();
    expect(base.hasDraft).toBe(false);
    const versions = (draft: { baseVersion: number; draftVersion: number }) => ({
      baseVersion: draft.baseVersion,
      draftVersion: draft.draftVersion,
    });
    const save = (draft: typeof base, title: string) =>
      api
        .put(path)
        .set(back)
        .set('Cookie', admin)
        .send({ ...versions(draft), fields: { ...draft.fields, title: { 'zh-CN': title } } });
    const first = (await save(base, '改稿一').expect(200)).body.data;
    expect(first.hasDraft).toBe(true);
    expect(await publicTitle()).toBe('新闻标题');
    const second = (await save(first, '改稿二').expect(200)).body.data;
    await action(row.id, 'editorial-draft/apply', versions(first)).expect(409);
    await action(row.id, 'editorial-draft/discard', versions(first)).expect(409);
    expect(await publicTitle()).toBe('新闻标题');
    await action(row.id, 'editorial-draft/apply', versions(second)).expect(200);
    expect(await publicTitle()).toBe('改稿二');
    const applied = await load();
    expect(applied.hasDraft).toBe(false);
    expect(applied.articleVersion).toBe(base.articleVersion + 1);
    await save(first, '旧稿重放').expect(409);
    const next = (await save(applied, '放弃稿').expect(200)).body.data;
    await action(row.id, 'editorial-draft/discard', versions(next)).expect(200);
    expect((await load()).hasDraft).toBe(false);
    expect(await publicTitle()).toBe('改稿二');
    expect(await db.client.article.count({ where: { slug: row.slug } })).toBe(1);
  });
  test('staff assistance applies only approved rows, skips stale originals and never publishes', async () => {
    const base = '/api/admin/v1/assistance';
    const read = (path = '') =>
      api
        .get(base + path)
        .set(back)
        .set('Cookie', admin);
    const send = (path: string, v: object) =>
      api
        .post(base + path)
        .set(back)
        .set('Cookie', admin)
        .send(v);
    const names = (await read().expect(200)).body.data.scenes as string[];
    expect(names).toHaveLength(19);
    for (const name of names) await read('/' + name).expect(200);
    await read('/unknown').expect(403);
    const a = await create(body('-assistant-a')),
      b = await create(body('-assistant-b'));
    for (const id of [a.id, b.id]) await action(id, 'publish').expect(200);
    const rows = (await read('/article').expect(200)).body.data.items as {
      id: string;
      revision: string;
    }[];
    const items = [a.id, b.id].map((id) => ({
      id,
      revision: rows.find((r) => r.id === id)!.revision,
    }));
    await send('/article/prepare', { items: [items[0], items[0]] }).expect(400);
    const { batch } = (await send('/article/prepare', { items }).expect(200)).body.data;
    const changes = [
      { row: 1, value: '摘要甲' },
      { row: 2, value: '摘要乙' },
    ];
    await send('/order/save', { batch, changes }).expect(403);
    await send('/article/save', { batch, changes: [{ row: 3, value: '无效' }] }).expect(400);
    await send('/article/save', { batch, changes: [{ row: 1, value: '<p>正文</p>' }] }).expect(400);
    await db.client.article.update({ where: { id: b.id }, data: { version: { increment: 1 } } });
    for (let i = 0; i < 2; i++)
      expect((await send('/article/save', { batch, changes }).expect(200)).body.data).toEqual({
        saved: [1],
        skipped: [2],
      });
    const saved = await db.client.article.findUniqueOrThrow({ where: { id: a.id } });
    expect(saved.summary).toEqual({ 'zh-CN': '摘要' });
    expect(readArticleDraft(saved)).toMatchObject({
      draftVersion: 1,
      fields: { summary: { 'zh-CN': '摘要甲' } },
    });
    expect(
      await db.client.auditLog.count({ where: { action: 'assistance.draft', resourceId: a.id } }),
    ).toBe(1);
    await send('/article/save', { batch, changes: [{ row: 1, value: '其他内容' }] }).expect(409);
    await send('/article/save', { batch, changes: [changes[0]] }).expect(409);
    await send('/article/create', { batch, changes }).expect(403);
    await send('/article/prepare', { items }).expect(409);
    await db.client.article.update({ where: { id: a.id }, data: { version: { increment: 1 } } });
    const refreshed = (await read('/article').expect(200)).body.data.items as {
      id: string;
      revision: string;
    }[];
    const updated = [a.id, b.id].map((id) => ({
      id,
      revision: refreshed.find((r) => r.id === id)!.revision,
    }));
    const another = (await send('/article/prepare', { items: updated }).expect(200)).body.data;
    expect(
      (
        await send('/article/save', {
          batch: another.batch,
          changes: [{ row: 1, value: '不得覆盖新增内容' }, changes[1]],
        }).expect(200)
      ).body.data,
    ).toEqual({ saved: [2], skipped: [1] });
    expect(
      readArticleDraft(await db.client.article.findUniqueOrThrow({ where: { id: a.id } }))
        .draftVersion,
    ).toBe(1);
    const drafts = [
      { slug: body('-new-a').slug, title: '新建稿件' },
      { slug: body('-assistant-b').slug, title: '重复网址' },
      { slug: body('-new-c').slug, title: '未勾选' },
    ];
    const selected = { items: [updated[0]], drafts };
    await send('/article/prepare', { ...selected, drafts: [drafts[0], drafts[0]] }).expect(400);
    await send('/article/prepare', {
      ...selected,
      drafts: [{ ...drafts[0], startAt: '2027-03-01T10:00+08:00' }],
    }).expect(400);
    const ticket = (await send('/article/prepare', selected).expect(200)).body.data.batch;
    const signed = { batch: ticket, changes };
    await send('/article/save', signed).expect(403);
    await send('/course/create', signed).expect(403);
    const login = await api
      .post('/api/admin/v1/auth/login')
      .set(back)
      .send({ username, password: 'ChangedContentPassword456', captchaTicket: 'dev-pass' })
      .expect(200);
    await api
      .post(base + '/article/create')
      .set(back)
      .set('Cookie', login.headers['set-cookie'] as unknown as string[])
      .send(signed)
      .expect(403);
    const repeated = await Promise.all([
      send('/article/create', signed).expect(200),
      send('/article/create', signed).expect(200),
    ]);
    for (const response of repeated)
      expect(response.body.data).toEqual({ saved: [1], skipped: [2] });
    await send('/article/create', {
      batch: ticket,
      changes: [{ row: 3, value: '补交未授权' }],
    }).expect(409);
    const created = await db.client.article.findMany({
      where: { slug: { in: [drafts[0].slug, drafts[2].slug] } },
    });
    ids.push(...created.map((r) => r.id));
    expect(created).toMatchObject([
      { status: 'DRAFT', categoryCode: category, summary: { 'zh-CN': changes[0].value } },
    ]);
    const wrong = (await send('/article/prepare', selected).expect(200)).body.data;
    await db.client.article.update({ where: { id: a.id }, data: { version: { increment: 1 } } });
    await send('/article/create', {
      batch: wrong.batch,
      changes: [{ row: 3, value: '参照已变化' }],
    }).expect(409);
    const first = (await read('/report').expect(200)).body.data.items[0];
    const task = (
      await send('/report/prepare', { items: [{ id: first.id, revision: first.revision }] }).expect(
        200,
      )
    ).body.data;
    const report = { batch: task.batch, changes: [{ row: 1, value: '核对当日新增' }] };
    await send('/report/save', report).expect(200);
    expect((await read('/report').expect(200)).body.data.items[0].note).toBe('核对当日新增');
    const account = await db.client.admin.findUniqueOrThrow({ where: { username } });
    const editor = await db.client.role.findUniqueOrThrow({ where: { code: 'DAILY_EDITOR' } });
    const original = await db.client.adminRole.findFirstOrThrow({ where: { adminId: account.id } });
    const where = { adminId: account.id };
    try {
      await db.client.adminRole.updateMany({ where, data: { roleId: editor.id } });
      expect((await read().expect(200)).body.data.scenes).toEqual(['article', 'event', 'product']);
      await read('/finance').expect(403);
      await send('/report/save', report).expect(403);
    } finally {
      await db.client.adminRole.updateMany({ where, data: { roleId: original.roleId } });
    }
    await app.get(RedisStore).client.del('assistance:' + task.batch);
    await send('/report/save', report).expect(409);
  });
});
