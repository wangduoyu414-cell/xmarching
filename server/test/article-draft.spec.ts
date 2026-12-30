import 'reflect-metadata';
import { Articles } from '../src/domain/content/articles';
import { ContentPresentation } from '../src/domain/content/presentation';
import { Prices } from '../src/domain/site/prices';
import { ArticleDraftFieldsDto } from '../src/domain/content/article.dto';
import { readSnapshot } from '../src/domain/content/article-versions';
import { assertDraftVersions, readArticleDraft } from '../src/domain/content/article-draft';
import { RichText } from '../src/domain/content/rich-text';
import { Files } from '../src/domain/files/files';
import { Search } from '../src/domain/search/search';
import {
  TRANSLATABLE,
  textFields,
  TranslationStore,
} from '../src/domain/content/translation-store';
import {
  Article,
  ArticleVersion,
  EditorialReview,
  File as StoredFile,
} from '../src/generated/prisma/client';
import { Principal } from '../src/domain/auth/sessions';
import { Env } from '../src/config/env';
import { Db } from '../src/infra/prisma';

const editor: Principal = {
  id: 'editor',
  typ: 'admin',
  sessionId: 'session',
  permissions: ['article:read', 'article:content', 'file:content'],
};
const publisher: Principal = {
  ...editor,
  id: 'publisher',
  permissions: ['article:read', 'article:publish'],
};
const actor = { adminId: 'editor', ip: 'local', ua: 'test' };
const locales = [{ code: 'en', enabled: true, isDefault: true, fallbackChain: [] }];
const freshFields = (): ArticleDraftFieldsDto => ({
  title: { en: 'Revised title' },
  summary: { en: 'Revised summary' },
  content: { en: '<p>Revised article</p><script>secret()</script>' },
  coverFileId: null,
  author: 'Editorial',
  tags: ['revision'],
  seo: { title: {}, description: {} },
});
function fixture() {
  let row = {
    id: 'article',
    slug: 'original-url',
    categoryCode: 'NEWS',
    title: { en: 'Live title' },
    summary: { en: 'Live summary' },
    content: { en: '<p>Live article</p>' },
    seo: { title: {}, description: {} },
    activity: null,
    coverFileId: null,
    author: null,
    tags: [],
    version: 7,
    editorialDraft: null,
    translationMeta: null,
    status: 'PUBLISHED',
    publishedAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    createdAt: new Date('2026-01-01'),
    deletedAt: null,
    viewCount: 4,
    pinned: false,
  } as unknown as Article;
  const media = new Map<string, StoredFile>();
  const category = { code: 'NEWS', channel: 'NEWS', name: { en: 'News' } };
  const article = {
    findUnique: jest.fn(async () => row),
    findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) =>
      where.slug || where.id === row.id ? row : null,
    ),
    findMany: jest.fn(async () => [row]),
    update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
      row = { ...row, ...data, version: data.version ? row.version + 1 : row.version } as Article;
      return row;
    }),
  };
  const versions: ArticleVersion[] = [];
  const decisions = new Map<string, EditorialReview>();
  const client = {
    article,
    articleVersion: {
      createMany: async ({ data }: { data: ArticleVersion[] }) => {
        for (const item of data)
          if (
            !versions.some(
              (row) => item.version === row.version && item.draftVersion === row.draftVersion,
            )
          )
            versions.unshift(item);
      },
      findMany: async () => versions,
      findFirst: async ({ where }: { where: { id: string; articleId: string } }) =>
        versions.find((r) => r.id === where.id && r.articleId === where.articleId),
    },
    editorialReview: {
      count: async () => decisions.size,
      findMany: async () => [...decisions.values()],
      upsert: async ({ create }: { create: EditorialReview }) =>
        decisions.set(create.locale, create),
      deleteMany: async () => decisions.clear(),
      updateMany: async ({
        where,
        data,
      }: {
        where: { locale: { in: string[] } };
        data: Partial<EditorialReview>;
      }) => {
        for (const code of where.locale.in) Object.assign(decisions.get(code)!, data);
      },
    },
    $queryRaw: jest.fn(),
    locale: { findMany: async () => [...locales, { ...locales[0], code: 'fr', isDefault: false }] },
    articleCategory: { findUnique: async () => category, findUniqueOrThrow: async () => category },
    file: {
      findUnique: async ({ where }: { where: { objectKey: string } }) =>
        [...media.values()].find((f) => f.objectKey === where.objectKey) ?? null,
      findFirst: async ({
        where,
      }: {
        where: { id: string; status: string; purpose: { in: string[] }; ownerType: string };
      }) => {
        const f = media.get(where.id);
        return f &&
          f.status === where.status &&
          where.purpose.in.includes(f.purpose) &&
          f.ownerType === where.ownerType
          ? f
          : null;
      },
    },
  };
  const db = {
    client: { ...client, $transaction: async (fn: (tx: typeof client) => unknown) => fn(client) },
  };
  const jobs = { revalidate: jest.fn(), kick: jest.fn() };
  const audit = { write: jest.fn() };
  const presentation = Object.assign(
    new ContentPresentation(db as unknown as Db, undefined as never),
    {
      fileRef: async (id: string | null) => (id ? { id, url: null } : null),
      metadata: async () => ({}),
    },
  );
  const rich = new RichText({
    get: (key: string) => (key === 'CDN_BASE_URL' ? 'https://cdn.test/public' : ''),
  } as unknown as Env);
  const service = Object.assign(Object.create(Articles.prototype), {
    db,
    jobs,
    audit,
    presentation,
    prices: Object.create(Prices.prototype) as Prices,
    rich,
    files: Object.create(Files.prototype) as Files,
    cache: {
      remember: async (
        _key: string,
        _args: object,
        _lang: string,
        _tags: string[],
        _seconds: number,
        load: () => unknown,
      ) => load(),
    },
    cs: { list: async () => [] },
    translations: { prepareAuto: jest.fn(), wake: jest.fn() },
  }) as Articles;
  const search = Object.assign(Object.create(Search.prototype), { db, presentation }) as Search;
  const file = (patch: Partial<StoredFile> = {}) => {
    const value = {
      id: 'photo',
      objectKey: 'photo.png',
      ownerId: editor.id,
      ownerType: 'ADMIN',
      bucket: 'PUBLIC',
      purpose: 'CONTENT_IMAGE',
      status: 'READY',
      mime: 'image/png',
      ...patch,
    } as StoredFile;
    media.set(value.id, value);
    return value;
  };
  return { service, search, jobs, audit, article, client, media, file, row: () => row, category };
}

