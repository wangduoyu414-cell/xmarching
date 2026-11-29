import { contentPackItems } from '../src/domain/ecosystem/content-packs';
import { CONTENT_PACK_LANGUAGES, ContentPackProviders } from '../src/infra/content-pack-provider';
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
test('mock news adapter labels all eight language drafts for human review', async () => {
  const result = await new ContentPackProviders().news.draft({
    eventId: 'event',
    eventNames: { en: 'Event' },
    results: 2,
    works: 3,
  });
  expect(result.provider).toBe('MOCK');
  expect(Object.keys(result.newsDrafts)).toEqual(CONTENT_PACK_LANGUAGES);
  expect(
    Object.values(result.newsDrafts).every(
      (text) => text.includes('Event') && text.includes('2') && text.includes('3'),
    ),
  ).toBe(true);
});
