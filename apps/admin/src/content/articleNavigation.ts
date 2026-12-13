export function dailySchedulePath(id: string, pending: boolean) {
  const from = pending ? 'daily-news-review' : 'daily-article';
  return `/articles/list/${encodeURIComponent(id)}?from=${from}`;
}

export function articleReturnPath(source: string | null, can: (permission: string) => boolean) {
  if (can('editor:access') && can('article:read')) {
    if (source === 'daily-news-review') return '/content/daily?tab=news-review';
    if (source === 'daily-article') return '/content/daily?tab=article';
  }
  return '/articles/list';
}
