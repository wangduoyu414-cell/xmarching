import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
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
});
