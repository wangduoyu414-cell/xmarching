import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import request from 'supertest';
import { AdminPagesController } from '../src/api/admin/pages.controller';
import { AdminSettingsController } from '../src/api/admin/settings.controller';
import { AdminArticlesController } from '../src/api/admin/articles.controller';
import { AdminEventsController } from '../src/api/admin/events.controller';
import {
  AdminProductsController,
  AdminProductCategoriesController,
} from '../src/api/admin/products.controller';
import { AdminFilesController } from '../src/api/admin/files.controller';
import { SecurityGuard } from '../src/common/security';
import { ErrorsFilter, ResponseInterceptor, validationPipe } from '../src/common/http';
import { RateLimit } from '../src/common/redis-tools';
import { Env } from '../src/config/env';
import { Db } from '../src/infra/prisma';
import { Sessions, Principal } from '../src/domain/auth/sessions';
import { AdminAuth } from '../src/domain/auth/admin-auth';
import { Consents } from '../src/domain/auth/consents';
import { Settings } from '../src/domain/site/settings';
import { SettingsManagement } from '../src/domain/site/settings-management';
import { Pages } from '../src/domain/content/pages';
import { Articles } from '../src/domain/content/articles';
import { Events } from '../src/domain/events/events';
import { EventFollows } from '../src/domain/events/event-follows';
import { Products } from '../src/domain/products/products';
import { ContentCatalog } from '../src/domain/content/catalog';
import { Files } from '../src/domain/files/files';
import {
  assertEditorFields,
  assertArticleEditable,
  assertContentPublishVersion,
  assertPageScope,
  assertSettingScope,
} from '../src/domain/content/editor-policy';
import { assertContentFile, assertContentUpload } from '../src/domain/files/content-file-policy';
import { ROLES } from '../prisma/seed/roles';
import { testEnv } from './env';

const editorPermissions = ROLES.find((role) => role.code === 'DAILY_EDITOR')!.permissions;
const publisherPermissions = ROLES.find((role) => role.code === 'DAILY_PUBLISHER')!.permissions;
const principal = (permissions: string[] = editorPermissions): Principal => ({
  id: 'editor',
  sessionId: 'session',
  typ: 'admin',
  permissions,
});

