import { beforeEach, describe, expect, it, vi } from 'vitest';
import { articleAccess } from './articleAccess';
import { loadArticleCategories } from './articleCategories';
import { articleReturnPath, dailySchedulePath } from './articleNavigation';

const get = vi.hoisted(() => vi.fn());
vi.mock('../api', () => ({
  call: (request: () => Promise<unknown>) => request(),
  client: { GET: get },
  MAX_PAGE_SIZE: 100,
}));

const publisher = (permission: string) =>
  ['article:read', 'article:publish', 'editor:access'].includes(permission);

describe('category lookup for article editing and publication', () => {
  beforeEach(() => {
    get.mockReset();
  });

  it.each(['news', 'all'] as const)(
    'keeps category 101 available in the %s selector',
    async (scope) => {
      const items = Array.from({ length: 100 }, (_, index) => ({ code: String(index) }));
      const news = { code: 'latest', channel: 'NEWS', enabled: true };
      get
        .mockResolvedValueOnce({ items, pageSize: 100, total: 101 })
        .mockResolvedValueOnce({ items: [news], pageSize: 100, total: 101 });
      const categories = await loadArticleCategories(scope);
      const filters = scope === 'news' ? { channel: 'NEWS', enabled: true } : {};
      expect(get.mock.calls.map(([, options]) => options.params.query)).toEqual([
        { page: 1, pageSize: 100, ...filters },
        { page: 2, pageSize: 100, ...filters },
      ]);
      expect(categories).toHaveLength(101);
      const channel = categories.find((item) => item.code === news.code)?.channel;
      expect(articleAccess(publisher, channel).canPublish).toBe(true);
    },
  );

  it('reads the exact category for scheduling and keeps learning outside news-only access', async () => {
    get.mockResolvedValueOnce({ code: 'course', channel: 'LEARNING' });
    const [item] = await loadArticleCategories({ code: 'course' });
    expect(get).toHaveBeenCalledExactlyOnceWith(
      '/api/admin/v1/article-categories/{code}',
      expect.objectContaining({ params: { path: { code: 'course' } } }),
    );
    expect(articleAccess(publisher, item?.channel).canPublish).toBe(false);
  });

  it('does not expose a partial category list after a failed second page', async () => {
    get
      .mockResolvedValueOnce({ items: [{ code: 'first' }], pageSize: 100, total: 101 })
      .mockRejectedValueOnce(new Error('offline'));
    await expect(loadArticleCategories('all')).rejects.toThrow('offline');
  });
});

describe('returning after scheduling a daily article', () => {
  it.each([true, false])('returns to the original tab (review=%s)', (pending) => {
    const path = new URL(dailySchedulePath('draft', pending), 'https://admin.example');
    expect(path.pathname).toBe('/articles/list/draft');
    const from = path.searchParams.get('from');
    expect(articleReturnPath(from, publisher)).toBe(
      pending ? '/content/daily?tab=news-review' : '/content/daily?tab=article',
    );
    for (const missing of ['article:read', 'editor:access']) {
      expect(articleReturnPath(from, (permission) => permission !== missing)).toBe(
        '/articles/list',
      );
    }
  });

  it('ignores arbitrary URLs, unknown sources and direct visits', () => {
    for (const source of [
      null,
      'constructor',
      'https://example.test',
      '//example.test',
      '/settings',
    ]) {
      expect(articleReturnPath(source, publisher)).toBe('/articles/list');
    }
  });
});