test('saving a revision keeps public detail, old URL, search, translations, admin rows and audit isolated', async () => {
  const f = fixture(),
    before = structuredClone(f.row());
  const view = await f.service.saveDraft(
    'article',
    { baseVersion: 7, draftVersion: 0, fields: freshFields() },
    editor,
    actor,
  );
  expect(view).toMatchObject({
    articleVersion: 7,
    baseVersion: 7,
    draftVersion: 1,
    hasDraft: true,
  });
  expect(view.fields.content.en).toBe('<p>Revised article</p>');
  expect(f.row()).toMatchObject({
    title: before.title,
    content: before.content,
    slug: before.slug,
    status: before.status,
    version: 7,
    updatedAt: before.updatedAt,
  });
  expect(f.article.update.mock.calls[0][0].data).toEqual({
    editorialDraft: expect.any(Object),
    updatedAt: before.updatedAt,
  });
  expect(await f.service.detail('original-url', 'en')).toMatchObject({
    slug: 'original-url',
    title: 'Live title',
    content: '<p>Live article</p>',
  });
  expect(await f.search.documents('ARTICLE', 'en')).toEqual([
    expect.objectContaining({ slug: 'original-url', title: 'Live title', body: 'Live article' }),
  ]);
  expect(JSON.stringify(textFields(f.row(), TRANSLATABLE.ARTICLE))).not.toContain('Revised');
  const admin = await f.service.adminDetail('article');
  expect(admin).toMatchObject({ hasDraft: true, title: before.title });
  expect(admin).not.toHaveProperty('editorialDraft');
  expect(await f.service.detail('original-url', 'en')).not.toHaveProperty('hasDraft');
  expect(JSON.stringify(f.audit.write.mock.calls)).not.toContain('Revised');
  expect(f.jobs.revalidate).not.toHaveBeenCalled();
  expect(f.jobs.kick).not.toHaveBeenCalled();
});

