import { describe, expect, it } from 'vitest';
import { dailyGroups, homepageSteps, selectDaily, publishedSteps } from './dailyWorkspace';
import { dailyAboutEditor } from './dailyContent';
import { displayFields } from '../content/display-catalog';

const granted = (...codes: string[]) => dailyGroups((key) => codes.includes(key));

describe('daily desk entry points', () => {
  it('keeps four groups and the ten homepage anchors in site order', () => {
    const groups = dailyGroups(() => true);
    expect(groups.map((g) => g.key)).toEqual(['inbox', 'positions', 'records', 'contact']);
    expect(homepageSteps.map((s) => s.keys[0])).toEqual([
      'hero',
      'banners',
      'doors',
      'event',
      'review',
      'article',
      'base-photos',
      'story',
      'experts',
      'partner-event',
    ]);
    for (const key of homepageSteps.flatMap((step) => step.keys)) {
      expect(selectDaily(groups, key).item?.key).toBe(key);
    }
    expect(selectDaily(groups, 'page').item?.href).toEqual(dailyAboutEditor);
    expect(selectDaily(groups, 'about').item?.position).toEqual({ group: 'about' });
    expect(selectDaily(groups, 'website').item?.position).toEqual({ group: 'home' });
  });
  it('allows the about-only role to enter directly and return to its own summary', () => {
    const groups = granted('editor:access', 'page:read', 'page:ABOUT_INTRO:write');
    expect(groups.map((g) => g.key)).toEqual(['records']);
    for (const key of [null, 'page', 'contact']) {
      expect(selectDaily(groups, key).item?.href).toBe(dailyAboutEditor);
    }
    expect(selectDaily(granted('editor:access', 'page:read'), null).item).toBeUndefined();
  });
  it('exposes only reviewable sections to a publisher and no contact or display mutations', () => {
    const groups = granted(
      'editor:access',
      'article:read',
      'article:publish',
      'page:read',
      'page:ABOUT_INTRO:publish',
      'website:publish',
    );
    expect(groups.map((g) => g.key)).toEqual(['inbox', 'positions', 'records']);
    const allowed = groups.flatMap((g) => g.items.map((item) => item.key));
    for (const key of [
      'training',
      'service',
      'contact',
      'banners',
      'hero',
      'product',
      'event-review',
    ])
      expect(allowed).not.toContain(key);
    expect(selectDaily(groups, 'social').item?.key).toBe('news-review');
  });
  it('keeps linked event copy, external URLs and publication fields out of daily display forms', () => {
    expect(displayFields('banners', { linkType: 'EVENT' }, true)).toEqual([
      'imagePc',
      'imageMobile',
      'sort',
    ]);
    expect(displayFields('partners', {}, false)).toEqual(['name', 'sort']);
    expect(displayFields('experts', {}, true)).toEqual(['title', 'photoFileId', 'bio']);
    expect(displayFields('bases', {}, false)).toEqual(['name', 'summary', 'content', 'address']);
  });
});

it('moves the admin page links with their published homepage sections', () => {
  expect(publishedSteps()).toEqual(homepageSteps);
  expect(
    publishedSteps('education')
      .slice(4, 7)
      .map((s) => s.keys[0]),
  ).toEqual(['base-photos', 'article', 'review']);
  expect(publishedSteps('news').map((s) => s.keys[0])).toEqual([
    'hero',
    'banners',
    'doors',
    'event',
    'article',
    'review',
    'base-photos',
    'story',
    'experts',
    'partner-event',
  ]);
  expect(publishedSteps('other')).toEqual(homepageSteps);
});
