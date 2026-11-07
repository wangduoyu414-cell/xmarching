import type {
  AboutView,
  ArticleDetail,
  BaseDetail,
  ArticleList,
  CategoryRef,
  CSItem,
  EventDetail,
  ExpertDetail,
  ExpertDistribution,
  ExpertList,
  ExpertSpecialty,
  HomeView,
  PageView,
  SeasonView,
  SiteView,
  SitemapEntry,
} from './types';

/** 服务端渲染时直接请求后端 */
const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:3000';

type CacheOptions = { tags: string[]; revalidate: number } | 'no-store';

class ApiNotFound extends Error {}

/**
 * 前台 GET 接口：带 lang 参数，结果按标签缓存。
 * 后台改了内容，后端调用 /api/revalidate 让对应标签失效（协作文档 §5.12）；
 * 文章用 articles、article:{slug}，单页用 pages、page:{key}（server/src/domain/content/translation-store.ts）。
 */
async function apiGet<T>(path: string, locale: string, cache: CacheOptions): Promise<T> {
  const url = new URL(`/api/v1${path}`, API_ORIGIN);
  url.searchParams.set('lang', locale);
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    ...(cache === 'no-store' ? { cache: 'no-store' } : { next: cache }),
  });
  if (response.status === 404) throw new ApiNotFound(url.pathname);
  if (!response.ok) throw new Error(`GET ${url.pathname} → ${response.status}`);
  return ((await response.json()) as { data: T }).data;
}

/** 内容不存在（未发布、已下线、已删除）时返回 null，页面显示 404 */
async function orNull<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof ApiNotFound) return null;
    throw error;
  }
}

export function getSite(locale: string): Promise<SiteView> {
  return apiGet<SiteView>('/site', locale, { tags: ['site'], revalidate: 600 });
}

export function getHome(locale: string): Promise<HomeView> {
  return apiGet<HomeView>('/home', locale, { tags: ['home'], revalidate: 60 });
}

/** 客服名单（03 文档 §2.1 /customer-services，规则见 04 文档 §14） */
export function getCustomerServices(locale: string, scene = 'GENERAL'): Promise<CSItem[]> {
  return apiGet<CSItem[]>(`/customer-services?scene=${scene}`, locale, {
    tags: ['customer-services'],
    revalidate: 600,
  });
}

export function getArticleCategories(locale: string): Promise<CategoryRef[]> {
  return apiGet<CategoryRef[]>('/article-categories', locale, {
    tags: ['articles'],
    revalidate: 600,
  });
}

export function getArticles(
  locale: string,
  { category, page, pageSize }: { category?: string; page: number; pageSize: number },
): Promise<ArticleList> {
  const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (category) query.set('category', category);
  return apiGet<ArticleList>(`/articles?${query}`, locale, {
    tags: category ? ['articles', `articles:${category}`] : ['articles'],
    revalidate: 300,
  });
}

export function getArticle(locale: string, slug: string): Promise<ArticleDetail | null> {
  return orNull(
    apiGet<ArticleDetail>(`/articles/${encodeURIComponent(slug)}`, locale, {
      tags: ['articles', `article:${slug}`],
      revalidate: 300,
    }),
  );
}

export function getPage(locale: string, key: string): Promise<PageView | null> {
  return orNull(
    apiGet<PageView>(`/pages/${key}`, locale, { tags: ['pages', `page:${key}`], revalidate: 600 }),
  );
}

/** 当前赛季：按季度分组的赛事、赛季须知、报名咨询客服。标签同后端（translation-store：SEASON、EVENT） */
export function getCurrentSeason(locale: string): Promise<SeasonView | null> {
  return orNull(
    apiGet<SeasonView>('/seasons/current', locale, {
      tags: ['seasons', 'events'],
      revalidate: 300,
    }),
  );
}

export function getEvent(locale: string, slug: string): Promise<EventDetail | null> {
  return orNull(
    apiGet<EventDetail>(`/events/${encodeURIComponent(slug)}`, locale, {
      tags: ['events', `event:${slug}`],
      revalidate: 300,
    }),
  );
}

/** 关于我们：简介单页、统计、基地、领导层。标签同后端（translation-store：PAGE ABOUT_INTRO、BASE、LEADER） */
export function getAbout(locale: string): Promise<AboutView> {
  return apiGet<AboutView>('/about', locale, { tags: ['about'], revalidate: 600 });
}

export function getBase(locale: string, slug: string): Promise<BaseDetail | null> {
  return orNull(
    apiGet<BaseDetail>(`/bases/${encodeURIComponent(slug)}`, locale, {
      tags: ['about', `base:${slug}`],
      revalidate: 600,
    }),
  );
}

/** 名人堂：按后台排序；可按专长筛选。标签同后端（translation-store：EXPERT） */
export function getExperts(
  locale: string,
  { specialty, pageSize = 60 }: { specialty?: string; pageSize?: number } = {},
): Promise<ExpertList> {
  const query = new URLSearchParams({ page: '1', pageSize: String(pageSize) });
  if (specialty) query.set('specialty', specialty);
  return apiGet<ExpertList>(`/experts?${query}`, locale, { tags: ['experts'], revalidate: 600 });
}

export function getExpert(locale: string, id: string): Promise<ExpertDetail | null> {
  return orNull(
    apiGet<ExpertDetail>(`/experts/${encodeURIComponent(id)}`, locale, {
      tags: ['experts', `expert:${id}`],
      revalidate: 600,
    }),
  );
}

export function getExpertDistribution(locale: string): Promise<ExpertDistribution> {
  return apiGet<ExpertDistribution>('/experts/distribution', locale, {
    tags: ['experts'],
    revalidate: 600,
  });
}

export function getExpertSpecialties(locale: string): Promise<ExpertSpecialty[]> {
  return apiGet<ExpertSpecialty[]>('/expert-specialties', locale, {
    tags: ['experts'],
    revalidate: 600,
  });
}

/** 后台预览草稿：不缓存；token 无效或过期返回 null */
export async function getPreview<T>(
  type: string,
  id: string,
  token: string,
  locale: string,
): Promise<T | null> {
  const path = `/preview/${encodeURIComponent(type)}/${encodeURIComponent(id)}?token=${encodeURIComponent(token)}`;
  try {
    return await apiGet<T>(path, locale, 'no-store');
  } catch (error) {
    if (error instanceof Error && /→ 40[13]$/.test(error.message)) return null;
    if (error instanceof ApiNotFound) return null;
    throw error;
  }
}

/** 可以被收录的内容（已发布、有哪些语言），用于生成 sitemap.xml */
export function getSitemapEntries(): Promise<SitemapEntry[]> {
  return apiGet<SitemapEntry[]>('/sitemap', 'zh-CN', {
    tags: ['sitemap', 'articles', 'pages', 'events', 'products', 'experts', 'about'],
    revalidate: 3600,
  });
}