test('stale edits, a newer draft, and original changes all return 409 without applying or overwriting', async () => {
  const f = fixture();
  await f.service.saveDraft(
    'article',
    { baseVersion: 7, draftVersion: 0, fields: freshFields() },
    editor,
    actor,
  );
  await expect(
    f.service.saveDraft(
      'article',
      { baseVersion: 7, draftVersion: 0, fields: freshFields() },
      editor,
      actor,
    ),
  ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
  f.row().version = 8;
  await expect(
    f.service.applyDraft('article', { baseVersion: 7, draftVersion: 1 }, publisher, actor),
  ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
  await expect(
    f.service.applyDraft('article', { baseVersion: 8, draftVersion: 1 }, publisher, actor),
  ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
  await expect(
    f.service.saveDraft(
      'article',
      { baseVersion: 8, draftVersion: 1, fields: freshFields() },
      editor,
      actor,
    ),
  ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
  expect(f.article.update).toHaveBeenCalledTimes(1);
});

test('discard retains a monotonic draft version so stale previews cannot apply a recreated revision', async () => {
  const f = fixture();
  await f.service.saveDraft(
    'article',
    { baseVersion: 7, draftVersion: 0, fields: freshFields() },
    editor,
    actor,
  );
  await f.service.discardDraft('article', { baseVersion: 7, draftVersion: 1 }, editor, actor);
  const discarded = await f.service.draft('article');
  expect(discarded).toMatchObject({
    hasDraft: false,
    draftVersion: 2,
    fields: { title: { en: 'Live title' } },
  });
  await f.service.saveDraft(
    'article',
    { baseVersion: 7, draftVersion: 2, fields: freshFields() },
    editor,
    actor,
  );
  await expect(
    f.service.applyDraft('article', { baseVersion: 7, draftVersion: 1 }, publisher, actor),
  ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
});

test('non-NEWS, scheduled, deleted, lost editor grants and protected fields cannot use the revision path', async () => {
  for (const change of ['LEARNING', 'SCHEDULED', 'DELETED', 'PERMISSION', 'FIELD']) {
    const f = fixture(),
      fields = freshFields();
    if (change === 'LEARNING') f.category.channel = 'LEARNING';
    if (change === 'SCHEDULED') f.row().status = 'SCHEDULED';
    if (change === 'DELETED') f.row().deletedAt = new Date();
    if (change === 'FIELD') Object.assign(fields, { slug: 'second-news', activity: { quota: 1 } });
    await expect(
      f.service.saveDraft(
        'article',
        { baseVersion: 7, draftVersion: 0, fields },
        change === 'PERMISSION' ? publisher : editor,
        actor,
      ),
    ).rejects.toBeDefined();
    expect(f.article.update).not.toHaveBeenCalled();
  }
  const f = fixture();
  await expect(
    f.service.save(
      { version: 7, title: { en: 'Bypass' } },
      { ...editor, permissions: [...editor.permissions, 'article:publish'] },
      actor,
      'article',
    ),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  expect(f.article.update).not.toHaveBeenCalled();
});

test.each(['PRIVATE', 'OTHER_OWNER', 'NOT_READY', 'WRONG_PURPOSE'])(
  'rejects %s new cover and inline references',
  async (kind) => {
    for (const inline of [false, true]) {
      const f = fixture();
      const media = f.file({
        ...(kind === 'PRIVATE' ? { bucket: 'PRIVATE' } : {}),
        ...(kind === 'OTHER_OWNER' ? { ownerId: 'other' } : {}),
        ...(kind === 'NOT_READY' ? { status: 'DELETED' } : {}),
        ...(kind === 'WRONG_PURPOSE' ? { purpose: 'REGISTRATION_ATTACHMENT' } : {}),
      });
      const fields = freshFields();
      if (inline) fields.content.en = '<p>Body</p><img src="https://cdn.test/public/photo.png">';
      else fields.coverFileId = media.id;
      await expect(
        f.service.saveDraft('article', { baseVersion: 7, draftVersion: 0, fields }, editor, actor),
      ).rejects.toBeDefined();
      expect(f.article.update).not.toHaveBeenCalled();
    }
  },
);

async function command(f: ReturnType<typeof fixture>, locale: string) {
  const { expectedVersion, draftVersion, languages } = await f.service.editorial('article');
  return {
    expectedVersion,
    draftVersion,
    locale,
    token: languages.find((row) => row.locale === locale)!.token,
  };
}

test('editing one language invalidates its prior approval even after undo, without losing the other approval', async () => {
  const f = fixture(),
    fields = freshFields();
  fields.title.fr = 'Titre';
  fields.content.fr = 'Texte';
  await f.service.saveDraft('article', { baseVersion: 7, draftVersion: 0, fields }, editor, actor);
  for (const locale of ['en', 'fr'])
    await f.service.review(
      'article',
      { ...(await command(f, locale)), approved: true },
      publisher,
      actor,
    );
  const stale = await command(f, 'fr');
  for (const [draftVersion, title] of [
    [1, 'Autre'],
    [2, 'Titre'],
  ] as const) {
    await f.service.saveDraft(
      'article',
      {
        baseVersion: 7,
        draftVersion,
        fields: { ...fields, title: { ...fields.title, fr: title } },
      },
      editor,
      actor,
    );
  }
  const state = await f.service.editorial('article');
  expect(state.languages.map((item) => item.status)).toEqual(['APPROVED', 'PENDING']);
  await expect(f.service.publishLocale('article', stale, publisher, actor)).rejects.toMatchObject({
    code: 'VERSION_CONFLICT',
  });
  await expect(
    f.service.publishLocale('article', await command(f, 'fr'), publisher, actor),
  ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
});

test.each(['DRAFT', 'OFFLINE', 'SCHEDULED', 'PUBLISHED'] as const)(
  'learning %s blocks daily publication, review, edits, restore, withdrawal and sorting',
  async (status) => {
    const f = fixture();
    f.row().status = status;
    f.category.channel = 'LEARNING';
    const pair = { expectedVersion: 7, draftVersion: 0 };
    const language = { ...pair, locale: 'en', token: 'x'.repeat(64) };
    const denied = { code: 'FORBIDDEN' };
    for (const time of [undefined, new Date(Date.now() + 60000).toISOString()])
      await expect(f.service.publish('article', time, actor, publisher, 7)).rejects.toMatchObject(
        denied,
      );
    await expect(f.service.action('article', 'offline', actor, publisher, 7)).rejects.toMatchObject(
      denied,
    );
    await expect(
      f.service.review('article', { ...language, approved: true }, publisher, actor),
    ).rejects.toMatchObject(denied);
    await expect(
      f.service.publishLocale('article', language, publisher, actor),
    ).rejects.toMatchObject(denied);
    await expect(
      f.service.restoreVersion('article', 'history', pair, editor, actor),
    ).rejects.toMatchObject(denied);
    await expect(
      f.service.save({ version: 7, title: { en: 'Edited' } }, editor, actor, 'article'),
    ).rejects.toMatchObject(denied);
    await expect(
      f.service.sort([{ id: 'article', sort: 1 }], actor, publisher),
    ).rejects.toMatchObject(denied);
    expect(f.article.update).not.toHaveBeenCalled();
    expect(f.audit.write).not.toHaveBeenCalled();
  },
);

test('daily publishers cannot approve or release a restricted learning revision', async () => {
  const f = fixture();
  await f.service.saveDraft(
    'article',
    { baseVersion: 7, draftVersion: 0, fields: freshFields() },
    editor,
    actor,
  );
  f.category.channel = 'LEARNING';
  const input = await command(f, 'en');
  const versions = { baseVersion: 7, draftVersion: 1 };
  await expect(f.service.applyDraft('article', versions, publisher, actor)).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });
  await expect(f.service.discardDraft('article', versions, editor, actor)).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });
  await expect(
    f.service.review('article', { ...input, approved: true }, publisher, actor),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  await expect(f.service.publishLocale('article', input, publisher, actor)).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });
});

test('automated translation of live text waits in the editorial draft and cannot overwrite a new human translation', async () => {
  const f = fixture();
  const store = Object.create(TranslationStore.prototype) as TranslationStore;
  const translate = () =>
    store.write(
      'ARTICLE',
      'article',
      f.row(),
      { title: { en: 'Live title', fr: 'Machine' } },
      f.client as never,
    );
  await translate();
  expect(f.row().title).toEqual({ en: 'Live title' });
  expect(readArticleDraft(f.row()).fields?.title.fr).toBe('Machine');
  const fields = readArticleDraft(f.row()).fields!;
  fields.title.fr = 'Human';
  await expect(translate()).rejects.toThrow('CONCURRENT_EDIT');
});

describe('version history across the migration boundary', () => {
  const row = {
    title: { en: 'Published' },
    version: 7,
    tags: [],
    status: 'PUBLISHED',
    seo: { title: {}, description: {} },
    editorialDraft: { baseVersion: 7, draftVersion: 2, fields: freshFields() },
  } as unknown as Article;
  test.each([
    'baseline',
    'draft.save',
    'draft.restore',
    'translation.draft',
    'draft.apply',
    'locale.publish',
    'offline',
    'publish',
  ])('%s distinguishes an archived draft from a published article', (action) => {
    const revision = ['baseline', 'draft.save', 'draft.restore', 'translation.draft'].includes(
      action,
    );
    const result = readSnapshot({
      snapshot: JSON.parse(JSON.stringify(row)),
      action,
    } as ArticleVersion);
    expect(result.revision).toBe(revision);
    expect(result.fields.title).toEqual({ en: revision ? 'Revised title' : 'Published' });
    expect(result).not.toHaveProperty('snapshot');
  });
  test('a legacy snapshot with no draft starts at draft version zero', () => {
    const old = { ...row, editorialDraft: null };
    expect(readArticleDraft(old)).toEqual({ baseVersion: 7, draftVersion: 0, fields: null });
    expect(assertDraftVersions(old, { baseVersion: 7, draftVersion: 0 }).fields).toBeNull();
  });
  test('an obsolete revision may only be discarded against the current article version', () => {
    const updated = { ...row, version: 8 };
    const pair = { baseVersion: 8, draftVersion: 2 };
    expect(() => assertDraftVersions(updated, pair)).toThrow(
      expect.objectContaining({ code: 'VERSION_CONFLICT' }),
    );
    expect(assertDraftVersions(updated, pair, true).baseVersion).toBe(7);
    expect(() => assertDraftVersions(updated, { ...pair, baseVersion: 7 }, true)).toThrow();
  });
});
