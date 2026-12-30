import 'reflect-metadata';
import { Articles } from '../src/domain/content/articles';
import { ContentPresentation } from '../src/domain/content/presentation';
import { Prices } from '../src/domain/site/prices';
import { ArticleDraftFieldsDto } from '../src/domain/content/article.dto';
import { articleDraftFields, readArticleDraft } from '../src/domain/content/article-draft';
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
import { Audit } from '../src/common/audit';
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

test('only the publisher atomically applies the reviewed pair of versions, preserving identity and publishing date', async () => {
  const f = fixture(),
    before = structuredClone(f.row());
  await f.service.saveDraft(
    'article',
    { baseVersion: 7, draftVersion: 0, fields: freshFields() },
    editor,
    actor,
  );
  await expect(
    f.service.applyDraft('article', { baseVersion: 7, draftVersion: 1 }, editor, actor),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  await expect(
    f.service.applyDraft('article', { baseVersion: 7, draftVersion: 0 }, publisher, actor),
  ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
  const result = await f.service.applyDraft(
    'article',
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
    title: { en: 'Revised title' },
  });
  expect(result).not.toHaveProperty('editorialDraft');
  expect(await f.service.detail('original-url', 'en')).toMatchObject({
    title: 'Revised title',
    content: '<p>Revised article</p>',
  });
  expect((await f.search.documents('ARTICLE', 'en'))[0].title).toBe('Revised title');
  expect(readArticleDraft(f.row())).toEqual({ baseVersion: 8, draftVersion: 2, fields: null });
  expect(f.jobs.revalidate).toHaveBeenCalledWith(
    expect.arrayContaining(['articles', 'article:original-url', 'home']),
  );
  expect(f.jobs.kick).toHaveBeenCalledWith('search.sync', { type: 'ARTICLE', id: 'article' });
});

test('successful apply reuses transactional audit differences for published history, without logging unpublished drafts', async () => {
  const f = fixture();
  const persist = jest.fn(async (input: { data: Record<string, unknown> }) => input.data);
  const audit = new Audit({ client: { auditLog: { create: persist } } } as unknown as Db);
  f.audit.write.mockImplementation((entry: Parameters<Audit['write']>[0]) => audit.write(entry));
  await f.service.saveDraft(
    'article',
    { baseVersion: 7, draftVersion: 0, fields: freshFields() },
    editor,
    actor,
  );
  expect(persist.mock.calls[0][0].data.after).toEqual({ baseVersion: 7, draftVersion: 1 });
  expect(JSON.stringify(persist.mock.calls)).not.toContain('Revised');
  await expect(
    f.service.applyDraft('article', { baseVersion: 7, draftVersion: 0 }, publisher, actor),
  ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
  expect(persist).toHaveBeenCalledTimes(1);
  await f.service.applyDraft('article', { baseVersion: 7, draftVersion: 1 }, publisher, actor);
  const publishedAudit = persist.mock.calls[1][0].data;
  expect(publishedAudit).toMatchObject({
    action: 'article.draft.apply',
    before: { version: 7, title: { en: 'Live title' }, content: { en: '<p>Live article</p>' } },
    after: {
      version: 8,
      title: { en: 'Revised title' },
      content: { en: '<p>Revised article</p>' },
    },
  });
  expect(publishedAudit.before).not.toHaveProperty('editorialDraft');
  expect(publishedAudit.after).not.toHaveProperty('editorialDraft');
  expect(publishedAudit.after).not.toHaveProperty('activity');
  expect(publishedAudit.after).not.toHaveProperty('slug');
  expect(publishedAudit.after).not.toHaveProperty('seo'); // unchanged fields are omitted by Audit.write
  expect(f.audit.write.mock.calls[1][1]).toBe(f.client);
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

test('retains an existing public image across editors, but rechecks readiness before applying', async () => {
  const f = fixture(),
    media = f.file({ ownerId: 'prior-editor' });
  f.row().coverFileId = media.id;
  const fields = articleDraftFields(f.row());
  fields.title = { en: 'Revised title' };
  await f.service.saveDraft('article', { baseVersion: 7, draftVersion: 0, fields }, editor, actor);
  media.status = 'DELETED';
  await expect(
    f.service.applyDraft('article', { baseVersion: 7, draftVersion: 1 }, publisher, actor),
  ).rejects.toMatchObject({ code: 'FILE_NOT_READY' });
  expect(f.row().title).toEqual({ en: 'Live title' });
  media.status = 'READY';
  await f.service.applyDraft('article', { baseVersion: 7, draftVersion: 1 }, publisher, actor);
  expect(f.row().coverFileId).toBe(media.id);
});

async function command(f: ReturnType<typeof fixture>, locale: string) {
  const { expectedVersion, draftVersion, languages } = await f.service.editorial('article');
  return {
    expectedVersion,
    draftVersion,
    locale,
    token: languages.find((row) => row.locale === locale)!.token,
  };
}

test('publishing one approved translation leaves all other fields and shared artwork pending', async () => {
  const f = fixture(),
    fields = freshFields();
  f.row().content = { en: '<p class="archive">Live article</p>' };
  fields.title.fr = 'Titre';
  fields.content.fr = '<p>Texte</p>';
  fields.summary.fr = 'Résumé';
  fields.seo.title.fr = 'SEO français';
  fields.seo.description.en = 'Pending metadata';
  await f.service.saveDraft('article', { baseVersion: 7, draftVersion: 0, fields }, editor, actor);
  const before = await command(f, 'fr');
  await expect(
    f.service.review('article', { ...before, approved: true }, editor, actor),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  await expect(f.service.publishLocale('article', before, publisher, actor)).rejects.toMatchObject({
    code: 'VALIDATION_FAILED',
  });
  await f.service.review('article', { ...before, approved: true }, publisher, actor);
  await expect(f.service.publishLocale('article', before, publisher, actor)).rejects.toMatchObject({
    code: 'VERSION_CONFLICT',
  });
  await f.service.review(
    'article',
    { ...(await command(f, 'en')), approved: false, note: 'Needs changes' },
    publisher,
    actor,
  );
  await expect(
    f.service.applyDraft('article', { baseVersion: 7, draftVersion: 1 }, publisher, actor),
  ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  await f.service.publishLocale('article', await command(f, 'fr'), publisher, actor);
  expect(f.row()).toMatchObject({
    title: { en: 'Live title', fr: 'Titre' },
    content: { en: '<p class="archive">Live article</p>', fr: '<p>Texte</p>' },
    author: null,
    tags: [],
    seo: { title: { fr: 'SEO français' } },
    version: 8,
  });
  expect((await f.service.detail('original-url', 'en')).seo.description).toBe('');
  const state = await f.service.editorial('article');
  expect(state.languages.find((l) => l.locale === 'en')).toMatchObject({
    status: 'REJECTED',
    note: 'Needs changes',
  });
  expect(state.languages.find((l) => l.locale === 'fr')?.status).toBe('LIVE');
  await f.service.review(
    'article',
    { ...(await command(f, 'en')), approved: true },
    publisher,
    actor,
  );
  await f.service.publishLocale('article', await command(f, 'en'), publisher, actor);
  expect(f.row()).toMatchObject({
    title: { en: 'Revised title', fr: 'Titre' },
    author: 'Editorial',
    tags: ['revision'],
  });
  expect(readArticleDraft(f.row()).fields).toBeNull();
});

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

test('first publication stages unapproved language, SEO and activity location outside public columns', async () => {
  const f = fixture();
  Object.assign(f.row(), {
    status: 'DRAFT',
    publishedAt: null,
    title: { en: 'Live', fr: 'Unreleased' },
    content: { en: 'Body', fr: 'SECRET' },
    activity: { location: { en: 'Here', fr: 'Hidden' }, quota: 10 },
    seo: { title: { fr: 'Private' }, description: {} },
  });
  for (const locale of ['fr', 'en'])
    await f.service.review(
      'article',
      { ...(await command(f, locale)), approved: true },
      publisher,
      actor,
    );
  await expect(
    f.service.publishLocale('article', await command(f, 'fr'), publisher, actor),
  ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  await f.service.publishLocale('article', await command(f, 'en'), publisher, actor);
  expect(f.row().content).toEqual({ en: 'Body' });
  expect(f.row().seo).toEqual({ title: {}, description: {} });
  expect(f.row().activity).toEqual({ location: { en: 'Here' }, quota: 10 });
  expect(readArticleDraft(f.row()).fields?.content.fr).toBe('SECRET');
  await f.service.publishLocale('article', await command(f, 'fr'), publisher, actor);
  expect(f.row().activity).toEqual({ location: { en: 'Here', fr: 'Hidden' }, quota: 10 });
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

test('withdrawal requires the reviewed news version and a full editor retains learning publication', async () => {
  const f = fixture();
  await expect(f.service.action('article', 'offline', actor, publisher)).rejects.toMatchObject({
    code: 'VALIDATION_FAILED',
  });
  await expect(f.service.action('article', 'offline', actor, publisher, 6)).rejects.toMatchObject({
    code: 'VERSION_CONFLICT',
  });
  await f.service.action('article', 'offline', actor, publisher, 7);
  expect(f.row().status).toBe('OFFLINE');
  f.category.channel = 'LEARNING';
  const full = { ...publisher, permissions: [...publisher.permissions, 'article:write'] };
  await f.service.publish('article', undefined, actor, full, 8);
  expect(f.row().status).toBe('PUBLISHED');
});

test('withdrawing pending news archives the revision, resets approval and permits safe republication', async () => {
  const f = fixture();
  const draft = await f.service.saveDraft(
    'article',
    { baseVersion: 7, draftVersion: 0, fields: freshFields() },
    editor,
    actor,
  );
  await f.service.review(
    'article',
    { ...(await command(f, 'en')), approved: true },
    publisher,
    actor,
  );
  const withdrawn = await f.service.action('article', 'offline', actor, publisher, 7);
  expect(withdrawn).toMatchObject({
    status: 'OFFLINE',
    hasDraft: false,
    title: { en: 'Live title' },
  });
  const current = await f.service.editorial('article');
  expect(current.stale).toBe(false);
  expect(current.draftVersion).toBe(draft.draftVersion + 1);
  expect(current.languages.find((l) => l.locale === 'en')?.status).toBe('PENDING');
  const history = await f.service.versions('article');
  const revision = history.find((entry) => entry.revision)!;
  expect(revision.fields.title.en).toBe('Revised title');
  const published = await f.service.publish(
    'article',
    undefined,
    actor,
    publisher,
    withdrawn.version,
  );
  expect(published).toMatchObject({
    status: 'PUBLISHED',
    hasDraft: false,
    title: { en: 'Live title' },
  });
  await expect(f.service.applyDraft('article', draft, publisher, actor)).rejects.toMatchObject({
    code: 'VERSION_CONFLICT',
  });
  await f.service.restoreVersion(
    'article',
    revision.id,
    { expectedVersion: published.version, draftVersion: current.draftVersion },
    editor,
    actor,
  );
  expect((await f.service.draft('article')).fields.title.en).toBe('Revised title');
  expect(f.row().title).toEqual({ en: 'Live title' });
});

test('combined daily permissions cannot patch scheduled news until it is withdrawn', async () => {
  const f = fixture();
  f.row().status = 'SCHEDULED';
  const combined = { ...editor, permissions: [...editor.permissions, ...publisher.permissions] };
  await expect(
    f.service.save({ version: 7, title: { en: 'Bypass' } }, combined, actor, 'article'),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  expect(f.article.update).not.toHaveBeenCalled();
  const withdrawn = await f.service.action('article', 'offline', actor, combined, 7);
  expect(withdrawn).toMatchObject({ status: 'OFFLINE', scheduledAt: null });
  const saved = await f.service.save(
    { version: withdrawn.version, title: { en: 'Reviewed' } },
    combined,
    actor,
    'article',
  );
  expect(saved.title).toEqual({ en: 'Reviewed' });
});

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

test('historical snapshots restore as a new revision, bound to the article and both current versions', async () => {
  const f = fixture();
  await f.service.saveDraft(
    'article',
    { baseVersion: 7, draftVersion: 0, fields: freshFields() },
    editor,
    actor,
  );
  await f.service.applyDraft('article', { baseVersion: 7, draftVersion: 1 }, publisher, actor);
  const history = await f.service.versions('article');
  expect(history.map((row) => row.action)).toEqual(['draft.apply', 'draft.save', 'baseline']);
  const source = history[2],
    pair = { expectedVersion: 8, draftVersion: 2 };
  await expect(
    f.service.restoreVersion('article', source.id, pair, publisher, actor),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  await expect(
    f.service.restoreVersion('article', 'foreign', pair, editor, actor),
  ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  await f.service.restoreVersion('article', source.id, pair, editor, actor);
  await expect(
    f.service.restoreVersion('article', source.id, pair, editor, actor),
  ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
  expect(f.row().title).toEqual({ en: 'Revised title' });
  expect(readArticleDraft(f.row()).fields).toEqual(source.fields);
  await f.service.applyDraft('article', { baseVersion: 8, draftVersion: 3 }, publisher, actor);
  expect(articleDraftFields(f.row())).toEqual(source.fields);
  expect(f.row().slug).toBe('original-url');
  expect((await f.service.versions('article')).length).toBe(5);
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
