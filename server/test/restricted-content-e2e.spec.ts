import 'reflect-metadata';
import { ulid } from 'ulid';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/bootstrap';
import { Env } from '../src/config/env';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Page, Prisma } from '../src/generated/prisma/client';
import { PERMISSIONS } from '../src/domain/auth/permissions';
import { seed } from '../prisma/seed';
import { contractRequest } from './support/openapi-contract';

// Real HTTP + seeded roles + real persistence. Run only through the dedicated E2E runner.
describe('restricted editors hand saved content to a different publishing account', () => {
  let app: INestApplication, db: Db, api: ReturnType<typeof contractRequest>;
  let root: string[], editor: string[], publisher: string[], operator: string[], viewer: string[];
  let pageBefore: Page, seasonId: string;
  const run = randomUUID().replaceAll('-', '').slice(0, 10);
  const password = 'RestrictedContent123';
  const headers = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const category = 'DAILY_' + run.toUpperCase();
  const learningCategory = 'STUDY_' + run.toUpperCase();
  const articleIds: string[] = [],
    eventIds: string[] = [],
    displayIds: string[] = [],
    fileIds: string[] = [],
    roleIds: string[] = [],
    adminIds: string[] = [];
  const get = (path: string, cookies: string[]) =>
    api.get('/api/admin/v1/' + path).set('Cookie', cookies);
  const inReview = async (kind: 'articles' | 'events', id: string) => {
    const article = kind === 'articles';
    const filter = article ? 'channel=NEWS&categoryCode=' + category : 'seasonId=' + seasonId;
    const result = await get(
      kind + '?queue=REVIEW&pageSize=100&' + filter,
      article ? publisher : operator,
    ).expect(200);
    return result.body.data.items.some((item: { id: string }) => item.id === id);
  };
  const putWebsite = (locale: string, slot: string, cookies: string[], body: object) =>
    api
      .put('/api/admin/v1/website-content/' + locale + '/' + slot)
      .set(headers)
      .set('Cookie', cookies)
      .send(body);
  const post = (path: string, cookies: string[], body: object = {}) =>
    api
      .post('/api/admin/v1/' + path)
      .set(headers)
      .set('Cookie', cookies)
      .send(body);
  const patch = (path: string, cookies: string[], body: object) =>
    api
      .patch('/api/admin/v1/' + path)
      .set(headers)
      .set('Cookie', cookies)
      .send(body);
  const versions = (draft: { baseVersion: number; draftVersion: number }) => ({
    baseVersion: draft.baseVersion,
    draftVersion: draft.draftVersion,
  });
  const articleBody = (suffix: string) => ({
    slug: `daily-${run}-${suffix}`,
    categoryCode: category,
    title: { 'zh-CN': '上线标题', en: 'Live title' },
    summary: { 'zh-CN': '上线摘要', en: 'Live summary' },
    content: { 'zh-CN': '<p>上线正文</p>', en: '<p>Live body</p>' },
    tags: [],
    pinned: false,
    seo: { title: {}, description: {} },
  });
  const createArticle = async (suffix: string) => {
    const response = await post('articles', editor, articleBody(suffix)).expect(201);
    articleIds.push(response.body.data.id);
    return response.body.data;
  };
  const login = async (username: string) => {
    const response = await api
      .post('/api/admin/v1/auth/login')
      .set(headers)
      .send({ username, password, captchaTicket: 'dev-pass' })
      .expect(200);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    adminIds.push(response.body.data.admin.id);
    await api
      .put('/api/admin/v1/auth/password')
      .set(headers)
      .set('Cookie', cookies)
      .send({ oldPassword: password, newPassword: 'ChangedRestricted456' })
      .expect(204);
    return cookies;
  };
  const roleAccount = async (code: string) => {
    const role = await db.client.role.findUniqueOrThrow({ where: { code } });
    const username = `${code.toLowerCase()}_${run}`;
    await post('admins', root, {
      username,
      displayName: code,
      password,
      roleIds: [role.id],
    }).expect(201);
    return login(username);
  };
  const preview = async (type: string, id: string, cookies: string[]) => {
    const token = await post('preview-tokens', cookies, { type, id }).expect(200);
    return api
      .get(
        `/api/v1/preview/${type}/${id}?lang=zh-CN&token=${encodeURIComponent(token.body.data.token)}`,
      )
      .expect(200);
  };

  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = 'daily_root_' + run;
    process.env.ADMIN_BOOTSTRAP_PASSWORD = password;
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    pageBefore = await db.client.page.findUniqueOrThrow({ where: { key: 'ABOUT_INTRO' } });
    await app.init();
    api = contractRequest(app);
    root = await login('daily_root_' + run);
    editor = await roleAccount('DAILY_EDITOR');
    publisher = await roleAccount('DAILY_PUBLISHER');
    operator = await roleAccount('EVENT_OPERATOR');
    viewer = await roleAccount('VIEWER');
    await post('article-categories', root, {
      code: category,
      channel: 'NEWS',
      name: { 'zh-CN': '日常协作验收' },
      customerServiceScene: 'GENERAL',
      showAutoReply: false,
      enabled: true,
    }).expect(201);
    const years = (await db.client.season.findMany({ select: { year: true } })).map((s) => s.year);
    const year = Array.from({ length: 200 }, (_, index) => 2000 + index).find(
      (y) => !years.includes(y),
    )!;
    const season = await post('seasons', operator, {
      year,
      name: { 'zh-CN': '协作赛季 ' + run },
      isCurrent: false,
      notice: { 'zh-CN': '<p>须知</p>' },
      scheduleNote: {},
    }).expect(201);
    seasonId = season.body.data.id;
    await post(`seasons/${seasonId}/publish`, operator).expect(200);
  });

  afterAll(async () => {
    try {
      if (db) {
        const where = { id: { in: displayIds } };
        await db.client.banner.deleteMany({ where });
        await db.client.partner.deleteMany({ where });
        await db.client.base.deleteMany({ where });
        await db.client.expert.deleteMany({ where });
        await db.client.leader.deleteMany({ where });
        await db.client.aboutStat.deleteMany({ where });
        await db.client.file.deleteMany({ where: { id: { in: fileIds } } });
        await db.client.article.deleteMany({ where: { id: { in: articleIds } } });
        await db.client.articleCategory.deleteMany({
          where: { code: { in: [category, learningCategory] } },
        });
        await db.client.event.deleteMany({ where: { id: { in: eventIds } } });
        if (seasonId) await db.client.season.delete({ where: { id: seasonId } });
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
        await db.client.adminSession.deleteMany({ where: { adminId: { in: adminIds } } });
        await db.client.adminRole.deleteMany({ where: { adminId: { in: adminIds } } });
        await db.client.role.deleteMany({ where: { id: { in: roleIds }, builtIn: false } });
        await db.client.admin.deleteMany({ where: { id: { in: adminIds } } });
      }
    } finally {
      await app?.close();
    }
  });

  test('disabling a language blocks old website commands without consuming drafts or history', async () => {
    const locale = 'en',
      slot = 'home.tagline',
      where = { locale, slot };
    const put = (cookies: string[], body: object) => putWebsite(locale, slot, cookies, body);
    const language = await db.client.locale.findUniqueOrThrow({ where: { code: locale } });
    expect(language.enabled).toBe(true);
    expect(await db.client.websiteEntry.count({ where })).toBe(0);
    try {
      await put(editor, { action: 'save', version: 0, text: 'Website ' + run }).expect(200);
      await put(publisher, { action: 'publish', version: 1 }).expect(200);
      await put(editor, { action: 'save', version: 2, text: 'Revision ' + run }).expect(200);
      const entry = () => db.client.websiteEntry.findFirstOrThrow({ where });
      const previous = await entry();
      const revision = await db.client.websiteRevision.findFirstOrThrow({ where });
      await db.client.locale.update({ where: { code: locale }, data: { enabled: false } });
      await put(publisher, { action: 'publish', version: 3 }).expect(400);
      await put(editor, { action: 'restore', version: 3, revisionId: revision.id }).expect(400);
      await put(root, { action: 'save', version: 3, text: 'Unavailable' }).expect(400);
      expect(await entry()).toEqual(previous);
      expect(await db.client.websiteRevision.count({ where })).toBe(1);
    } finally {
      await db.client.locale.update({
        where: { code: locale },
        data: { enabled: language.enabled, updatedAt: language.updatedAt },
      });
      await db.client.websiteRevision.deleteMany({ where });
      await db.client.websiteEntry.deleteMany({ where });
    }
  });

  test('website drafts, media, revisions and default restoration stay scoped to one locale and position', async () => {
    const slot = 'home.tagline',
      image = 'image.home.baseHall',
      other = 'image.education.photoHall',
      restricted = 'image.nav.logo',
      fileId = ulid();
    const where = { locale: 'zh-CN', slot: { in: [slot, image, other, restricted] } };
    const put = (key: string, cookies: string[], body: object) =>
      putWebsite('zh-CN', key, cookies, body);
    const live = async (locale = 'zh-CN') =>
      (await api.get('/api/v1/website-content/' + locale).expect(200)).body.data;
    expect(await db.client.websiteEntry.count({ where })).toBe(0);
    try {
      await get('website-content/zh-CN', viewer).expect(403);
      await put('image.nav.logo', editor, { action: 'reset', version: 0 }).expect(403);
      await put('home.tileEn.events', editor, {
        action: 'save',
        version: 0,
        text: 'Missing year',
      }).expect(400);
      const save = { action: 'save', version: 0, text: '联调 ' + run };
      await put(slot, publisher, save).expect(403);
      await put(slot, editor, save).expect(200);
      await put(slot, editor, save).expect(409);
      await put(slot, editor, { action: 'publish', version: 1 }).expect(403);
      expect(await live()).toEqual([]);
      await put(slot, publisher, { action: 'publish', version: 1 }).expect(200);
      const published = [{ slot, value: { text: save.text } }];
      expect(await live()).toEqual(published);
      expect(await live('en')).toEqual([]);
      const history = await get('website-content/zh-CN/' + slot + '/history', editor).expect(200);
      await put(slot, editor, { action: 'reset', version: 2 }).expect(200);
      expect(await live()).toEqual(published);
      await put(slot, publisher, { action: 'publish', version: 3 }).expect(200);
      expect(await live()).toEqual([]);
      const restored = await put(slot, editor, {
        action: 'restore',
        version: 4,
        revisionId: history.body.data[0].id,
      }).expect(200);
      expect(restored.body.data.draft.text).toBe(save.text);
      expect(await live()).toEqual([]);
      await db.client.file.create({
        data: {
          id: fileId,
          bucket: 'PUBLIC',
          objectKey: 'website/' + fileId + '.png',
          purpose: 'CONTENT_IMAGE',
          originalName: 'image.png',
          mime: 'image/png',
          size: 512,
          ownerType: 'ADMIN',
          ownerId: adminIds[1],
          status: 'READY',
          readyAt: new Date(),
        },
      });
      await put(image, editor, { action: 'save', version: 0, fileId, alt: '教室' }).expect(200);
      const file = (data: Prisma.FileUpdateInput) =>
        db.client.file.update({ where: { id: fileId }, data });
      await file({ bucket: 'PRIVATE' });
      await put(image, publisher, { action: 'publish', version: 1 }).expect(422);
      await file({ bucket: 'PUBLIC', purpose: 'QR_CODE' });
      await put(image, root, { action: 'publish', version: 1 }).expect(422);
      expect(
        await db.client.websiteRevision.count({ where: { slot: image, locale: 'zh-CN' } }),
      ).toBe(0);
      await file({ purpose: 'CONTENT_IMAGE' });
      await put(image, publisher, { action: 'publish', version: 1 }).expect(200);
      expect(await live()).toEqual([
        { slot: image, value: { fileId, alt: '教室', url: expect.any(String) } },
      ]);
      const fields = (await get('website-content/zh-CN', editor).expect(200)).body.data;
      expect(fields.find((f: { slot: string }) => f.slot === other)).toMatchObject({
        version: 0,
        original: '/brand/base-hall.jpg',
      });
      await put(other, editor, { action: 'save', version: 0, fileId, alt: '相册' }).expect(200);
      await put(restricted, root, { action: 'save', version: 0, fileId }).expect(200);
      const path = 'website-content/files/' + fileId + '/references';
      const references = async (cookies: string[]) =>
        (await get(path, cookies).expect(200)).body.data;
      await get(path, viewer).expect(403);
      expect(await references(root)).toHaveLength(3);
      expect(await references(editor)).toMatchObject([
        { locale: 'zh-CN', slot: other, draft: true, live: false, historyVersions: [] },
        { locale: 'zh-CN', slot: image, draft: false, live: true, historyVersions: [2] },
      ]);
      await put(other, publisher, { action: 'publish', version: 1 }).expect(200);
      const original = await db.client.file.findUniqueOrThrow({ where: { id: fileId } });
      const pictureHistory = await get(
        'website-content/zh-CN/' + image + '/history',
        editor,
      ).expect(200);
      const restore = { action: 'restore', version: 4, revisionId: pictureHistory.body.data[0].id };
      await put(image, editor, { action: 'reset', version: 2 }).expect(200);
      await put(image, publisher, { action: 'publish', version: 3 }).expect(200);
      expect(await live()).toEqual([
        { slot: other, value: { fileId, alt: '相册', url: expect.any(String) } },
      ]);
      expect(await db.client.file.findUnique({ where: { id: fileId } })).toEqual(original);
      expect(await references(publisher)).toMatchObject([
        { slot: other, draft: false, live: true, historyVersions: [2] },
        { slot: image, draft: false, live: false, historyVersions: [2] },
      ]);
      await file({ status: 'DELETED' });
      await put(image, root, restore).expect(422);
      await file({ status: 'READY', ownerId: adminIds[0] });
      await put(image, editor, restore).expect(403);
      await put(other, editor, { action: 'save', version: 2, fileId, alt: '相册新说明' }).expect(
        200,
      );
      await put(image, root, restore).expect(200);
      await file({ mime: 'application/pdf' });
      await put(image, publisher, { action: 'publish', version: 5 }).expect(422);
    } finally {
      await db.client.websiteRevision.deleteMany({ where });
      await db.client.websiteEntry.deleteMany({ where });
      await db.client.file.deleteMany({ where: { id: fileId } });
    }
  });

  test('article review is bound to the language, version and decision, and history restores privately', async () => {
    const row = await createArticle('language');
    const path = 'articles/' + row.id;
    const state = async () => (await get(path + '/editorial', publisher).expect(200)).body.data;
    const command = async (locale: string) => {
      const { expectedVersion, draftVersion, languages } = await state();
      const { token } = languages.find((item: { locale: string }) => item.locale === locale);
      return { expectedVersion, draftVersion, locale, token };
    };
    const review = path + '/editorial/review',
      publish = path + '/editorial/publish';
    const first = await command('zh-CN');
    await post(review, editor, { ...first, approved: true }).expect(403);
    await post(review, publisher, { ...first, approved: true }).expect(200);
    await post(publish, publisher, first).expect(409);
    await post(publish, publisher, await command('zh-CN')).expect(200);
    const snapshot = await db.client.article.findUniqueOrThrow({ where: { id: row.id } });
    expect(snapshot.title).toEqual({ 'zh-CN': '上线标题' });
    expect((await state()).fields.title.en).toBe('Live title');
    await post(review, publisher, { ...(await command('en')), approved: true }).expect(200);
    await post(publish, publisher, await command('en')).expect(200);
    const publicEn = () => api.get('/api/v1/articles/' + row.slug + '?lang=en').expect(200);
    expect((await publicEn()).body.data.title).toBe('Live title');
    const versions = (await get(path + '/versions', editor).expect(200)).body.data;
    const old = versions.find(
      (entry: { fields: { title: Record<string, string> } }) => !entry.fields.title.en,
    );
    expect(old).toBeDefined();
    const { expectedVersion, draftVersion } = await state();
    const restore = path + '/versions/' + old.id + '/restore';
    await post(restore, publisher, { expectedVersion, draftVersion }).expect(403);
    await post(restore, editor, { expectedVersion, draftVersion }).expect(200);
    await post(restore, editor, { expectedVersion, draftVersion }).expect(409);
    expect((await state()).fields.title.en).toBeFalsy();
    expect((await publicEn()).body.data.title).toBe('Live title');
  });

  test('a publisher must re-review a changed news draft; editor and viewer cannot publish or withdraw', async () => {
    const row = await createArticle('new');
    const path = 'articles/' + row.id;
    await api.get('/api/v1/articles/' + row.slug).expect(404);
    expect((await preview('article', row.id, publisher)).body.data.title).toBe('上线标题');
    await post(path + '/publish', editor, { expectedVersion: row.version }).expect(403);
    await post(path + '/publish', viewer, { expectedVersion: row.version }).expect(403);
    await post(path + '/publish', publisher).expect(400);
    await patch(path, publisher, {
      version: row.version,
      title: { 'zh-CN': '发布员越权写入' },
    }).expect(403);
    const next = (
      await patch(path, editor, {
        version: row.version,
        title: { 'zh-CN': '预览后更新' },
      }).expect(200)
    ).body.data;
    await post(path + '/publish', publisher, { expectedVersion: row.version }).expect(409);
    await api.get('/api/v1/articles/' + row.slug).expect(404);
    expect((await preview('article', row.id, publisher)).body.data.title).toBe('预览后更新');
    const live = (
      await post(path + '/publish', publisher, { expectedVersion: next.version }).expect(200)
    ).body.data;
    await post(path + '/publish', publisher, { expectedVersion: next.version }).expect(409);
    await patch(path, editor, {
      version: live.version,
      content: { 'zh-CN': '<p>绕过发布</p>' },
    }).expect(403);
    await api
      .get('/api/v1/articles/' + row.slug)
      .expect(200)
      .expect((r) => expect(r.body.data.title).toBe('预览后更新'));
    await post(path + '/offline', editor).expect(403);
    await post(path + '/offline', viewer).expect(403);
    await post(path + '/offline', publisher).expect(400);
    await post(path + '/offline', publisher, { expectedVersion: next.version }).expect(409);
    await post(path + '/offline', publisher, { expectedVersion: live.version }).expect(200);
    await api.get('/api/v1/articles/' + row.slug).expect(404);
  });

  test('published news revisions stay private and applying another editor save requires both reviewed versions', async () => {
    const row = await createArticle('revision');
    const path = 'articles/' + row.id;
    expect(await inReview('articles', row.id)).toBe(true);
    await post(path + '/publish', publisher, { expectedVersion: row.version }).expect(200);
    expect(await inReview('articles', row.id)).toBe(false);
    const draftPath = path + '/editorial-draft';
    const initial = (await get(draftPath, editor).expect(200)).body.data;
    const save = (draft: typeof initial, title: string, cookies = editor) =>
      api
        .put('/api/admin/v1/' + draftPath)
        .set(headers)
        .set('Cookie', cookies)
        .send({
          ...versions(draft),
          fields: { ...draft.fields, title: { ...draft.fields.title, 'zh-CN': title } },
        });
    const first = (await save(initial, '待审一稿').expect(200)).body.data;
    expect(await inReview('articles', row.id)).toBe(true);
    const reviewed = (await get(draftPath, publisher).expect(200)).body.data;
    expect(reviewed.fields.title['zh-CN']).toBe('待审一稿');
    await save(first, '发布员不应修改', publisher).expect(403);
    await save(first, '只读角色不应修改', viewer).expect(403);
    await post(draftPath + '/apply', editor, versions(first)).expect(403);
    await post(draftPath + '/discard', publisher, versions(first)).expect(403);
    const second = (await save(first, '待审二稿').expect(200)).body.data;
    await save(first, '过时覆盖').expect(409);
    await post(draftPath + '/apply', publisher, versions(reviewed)).expect(409);
    await post(draftPath + '/discard', editor, versions(first)).expect(409);
    await api
      .get('/api/v1/articles/' + row.slug)
      .expect(200)
      .expect((r) => {
        expect(r.body.data.title).toBe('上线标题');
        expect(r.body.data).not.toHaveProperty('editorialDraft');
        expect(r.body.data).not.toHaveProperty('hasDraft');
      });
    expect((await preview('article', row.id, publisher)).body.data.title).toBe('上线标题');
    const regular = (await get(path, publisher).expect(200)).body.data;
    expect(regular).not.toHaveProperty('editorialDraft');
    expect(regular.hasDraft).toBe(true);
    const listing = await get('articles?categoryCode=' + category, publisher).expect(200);
    expect(listing.body.data.items).toContainEqual(
      expect.objectContaining({ id: row.id, hasDraft: true }),
    );
    expect(listing.text).not.toMatch(/editorialDraft|待审二稿/);
    expect(regular.title['zh-CN']).toBe('上线标题');
    const rereviewed = (await get(draftPath, publisher).expect(200)).body.data;
    expect(rereviewed.fields.title['zh-CN']).toBe('待审二稿');
    const applied = (await post(draftPath + '/apply', publisher, versions(rereviewed)).expect(200))
      .body.data;
    expect(applied.translationStatus.en).toBe('OUTDATED');
    expect(applied.hasDraft).toBe(false);
    expect(await inReview('articles', row.id)).toBe(false);
    await api
      .get('/api/v1/articles/' + row.slug)
      .expect(200)
      .expect((r) => expect(r.body.data.title).toBe('待审二稿'));
    await api
      .get('/api/v1/articles/' + row.slug + '?lang=en')
      .expect(200)
      .expect((r) => expect(r.body.data.title).toBe('Live title'));
    await post(draftPath + '/apply', publisher, versions(second)).expect(409);
    await save(second, '已应用稿重放').expect(409);
    const current = (await get(draftPath, editor).expect(200)).body.data;
    const discarded = (await save(current, '永不公开稿').expect(200)).body.data;
    expect(await inReview('articles', row.id)).toBe(true);
    await post(draftPath + '/discard', editor, versions(discarded)).expect(200);
    expect(await inReview('articles', row.id)).toBe(false);
    expect((await get(draftPath, publisher).expect(200)).body.data.hasDraft).toBe(false);
    expect((await get(path, publisher).expect(200)).body.data.hasDraft).toBe(false);
    await post(path + '/offline', publisher, { expectedVersion: applied.version }).expect(200);
    await api.get('/api/v1/articles/' + row.slug).expect(404);
  });

  test('emergency withdrawal preserves pending history and republication keeps the last public text', async () => {
    const row = await createArticle('emergency');
    const path = 'articles/' + row.id;
    const live = (
      await post(path + '/publish', publisher, { expectedVersion: row.version }).expect(200)
    ).body.data;
    const draftPath = path + '/editorial-draft';
    const initial = (await get(draftPath, editor).expect(200)).body.data;
    const draft = (
      await api
        .put('/api/admin/v1/' + draftPath)
        .set(headers)
        .set('Cookie', editor)
        .send({
          ...versions(initial),
          fields: {
            ...initial.fields,
            title: { ...initial.fields.title, 'zh-CN': '紧急撤回前的改稿' },
          },
        })
        .expect(200)
    ).body.data;
    await post(path + '/offline', publisher).expect(400);
    await post(path + '/offline', publisher, { expectedVersion: row.version }).expect(409);
    expect((await get(draftPath, editor).expect(200)).body.data.hasDraft).toBe(true);
    const withdrawn = (
      await post(path + '/offline', publisher, { expectedVersion: live.version }).expect(200)
    ).body.data;
    expect(withdrawn).toMatchObject({
      status: 'OFFLINE',
      hasDraft: false,
      title: { 'zh-CN': '上线标题' },
    });
    await api.get('/api/v1/articles/' + row.slug).expect(404);
    const history = (await get(path + '/versions', editor).expect(200)).body.data;
    const revision = history.find((item: { revision: boolean }) => item.revision);
    expect(revision.fields.title['zh-CN']).toBe('紧急撤回前的改稿');
    const published = (
      await post(path + '/publish', publisher, { expectedVersion: withdrawn.version }).expect(200)
    ).body.data;
    expect(published.hasDraft).toBe(false);
    await post(draftPath + '/apply', publisher, versions(draft)).expect(409);
    const current = (await get(path + '/editorial', editor).expect(200)).body.data;
    expect(current.stale).toBe(false);
    await post(path + '/versions/' + revision.id + '/restore', editor, {
      expectedVersion: published.version,
      draftVersion: current.draftVersion,
    }).expect(200);
    expect((await get(draftPath, editor).expect(200)).body.data.fields.title['zh-CN']).toBe(
      '紧急撤回前的改稿',
    );
    expect((await api.get('/api/v1/articles/' + row.slug).expect(200)).body.data.title).toBe(
      '上线标题',
    );
  });

  test('combined daily roles must withdraw a scheduled article before editing', async () => {
    const roles = await db.client.role.findMany({
      where: { code: { in: ['DAILY_EDITOR', 'DAILY_PUBLISHER'] } },
    });
    const username = 'daily_both_' + run;
    await post('admins', root, {
      username,
      displayName: '编发协作',
      password,
      roleIds: roles.map((role) => role.id),
    }).expect(201);
    const both = await login(username);
    const row = await createArticle('scheduled');
    const path = 'articles/' + row.id;
    const scheduled = (
      await post(path + '/publish', both, {
        expectedVersion: row.version,
        scheduledAt: new Date(Date.now() + 3600000).toISOString(),
      }).expect(200)
    ).body.data;
    await patch(path, both, {
      version: scheduled.version,
      title: { 'zh-CN': '定时稿越权覆盖' },
    }).expect(403);
    await post(path + '/offline', both, { expectedVersion: row.version }).expect(409);
    expect((await get(path, both).expect(200)).body.data).toMatchObject({
      status: 'SCHEDULED',
      title: { 'zh-CN': '上线标题' },
    });
    const withdrawn = (
      await post(path + '/offline', both, { expectedVersion: scheduled.version }).expect(200)
    ).body.data;
    expect(withdrawn).toMatchObject({ status: 'OFFLINE', scheduledAt: null });
    await patch(path, both, {
      version: withdrawn.version,
      title: { 'zh-CN': '撤回后重新编辑' },
    }).expect(200);
  });

  test('learning articles reject daily roles regardless of the version or route used', async () => {
    await post('article-categories', root, {
      code: learningCategory,
      channel: 'LEARNING',
      name: { 'zh-CN': '培训栏目权限验收' },
      customerServiceScene: 'TRAINING',
      showAutoReply: false,
      enabled: true,
    }).expect(201);
    const input = { ...articleBody('learning'), categoryCode: learningCategory };
    await post('articles', editor, input).expect(403);
    const row = (await post('articles', root, input).expect(201)).body.data;
    articleIds.push(row.id);
    const path = 'articles/' + row.id;
    const { expectedVersion, draftVersion, languages } = (
      await get(path + '/editorial', root).expect(200)
    ).body.data;
    const command = {
      expectedVersion,
      draftVersion,
      locale: 'zh-CN',
      token: languages.find((l: { locale: string }) => l.locale === 'zh-CN').token,
    };
    await patch(path, editor, { version: row.version, title: { 'zh-CN': '改稿越权' } }).expect(403);
    await post(path + '/editorial/review', publisher, { ...command, approved: true }).expect(403);
    await post(path + '/editorial/publish', publisher, command).expect(403);
    await post(path + '/publish', publisher, { expectedVersion }).expect(403);
    await post(path + '/publish', publisher, {
      expectedVersion,
      scheduledAt: new Date(Date.now() + 3600000).toISOString(),
    }).expect(403);
    const live = (await post(path + '/publish', root, { expectedVersion }).expect(200)).body.data;
    const draftPath = path + '/editorial-draft';
    const draft = (await get(draftPath, root).expect(200)).body.data;
    await api
      .put('/api/admin/v1/' + draftPath)
      .set(headers)
      .set('Cookie', editor)
      .send({ ...versions(draft), fields: draft.fields })
      .expect(403);
    await post(draftPath + '/apply', publisher, versions(draft)).expect(403);
    await post(path + '/offline', publisher, { expectedVersion: live.version }).expect(403);
    await post(path + '/offline', root, { expectedVersion: live.version }).expect(200);
  });

  test('simultaneous revision saves and apply/discard serialize to one accepted command', async () => {
    const row = await createArticle('race');
    const path = 'articles/' + row.id;
    await post(path + '/publish', publisher, { expectedVersion: row.version }).expect(200);
    const draftPath = path + '/editorial-draft';
    const base = (await get(draftPath, editor).expect(200)).body.data;
    const saves = await Promise.all(
      ['并发甲稿', '并发乙稿'].map((title) =>
        api
          .put('/api/admin/v1/' + draftPath)
          .set(headers)
          .set('Cookie', editor)
          .send({
            ...versions(base),
            fields: { ...base.fields, title: { ...base.fields.title, 'zh-CN': title } },
          }),
      ),
    );
    expect(saves.map((response) => response.status).sort()).toEqual([200, 409]);
    const accepted = saves.find((response) => response.status === 200)!.body.data;
    const reviewed = (await get(draftPath, publisher).expect(200)).body.data;
    expect(reviewed.draftVersion).toBe(base.draftVersion + 1);
    expect(reviewed.fields).toEqual(accepted.fields);
    const [apply, discard] = await Promise.all([
      post(draftPath + '/apply', publisher, versions(reviewed)),
      post(draftPath + '/discard', editor, versions(reviewed)),
    ]);
    expect([apply.status, discard.status].sort()).toEqual([200, 409]);
    const current = (await get(draftPath, publisher).expect(200)).body.data;
    expect(current.hasDraft).toBe(false);
    expect(current.draftVersion).toBe(reviewed.draftVersion + 1);
    expect(current.articleVersion).toBe(base.articleVersion + (apply.status === 200 ? 1 : 0));
    await api
      .get('/api/v1/articles/' + row.slug)
      .expect(200)
      .expect((response) => {
        expect(response.body.data.title).toBe(
          apply.status === 200 ? reviewed.fields.title['zh-CN'] : '上线标题',
        );
      });
  });

  test('ABOUT_INTRO keeps its public snapshot while daily roles cannot edit or publish binding policies', async () => {
    const path = 'pages/ABOUT_INTRO';
    const initial = (await get(path, editor).expect(200)).body.data;
    const first = (
      await patch(path, editor, {
        version: initial.version,
        title: { 'zh-CN': '介绍第一版' },
        content: { 'zh-CN': '<p>介绍正文</p>' },
      }).expect(200)
    ).body.data;
    await post(path + '/publish', editor, {
      expectedVersion: first.version,
      requireReconsent: false,
    }).expect(403);
    await post(path + '/publish', publisher, { requireReconsent: false }).expect(400);
    await post(path + '/publish', publisher, {
      expectedVersion: first.version,
      requireReconsent: true,
    }).expect(403);
    expect((await preview('page', 'ABOUT_INTRO', publisher)).body.data.title).toBe('介绍第一版');
    const live = (
      await post(path + '/publish', publisher, {
        expectedVersion: first.version,
        requireReconsent: false,
      }).expect(200)
    ).body.data;
    const draft = (
      await patch(path, editor, { version: live.version, title: { 'zh-CN': '介绍第二版' } }).expect(
        200,
      )
    ).body.data;
    expect((await preview('page', 'ABOUT_INTRO', publisher)).body.data.title).toBe('介绍第二版');
    const newer = (
      await patch(path, editor, {
        version: draft.version,
        title: { 'zh-CN': '介绍第三版' },
      }).expect(200)
    ).body.data;
    await post(path + '/publish', publisher, {
      expectedVersion: draft.version,
      requireReconsent: false,
    }).expect(409);
    await api
      .get('/api/v1/pages/ABOUT_INTRO')
      .expect(200)
      .expect((r) => expect(r.body.data.title).toBe('介绍第一版'));
    expect((await preview('page', 'ABOUT_INTRO', publisher)).body.data.title).toBe('介绍第三版');
    await post(path + '/publish', publisher, {
      expectedVersion: newer.version,
      requireReconsent: false,
    }).expect(200);
    await api
      .get('/api/v1/pages/ABOUT_INTRO')
      .expect(200)
      .expect((r) => expect(r.body.data.title).toBe('介绍第三版'));
    await api
      .get(`/api/v1/pages/ABOUT_INTRO?version=${live.currentVersion}`)
      .expect(200)
      .expect((r) => expect(r.body.data.title).toBe('介绍第一版'));
    await patch(path, publisher, { version: newer.version, title: { 'zh-CN': '越权改稿' } }).expect(
      403,
    );
    const policy = (await get('pages/USER_AGREEMENT', editor).expect(200)).body.data;
    await patch('pages/USER_AGREEMENT', editor, {
      version: policy.version,
      title: { 'zh-CN': '越权协议' },
    }).expect(403);
    await post('pages/USER_AGREEMENT/publish', publisher, {
      expectedVersion: policy.version,
      requireReconsent: false,
    }).expect(403);
    expect((await get('pages/USER_AGREEMENT', editor).expect(200)).body.data.version).toBe(
      policy.version,
    );
  });

  const date = (days: number) => new Date(Date.now() + days * 86400000).toISOString();
  const createEvent = async (suffix: string) => {
    const row = (
      await post('events', operator, {
        slug: `daily-event-${suffix}-${run}`,
        seasonId,
        name: { 'zh-CN': '赛事原稿' },
        summary: { 'zh-CN': '赛事摘要' },
        description: { 'zh-CN': '<p>赛事原文</p>' },
        startAt: date(5),
        endAt: date(6),
        timezone: 'Asia/Shanghai',
        country: 'CN',
        city: { 'zh-CN': '北京' },
        venue: { name: {}, address: {}, lat: null, lng: null },
        divisions: [],
        priceBase: 10000,
        priceOverrides: {},
        registrationMode: 'CONTACT',
        quota: 12,
        allowInvitationLetter: true,
        notes: {},
        featured: false,
        seo: { title: {}, description: {} },
      }).expect(201)
    ).body.data;
    eventIds.push(row.id);
    return row;
  };
  test('daily event copy can be reviewed by its original operator without granting schedule, fee or quota changes', async () => {
    const row = await createEvent('first');
    const path = 'events/' + row.id;
    await api.get('/api/v1/events/' + row.slug).expect(404);
    for (const sensitive of [
      { priceBase: 0 },
      { quota: 100 },
      { startAt: date(7) },
      { registrationMode: 'ONLINE' },
    ]) {
      await patch(path, editor, { version: row.version, ...sensitive }).expect(403);
    }
    const draft = (
      await patch(path, editor, {
        version: row.version,
        name: { 'zh-CN': '编辑核准介绍' },
        description: { 'zh-CN': '<p>核准介绍</p>' },
      }).expect(200)
    ).body.data;
    expect(draft).toMatchObject({
      priceBase: 10000,
      quota: 12,
      startAt: row.startAt,
      registrationMode: 'CONTACT',
    });
    await patch(path, editor, { version: row.version, name: { 'zh-CN': '旧版覆盖' } }).expect(409);
    await post(path + '/publish', editor).expect(403);
    await post(path + '/publish', publisher).expect(403);
    await post('preview-tokens', publisher, { type: 'event', id: row.id }).expect(403);
    expect((await preview('event', row.id, operator)).body.data.name).toBe('编辑核准介绍');
    await post(path + '/publish', operator).expect(400);
    await post(path + '/publish', operator, { expectedVersion: row.version }).expect(409);
    await post(path + '/publish', operator, { expectedVersion: draft.version }).expect(200);
    await api
      .get('/api/v1/events/' + row.slug)
      .expect(200)
      .expect((r) => expect(r.body.data.name).toBe('编辑核准介绍'));
    await post(path + '/archive', editor).expect(403);
    await post(path + '/archive', publisher).expect(403);
    await api
      .delete('/api/admin/v1/' + path)
      .set(headers)
      .set('Cookie', editor)
      .expect(403);
    // Archiving preserves the historical event; operator deletion is the existing withdrawal path.
    await api
      .delete('/api/admin/v1/' + path)
      .set(headers)
      .set('Cookie', operator)
      .expect(204);
    await api.get('/api/v1/events/' + row.slug).expect(404);
  });

  test('event revisions stay off public endpoints and require the saved version reviewed by the operator', async () => {
    const row = await createEvent('review');
    const path = 'events/' + row.id,
      draftPath = path + '/editorial-draft';
    await get(draftPath, editor).expect(422);
    expect(await inReview('events', row.id)).toBe(false);
    const live = (
      await post(path + '/publish', operator, { expectedVersion: row.version }).expect(200)
    ).body.data;
    const base = (await get(draftPath, editor).expect(200)).body.data;
    expect(base).toMatchObject({
      hasDraft: false,
      eventVersion: live.version,
      baseVersion: live.version,
      draftVersion: 0,
    });
    const save = (draft: typeof base, name: string, cookies = editor, extra: object = {}) =>
      api
        .put('/api/admin/v1/' + draftPath)
        .set(headers)
        .set('Cookie', cookies)
        .send({
          ...versions(draft),
          fields: {
            ...draft.fields,
            name: { 'zh-CN': name },
            description: { 'zh-CN': '<p>改稿正文</p><script>unsafe()</script>' },
            ...extra,
          },
        });
    for (const cookies of [editor, operator])
      await patch(path, cookies, { version: live.version, name: { 'zh-CN': '直接覆盖' } }).expect(
        403,
      );
    await save(base, '只读', viewer).expect(403);
    await save(base, '业务越权', editor, { quota: 50 }).expect(400);
    await save(base, '越权上线', operator, { status: 'ARCHIVED' }).expect(400);
    const first = (await save(base, '首稿').expect(200)).body.data;
    expect(await inReview('events', row.id)).toBe(true);
    expect(first.fields.description['zh-CN']).toBe('<p>改稿正文</p>');
    const previewInput = (revision: typeof base) => ({
      type: 'event',
      id: row.id,
      eventVersion: revision.eventVersion,
      draftVersion: revision.draftVersion,
    });
    const token = (await post('preview-tokens', operator, previewInput(first)).expect(200)).body
      .data.token;
    const previewUrl = `/api/v1/preview/event/${row.id}?token=${encodeURIComponent(token)}`;
    const expired = new JwtService().sign(
      {
        type: 'event',
        id: row.id,
        event: { eventVersion: first.eventVersion, draftVersion: first.draftVersion },
        exp: Math.floor(Date.now() / 1000) - 1,
      },
      { secret: app.get(Env).get('PREVIEW_SECRET') },
    );
    await api.get(`/api/v1/preview/event/${row.id}?token=${expired}`).expect(401);
    await api
      .get(previewUrl)
      .expect(200)
      .expect((r) => expect(r.body.data.name).toBe('首稿'));
    await post(draftPath + '/apply', editor, versions(first)).expect(403);
    await post(draftPath + '/discard', editor, versions(first)).expect(403);
    await post(draftPath + '/apply', publisher, versions(first)).expect(403);
    await post(path + '/publish', operator, { expectedVersion: live.version }).expect(422);
    const second = (await save(first, '二稿').expect(200)).body.data;
    await api.get(previewUrl).expect(409);
    await post('preview-tokens', operator, previewInput(first)).expect(409);
    await save(first, '过时').expect(409);
    await post(draftPath + '/apply', operator, versions(first)).expect(409);
    await post(draftPath + '/discard', operator, versions(first)).expect(409);
    const regular = (await get(path, operator).expect(200)).body.data;
    expect(regular).toMatchObject({
      version: live.version,
      hasDraft: true,
      name: row.name,
      updatedAt: live.updatedAt,
    });
    expect(regular).not.toHaveProperty('editorialDraft');
    for (const url of ['/api/v1/events/' + row.slug, '/api/v1/events?seasonId=' + seasonId]) {
      const response = await api.get(url).expect(200);
      expect(response.text).toContain('赛事原稿');
      expect(response.text).not.toMatch(/hasDraft|editorialDraft|二稿|改稿正文/);
    }
    const changed = (await patch(path, operator, { version: live.version, quota: 44 }).expect(200))
      .body.data;
    const stale = { ...versions(second), baseVersion: changed.version };
    await post('preview-tokens', operator, { type: 'event', id: row.id }).expect(409);
    await post(draftPath + '/apply', operator, versions(second)).expect(409);
    await post(draftPath + '/apply', operator, stale).expect(409);
    await save({ ...second, ...stale }, '强制覆盖').expect(409);
    const reset = (await post(draftPath + '/discard', operator, stale).expect(200)).body.data;
    expect(await inReview('events', row.id)).toBe(false);
    expect(reset).toMatchObject({
      hasDraft: false,
      draftVersion: second.draftVersion + 1,
      baseVersion: changed.version,
    });
    const race = await Promise.all([save(reset, '并发一'), save(reset, '并发二')]);
    expect(await inReview('events', row.id)).toBe(true);
    expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
    const reviewed = (await get(draftPath, operator).expect(200)).body.data;
    const applied = (await post(draftPath + '/apply', operator, versions(reviewed)).expect(200))
      .body.data;
    expect(await inReview('events', row.id)).toBe(false);
    expect(applied).toMatchObject({
      hasDraft: false,
      status: 'PUBLISHED',
      publishedAt: live.publishedAt,
      version: changed.version + 1,
      name: reviewed.fields.name,
      priceBase: 10000,
      quota: 44,
    });
    await api
      .get('/api/v1/events/' + row.slug)
      .expect(200)
      .expect((r) => expect(r.body.data.name).toBe(reviewed.fields.name['zh-CN']));
    await post(draftPath + '/apply', operator, versions(reviewed)).expect(409);
    const archived = (await post(path + '/archive', operator).expect(200)).body.data;
    await patch(path, operator, {
      version: archived.version,
      name: { 'zh-CN': '归档覆盖' },
    }).expect(403);
    const archiveBase = (await get(draftPath, operator).expect(200)).body.data;
    const archiveDraft = (await save(archiveBase, '归档改稿').expect(200)).body.data;
    expect(await inReview('events', row.id)).toBe(true);
    const publicUrl = '/api/v1/events/' + row.slug;
    const archiveToken = (
      await post('preview-tokens', operator, previewInput(archiveDraft)).expect(200)
    ).body.data.token;
    const archivePreview = `/api/v1/preview/event/${row.id}?token=${archiveToken}`;
    await api
      .get(archivePreview)
      .expect(200)
      .expect((r) => expect(r.body.data.name).toBe('归档改稿'));
    await api
      .get(publicUrl)
      .expect(200)
      .expect((r) => expect(r.body.data.name).toBe(reviewed.fields.name['zh-CN']));
    await post(draftPath + '/discard', operator, versions(archiveBase)).expect(409);
    const revised = (await post(draftPath + '/apply', operator, versions(archiveDraft)).expect(200))
      .body.data;
    expect(await inReview('events', row.id)).toBe(false);
    expect(revised).toMatchObject({
      status: 'ARCHIVED',
      slug: row.slug,
      startAt: row.startAt,
      endAt: row.endAt,
      quota: 44,
      priceBase: 10000,
      registrationMode: row.registrationMode,
      hasDraft: false,
    });
    await api.get(archivePreview).expect(409);
    await api
      .get(publicUrl)
      .expect(200)
      .expect((r) =>
        expect(r.body.data).toMatchObject({
          name: '归档改稿',
          slug: row.slug,
          startAt: row.startAt,
          endAt: row.endAt,
        }),
      );
    await post(draftPath + '/discard', operator, versions(archiveDraft)).expect(409);
    await post(path + '/publish', operator, { expectedVersion: archived.version }).expect(409);
    await post(path + '/publish', operator, { expectedVersion: revised.version }).expect(200);
  });

  const displayRecord = async (resource: string, input: object) => {
    const created = (await post(resource, root, input).expect(201)).body.data;
    displayIds.push(created.id);
    return {
      id: created.id as string,
      version: created.version as number,
      path: resource + '/' + created.id,
    };
  };
  const displayImage = async (
    ownerId: string,
    purpose: 'BANNER_IMAGE' | 'CONTENT_IMAGE' = 'CONTENT_IMAGE',
  ) => {
    const id = ulid();
    fileIds.push(id);
    const objectKey = 'catalog/' + run + '/' + id + '.png';
    await db.client.file.create({
      data: {
        id,
        objectKey,
        bucket: 'PUBLIC',
        purpose,
        originalName: run + '.png',
        mime: 'image/png',
        size: 128,
        width: 16,
        height: 16,
        ownerType: 'ADMIN',
        ownerId,
        status: 'READY',
        readyAt: new Date(),
      },
    });
    return { id, url: app.get(Env).get('CDN_BASE_URL').replace(/\/$/, '') + '/' + objectKey };
  };
  const displayList = async (resource: string, query = '') => {
    const { body } = await get(resource + '?q=' + run + query, editor).expect(200);
    return body.data.items.map((row: { id: string }) => row.id) as string[];
  };

  test('role catalog matches effective grants and rejects new unknown codes and stale replacements', async () => {
    await get('roles', editor).expect(403);
    const roles = (await get('roles?pageSize=100', root).expect(200)).body.data.items;
    const builtin = (code: string) => roles.find((role: { code: string }) => role.code === code);
    const permissions = async (cookies: string[]) =>
      (await get('auth/me', cookies).expect(200)).body.data.permissions as string[];
    expect((await permissions(root)).sort()).toEqual([...PERMISSIONS].sort());
    expect(await permissions(editor)).toEqual([...builtin('DAILY_EDITOR').permissions].sort());
    expect(await permissions(editor)).toEqual(
      expect.arrayContaining(['catalog:content', 'file:content']),
    );
    expect(await permissions(publisher)).not.toContain('catalog:content');
    await patch('roles/' + builtin('SUPER_ADMIN').id, root, { permissions: [] }).expect(403);
    const body = { name: '展示校对', code: 'CHECK_' + run.toUpperCase() };
    await post('roles', root, { ...body, permissions: ['future:read'] }).expect(400);
    const first = (
      await post('roles', root, { ...body, permissions: [...PERMISSIONS] }).expect(201)
    ).body.data;
    roleIds.push(first.id);
    expect(first.permissions).toEqual([...PERMISSIONS]);
    const path = 'roles/' + first.id;
    await patch(path, root, {
      permissions: ['catalog:content'],
      expectedPermissions: first.permissions,
    }).expect(200);
    await patch(path, root, { permissions: [], expectedPermissions: first.permissions }).expect(
      409,
    );
    await patch(path, root, { permissions: ['future:write'] }).expect(400);
    // Simulate an older client editing a role which already has a grant it cannot display.
    await db.client.role.update({
      where: { id: first.id },
      data: { permissions: ['catalog:content', 'future:read'] },
    });
    const current = (await get(path, root).expect(200)).body.data;
    const changed = (
      await patch(path, root, {
        permissions: ['course:read'],
        expectedPermissions: current.permissions,
      }).expect(200)
    ).body.data;
    expect(changed.permissions.sort()).toEqual(['course:read', 'future:read']);
  });

  test('daily banner edits respect the effective time window, linked event title and image purpose', async () => {
    const old = await displayImage(adminIds[0], 'BANNER_IMAGE');
    const image = await displayImage(adminIds[1], 'BANNER_IMAGE');
    const wrong = await displayImage(adminIds[1]);
    const other = await displayImage(adminIds[0], 'BANNER_IMAGE');
    const upload = {
      purpose: 'BANNER_IMAGE',
      fileName: 'banner.jpg',
      contentType: 'image/jpeg',
      size: 512,
    };
    await post('uploads/policy', publisher, upload).expect(403);
    const policy = (await post('uploads/policy', editor, upload).expect(200)).body.data;
    fileIds.push(policy.fileId);
    const body = {
      position: 'HOME_HERO',
      title: { 'zh-CN': '轮播' + run },
      subtitle: { 'zh-CN': '原副标题' },
      imagePc: { 'zh-CN': old.id, en: old.id },
      imageMobile: { 'zh-CN': old.id },
      linkType: 'NONE',
      openInNewTab: false,
      enabled: true,
    };
    const row = await displayRecord('banners', body);
    const future = await displayRecord('banners', { ...body, startAt: date(1) });
    const ended = await displayRecord('banners', { ...body, endAt: date(-1) });
    const hidden = await displayRecord('banners', { ...body, enabled: false });
    expect(await displayList('banners', '&enabled=false&active=false')).toEqual([row.id]);
    for (const excluded of [future, ended, hidden])
      await patch(excluded.path, editor, { version: excluded.version, sort: 2 }).expect(403);
    await get('banners?deleted=true', editor).expect(403);
    await get(row.path, editor).expect(403);
    await get('banners', publisher).expect(403);
    await post('banners', editor, body).expect(403);
    const update = (input: object) => patch(row.path, editor, { version: row.version, ...input });
    for (const field of [
      { startAt: date(1) },
      { enabled: false },
      { linkType: 'URL', linkTarget: 'https://example.org' },
      { openInNewTab: true },
    ])
      await update(field).expect(403);
    await update({ imagePc: { 'zh-CN': other.id } }).expect(403);
    await update({ imagePc: { 'zh-CN': wrong.id } }).expect(422);
    await update({ imagePc: { 'zh-CN': policy.fileId } }).expect(422);
    const revised = (
      await update({
        imagePc: { 'zh-CN': image.id, en: old.id },
        sort: 9,
        title: { 'zh-CN': '更新轮播' + run },
      }).expect(200)
    ).body.data;
    expect(revised).toMatchObject({
      sort: 9,
      enabled: true,
      linkType: 'NONE',
      imagePc: { 'zh-CN': { id: image.id }, en: { id: old.id } },
      imageMobile: { 'zh-CN': { id: old.id } },
    });
    await update({ sort: 10 }).expect(409);
    const event = await createEvent('linked');
    const linked = await displayRecord('banners', {
      ...body,
      linkType: 'EVENT',
      linkTarget: event.id,
    });
    for (const field of ['title', 'subtitle'])
      await patch(linked.path, editor, {
        version: linked.version,
        [field]: { 'zh-CN': '覆盖赛事标题' },
      }).expect(403);
    await patch(linked.path, editor, {
      version: linked.version,
      imageMobile: { 'zh-CN': image.id },
    }).expect(200);
  });

  test('published profiles and bases permit copy and artwork without identity, coordinates or publishing rights', async () => {
    const old = await displayImage(adminIds[0]);
    const image = await displayImage(adminIds[1]);
    const other = await displayImage(adminIds[0]);
    const name = { 'zh-CN': '展示' + run };
    const leader = await displayRecord('leaders', {
      name,
      country: 'CN',
      position: 'COUNCIL',
      enabled: true,
      avatarFileId: old.id,
    });
    const stat = await displayRecord('about-stats', { label: name, value: '4', enabled: true });
    const expert = await displayRecord('experts', {
      name,
      photoFileId: old.id,
      country: 'CN',
      city: { 'zh-CN': '北京' },
      specialties: [],
      title: name,
      featured: false,
    });
    const base = await displayRecord('bases', {
      slug: 'daily-base-' + run,
      name,
      region: name,
      coverFileId: old.id,
      gallery: [old.id],
      summary: name,
      content: { 'zh-CN': '<p>基地</p>' },
      address: name,
      lat: 39,
      lng: 116,
    });
    const bio = { 'zh-CN': '<p>新介绍</p>' };
    for (const [resource, row, update] of [
      ['experts', expert, { bio }],
      ['bases', base, { summary: name }],
    ] as const) {
      expect(await displayList(resource, '&status=DRAFT')).not.toContain(row.id);
      await patch(row.path, editor, { version: row.version, ...update }).expect(403);
      await post(row.path + '/publish', editor).expect(403);
      const published = (await post(row.path + '/publish', root).expect(200)).body.data;
      row.version = published.version;
      expect(await displayList(resource)).toContain(row.id);
      await post(row.path + '/offline', editor).expect(403);
    }
    for (const [row, protectedFields] of [
      [expert, [{ name }, { featured: true }, { specialties: ['PERCUSSION'] }, { country: 'US' }]],
      [leader, [{ name }, { position: 'PRESIDENT' }, { positionLabel: name }, { enabled: false }]],
      [base, [{ region: name }, { lat: 22, lng: 113 }, { slug: 'redirect-' + run }]],
      [stat, [{ enabled: false }, { sort: 2 }]],
    ] as const)
      for (const field of protectedFields)
        await patch(row.path, editor, { version: row.version, ...field }).expect(403);
    expect(await displayList('leaders')).toContain(leader.id);
    expect(await displayList('about-stats')).toContain(stat.id);
    await patch(stat.path, editor, { version: stat.version, value: '5' }).expect(200);
    await patch(leader.path, editor, { version: leader.version, bio, avatarFileId: image.id })
      .expect(200)
      .expect((r) =>
        expect(r.body.data).toMatchObject({
          position: 'COUNCIL',
          avatarFileId: { id: image.id },
          bio,
        }),
      );
    await patch(expert.path, editor, {
      version: expert.version,
      bio: { 'zh-CN': '<img src="' + other.url + '">' },
    }).expect(403);
    await patch(expert.path, editor, {
      version: expert.version,
      bio,
      photoFileId: image.id,
      title: { 'zh-CN': '教练' },
    })
      .expect(200)
      .expect((r) =>
        expect(r.body.data).toMatchObject({
          featured: false,
          name,
          status: 'PUBLISHED',
          photoFileId: { id: image.id },
          bio,
        }),
      );
    await patch(base.path, editor, { version: base.version, gallery: [other.id] }).expect(403);
    await patch(base.path, editor, {
      version: base.version,
      coverFileId: image.id,
      gallery: [old.id, image.id],
      content: { 'zh-CN': '<p>更新基地</p><img src="' + image.url + '">' },
    })
      .expect(200)
      .expect((r) =>
        expect(r.body.data).toMatchObject({
          status: 'PUBLISHED',
          lat: 39,
          lng: 116,
          coverFileId: { id: image.id },
          gallery: [{ id: old.id }, { id: image.id }],
        }),
      );
    await api
      .get('/api/v1/bases/daily-base-' + run + '?lang=zh-CN')
      .expect(200)
      .expect((r) => expect(r.body.data.content).toContain(image.url));
  });

  test('a second editor can retain a partner logo but cannot attach another account’s unrelated or removed images', async () => {
    const old = await displayImage(adminIds[0]);
    const own = await displayImage(adminIds[1]);
    const body = {
      name: { 'zh-CN': '合作' + run },
      logoFileId: old.id,
      url: 'https://example.org',
      enabled: true,
    };
    const partner = await displayRecord('partners', body);
    const disabled = await displayRecord('partners', { ...body, enabled: false });
    expect(await displayList('partners', '&enabled=false')).toEqual([partner.id]);
    await patch(disabled.path, editor, { version: disabled.version, sort: 8 }).expect(403);
    const role = (
      await post('roles', root, {
        code: 'COPY_' + run.toUpperCase(),
        name: '展示资料编辑',
        permissions: ['catalog:content'],
      }).expect(201)
    ).body.data;
    roleIds.push(role.id);
    const second = await roleAccount(role.code);
    const logo = { version: partner.version, logoFileId: own.id };
    await patch(partner.path, second, logo).expect(403);
    await patch(partner.path, publisher, logo).expect(403);
    await patch(partner.path, editor, {
      version: partner.version,
      url: 'https://example.net',
    }).expect(403);
    const changed = (await patch(partner.path, editor, logo).expect(200)).body.data;
    expect(changed.logoFileId.id).toEqual(own.id);
    await patch(partner.path, second, { version: changed.version, logoFileId: own.id }).expect(403);
    const copy = (
      await patch(partner.path, second, {
        version: changed.version,
        name: { 'zh-CN': '交接' + run },
      }).expect(200)
    ).body.data;
    expect(copy).toMatchObject({ logoFileId: { id: own.id }, url: body.url });
    await patch('roles/' + role.id, root, {
      permissions: ['catalog:content', 'file:content'],
    }).expect(200);
    await patch(partner.path, second, { version: copy.version, logoFileId: old.id }).expect(403);
    const other = await displayImage(adminIds[1]);
    await patch(partner.path, second, { version: copy.version, logoFileId: other.id }).expect(403);
    await patch(partner.path, second, {
      version: copy.version,
      logoFileId: own.id,
      sort: 7,
    }).expect(200);
    await patch('roles/' + role.id, root, { permissions: ['file:content'] }).expect(200);
    await get('partners', second).expect(403);
    await post('uploads/policy', second, {
      purpose: 'BANNER_IMAGE',
      fileName: 'banner.jpg',
      contentType: 'image/jpeg',
      size: 512,
    }).expect(403);
    await patch('files/' + own.id, editor, { alt: { 'zh-CN': '全局替换' } }).expect(403);
    expect(
      await db.client.file.count({
        where: { id: { in: [old.id, own.id, other.id] }, status: 'READY' },
      }),
    ).toBe(3);
  });
});
