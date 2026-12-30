/** 官网用到的接口类型，取自 @xmarching/api-types（由 contracts/openapi.json 生成） */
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

export type HomeView = ResponseData<'/api/v1/home', 'get'>;
export type BannerItem = HomeView['banners'][number];
export type EventCard = HomeView['upcomingEvents'][number];
export type RegistrationStatus = EventCard['registrationStatus'];
export type ArticleCard = HomeView['latestNews'][number];
export type PartnerItem = HomeView['partners'][number];
export type WorkCard = HomeView['featuredWorks'][number];
export type RankingEntry = HomeView['topRanking'][number];
export type ExpertCard = HomeView['featuredExperts'][number];
/** 首页主画面（FR-24）：后台配置时有值，否则为 null 用内置插画 */
export type HomeHero = NonNullable<HomeView['hero']>;

export type AboutView = ResponseData<'/api/v1/about', 'get'>;
export type BaseCard = AboutView['bases'][number];
export type LeaderItem = AboutView['leaders'][number];
export type BaseDetail = ResponseData<'/api/v1/bases/{slug}', 'get'>;

export type WorkList = ResponseData<'/api/v1/works', 'get'>;
export type WorkDetail = ResponseData<'/api/v1/works/{id}', 'get'>;
export type VoteCampaign = ResponseData<'/api/v1/vote-campaigns/{id}', 'get'>;
export type VoteCandidate = VoteCampaign['items'][number];
export type RankingView = ResponseData<'/api/v1/rankings', 'get'>;
export type RankingType = RankingView['type'];
export type TeamDetail = ResponseData<'/api/v1/teams/{slug}', 'get'>;
export type TeamList = ResponseData<'/api/v1/teams', 'get'>;
export type Yearbook = ResponseData<'/api/v1/yearbook/{year}', 'get'>;
export type ResultsView = ResponseData<'/api/v1/events/{slug}/results', 'get'>;

/** 社区档案（WP1.7，09 §3.7–3.9）：公开视图，文字按语言给出 */
export type ShowPublic = ResponseData<'/api/v1/shows/{id}', 'get'>;
export type ShowCredit = ShowPublic['credits'][number];
export type TeamShowCard = ResponseData<'/api/v1/teams/{id}/shows', 'get'>[number];
export type PersonPublic = ResponseData<'/api/v1/people/{id}', 'get'>;
export type ResumeItem = PersonPublic['items'][number];
export type OrgPublic = ResponseData<'/api/v1/orgs/{slug}', 'get'>;
export type OrgProducts = ResponseData<'/api/v1/orgs/{orgId}/products', 'get'>;
export type OrgList = ResponseData<'/api/v1/orgs', 'get'>;
export type OrgCategory = ResponseData<'/api/v1/org-categories', 'get'>[number];
export type Disclosure = ResponseData<'/api/v1/disclosures', 'get'>[number];
export type CommunityOverview = ResponseData<'/api/v1/community/overview', 'get'>;
/** 社区内容流（FR-48）：统一卡片，商业卡带 commercial 标注（FR-54） */
export type ContentFeed = ResponseData<'/api/v1/community/feed', 'get'>;
export type FeedItem = ContentFeed['items'][number];
export type FeedType = Exclude<FeedItem['type'], 'COMMERCIAL'>;

export type ProductCategory = ResponseData<'/api/v1/product-categories', 'get'>[number];
export type ProductList = ResponseData<'/api/v1/products', 'get'>;
export type ProductCard = ProductList['items'][number];
export type ProductDetail = ResponseData<'/api/v1/products/{slug}', 'get'>;
export type ProductSort = 'newest' | 'price_asc' | 'price_desc' | 'sales';
export type OrderView = ResponseData<'/api/v1/orders/{orderNo}', 'get'>;
export type OrderStatus = OrderView['status'];
export type OrderQuote = ResponseData<'/api/v1/orders/quote', 'post'>;
export type Address = ResponseData<'/api/v1/me/addresses', 'get'>[number];

export type RegistrationView = ResponseData<'/api/v1/registrations/{no}', 'get'>;
/** 一条报名的处理状态（区别于赛事的报名开放状态 RegistrationStatus） */
export type EntryStatus = RegistrationView['status'];

export type SeasonView = ResponseData<'/api/v1/seasons/current', 'get'>;
export type EventDetail = ResponseData<'/api/v1/events/{slug}', 'get'>;
export type ExpertList = ResponseData<'/api/v1/experts', 'get'>;
export type ExpertDetail = ResponseData<'/api/v1/experts/{id}', 'get'>;
export type ExpertDistribution = ResponseData<'/api/v1/experts/distribution', 'get'>;
export type ExpertSpecialty = ResponseData<'/api/v1/expert-specialties', 'get'>[number];

