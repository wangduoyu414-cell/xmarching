import { describe, expect, it } from 'vitest';
import {
  canOpenDailyAbout,
  dailyAboutEditor,
  dailyAboutTab,
  dailyTab,
  hasArticleRevision,
  pageReturnPath,
} from './dailyContent';

const permissions =
  (...grants: string[]) =>
  (code: string) =>
    grants.includes(code);

describe('daily content navigation', () => {
  it('opens articles first, respects website links and ignores unavailable tabs', () => {
    const tabs = [{ key: 'article' }, { key: 'website' }, { key: 'page' }];
    expect(dailyTab(tabs, null, '')).toBe('article');
    expect(dailyTab(tabs, 'website', 'article')).toBe('website');
    expect(dailyTab(tabs, null, 'page')).toBe('page');
    expect(dailyTab(tabs, 'constructor', 'page')).toBe('article');
    expect(dailyTab([{ key: 'article' }], 'website', 'website')).toBe('article');
  });
  it.each(['page:write', 'page:publish', 'page:ABOUT_INTRO:write', 'page:ABOUT_INTRO:publish'])(
    'restores the About tab for %s with page read and daily access',
    (grant) => {
      const can = permissions('editor:access', 'page:read', grant);
      const editor = new URL(dailyAboutEditor, 'https://example.test');
      expect(canOpenDailyAbout(can)).toBe(true);
      expect(editor.pathname).toBe('/pages/ABOUT_INTRO');
      expect(pageReturnPath('ABOUT_INTRO', editor.searchParams.get('from'), can)).toBe(
        '/content/daily?tab=page',
      );
    },
  );
  it('keeps missing or unrelated permissions out of the About tab', () => {
    for (const can of [
      permissions('editor:access', 'page:publish'),
      permissions('editor:access', 'page:read'),
      permissions('page:read', 'page:ABOUT_INTRO:write'),
      permissions('editor:access', 'page:read', 'page:OTHER:publish'),
    ]) {
      expect(canOpenDailyAbout(can)).toBe(false);
      expect(pageReturnPath('ABOUT_INTRO', 'daily', can)).toBe('/pages');
    }
  });
  it('never follows arbitrary return paths or reroutes other page editors', () => {
    const can = permissions('editor:access', 'page:read', 'page:write');
    expect(pageReturnPath('PRIVACY', 'daily', can)).toBe('/pages');
    for (const source of [null, '//example.test', dailyAboutTab, 'daily&tab=other'])
      expect(pageReturnPath('ABOUT_INTRO', source, can)).toBe('/pages');
  });
});

describe('pending article revisions', () => {
  it('only marks published, active articles with an explicit saved revision', () => {
    const pending = { status: 'PUBLISHED', hasDraft: true };
    expect(hasArticleRevision(pending)).toBe(true);
    expect(hasArticleRevision({ ...pending, deletedAt: 'deleted' })).toBe(false);
    expect(hasArticleRevision({ status: 'PUBLISHED' })).toBe(false);
    expect(hasArticleRevision({ ...pending, hasDraft: 'false' })).toBe(false);
    for (const status of ['DRAFT', 'OFFLINE', 'SCHEDULED'])
      expect(hasArticleRevision({ ...pending, status })).toBe(false);
  });
});
