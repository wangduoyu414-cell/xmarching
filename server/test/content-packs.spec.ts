import { ContentPacks, contentPackItems } from '../src/domain/ecosystem/content-packs';
import { CONTENT_PACK_LANGUAGES, ContentPackProviders } from '../src/infra/content-pack-provider';
import { Env } from '../src/config/env';
test('curation rejects duplicate or withdrawn sources and preserves chosen order with source titles', () => {
  const a = { type: 'WORK' as const, targetId: 'a', title: 'Original', sort: 10 },
    b = { ...a, targetId: 'b', sort: 0 };
  expect(contentPackItems([{ ...a, title: 'Forged' }, b], [a, b])).toEqual([
    { ...b, sort: 0 },
    { ...a, sort: 1 },
  ]);
  expect(() => contentPackItems([a, a], [a])).toThrow();
  expect(() => contentPackItems([a], [])).toThrow();
});
test.each(['WORK', 'CREDIT'])(
  'an old %s-only pack hides the saved narrative when event access changes',
  async (type) => {
    const link = { targetId: 'event', teamId: 'team', showId: 'show' };
    const selection = {
      type,
      targetId: type === 'WORK' ? 'work' : 'credit',
      title: 'Old title',
      sort: 0,
    };
    const saved = {
      items: [selection],
      newsDrafts: { en: 'Old narrative' },
      publishedAt: new Date(),
    };
    let publication: { mode: string } | null = null;
    const empty = { findMany: async () => [] };
    const tx = {
      contentPack: { findFirst: async () => saved },
      event: { findFirst: async () => ({ id: 'event', seasonId: 'season' }) },
      season: { findFirst: async () => ({ id: 'season' }) },
      locale: { findMany: async () => [{ code: 'en', isDefault: true }] },
      featureFlag: { findUnique: async () => ({ enabled: true }) },
      registration: { findMany: async () => [{ ...link, publication }] },
      team: { findMany: async () => [{ id: 'team' }] },
      show: { findMany: async () => [{ id: 'show', teamId: 'team', title: { en: 'Suite' } }] },
      credit: { findMany: async () => [{ id: 'credit', showId: 'show', subjectId: 'person' }] },
      person: { findMany: async () => [{ id: 'person', displayName: 'Artist' }] },
      work: {
        findMany: async () => [
          { id: 'work', teamId: 'team', title: { en: 'Concert' } },
          { id: 'external', teamId: 'other', title: { en: 'Other' } },
          { id: 'independent', teamId: null, title: { en: 'Independent' } },
        ],
      },
      eventResult: empty,
      eventMedia: empty,
      article: empty,
      resumePrivacy: empty,
    };
    const graph = {
      db: { client: { $transaction: (read: (client: unknown) => unknown) => read(tx) } },
      feature: async () => true,
      personPublic: async () => true,
    };
    const unused = {} as never;
    const packs = new ContentPacks(
      graph as never,
      { register: jest.fn() } as never,
      unused,
      unused,
      unused,
      unused,
    );
    const read = () => packs.public('EVENT', 'en');
    expect(await read()).toMatchObject({
      news: 'Old narrative',
      items: [{ targetId: selection.targetId }],
    });
    for (const mode of ['NAME', 'NONE']) {
      publication = { mode };
      expect(await read()).toMatchObject({ news: '', items: [] });
    }
    expect(saved.newsDrafts.en).toBe('Old narrative');
    saved.items = ['external', 'independent'].map((targetId, sort) => ({
      type: 'WORK',
      targetId,
      sort,
      title: 'Old title',
    }));
    expect(await read()).toMatchObject({
      news: 'Old narrative',
      items: [{ href: '/works/external' }, { href: '/works/independent' }],
    });
  },
);
test('mock news adapter labels all eight language drafts for human review', async () => {
  const result = await new ContentPackProviders({ get: () => 'MOCK' } as unknown as Env).news.draft(
    {
      eventId: 'event',
      eventNames: { en: 'Event' },
      results: 2,
      works: 3,
      facts: [],
    },
  );
  expect(result.provider).toBe('MOCK');
  expect(Object.keys(result.newsDrafts)).toEqual(CONTENT_PACK_LANGUAGES);
  expect(
    Object.values(result.newsDrafts).every(
      (text) => text.includes('Event') && text.includes('2') && text.includes('3'),
    ),
  ).toBe(true);
});
