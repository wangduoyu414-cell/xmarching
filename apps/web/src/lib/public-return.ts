import { activityListQuery } from './learning-navigation';
import { isLearnPath } from './account-rules';

type Params = Pick<URLSearchParams, 'getAll'>;

// 只保留公开列表筛选和可由服务端复核的报名、登记目标。
const routes = [
  { section: 'academy', pattern: /^\/learning(?:\/[\w-]+)?$/ },
  { section: 'events', pattern: /^\/(?:season|events\/[\w-]+(?:\/(?:register|results))?)$/ },
  { section: 'community', pattern: /^\/community(?:\/[\w-]+){0,2}$/ },
  { section: 'community', pattern: /^\/(?:teams|shows|people|orgs|gear)\/[\w-]+$/ },
  { section: 'experts', pattern: /^\/experts(?:\/[\w-]+)?$/ },
  { section: 'shop', pattern: /^\/shop$/ },
  { section: 'about', pattern: /^\/about(?:\/(?:bases\/)?[\w-]+)?$/ },
  { section: 'community', pattern: /^\/(?:review(?:\/rankings)?|works\/[\w-]+)$/ },
] as const;

export function loginSection(from: string) {
  if (isLearnPath(from)) return 'academy';
  const path = from.split(/[?#]/, 1)[0]!;
  return routes.find(({ pattern }) => pattern.test(path))?.section;
}

export function publicLoginHref(path: string, params: Params, hash: string) {
  if (!routes.some(({ pattern }) => pattern.test(path))) return '/login';
  const query = new URLSearchParams();
  const one = (key: string) => {
    const values = params.getAll(key);
    return values.length === 1 ? values[0] : undefined;
  };
  const copy = (key: string, pattern: RegExp) => {
    const value = one(key);
    if (value && pattern.test(value)) query.set(key, value);
  };
  let anchor = '';
  if (path === '/learning' || path.startsWith('/learning/')) {
    const activity = activityListQuery(one('category'), one('page'), one('channel'));
    for (const [key, value] of Object.entries(activity)) query.set(key, value);
    if (path === '/learning') {
      if (hash === '#courses') anchor = hash;
      else if (hash === '#activities' || query.size) anchor = '#activities';
    } else if (hash === '#enroll') anchor = hash;
  } else if (path === '/season' || path === '/review') {
    copy('year', /^\d{4}$/);
    if (path === '/season') copy('scope', /^(alliance|global)$/);
  } else if (path === '/review/rankings') {
    copy('type', /^(POPULAR|LIKES|OFFICIAL)$/);
  } else if (path === '/community') {
    copy('tab', /^latest$/);
    copy('type', /^(QUESTION|SHOW|RESULT|OPPORTUNITY|GEAR|CARD|CLINIC)$/);
  } else if (/^\/events\/[\w-]+\/register$/.test(path)) {
    copy('edit', /^R\d{14}$/);
  } else if (path === '/about/join') {
    copy('reapply', /^1$/);
  } else if (path.startsWith('/events/') && hash === '#event-entry') {
    anchor = hash;
  }
  return '/login?from=' + encodeURIComponent(path + (query.size ? '?' + query : '') + anchor);
}
