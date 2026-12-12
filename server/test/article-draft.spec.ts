import 'reflect-metadata';
import { Articles } from '../src/domain/content/articles';
import { ArticleDraftFieldsDto } from '../src/domain/content/article.dto';
import { articleDraftFields, readArticleDraft } from '../src/domain/content/article-draft';
import { RichText } from '../src/domain/content/rich-text';
import { Files } from '../src/domain/files/files';
import { Search } from '../src/domain/search/search';
import { TRANSLATABLE, textFields } from '../src/domain/content/translation-store';
import { Article, File as StoredFile } from '../src/generated/prisma/client';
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
  const client = {
    article,
    $queryRaw: jest.fn(),
    locale: { findMany: async () => locales },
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
  const presentation = {
    fileRef: async (id: string | null) => (id ? { id, url: null } : null),
    metadata: async () => ({}),
    image: async () => null,
  };
  const rich = new RichText({
    get: (key: string) => (key === 'CDN_BASE_URL' ? 'https://cdn.test/public' : ''),
  } as unknown as Env);
  const service = Object.assign(Object.create(Articles.prototype), {
    db,
    jobs,
    audit,
    presentation,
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
