import { useQuery } from '@tanstack/react-query';
import { call, client, MAX_PAGE_SIZE } from '../api';
import type { ArticleCategory } from './content';

type CategoryScope = 'all' | 'news' | { code: string };

export async function loadArticleCategories(scope: CategoryScope, signal?: AbortSignal) {
  if (typeof scope === 'object') {
    const item = await call(() =>
      client.GET('/api/admin/v1/article-categories/{code}', {
        params: { path: { code: scope.code } },
        signal,
      }),
    );
    return [item];
  }
  const filters = scope === 'news' ? { channel: 'NEWS' as const, enabled: true } : {};
  const categories: ArticleCategory[] = [];
  for (let page = 1; ; page++) {
    const result = await call(() =>
      client.GET('/api/admin/v1/article-categories', {
        params: { query: { page, pageSize: MAX_PAGE_SIZE, ...filters } },
        signal,
      }),
    );
    categories.push(...result.items);
    if (!result.items.length || page * result.pageSize >= result.total) return categories;
  }
}

export function useArticleCategories(scope?: CategoryScope) {
  return useQuery({
    queryKey: ['article-categories', scope],
    enabled: !!scope,
    queryFn: ({ signal }) => loadArticleCategories(scope!, signal),
  });
}