describe('P03 restricted content permissions', () => {
  test.each([
    ['event', 'priceBase', 100],
    ['event', 'startAt', '2027-01-01T00:00:00Z'],
    ['event', 'timezone', 'UTC'],
    ['event', 'registrationClosesAt', null],
    ['event', 'quota', 99],
    ['event', 'registrationMode', 'ONLINE'],
    ['event', 'divisions', []],
    ['product', 'specs', []],
    ['product', 'status', 'ON_SALE'],
    ['product', 'minPriceBase', 100],
    ['product', 'stock', 99],
    ['article', 'activity', null],
    ['article', 'activity', { registrationMode: 'ONLINE' }],
    ['article', 'categoryCode', 'LEARNING'],
  ] as const)('rejects %s field %s even when directly submitted', (kind, field, value) => {
    expect(() => assertEditorFields(principal(), kind, { version: 1, [field]: value })).toThrow();
  });
  test.each(['article', 'event', 'product'] as const)(
    'keeps authorized %s operator capability when roles are combined',
    (kind) => {
      expect(() =>
        assertEditorFields(principal([...editorPermissions, kind + ':write']), kind, {
          activity: {},
          priceBase: 100,
          specs: [],
        }),
      ).not.toThrow();
    },
  );
  test('safe title edits are accepted without operational fields', () => {
    expect(() =>
      assertEditorFields(principal(), 'event', { version: 4, name: { en: 'New title' } }),
    ).not.toThrow();
  });
  test('new news drafts allow their initial identifiers, never activity or pinning', () => {
    const input = {
      slug: 'news-draft',
      categoryCode: 'NEWS',
      title: { en: 'Title' },
      pinned: false,
    };
    expect(() => assertEditorFields(principal(), 'article', input, true)).not.toThrow();
    expect(() =>
      assertEditorFields(principal(), 'article', { ...input, pinned: true }, true),
    ).toThrow();
    expect(() =>
      assertEditorFields(principal(), 'article', { ...input, activity: null }, true),
    ).toThrow();
    expect(() => assertEditorFields(principal(), 'article', input)).toThrow();
  });
  test.each(['PRIVACY_POLICY', 'GUARDIAN_NOTICE', 'USER_AGREEMENT', 'LEGAL_NOTICE', 'UNKNOWN'])(
    'does not authorize page %s',
    (key) => {
      expect(() => assertPageScope(principal(), key, 'write')).toThrow();
      expect(() => assertPageScope(principal(publisherPermissions), key, 'publish')).toThrow();
    },
  );
  test.each(['auth.policy', 'features', 'order.config', 'registration.config', 'site.basic'])(
    'does not authorize setting %s',
    (key) => {
      expect(() => assertSettingScope(principal(), key, 'read')).toThrow();
      expect(() => assertSettingScope(principal(), key, 'write')).toThrow();
    },
  );
  test.each(['PUBLISHED', 'SCHEDULED'])(
    'blocks %s mutation by legacy writer and restricted editor',
    (status) => {
      expect(() => assertArticleEditable(status, ['article:write'])).toThrow();
      expect(() => assertArticleEditable(status, editorPermissions)).toThrow();
      expect(() => assertArticleEditable(status, ['article:publish'])).not.toThrow();
    },
  );
  test('editor grants exclude broad file, setting, product and operational writes', () => {
    for (const permission of [
      'file:read',
      'file:write',
      'setting:read',
      'setting:write',
      'article:publish',
      'event:write',
      'event:publish',
      'product:write',
      'inventory:adjust',
      'order:process',
      'ecosystem_operations:write',
    ])
      expect(editorPermissions).not.toContain(permission);
  });
  const image = {
    id: 'image',
    purpose: 'CONTENT_IMAGE',
    bucket: 'PUBLIC',
    mime: 'image/png',
    ownerType: 'ADMIN',
    ownerId: 'editor',
  };
  test('public content uploads and references stay within owner and purpose', () => {
    expect(() => assertContentFile(principal(), image)).not.toThrow();
    expect(() => assertContentFile(principal(), { ...image, ownerId: 'other' })).toThrow();
    expect(() => assertContentFile(principal(), { ...image, ownerType: 'USER' })).toThrow();
    expect(() => assertContentFile(principal(), { ...image, bucket: 'PRIVATE' })).toThrow();
    expect(() =>
      assertContentUpload(principal(), 'DOCUMENT', 'PUBLIC', 'application/pdf'),
    ).toThrow();
    expect(() =>
      assertContentFile(principal(), { ...image, ownerId: 'other' }, ['image']),
    ).not.toThrow();
    expect(() =>
      assertContentFile(principal(), { ...image, bucket: 'PRIVATE' }, ['image']),
    ).toThrow();
  });
});

