import { buildFetch } from './build-fetch';
import { unstable_cache } from 'next/cache';
import type {
  AboutView,
  ContentPack,
  EventBroadcast,
  InquirySummary,
  ResultsDiscussion,
  GearCategory,
  GearList,
  GearModel,
  GearRanking,
  GearTeam,
  KnowledgeCard,
  KnowledgeTopic,
  Opportunity,
  OpportunityList,
  PostDetail,
  PostList,
  Space,
  CommunityOverview,
  ContentFeed,
  FeedType,
  Disclosure,
  OrgCategory,
  OrgList,
  OrgPublic,
  PersonPublic,
  ShowPublic,
  TeamShowCard,
  TeamGearItem,
  ClinicList,
  ClinicSession,
  ClinicSubmission,
  ClinicComment,
  SeasonInquirySummary,
  ArticleDetail,
  ArticleList,
  BaseDetail,
  CategoryRef,
  CourseCatalog,
  CourseDetail,
  CourseList,
  CSItem,
  EventDetail,
  ExpertDetail,
  ExpertDistribution,
  ExpertList,
  ExpertSpecialty,
  HomeView,
  PageView,
  ProductCategory,
  ProductDetail,
  ProductList,
  ProductSort,
  RankingType,
  RankingView,
  ResultsView,
  SearchResult,
  SearchType,
  SeasonView,
  SeasonWinners,
  SitemapEntry,
  SiteView,
  TeamDetail,
  TeamList,
  VoteCampaign,
  WorkDetail,
  WorkList,
  Yearbook,
} from './types';

/** 服务端渲染时直接请求后端 */
const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:3000';

type CacheOptions = { tags: string[]; revalidate: number } | 'no-store';

class ApiNotFound extends Error {}
/** 功能开关关着（FEATURE_DISABLED）或没有权限 */
class ApiForbidden extends Error {}

/**
 * 前台 GET 接口：带 lang 参数，结果按标签缓存。
 * 后台改了内容，后端调用 /api/revalidate 让对应标签失效（协作文档 §5.12）；
 * 文章用 articles、article:{slug}，单页用 pages、page:{key}（server/src/domain/content/translation-store.ts）。
 */
async function apiGet<T>(
  path: string,
  locale: string,
  cache: CacheOptions,
  headers?: Record<string, string>,
): Promise<T> {
  const url = new URL(`/api/v1${path}`, API_ORIGIN);
  url.searchParams.set('lang', locale);
  const response = await buildFetch(url, {
    headers: { Accept: 'application/json', 'Accept-Language': locale, ...headers },
    ...(cache === 'no-store' ? { cache: 'no-store' } : { next: cache }),
  });
  if (response.status === 404) throw new ApiNotFound(url.pathname);
  if (response.status === 403) throw new ApiForbidden(url.pathname);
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
  return apiGet<SiteView>(
    '/site',
    locale,
    { tags: ['site'], revalidate: 600 },
    { 'X-XMarching-Social-View': 'placements' },
  );
}

export function getHome(locale: string): Promise<HomeView> {
  return apiGet<HomeView>('/home', locale, { tags: ['home'], revalidate: 60 });
}

/** 客服名单（03 文档 §2.1 /customer-services，WP1.11 场景客服可带 targetId） */
export function getCustomerServices(
  locale: string,
  scene = 'GENERAL',
  targetId?: string,
): Promise<CSItem[]> {
  const q = new URLSearchParams({ scene });
  if (targetId) q.set('targetId', targetId);
  return apiGet<CSItem[]>(`/customer-services?${q}`, locale, {
    tags: targetId ? ['customer-services', `cs:${scene}:${targetId}`] : ['customer-services'],
    revalidate: 300,
  }).catch(() => []);
}

export function getArticleCategories(locale: string): Promise<CategoryRef[]> {
  return apiGet<CategoryRef[]>('/article-categories', locale, {
    tags: ['articles'],
    revalidate: 600,
  });
}

