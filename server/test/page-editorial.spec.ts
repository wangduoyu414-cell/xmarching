import 'reflect-metadata';
import { Pages } from '../src/domain/content/pages';
import { EditorialReview, Page, PageVersion } from '../src/generated/prisma/client';
import { Principal } from '../src/domain/auth/sessions';

const actor = { adminId: 'daily', ip: 'local', ua: 'unit' };
const publisher: Principal = {
  id: 'daily',
  typ: 'admin',
  sessionId: 'session',
  permissions: ['page:ABOUT_INTRO:publish'],
};
const editor = { ...publisher, permissions: ['page:ABOUT_INTRO:write'] };

function fixture() {
  const key = 'ABOUT_INTRO';
  const snapshot = {
    pageKey: key,
    id: 'first',
    versionNo: 1,
    title: { en: 'Original', fr: 'Initial' },
    content: { en: 'Body', fr: 'Texte' },
    publishedAt: new Date(),
  } as unknown as PageVersion;
  const versions = [snapshot];
  const decisions = new Map<string, EditorialReview>();
  let row = {
    key,
    currentVersion: 1,
    version: 4,
    title: { en: 'English draft', fr: 'Révision' },
    content: { en: 'English edits', fr: 'Corps' },
    publishedAt: new Date(),
    requiresConsent: false,
  } as unknown as Page;
  const tx = {
    $queryRaw: jest.fn(),
    page: {
      findUnique: async () => row,
      update: async ({ data }: { data: Partial<Page> }) =>
        (row = { ...row, ...data, version: row.version + 1 }),
    },
    pageVersion: {
      findUniqueOrThrow: async () => versions.at(-1)!,
      findFirst: async ({ where }: { where: { id?: string; versionNo: number } }) =>
        versions.find((v) => (where.id ? v.id === where.id : v.versionNo === where.versionNo)),
      create: async ({ data }: { data: PageVersion }) => versions.push(data),
    },
    locale: {
      findMany: async () =>
        ['en', 'fr'].map((code) => ({
          code,
          isDefault: code === 'en',
          enabled: true,
          fallbackChain: [],
        })),
    },
    editorialReview: {
      count: async () => decisions.size,
      findMany: async () => [...decisions.values()],
      upsert: async ({ create }: { create: EditorialReview }) =>
        decisions.set(create.locale, create),
      deleteMany: async () => decisions.clear(),
      updateMany: jest.fn(),
    },
  };
  const service = Object.assign(Object.create(Pages.prototype), {
    db: { client: { ...tx, $transaction: async (fn: (tx: unknown) => unknown) => fn(tx) } },
    settings: { get: async () => ({ legalBindingLocales: [] }) },
    presentation: { metadata: async () => ({}) },
    audit: { write: jest.fn() },
    rich: { localized: (v: unknown) => v },
    jobs: { revalidate: jest.fn() },
    translations: { wake: jest.fn() },
  }) as Pages;
  const command = async (locale: string) => {
    const state = await service.editorial(key);
    return {
      locale,
      token: state.languages.find((v) => v.locale === locale)!.token,
      expectedVersion: state.expectedVersion,
      draftVersion: 0,
    };
  };
  return { service, key, command, versions, row: () => row };
}

test('single-page language approval respects scope and preserves both the other published language and its separate draft', async () => {
  const { service, key, command, versions, row } = fixture();
  const before = await command('fr');
  await expect(
    service.review('PRIVACY_POLICY', { ...before, approved: true }, publisher, actor),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  await expect(
    service.review(key, { ...before, approved: true }, editor, actor),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  await service.review(key, { ...before, approved: true }, publisher, actor);
  await expect(
    service.publish(key, { ...before, requireReconsent: false }, actor, publisher),
  ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
  const approved = await command('fr');
  await expect(
    service.publish(key, { ...approved, requireReconsent: true }, actor, publisher),
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  await expect(
    service.publish(key, { expectedVersion: 4, requireReconsent: false }, actor, publisher),
  ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  await service.publish(key, { ...approved, requireReconsent: false }, actor, publisher);
  expect(versions[1].title).toEqual({ en: 'Original', fr: 'Révision' });
  expect(row().title).toEqual({ en: 'English draft', fr: 'Révision' });
  expect((await service.publicView(key, 'en')).content).toBe('Body');
  expect((await service.publicView(key, 'fr')).content).toBe('Corps');
  expect((await service.publicView(key, 'fr', 1)).content).toBe('Texte');
  await expect(
    service.restoreVersion(key, 'first', { expectedVersion: 4, draftVersion: 0 }, editor, actor),
  ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
  await service.restoreVersion(
    key,
    'first',
    { expectedVersion: 5, draftVersion: 0 },
    editor,
    actor,
  );
  expect(row().content).toEqual(versions[0].content);
  expect((await service.publicView(key, 'fr')).content).toBe('Corps');
});
