/**
 * 官网用到的接口类型，取自 @xmarching/api-types（由 contracts/openapi.json 生成）。
 * 赛季回顾（P3）的节目、投票、榜单后端还没有定义，先按 03 文档 §1 手写。
 */
import type { ResponseData, Schemas } from '@xmarching/api-types';

export type ID = string;
export type ISODate = string;
export type CurrencyCode = string;

export type Image = Schemas['ImageDto'];
/** 金额一律为最小单位整数；display 含全部启用币种，前端只挑选和格式化（协作文档 §5.5） */
export type PriceView = Schemas['PriceViewDto'];

export type SiteView = ResponseData<'/api/v1/site', 'get'>;
export type SiteLocale = SiteView['locales'][number];
export type SiteCurrency = SiteView['currencies'][number];

type HomeData = ResponseData<'/api/v1/home', 'get'>;
export type BannerItem = HomeData['banners'][number];
export type EventCard = HomeData['upcomingEvents'][number];
export type RegistrationStatus = EventCard['registrationStatus'];
export type ArticleCard = HomeData['latestNews'][number];
export type PartnerItem = HomeData['partners'][number];

export type CSItem = ResponseData<'/api/v1/customer-services', 'get'>[number];

export type CategoryRef = ResponseData<'/api/v1/article-categories', 'get'>[number];
export type ArticleList = ResponseData<'/api/v1/articles', 'get'>;
export type ArticleDetail = ResponseData<'/api/v1/articles/{slug}', 'get'>;
/** 预览的文章和正式文章结构相同，只是还没有发布时间 */
export type ArticlePreview = Schemas['ArticlePreviewDto'];
export type PageView = ResponseData<'/api/v1/pages/{key}', 'get'>;
export type PagePreview = Schemas['PagePreviewDto'];
export type SitemapEntry = ResponseData<'/api/v1/sitemap', 'get'>[number];

export interface TeamRef {
  id: ID;
  slug: string;
  name: string;
  logo: Image | null;
}
export interface WorkCard {
  id: ID;
  title: string;
  cover: Image | null;
  durationSec: number | null;
  team: TeamRef | null;
  season: { id: ID; year: number; name: string };
  likeCount: number;
  viewCount: number;
}
export interface RankingEntry {
  rank: number;
  work?: WorkCard;
  team?: TeamRef;
  voteCount?: number;
}

/** P3 之前后端的 featuredWorks、topRanking 为空数组，currentVote 为 null */
export type HomeView = Omit<HomeData, 'featuredWorks' | 'currentVote' | 'topRanking'> & {
  featuredWorks: WorkCard[];
  currentVote: { id: ID; title: string; phase: string; endAt: ISODate } | null;
  topRanking: RankingEntry[];
};