export function getArticles(
  locale: string,
  {
    category,
    page,
    pageSize,
    channel,
    season,
  }: {
    category?: string;
    page: number;
    pageSize: number;
    /** LEARNING：培训、研学、师资交流；NEWS：新闻、公告 */
    channel?: 'NEWS' | 'LEARNING';
    /** 只看挂在这个赛季的文章 */
    season?: number;
  },
): Promise<ArticleList> {
  const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (category) query.set('category', category);
  if (channel) query.set('channel', channel);
  if (season) query.set('season', String(season));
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
  // 页脚也要查询尚未发布的法律声明。缓存 null，并在发布或下线时按原标签失效。
  return unstable_cache(
    () => orNull(apiGet<PageView>(`/pages/${key}`, locale, 'no-store')),
    ['published-page', API_ORIGIN, locale, key],
    { tags: ['pages', `page:${key}`], revalidate: 600 },
  )();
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

export function getSeason(locale: string, year: number): Promise<SeasonView | null> {
  return orNull(
    apiGet<SeasonView>(`/seasons/${year}`, locale, {
      tags: ['seasons', 'events', `season:${year}`],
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

/** 节目：按赛季、赛事、队伍筛选。标签同后端（translation-store：WORK） */
export function getWorks(
  locale: string,
  query: {
    seasonId?: string;
    eventId?: string;
    teamId?: string;
    featured?: boolean;
    page?: number;
    pageSize?: number;
  } = {},
): Promise<WorkList> {
  const search = new URLSearchParams({
    page: String(query.page ?? 1),
    pageSize: String(query.pageSize ?? 12),
  });
  if (query.seasonId) search.set('seasonId', query.seasonId);
  if (query.eventId) search.set('eventId', query.eventId);
  if (query.teamId) search.set('teamId', query.teamId);
  if (query.featured) search.set('featured', 'true');
  return apiGet<WorkList>(`/works?${search}`, locale, { tags: ['works'], revalidate: 120 });
}

/** 节目详情（不含本人的点赞、收藏；播放地址带签名和有效期，由浏览器再取一次） */
export function getWork(locale: string, id: string): Promise<WorkDetail | null> {
  return orNull(
    apiGet<WorkDetail>(`/works/${encodeURIComponent(id)}`, locale, {
      tags: ['works', `work:${id}`],
      revalidate: 120,
    }),
  );
}

export async function getCurrentVote(locale: string): Promise<VoteCampaign | null> {
  return apiGet<VoteCampaign | null>('/vote-campaigns/current', locale, {
    tags: ['votes'],
    revalidate: 60,
  });
}

export function getVoteCampaign(locale: string, id: string): Promise<VoteCampaign | null> {
  return orNull(
    apiGet<VoteCampaign>(`/vote-campaigns/${encodeURIComponent(id)}`, locale, {
      tags: ['votes'],
      revalidate: 60,
    }),
  );
}

export function getRankings(
  locale: string,
  query: { type: RankingType; campaignId?: string; seasonId?: string; pageSize?: number },
): Promise<RankingView> {
  const search = new URLSearchParams({
    type: query.type,
    page: '1',
    pageSize: String(query.pageSize ?? 20),
  });
  if (query.campaignId) search.set('campaignId', query.campaignId);
  if (query.seasonId) search.set('seasonId', query.seasonId);
  return apiGet<RankingView>(`/rankings?${search}`, locale, {
    tags: ['rankings'],
    revalidate: 60,
  });
}

/** 乐团名录（10 号计划 WP1.7）：按国家筛，分页 */
export function getTeams(
  locale: string,
  query: { page?: number; pageSize?: number; country?: string } = {},
): Promise<TeamList> {
  const search = new URLSearchParams({
    page: String(query.page ?? 1),
    pageSize: String(query.pageSize ?? 24),
  });
  if (query.country) search.set('country', query.country);
  return apiGet<TeamList>(`/teams?${search}`, locale, { tags: ['teams'], revalidate: 300 });
}

/** 公开年鉴（09 §3.14）：没发布、开关关着或不存在时为 null */
export async function getYearbook(locale: string, year: number): Promise<Yearbook | null> {
  try {
    return await apiGet<Yearbook>(`/yearbook/${year}`, locale, {
      tags: ['yearbook', `yearbook:${year}`],
      revalidate: 600,
    });
  } catch {
    return null;
  }
}

export function getTeam(locale: string, slug: string): Promise<TeamDetail | null> {
  return orNull(
    apiGet<TeamDetail>(`/teams/${encodeURIComponent(slug)}`, locale, {
      tags: ['teams', `team:${slug}`],
      revalidate: 300,
    }),
  );
}

export function getEventResults(locale: string, slug: string): Promise<ResultsView | null> {
  return orNull(
    apiGet<ResultsView>(`/events/${encodeURIComponent(slug)}/results`, locale, {
      tags: ['events', `event:${slug}`, 'rankings'],
      revalidate: 300,
    }),
  );
}

/** 周边商品：分类、列表（分类、页内搜索、排序）、详情。标签同后端（translation-store：PRODUCT） */
export function getProductCategories(locale: string): Promise<ProductCategory[]> {
  return apiGet<ProductCategory[]>('/product-categories', locale, {
    tags: ['products', 'product-categories'],
    revalidate: 600,
  });
}

export function getProducts(
  locale: string,
  query: { category?: string; q?: string; sort?: ProductSort; page?: number; pageSize?: number },
): Promise<ProductList> {
  const search = new URLSearchParams({
    page: String(query.page ?? 1),
    pageSize: String(query.pageSize ?? 12),
    sort: query.sort ?? 'newest',
  });
  if (query.category) search.set('category', query.category);
  if (query.q) search.set('q', query.q);
  // 有搜索词时不缓存（结果来自搜索服务，组合太多）
  return apiGet<ProductList>(
    `/products?${search}`,
    locale,
    query.q ? 'no-store' : { tags: ['products'], revalidate: 300 },
  );
}

/** 站内搜索（赛事、文章、商品、人物）：结果来自搜索服务，不缓存 */
export function getSearch(
  locale: string,
  query: { q: string; type?: SearchType; page?: number; pageSize?: number },
): Promise<SearchResult> {
  const search = new URLSearchParams({
    q: query.q,
    page: String(query.page ?? 1),
    pageSize: String(query.pageSize ?? 20),
  });
  if (query.type) search.set('type', query.type);
  return apiGet<SearchResult>(`/search?${search}`, locale, 'no-store');
}

export function getProduct(locale: string, slug: string): Promise<ProductDetail | null> {
  return orNull(
    apiGet<ProductDetail>(`/products/${encodeURIComponent(slug)}`, locale, {
      tags: ['products', `product:${slug}`],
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
    tags: [
      'sitemap',
      'articles',
      'pages',
      'events',
      'products',
      'experts',
      'about',
      'seasons',
      'works',
      'teams',
    ],
    revalidate: 3600,
  });
}

export function getEditorialLinks(type: string, id: string, locale: string) {
  return apiGet<{ id: string; type: string; title: string; path: string; sourceCode?: string }[]>(
    '/editorial-links/' + encodeURIComponent(type) + '/' + encodeURIComponent(id),
    locale,
    'no-store',
  );
}

/** 在线学习课程表：方向 × 级别 */
export function getCourseCatalog(locale: string): Promise<CourseCatalog> {
  return apiGet<CourseCatalog>('/courses/catalog', locale, { tags: ['courses'], revalidate: 300 });
}

/** 某位老师主讲的课程（名人堂人物页） */
export function getCourses(locale: string, teacherId: string): Promise<CourseList> {
  const query = new URLSearchParams({ teacherId, page: '1', pageSize: '20' });
  return apiGet<CourseList>(`/courses?${query}`, locale, { tags: ['courses'], revalidate: 300 });
}

/** 课程公开信息（不含个人进度；登录后的观看状态在浏览器端再取） */
export function getCourse(locale: string, slug: string): Promise<CourseDetail | null> {
  return orNull(
    apiGet<CourseDetail>(`/courses/${encodeURIComponent(slug)}`, locale, {
      tags: ['courses', `course:${slug}`],
      revalidate: 300,
    }),
  );
}

/** 往期回顾与赛后：本季各场赛事的获奖队伍 */
export function getSeasonWinners(locale: string, year: number): Promise<SeasonWinners | null> {
  return orNull(
    apiGet<SeasonWinners>(`/seasons/${year}/winners`, locale, {
      tags: ['events', 'rankings', 'teams', `season:${year}`],
      revalidate: 300,
    }),
  );
}

/** 社区档案：开关关着或不公开（未成年人、草稿）时为 null，页面显示 404 */
async function archive<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof ApiNotFound || error instanceof ApiForbidden) return null;
    throw error;
  }
}

const ARCHIVE_CACHE = (tag: string) => ({ tags: ['archive', tag], revalidate: 300 });

/** 节目页（09 §3.7）：乐团、赛季、已确认的演职员表、曲目、作品、成绩一次给出 */
export function getShow(locale: string, id: string): Promise<ShowPublic | null> {
  return archive(
    apiGet<ShowPublic>(`/shows/${encodeURIComponent(id)}`, locale, ARCHIVE_CACHE(`show:${id}`)),
  );
}

/** 乐团的公开节目；开关关着时为空 */
export async function getTeamShows(locale: string, teamId: string): Promise<TeamShowCard[]> {
  return (
    (await archive(
      apiGet<TeamShowCard[]>(
        `/teams/${encodeURIComponent(teamId)}/shows`,
        locale,
        ARCHIVE_CACHE(`team-shows:${teamId}`),
      ),
    )) ?? []
  );
}

/** 人物页（09 §3.8）：接受 slug；未成年人和未公开的人物没有公开页 */
export function getPerson(locale: string, slug: string): Promise<PersonPublic | null> {
  return archive(
    apiGet<PersonPublic>(
      `/people/${encodeURIComponent(slug)}`,
      locale,
      ARCHIVE_CACHE(`person:${slug}`),
    ),
  );
}

/** 机构名录（09 §3.9）：按品类筛，分页 */
export function getOrgs(
  locale: string,
  query: { page?: number; category?: string } = {},
): Promise<OrgList | null> {
  const search = new URLSearchParams({ page: String(query.page ?? 1), pageSize: '24' });
  if (query.category) search.set('category', query.category);
  return archive(apiGet<OrgList>(`/orgs?${search}`, locale, ARCHIVE_CACHE('orgs')));
}

export function getOrg(locale: string, slug: string): Promise<OrgPublic | null> {
  return archive(
    apiGet<OrgPublic>(`/orgs/${encodeURIComponent(slug)}`, locale, ARCHIVE_CACHE(`org:${slug}`)),
  );
}

export async function getOrgCategories(locale: string): Promise<OrgCategory[]> {
  return (
    (await archive(
      apiGet<OrgCategory[]>('/org-categories', locale, ARCHIVE_CACHE('org-categories')),
    )) ?? []
  );
}

/** 利益关系说明（09 §3.9 第 7 条）：和联盟有代理、协办、赞助等关系时自动显示 */
export async function getDisclosures(
  locale: string,
  targetType: 'ORG' | 'TEAM' | 'GEAR' | 'EVENT',
  targetId: string,
): Promise<Disclosure[]> {
  const search = new URLSearchParams({ targetType, targetId });
  return (
    (await archive(
      apiGet<Disclosure[]>(
        `/disclosures?${search}`,
        locale,
        ARCHIVE_CACHE(`disclosures:${targetId}`),
      ),
    )) ?? []
  );
}

/** 社区首页（09 §3.5、FR-23）：赛季阶段、关键日期、本季真实计数、年鉴是否发布 */
/**
 * 社区内容流（FR-48）：公开可读、按语言、可缓存；“关注”要登录，由客户端带 Cookie 取。
 * browseId 和 cursor 一起保证翻页稳定。
 */
export function getCommunityFeed(
  locale: string,
  q: { tab?: 'recommended' | 'latest'; type?: FeedType; cursor?: string; browseId?: string },
): Promise<ContentFeed | null> {
  const params = new URLSearchParams({ pageSize: '20' });
  for (const [k, v] of Object.entries(q)) if (v) params.set(k, v);
  return archive(
    apiGet<ContentFeed>(`/community/feed?${params}`, locale, {
      tags: ['community'],
      revalidate: 60,
    }),
  );
}

export function getCommunityOverview(locale: string): Promise<CommunityOverview | null> {
  return archive(
    apiGet<CommunityOverview>('/community/overview', locale, {
      tags: ['community'],
      revalidate: 600,
    }),
  );
}

/** 广场分区（问答按分区筛） */
export async function getSpaces(locale: string): Promise<Space[]> {
  const list = await archive(
    apiGet<{ items: Space[] }>('/spaces?pageSize=50', locale, ARCHIVE_CACHE('spaces')),
  );
  return (list?.items ?? []).filter((s) => s.kind === 'SQUARE_SECTION' && s.tier === 'PUBLIC');
}

/** 一个分区里的问题，新的在前 */
export function getQuestions(locale: string, space: string, page = 1): Promise<PostList | null> {
  const search = new URLSearchParams({ type: 'QUESTION', page: String(page), pageSize: '20' });
  return archive(
    apiGet<PostList>(
      `/spaces/${encodeURIComponent(space)}/posts?${search}`,
      locale,
      ARCHIVE_CACHE(`questions:${space}`),
    ),
  );
}

/** 问题详情，带前 20 个回答 */
export function getQuestion(locale: string, id: string): Promise<PostDetail | null> {
  return archive(
    apiGet<PostDetail>(`/posts/${encodeURIComponent(id)}`, locale, ARCHIVE_CACHE(`post:${id}`)),
  );
}

/** 机会与招募（09 §3.12） */
export function getOpportunities(locale: string, page = 1): Promise<OpportunityList | null> {
  return archive(
    apiGet<OpportunityList>(
      `/opportunities?page=${page}&pageSize=20`,
      locale,
      ARCHIVE_CACHE('opportunities'),
    ),
  );
}

export function getOpportunity(locale: string, id: string): Promise<Opportunity | null> {
  return archive(
    apiGet<Opportunity>(
      `/opportunities/${encodeURIComponent(id)}`,
      locale,
      ARCHIVE_CACHE(`opportunity:${id}`),
    ),
  );
}

/** 装备库：按品类筛 */
export function getGearList(
  locale: string,
  query: { category?: string; page?: number } = {},
): Promise<GearList | null> {
  const search = new URLSearchParams({ page: String(query.page ?? 1), pageSize: '24' });
  if (query.category) search.set('category', query.category);
  return archive(apiGet<GearList>(`/gear?${search}`, locale, ARCHIVE_CACHE('gear')));
}

export async function getGearRankings(locale: string): Promise<GearRanking[]> {
  return (
    (
      await archive(
        apiGet<{ items: GearRanking[] }>(
          '/gear/rankings?pageSize=10',
          locale,
          ARCHIVE_CACHE('gear-rankings'),
        ),
      )
    )?.items ?? []
  );
}

export async function getGearCategories(locale: string): Promise<GearCategory[]> {
  return (
    (
      await archive(
        apiGet<{ items: GearCategory[] }>(
          '/gear-categories?pageSize=100',
          locale,
          ARCHIVE_CACHE('gear-categories'),
        ),
      )
    )?.items ?? []
  );
}

export function getGear(locale: string, slug: string): Promise<GearModel | null> {
  return archive(
    apiGet<GearModel>(`/gear/${encodeURIComponent(slug)}`, locale, ARCHIVE_CACHE(`gear:${slug}`)),
  );
}

/** 在用这件装备的乐团（公开墙，不含成交编号） */
export async function getGearTeams(locale: string, id: string): Promise<GearTeam[]> {
  return (
    (
      await archive(
        apiGet<{ items: GearTeam[] }>(
          `/gear/${encodeURIComponent(id)}/teams?pageSize=100`,
          locale,
          ARCHIVE_CACHE(`gear-teams:${id}`),
        ),
      )
    )?.items ?? []
  );
}

export function getKnowledgeCard(locale: string, slug: string): Promise<KnowledgeCard | null> {
  return archive(
    apiGet<KnowledgeCard>(
      `/cards/${encodeURIComponent(slug)}`,
      locale,
      ARCHIVE_CACHE(`card:${slug}`),
    ),
  );
}

export function getKnowledgeTopic(locale: string, slug: string): Promise<KnowledgeTopic | null> {
  return archive(
    apiGet<KnowledgeTopic>(
      `/topics/${encodeURIComponent(slug)}`,
      locale,
      ARCHIVE_CACHE(`topic:${slug}`),
    ),
  );
}

/** 赛事直播入口（WP4.1）：不缓存，主备地址和模式随时可能切换 */
export function getEventBroadcast(locale: string, eventId: string): Promise<EventBroadcast | null> {
  return archive(
    apiGet<EventBroadcast>(`/events/${encodeURIComponent(eventId)}/broadcast`, locale, 'no-store'),
  );
}

/** 赛后 48 小时内容包（WP3.7）：没发布时为 null */
export function getContentPack(locale: string, eventId: string): Promise<ContentPack | null> {
  return archive(
    apiGet<ContentPack>(
      `/events/${encodeURIComponent(eventId)}/content-pack`,
      locale,
      ARCHIVE_CACHE(`content-pack:${eventId}`),
    ),
  );
}

/** 成绩讨论规则与问询窗口（WP3.6） */
export function getResultsDiscussion(
  locale: string,
  eventId: string,
): Promise<ResultsDiscussion | null> {
  return archive(
    apiGet<ResultsDiscussion>(
      `/events/${encodeURIComponent(eventId)}/results-discussion`,
      locale,
      ARCHIVE_CACHE(`results-discussion:${eventId}`),
    ),
  );
}

/** 问询答复摘要：赛季结束或公开前 published=false，不显示 */
export function getInquirySummary(locale: string, eventId: string): Promise<InquirySummary | null> {
  return archive(
    apiGet<InquirySummary>(
      `/events/${encodeURIComponent(eventId)}/inquiry-summary`,
      locale,
      ARCHIVE_CACHE(`inquiry-summary:${eventId}`),
    ),
  );
}

/** 赛季成绩问询公开汇总（WP3.6 / FR-57）：按赛季查询，整季结束并经人工审核后 published=true */
export function getSeasonInquirySummary(
  locale: string,
  year: number,
): Promise<SeasonInquirySummary | null> {
  return archive(
    apiGet<SeasonInquirySummary>(
      `/seasons/${year}/inquiry-summary`,
      locale,
      ARCHIVE_CACHE(`season-inquiry-summary:${year}`),
    ),
  );
}

/** 乐团在用装备墙（WP2.5 / FR-57） */
export async function getTeamGear(locale: string, teamId: string): Promise<TeamGearItem[]> {
  return (
    (
      await archive(
        apiGet<{ items: TeamGearItem[] }>(
          `/teams/${encodeURIComponent(teamId)}/gear?pageSize=100`,
          locale,
          ARCHIVE_CACHE(`team-gear:${teamId}`),
        ),
      )
    )?.items ?? []
  );
}

/** 问题相关知识卡（WP5.1 / FR-57）：最多 6 张，失效或来源隐藏时自动排除 */
export async function getPostCards(locale: string, postId: string): Promise<KnowledgeCard[]> {
  return (
    (await archive(
      apiGet<KnowledgeCard[]>(
        `/posts/${encodeURIComponent(postId)}/cards`,
        locale,
        ARCHIVE_CACHE(`post-cards:${postId}`),
      ),
    )) ?? []
  );
}

/** 全部公开利益关系说明（WP1.14 / FR-57）：用于 `/about/disclosure` 汇总页 */
export async function getAllDisclosures(locale: string): Promise<Disclosure[]> {
  return (
    (await archive(
      apiGet<Disclosure[]>('/disclosures', locale, ARCHIVE_CACHE('disclosures:all')),
    )) ?? []
  );
}

/** 看片会列表与详情、投稿与公开点评（WP2.4 / FR-57） */
export function getClinics(locale: string, page = 1): Promise<ClinicList | null> {
  return archive(
    apiGet<ClinicList>(`/clinics?page=${page}&pageSize=20`, locale, ARCHIVE_CACHE('clinics')),
  );
}

export function getClinic(locale: string, id: string): Promise<ClinicSession | null> {
  return archive(
    apiGet<ClinicSession>(
      `/clinics/${encodeURIComponent(id)}`,
      locale,
      ARCHIVE_CACHE(`clinic:${id}`),
    ),
  );
}

export async function getClinicSubmissions(
  locale: string,
  sessionId: string,
  skillTag?: string,
): Promise<ClinicSubmission[]> {
  const q = new URLSearchParams({ sessionId, pageSize: '50' });
  if (skillTag) q.set('skillTag', skillTag);
  return (
    (
      await archive(
        apiGet<{ items: ClinicSubmission[] }>(
          `/clinic-submissions?${q}`,
          locale,
          ARCHIVE_CACHE(`clinic-submissions:${sessionId}`),
        ),
      )
    )?.items ?? []
  );
}

export async function getWorkClinicComments(
  locale: string,
  workId: string,
  clinicSessionId: string,
): Promise<ClinicComment[]> {
  const q = new URLSearchParams({
    targetType: 'WORK',
    targetId: workId,
    clinicSessionId,
    pageSize: '100',
  });
  return (
    (
      await archive(
        apiGet<{ items: ClinicComment[] }>(
          `/comments?${q}`,
          locale,
          ARCHIVE_CACHE(`clinic-comments:${clinicSessionId}:${workId}`),
        ),
      )
    )?.items ?? []
  );
}
