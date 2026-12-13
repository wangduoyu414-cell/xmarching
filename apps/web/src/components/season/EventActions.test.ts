import { afterEach, expect, it, vi } from 'vitest';
import { watchLegacyResults } from './EventActions';

vi.mock('@/i18n/navigation', () => ({}));

afterEach(() => {
  vi.unstubAllGlobals();
});

it('只迁移当前赛事首次打开和后来切换的成绩锚点，由站内路由保留语言', () => {
  const location = { pathname: '/zh-cn/events/autumn', hash: '#results' };
  const browser = new EventTarget();
  vi.stubGlobal('window', Object.assign(browser, { location }));
  const replace = vi.fn();
  const change = () => browser.dispatchEvent(new Event('hashchange'));
  const stop = watchLegacyResults('autumn', replace);
  expect(replace).toHaveBeenCalledWith('/events/autumn/results');
  location.hash = '#event-schedule';
  change();
  location.hash = '#results';
  location.pathname = '/zh-cn/shows/autumn';
  change();
  location.pathname = '/fr/events/another';
  change();
  expect(replace).toHaveBeenCalledTimes(1);
  location.pathname = '/fr/events/autumn';
  change();
  expect(replace).toHaveBeenCalledTimes(2);
  stop();
  change();
  expect(replace).toHaveBeenCalledTimes(2);
});
