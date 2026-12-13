import { expect, test } from 'vitest';
import { editorialPath } from './editorial-errors';
const locales = [
  { code: 'en', name: 'English', isDefault: true },
  { code: 'fr', name: 'Français', isDefault: false },
];
test('uses localized controls for default, nested revision, SEO, cover, and activity validation failures', () => {
  expect(editorialPath(['content'], locales)).toEqual(['content', 'en']);
  expect(editorialPath(['fields', 'content', 'fr'], locales)).toEqual(['content', 'fr']);
  expect(editorialPath(['seo', 'description', 'fr'], locales)).toEqual(['seoDescription', 'fr']);
  expect(editorialPath(['fields', 'coverFileId'], locales)).toEqual(['cover']);
  expect(editorialPath(['activity', 'location', 'en'], locales)).toEqual([
    'activityLocation',
    'en',
  ]);
  expect(editorialPath(['activity', 'endAt'], locales)).toEqual(['activityTime']);
});