describe('P03 domain write boundary', () => {
  const actor = { adminId: 'editor', ip: '', ua: '' };
  test('publishing checks the reviewed article version under the row lock and preserves legacy full-editor calls', async () => {
    const old = {
      id: 'article',
      version: 2,
      status: 'DRAFT',
      deletedAt: null,
      title: { en: 'Second draft' },
      content: { en: 'New text' },
    };
    const update = jest.fn(async () => ({ ...old, version: 3, status: 'PUBLISHED' }));
    const lock = jest.fn();
    const tx = {
      $queryRaw: lock,
      articleCategory: { findUnique: async () => ({ channel: 'NEWS' }) },
      article: { findUnique: async () => old, update },
      articleVersion: { createMany: jest.fn() },
      editorialReview: { count: async () => 0, deleteMany: jest.fn() },
      locale: { findMany: async () => [{ code: 'en', enabled: true, isDefault: true }] },
    };
    const service = Object.assign(Object.create(Articles.prototype), {
      db: { client: { $transaction: async (fn: (value: unknown) => unknown) => fn(tx) } },
      audit: { write: jest.fn() },
      translations: { prepareAuto: jest.fn(), wake: jest.fn() },
      changed: jest.fn(),
      adminView: async (row: unknown) => row,
    }) as Articles;
    await expect(
      service.publish('article', undefined, actor, principal(publisherPermissions)),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(
      service.publish('article', undefined, actor, principal(publisherPermissions), 1),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    expect(update).not.toHaveBeenCalled();
    expect(lock).toHaveBeenCalledTimes(4);
    await service.publish('article', undefined, actor, principal(publisherPermissions), 2);
    expect(update).toHaveBeenCalledTimes(1);
    await service.publish(
      'article',
      undefined,
      actor,
      principal(['article:write', 'article:publish']),
    );
    expect(update).toHaveBeenCalledTimes(2);
    await expect(
      service.publish(
        'article',
        undefined,
        actor,
        principal(['article:write', 'article:publish']),
        1,
      ),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
  });
  test('page publication refuses an unreviewed newer draft before creating a public snapshot', async () => {
    const create = jest.fn();
    const tx = {
      $queryRaw: jest.fn(),
      page: { findUnique: async () => ({ key: 'ABOUT_INTRO', version: 6 }) },
      pageVersion: { create },
    };
    const service = Object.assign(Object.create(Pages.prototype), {
      db: { client: { $transaction: async (fn: (value: unknown) => unknown) => fn(tx) } },
    }) as Pages;
    await expect(
      service.publish(
        'ABOUT_INTRO',
        { requireReconsent: false, expectedVersion: 5 },
        actor,
        principal(publisherPermissions),
      ),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    await expect(
      service.publish(
        'ABOUT_INTRO',
        { requireReconsent: false },
        actor,
        principal(publisherPermissions),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(create).not.toHaveBeenCalled();
  });
  test('event title patch preserves business settings before publication and is blocked once public', async () => {
    const old = {
      id: 'event',
      version: 4,
      deletedAt: null,
      status: 'DRAFT',
      name: { en: 'Before' },
      description: {},
      notes: {},
      divisions: [],
      startAt: new Date('2027-03-01T02:00:00Z'),
      endAt: new Date('2027-03-01T06:00:00Z'),
      timezone: 'Asia/Shanghai',
      priceBase: 90000,
      priceOverrides: { USD: 13000 },
      quota: 12,
      registrationMode: 'ONLINE',
      registrationClosesAt: new Date('2027-02-20T00:00:00Z'),
    };
    const update = jest.fn(async ({ data }: { data: object }) => ({ ...old, ...data }));
    const tx = { event: { update } };
    const service = Object.assign(Object.create(Events.prototype), {
      db: {
        client: {
          locale: { findMany: async () => [{ code: 'en', enabled: true, isDefault: true }] },
          $transaction: async (fn: (value: unknown) => unknown) => fn(tx),
        },
      },
      row: async () => old,
      validate: async () => {},
      view: async (row: unknown) => row,
      rich: { localized: (text: unknown) => text, imageKeys: () => [] },
      audit: { write: jest.fn() },
      changes: { changed: jest.fn() },
    });
    await (service as Events).save(
      { version: 4, name: { en: 'After' } },
      principal(),
      actor,
      'event',
    );
    expect(update.mock.calls[0][0].data).toMatchObject({
      name: { en: 'After' },
      startAt: old.startAt,
      endAt: old.endAt,
      timezone: old.timezone,
      priceBase: old.priceBase,
      priceOverrides: old.priceOverrides,
      quota: 12,
      registrationMode: 'ONLINE',
      registrationClosesAt: old.registrationClosesAt,
    });
    await expect(
      (service as Events).save({ version: 3, name: { en: 'Stale' } }, principal(), actor, 'event'),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    for (const status of ['PUBLISHED', 'ARCHIVED']) {
      old.status = status;
      await expect(
        (service as Events).save(
          { version: 4, name: { en: 'Direct' } },
          principal(),
          actor,
          'event',
        ),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    }
    expect(update).toHaveBeenCalledTimes(1);
  });
  test.each(['PUBLISHED', 'SCHEDULED'])(
    'article %s remains untouched when the editor saves or restores',
    async (status) => {
      const old = { id: 'article', status, version: 7, deletedAt: null };
      const tx = {
        $queryRaw: jest.fn(),
        article: { findUnique: jest.fn().mockResolvedValue(old), update: jest.fn() },
      };
      const db = {
        client: {
          locale: { findMany: async () => [{ code: 'en', enabled: true, isDefault: true }] },
          $transaction: async (fn: (tx: unknown) => unknown) => fn(tx),
        },
      };
      const articles = new Articles(
        db as unknown as Db,
        ...([{}, {}, {}, { register: jest.fn() }, {}, {}, {}, {}, {}, {}] as unknown as [
          ConstructorParameters<typeof Articles>[1],
          ConstructorParameters<typeof Articles>[2],
          ConstructorParameters<typeof Articles>[3],
          ConstructorParameters<typeof Articles>[4],
          ConstructorParameters<typeof Articles>[5],
          ConstructorParameters<typeof Articles>[6],
          ConstructorParameters<typeof Articles>[7],
          ConstructorParameters<typeof Articles>[8],
          ConstructorParameters<typeof Articles>[9],
          ConstructorParameters<typeof Articles>[10],
        ]),
      );
      await expect(
        articles.save({ version: 7, title: { en: 'Not public' } }, principal(), actor, 'article'),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      old.deletedAt = new Date() as unknown as null;
      await expect(articles.action('article', 'restore', actor, principal())).rejects.toMatchObject(
        { code: 'FORBIDDEN' },
      );
      expect(tx.article.update).not.toHaveBeenCalled();
    },
  );
  test('event and product services reject protected fields before touching storage', async () => {
    const event = Object.create(Events.prototype) as Events;
    const product = Object.create(Products.prototype) as Products;
    await expect(
      event.save({ version: 1, quota: 20 }, principal(), actor, 'event'),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      product.save({ version: 1, specs: [] }, principal(), actor, 'product'),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('P03 real HTTP guards and controller scope (no infrastructure)', () => {
  let app: INestApplication;
  let activePermissions: string[];
  const updatePage = jest.fn().mockResolvedValue({ key: 'ABOUT_INTRO' });
  const publishPage = jest.fn().mockResolvedValue({ key: 'ABOUT_INTRO' });
  const settingSave = jest.fn().mockResolvedValue({ key: 'site.contact' });
  const save = (kind: 'article' | 'event' | 'product') =>
    jest.fn(async (input: object, p: Principal) => {
      assertEditorFields(p, kind, input);
      return { id: 'record' };
    });
  const saveEvent = save('event'),
    saveProduct = save('product'),
    saveArticle = save('article');
  beforeAll(async () => {
    Object.assign(process.env, testEnv());
    const module = await Test.createTestingModule({
      controllers: [
        AdminPagesController,
        AdminSettingsController,
        AdminArticlesController,
        AdminEventsController,
        AdminProductsController,
        AdminProductCategoriesController,
        AdminFilesController,
      ],
      providers: [
        Env,
        { provide: Db, useValue: {} },
        {
          provide: Sessions,
          useValue: { verify: async () => principal(['setting:write', 'article:publish']) },
        },
        { provide: AdminAuth, useValue: { me: async () => ({ permissions: activePermissions }) } },
        { provide: Consents, useValue: {} },
        { provide: Settings, useValue: {} },
        { provide: RateLimit, useValue: { check: async () => {} } },
        { provide: Pages, useValue: { update: updatePage, publish: publishPage } },
        {
          provide: SettingsManagement,
          useValue: {
            save: settingSave,
            detail: async (key: string) => ({ key }),
            list: async () => [
              { key: 'site.contact' },
              { key: 'auth.policy' },
              { key: 'homeHero' },
            ],
          },
        },
        {
          provide: Articles,
          useValue: {
            save: saveArticle,
            draft: async () => ({}),
            saveDraft: async () => ({}),
            discardDraft: async () => ({}),
            applyDraft: async () => ({}),
            publish: async (
              _id: string,
              _at: string | undefined,
              _actor: unknown,
              p: Principal,
              expectedVersion?: number,
            ) => {
              assertContentPublishVersion(p, 'article', 2, expectedVersion);
              return {};
            },
          },
        },
        {
          provide: Events,
          useValue: {
            save: saveEvent,
            saveDraft: async () => ({}),
            applyDraft: async () => ({}),
            discardDraft: async () => ({}),
            action: async () => ({}),
          },
        },
        { provide: EventFollows, useValue: {} },
        { provide: Products, useValue: { save: saveProduct } },
        { provide: ContentCatalog, useValue: {} },
        {
          provide: Files,
          useValue: {
            policy: async (p: Principal, purpose: string, input: { contentType: string }) => {
              assertContentUpload(p, purpose, 'PUBLIC', input.contentType);
              return {};
            },
          },
        },
        { provide: APP_GUARD, useClass: SecurityGuard },
      ],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(validationPipe());
    app.useGlobalFilters(new ErrorsFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();
  });
  beforeEach(() => {
    activePermissions = [...editorPermissions];
  });
  afterAll(() => app.close());
  const api = () => request(app.getHttpServer());
  const headers = {
    Authorization: 'Bearer stale-session-permissions',
    'X-Requested-With': 'xmarching-admin',
  };
  test('fresh role permissions replace stale session grants, including OR-only routes', async () => {
    await api()
      .put('/api/admin/v1/settings/auth.policy')
      .set(headers)
      .send({ version: 0, value: {} })
      .expect(403);
    activePermissions = [];
    await api()
      .patch('/api/admin/v1/events/record')
      .set(headers)
      .send({ version: 0, name: { en: 'Title' } })
      .expect(403);
    expect(saveEvent).not.toHaveBeenCalled();
  });
  test('allows content patch, rejects controlled fields and does not grant category mutation', async () => {
    await api()
      .patch('/api/admin/v1/events/record')
      .set(headers)
      .send({ version: 1, name: { en: 'Title' } })
      .expect(200);
    await api()
      .patch('/api/admin/v1/events/record')
      .set(headers)
      .send({ version: 1, quota: 10 })
      .expect(403);
    await api()
      .patch('/api/admin/v1/products/record')
      .set(headers)
      .send({ version: 1, name: { en: 'Title' } })
      .expect(200);
    await api().patch('/api/admin/v1/product-categories/record').set(headers).send({}).expect(403);
    await api().post('/api/admin/v1/products/record/on-sale').set(headers).send({}).expect(403);
  });
  test('only event publishers can approve or discard, and copy submissions cannot include business fields', async () => {
    const path = '/api/admin/v1/events/record/editorial-draft';
    const versions = { baseVersion: 4, draftVersion: 2 };
    const fields = { name: { en: 'Revised' }, summary: {}, description: {} };
    await api()
      .put(path)
      .set(headers)
      .send({ ...versions, fields })
      .expect(200);
    await api()
      .put(path)
      .set(headers)
      .send({ ...versions, fields: { ...fields, quota: 10 } })
      .expect(400);
    for (const permissions of [editorPermissions, publisherPermissions, ['event:write']]) {
      activePermissions = [...permissions];
      for (const action of ['apply', 'discard'])
        await api()
          .post(path + '/' + action)
          .set(headers)
          .send(versions)
          .expect(403);
    }
    activePermissions = ['event:publish'];
    for (const action of ['apply', 'discard'])
      await api()
        .post(path + '/' + action)
        .set(headers)
        .send(versions)
        .expect(200);
    await api()
      .put(path)
      .set(headers)
      .send({ ...versions, fields })
      .expect(403);
    const publish = '/api/admin/v1/events/record/publish';
    await api().post(publish).set(headers).send({}).expect(400);
    await api().post(publish).set(headers).send({ expectedVersion: 0 }).expect(200);
  });
  test('page write and publication are independently scoped to the approved key', async () => {
    await api()
      .patch('/api/admin/v1/pages/ABOUT_INTRO')
      .set(headers)
      .send({ version: 1, title: { en: 'About' } })
      .expect(200);
    await api()
      .patch('/api/admin/v1/pages/GUARDIAN_NOTICE')
      .set(headers)
      .send({ version: 1, title: { en: 'Bad' } })
      .expect(403);
    await api()
      .post('/api/admin/v1/pages/ABOUT_INTRO/publish')
      .set(headers)
      .send({ requireReconsent: false })
      .expect(403);
    activePermissions = [...publisherPermissions];
    await api()
      .post('/api/admin/v1/pages/ABOUT_INTRO/publish')
      .set(headers)
      .send({ requireReconsent: false })
      .expect(200);
    await api()
      .post('/api/admin/v1/pages/PRIVACY_POLICY/publish')
      .set(headers)
      .send({ requireReconsent: false })
      .expect(403);
    await api()
      .post('/api/admin/v1/pages/ABOUT_INTRO/publish')
      .set(headers)
      .send({ requireReconsent: true })
      .expect(403);
    expect(publishPage).toHaveBeenCalledTimes(1);
  });
  test('settings listing and keyed writes exclude system configuration', async () => {
    const res = await api().get('/api/admin/v1/settings').set(headers).expect(200);
    expect(res.body.data.map((row: { key: string }) => row.key)).toEqual([
      'site.contact',
      'homeHero',
    ]);
    await api().get('/api/admin/v1/settings/order.config').set(headers).expect(403);
    await api()
      .put('/api/admin/v1/settings/site.contact')
      .set(headers)
      .send({ version: 1, value: {} })
      .expect(200);
    await api()
      .put('/api/admin/v1/settings/features')
      .set(headers)
      .send({ version: 1, value: {} })
      .expect(403);
    expect(settingSave).toHaveBeenCalledTimes(1);
  });
  test('restricted publication requires the exact version checked in the UI', async () => {
    activePermissions = [...publisherPermissions];
    await api().post('/api/admin/v1/articles/record/publish').set(headers).send({}).expect(400);
    await api()
      .post('/api/admin/v1/articles/record/publish')
      .set(headers)
      .send({ expectedVersion: 1 })
      .expect(409);
    await api()
      .post('/api/admin/v1/articles/record/publish')
      .set(headers)
      .send({ expectedVersion: 2 })
      .expect(200);
  });
  test('article revisions keep editor and publisher actions separate and recheck current grants', async () => {
    const path = '/api/admin/v1/articles/record/editorial-draft';
    const body = {
      baseVersion: 7,
      draftVersion: 0,
      fields: {
        title: { en: 'Title' },
        summary: {},
        content: { en: '<p>Body</p>' },
        tags: [],
        seo: { title: {}, description: {} },
      },
    };
    await api().get(path).set(headers).expect(200);
    await api().put(path).set(headers).send(body).expect(200);
    await api()
      .put(path)
      .set(headers)
      .send({ ...body, fields: { ...body.fields, activity: { quota: 2 } } })
      .expect(400);
    await api()
      .post(path + '/apply')
      .set(headers)
      .send({ baseVersion: 7, draftVersion: 1 })
      .expect(403);
    activePermissions = [...publisherPermissions];
    await api()
      .post(path + '/apply')
      .set(headers)
      .send({ baseVersion: 7 })
      .expect(400);
    await api()
      .post(path + '/apply')
      .set(headers)
      .send({ baseVersion: 7, draftVersion: 1 })
      .expect(200);
    await api().put(path).set(headers).send(body).expect(403);
    activePermissions = [];
    await api()
      .post(path + '/apply')
      .set(headers)
      .send({ baseVersion: 7, draftVersion: 1 })
      .expect(403);
    await api().get(path).set(headers).expect(403);
  });
  test('restricted editor cannot change global alt on an already published image', async () => {
    await api()
      .patch('/api/admin/v1/files/own-published-image')
      .set(headers)
      .send({ alt: { en: 'Unreviewed replacement' } })
      .expect(403);
    const files = Object.create(Files.prototype) as Files;
    await expect(
      files.alt(principal(), 'own-published-image', { en: 'Bypass' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
  test('restricted upload grant does not grant document upload or article publishing', async () => {
    await api()
      .post('/api/admin/v1/uploads/policy')
      .set(headers)
      .send({ purpose: 'CONTENT_IMAGE', fileName: 'cover.png', contentType: 'image/png', size: 10 })
      .expect(200);
    await api()
      .post('/api/admin/v1/uploads/policy')
      .set(headers)
      .send({
        purpose: 'DOCUMENT',
        fileName: 'private.pdf',
        contentType: 'application/pdf',
        size: 10,
      })
      .expect(403);
    await api().post('/api/admin/v1/articles/record/publish').set(headers).send({}).expect(403);
  });
});