export type CSItem = ResponseData<'/api/v1/customer-services', 'get'>[number];

export type SearchResult = ResponseData<'/api/v1/search', 'get'>;
export type SearchItem = SearchResult['items'][number];
export type SearchType = SearchItem['type'];

export type CategoryRef = ResponseData<'/api/v1/article-categories', 'get'>[number];
export type ArticleList = ResponseData<'/api/v1/articles', 'get'>;
export type ArticleDetail = ResponseData<'/api/v1/articles/{slug}', 'get'>;
/** 预览的文章和正式文章结构相同，只是还没有发布时间 */
export type ArticlePreview = Schemas['ArticlePreviewDto'];
export type PageView = ResponseData<'/api/v1/pages/{key}', 'get'>;
export type PagePreview = Schemas['PagePreviewDto'];
export type SitemapEntry = ResponseData<'/api/v1/sitemap', 'get'>[number];

export type SeasonWinners = ResponseData<'/api/v1/seasons/{year}/winners', 'get'>;
export type SeasonDocument = SeasonView['documents'][number];
export type CourseCatalog = ResponseData<'/api/v1/courses/catalog', 'get'>;
export type CourseCard = CourseCatalog['courses'][number];
export type CourseList = ResponseData<'/api/v1/courses', 'get'>;
export type CourseDetail = ResponseData<'/api/v1/courses/{slug}', 'get'>;
export type LessonItem = CourseDetail['lessons'][number];
export type LessonPlay = ResponseData<'/api/v1/lessons/{id}/play', 'post'>;
export type MyCourse = ResponseData<'/api/v1/me/learning', 'get'>[number];
export type EnrollmentView = ResponseData<'/api/v1/enrollments/{no}', 'get'>;
export type ActivityView = NonNullable<ArticleDetail['activity']>;
export type EventFollow = ResponseData<'/api/v1/events/{id}/follow', 'get'>;

/** 社区问答（09 §3.11）：分区、问题与回答；作者身份是发帖时的身份快照 */
export type Space = ResponseData<'/api/v1/spaces', 'get'>['items'][number];
export type PostList = ResponseData<'/api/v1/spaces/{code}/posts', 'get'>;
export type Post = PostList['items'][number];
export type PostDetail = ResponseData<'/api/v1/posts/{id}', 'get'>;
export type Opportunity = ResponseData<'/api/v1/opportunities/{id}', 'get'>;
export type OpportunityList = ResponseData<'/api/v1/opportunities', 'get'>;

/** 装备库（09 §3.10，FR-35 公开视图） */
export type GearList = ResponseData<'/api/v1/gear', 'get'>;
export type GearModel = ResponseData<'/api/v1/gear/{slug}', 'get'>;
export type GearRanking = ResponseData<'/api/v1/gear/rankings', 'get'>['items'][number];
export type GearCategory = ResponseData<'/api/v1/gear-categories', 'get'>['items'][number];
export type GearTeam = ResponseData<'/api/v1/gear/{id}/teams', 'get'>['items'][number];
/** 知识卡与专题（09 §3.11） */
export type KnowledgeCard = ResponseData<'/api/v1/cards/{slug}', 'get'>;
export type KnowledgeTopic = ResponseData<'/api/v1/topics/{slug}', 'get'>;

/** 赛事期（WP3.6、WP3.7、WP4.1）：直播入口、赛后内容包、成绩讨论规则与问询摘要 */
export type EventBroadcast = ResponseData<'/api/v1/events/{id}/broadcast', 'get'>;
export type ContentPack = ResponseData<'/api/v1/events/{id}/content-pack', 'get'>;
export type ResultsDiscussion = ResponseData<'/api/v1/events/{id}/results-discussion', 'get'>;
export type InquirySummary = ResponseData<'/api/v1/events/{id}/inquiry-summary', 'get'>;
export type SeasonInquirySummary = ResponseData<'/api/v1/seasons/{year}/inquiry-summary', 'get'>;

/** 装备墙、看片会与点评（WP2.4、WP2.5、FR-57） */
export type TeamGearItem = ResponseData<'/api/v1/teams/{id}/gear', 'get'>['items'][number];
export type ClinicSession = ResponseData<'/api/v1/clinics/{id}', 'get'>;
export type ClinicList = ResponseData<'/api/v1/clinics', 'get'>;
export type ClinicSubmission = ResponseData<'/api/v1/clinic-submissions', 'get'>['items'][number];
export type ClinicComment = ResponseData<'/api/v1/comments', 'get'>['items'][number];
