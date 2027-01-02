import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { ulid } from 'ulid';
import { seed } from '../prisma/seed';
import { createApp } from '../src/bootstrap';
import type { WebsiteFieldDto, WebsiteLiveDto } from '../src/domain/site/website.dto';
import { Prisma, type SiteSetting } from '../src/generated/prisma/client';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { contractRequest } from './support/openapi-contract';

// Only the isolated E2E runner supplies the database, Redis and mock providers.
describe('website section publication through the editor, reviewer and public APIs', () => {
  let app: INestApplication, db: Db, api: ReturnType<typeof contractRequest>;
  let root: string[], editor: string[], publisher: string[];
  const run = randomUUID().slice(0, 8);
  const password = 'WebsiteSections123';
  const headers = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const adminIds: string[] = [];
  let settings: SiteSetting[] = [];
  const seasonId = ulid(),
    eventId = ulid(),
    logo = ulid(),
    favicon = ulid(),
    replacement = ulid();
  const get = (path: string, cookies: string[]) =>
    api.get('/api/admin/v1/' + path).set('Cookie', cookies);
  const put = (path: string, cookies: string[], body: object) =>
    api
      .put('/api/admin/v1/' + path)
      .set(headers)
      .set('Cookie', cookies)
      .send(body);
  const write = (slot: string, cookies: string[], body: object, locale = 'zh-CN') =>
    put('website-content/' + locale + '/' + slot, cookies, body);
  const publish = (slot: string, version: number, locale = 'zh-CN', cookies = publisher) =>
    write(slot, cookies, { action: 'publish', version }, locale).expect(200);
  const read = async (locale = 'zh-CN') => {
    const { body } = await api.get('/api/v1/website-content/' + locale).expect(200);
    return new Map((body.data as WebsiteLiveDto[]).map((row) => [row.slot, row.value]));
  };
  const list = async (cookies: string[], locale = 'zh-CN') => {
    const { body } = await get('website-content/' + locale, cookies).expect(200);
    return new Map((body.data as WebsiteFieldDto[]).map((row) => [row.slot, row]));
  };
  const login = async (username: string) => {
    const response = await api
      .post('/api/admin/v1/auth/login')
      .set(headers)
      .send({ username, password, captchaTicket: 'dev-pass' })
      .expect(200);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    adminIds.push(response.body.data.admin.id);
    await put('auth/password', cookies, {
      oldPassword: password,
      newPassword: 'NewSections456',
    }).expect(204);
    return cookies;
  };
  const account = async (code: string) => {
    const role = await db.client.role.findUniqueOrThrow({ where: { code } });
    const username = code.toLowerCase() + '_' + run;
    await api
      .post('/api/admin/v1/admins')
      .set(headers)
      .set('Cookie', root)
      .send({ username, displayName: code, password, roleIds: [role.id] })
      .expect(201);
    return login(username);
  };
  const previousDesign = process.env.WEBSITE_DESIGN_ENABLED;
  beforeAll(async () => {
    process.env.WEBSITE_DESIGN_ENABLED = 'true';
    const username = 'sections_' + run;
    process.env.ADMIN_BOOTSTRAP_USERNAME = username;
    process.env.ADMIN_BOOTSTRAP_PASSWORD = password;
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    settings = await db.client.siteSetting.findMany({
      where: { key: { in: ['site.basic', 'site.seo'] } },
    });
    await app.init();
    api = contractRequest(app);
    root = await login(username);
    editor = await account('DAILY_EDITOR');
    publisher = await account('DAILY_PUBLISHER');
  });
  afterAll(async () => {
    try {
      if (!db) return;
      await db.client.websiteRevision.deleteMany({ where: { publishedBy: { in: adminIds } } });
      await db.client.websiteEntry.deleteMany({ where: { updatedBy: { in: adminIds } } });
      for (const row of settings)
        await db.client.siteSetting.update({
          where: { key: row.key },
          data: {
            value: row.value as Prisma.InputJsonValue,
            version: row.version,
            updatedBy: row.updatedBy,
            updatedAt: row.updatedAt,
          },
        });
      await db.client.file.deleteMany({ where: { id: { in: [logo, favicon, replacement] } } });
      await db.client.event.deleteMany({ where: { id: eventId } });
      await db.client.season.deleteMany({ where: { id: seasonId } });
      await db.client.adminSession.deleteMany({ where: { adminId: { in: adminIds } } });
      await db.client.adminRole.deleteMany({ where: { adminId: { in: adminIds } } });
      await db.client.admin.deleteMany({ where: { id: { in: adminIds } } });
    } finally {
      if (previousDesign === undefined) delete process.env.WEBSITE_DESIGN_ENABLED;
      else process.env.WEBSITE_DESIGN_ENABLED = previousDesign;
      await app?.close();
    }
  });

  it('applies allowlisted designs per locale only after an authorized publication', async () => {
    const positions = await list(root);
    const ordinary = await list(editor);
    for (const [slot, text] of [
      ['design.palette', 'pine'],
      ['design.corners', 'soft'],
      ['design.homeOrder', 'education'],
    ]) {
      expect(positions.get(slot)).toMatchObject({ restricted: true, version: 0 });
      expect(ordinary.has(slot)).toBe(false);
      const save = { action: 'save', text, version: 0 };
      await write(slot, editor, save).expect(403);
      await write(slot, root, { ...save, text: 'unlisted' }).expect(400);
      await write(slot, root, save).expect(200);
      expect((await read()).has(slot)).toBe(false);
      await write(slot, root, save).expect(409);
      await write(slot, publisher, { action: 'publish', version: 1 }).expect(403);
      await publish(slot, 1, 'zh-CN', root);
      expect((await read()).get(slot)).toEqual({ text });
      expect((await read('en')).has(slot)).toBe(false);
      await write(slot, root, { action: 'reset', version: 2 }).expect(200);
      expect((await read()).get(slot)).toEqual({ text });
      await publish(slot, 3, 'zh-CN', root);
      expect((await read()).has(slot)).toBe(false);
    }
  });

  it('publishes one ordered timeline, preserves old positions and restores a historical list privately', async () => {
    const slot = 'home.storyNodes',
      old = 'home.story.y2008.title',
      about = 'about.storyNodes';
    const originals = await list(editor);
    const nodes = [
      { year: '2029', title: '新节点', text: '第一段' },
      { year: '', title: '起点', text: '第二段' },
      { year: '2008', title: '旧节点', text: '第三段' },
    ];
    await write(old, editor, { action: 'save', version: 0, text: '旧位置已发布文案' }).expect(200);
    await publish(old, 1);
    const save = { action: 'save', version: 0, nodes };
    await write(slot, publisher, save).expect(403);
    await write(slot, editor, { ...save, nodes: [{ ...nodes[0], year: '2029年' }] }).expect(400);
    // Just above 96 KiB with the envelope still below the 100 KiB parser limit.
    const large = Array(30).fill({ ...nodes[0], text: '字'.repeat(1100) });
    await write(slot, editor, { ...save, nodes: large }).expect(400);
    await write(slot, editor, save).expect(200);
    await write(slot, editor, save).expect(409);
    await write(slot, editor, { action: 'publish', version: 1 }).expect(403);
    expect((await list(publisher)).get(slot)?.draft).toEqual({ nodes });
    expect((await read()).has(slot)).toBe(false);
    await publish(slot, 1);
    expect((await read()).get(slot)).toEqual({ nodes });
    const history = await get('website-content/zh-CN/' + slot + '/history', editor).expect(200);
    expect(history.body.data[0].value).toEqual({ nodes });
    const revisionId = history.body.data[0].id;
    await write(about, editor, { action: 'restore', version: 0, revisionId }).expect(404);
    await write(slot, editor, { action: 'restore', version: 0, revisionId }, 'en').expect(404);
    const english = [{ year: '2030', title: 'English only', text: 'About the alliance' }];
    await write(about, editor, { ...save, nodes: english }, 'en').expect(200);
    await publish(about, 1, 'en');
    const en = await read('en');
    expect(en.get(about)).toEqual({ nodes: english });
    expect(en.has(slot)).toBe(false);
    expect((await read()).has(about)).toBe(false);

    await write(slot, editor, { action: 'reset', version: 2 }).expect(200);
    expect((await read()).get(slot)).toEqual({ nodes });
    await publish(slot, 3);
    const reset = await read();
    expect(reset.has(slot)).toBe(false);
    expect(reset.get(old)?.text).toBe('旧位置已发布文案');
    await write(slot, editor, { action: 'restore', version: 4, revisionId }).expect(200);
    expect((await read()).has(slot)).toBe(false);
    await publish(slot, 5);
    const latest = await list(publisher);
    expect(latest.get(slot)).toMatchObject({
      version: 6,
      live: { nodes },
      original: originals.get(slot)!.original,
    });
    expect(latest.get(slot)?.draft).toBeUndefined();
    expect(latest.get(old)?.original).toBe(originals.get(old)!.original);
    expect((await read()).get(slot)).toEqual({ nodes });
    expect((await read('en')).get(about)).toEqual({ nodes: english });
  });

  it('restricts event choices to public records and rechecks availability through publication and withdrawal', async () => {
    const slot = 'home.partnerEvent',
      slug = 'sections-' + run;
    const years = new Set(
      (await db.client.season.findMany({ select: { year: true } })).map((s) => s.year),
    );
    const year = Array.from({ length: 200 }, (_, i) => 2000 + i).find((y) => !years.has(y))!;
    await db.client.season.create({
      data: {
        id: seasonId,
        year,
        name: { 'zh-CN': '往届' },
        isCurrent: false,
        notice: {},
        scheduleNote: {},
        status: 'PUBLISHED',
      },
    });
    await db.client.event.create({
      data: {
        id: eventId,
        slug,
        seasonId,
        name: { 'zh-CN': '公开赛事', en: 'Public event' },
        summary: {},
        description: {},
        startAt: new Date('2020-06-01'),
        endAt: new Date('2020-06-02'),
        timezone: 'Asia/Shanghai',
        country: 'CN',
        city: {},
        venue: {},
        divisions: [],
        priceOverrides: {},
        allowInvitationLetter: false,
        notes: {},
        featured: false,
        status: 'DRAFT',
        seo: {},
      },
    });
    const change = (data: Prisma.EventUpdateInput) =>
      db.client.event.update({ where: { id: eventId }, data });
    const choices = async (cookies: string[], language: string) =>
      (await get('website-content/' + language + '/partner-events', cookies).expect(200)).body.data;
    const save = { action: 'save', version: 0, eventId };
    expect(await choices(editor, 'en')).not.toContainEqual(
      expect.objectContaining({ id: eventId }),
    );
    await write(slot, editor, save).expect(400);
    await change({ status: 'ARCHIVED', publishedAt: new Date() });
    expect(await choices(editor, 'zh-CN')).toContainEqual({ id: eventId, name: '公开赛事', slug });
    expect(await choices(publisher, 'en')).toContainEqual({
      id: eventId,
      name: 'Public event',
      slug,
    });
    await write(slot, editor, save).expect(200);
    await change({ deletedAt: new Date() });
    await write(slot, publisher, { action: 'publish', version: 1 }).expect(400);
    expect((await read()).has(slot)).toBe(false);
    await change({ deletedAt: null });
    await publish(slot, 1);
    expect((await read()).get(slot)).toEqual({ eventId, eventSlug: slug });
    expect((await read('en')).has(slot)).toBe(false);
    await change({ slug: slug + '-renamed' });
    expect((await read()).get(slot)?.eventSlug).toBe(slug + '-renamed');
    await change({ deletedAt: new Date() });
    expect((await read()).has(slot)).toBe(false);
    expect((await list(editor)).get(slot)?.live).toEqual({ eventId });
    await write(slot, editor, { action: 'reset', version: 2 }).expect(200);
    await publish(slot, 3);
    await change({ deletedAt: null });
    expect((await read()).has(slot)).toBe(false);
    expect((await list(editor)).get(slot)?.original).toBe('01M6VFPS1MEVTE4K8NN3WN46BN');
  });

  it('keeps global site assets and SEO intact while publishing and clearing locale overrides', async () => {
    for (const id of [logo, favicon, replacement])
      await db.client.file.create({
        data: {
          id,
          bucket: 'PUBLIC',
          objectKey: 'website/' + id + '.png',
          purpose: 'CONTENT_IMAGE',
          originalName: 'brand.png',
          mime: 'image/png',
          size: 512,
          ownerType: 'ADMIN',
          ownerId: adminIds[0],
          status: 'READY',
          readyAt: new Date(),
        },
      });
    const setting = (key: string, value: object) =>
      put('settings/' + key, root, {
        version: settings.find((row) => row.key === key)!.version,
        value,
      }).expect(200);
    const original = await list(root);
    await get('settings/site.basic', editor).expect(403);
    await setting('site.basic', {
      name: { 'zh-CN': '站点' },
      logoFileId: logo,
      faviconFileId: favicon,
    });
    await setting('site.seo', {
      title: { 'zh-CN': '站点标题', en: 'Site title' },
      description: { 'zh-CN': '站点摘要' },
      keywords: { 'zh-CN': '联盟' },
    });
    const site = async (lang = 'zh-CN') =>
      (await api.get('/api/v1/site?lang=' + lang).expect(200)).body.data;
    const defaults = await site();
    expect(defaults).toMatchObject({
      logo: { id: logo },
      favicon: { id: favicon },
      seo: { title: '站点标题', description: '站点摘要', keywords: '联盟' },
    });
    expect((await site('en')).seo.title).toBe('Site title');
    const basic = await get('settings/site.basic', root).expect(200);
    expect(basic.body.data.imageUrls).toMatchObject({
      [logo]: defaults.logo.url,
      [favicon]: defaults.favicon.url,
    });
    for (const slot of ['image.nav.logo', 'image.meta.favicon']) {
      const body = { action: 'save', version: 0, fileId: replacement, alt: '独立位置' };
      await write(slot, editor, body).expect(403);
      await write(slot, root, body).expect(200);
      await write(slot, publisher, { action: 'publish', version: 1 }).expect(403);
      await publish(slot, 1, 'zh-CN', root);
    }
    await write('meta.description', editor, {
      action: 'save',
      version: 0,
      text: '中文位置摘要',
    }).expect(200);
    await publish('meta.description', 1);
    const published = await read();
    expect(published.get('meta.description')).toEqual({ text: '中文位置摘要' });
    expect(published.has('image.footer.logo')).toBe(false);
    expect((await site()).seo).toEqual(defaults.seo);
    const en = await read('en');
    for (const slot of ['image.nav.logo', 'image.meta.favicon', 'meta.description']) {
      const image = slot.startsWith('image.');
      if (image)
        expect(published.get(slot)).toMatchObject({ fileId: replacement, url: expect.any(String) });
      expect(en.has(slot)).toBe(false);
      await write(slot, image ? root : editor, { action: 'reset', version: 2 }).expect(200);
      await publish(slot, 3, 'zh-CN', image ? root : publisher);
    }
    const reset = await read(),
      fields = await list(root);
    for (const slot of ['image.nav.logo', 'image.meta.favicon', 'meta.description']) {
      expect(reset.has(slot)).toBe(false);
      expect(fields.get(slot)?.original).toEqual(original.get(slot)!.original);
    }
    expect(await site()).toMatchObject({
      logo: defaults.logo,
      favicon: defaults.favicon,
      seo: defaults.seo,
    });
  });
});
