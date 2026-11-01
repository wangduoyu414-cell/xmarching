/**
 * 官网用到的接口类型，按 03 文档 §1、§2 手写。
 * 后端导出对应接口后，改从 @xmarching/api-types 生成的类型取（ResponseData<'/api/v1/home', 'get'> 等）。
 */
export type ID = string;
export type ISODate = string;
export type LocaleCode = string;
export type CurrencyCode = string;

export interface I18nInfo {
  locale: LocaleCode | null;
  isFallback: boolean;
}
export interface Image {
  id: ID;
  url: string;
  width: number | null;
  height: number | null;
  alt: string;
}
export interface CountryRef {
  code: string;
  name: string;
}
export interface Money {
  amount: number;
  currency: CurrencyCode;
}
/** 金额一律为最小单位整数；display 含全部启用币种，前端只挑选和格式化（协作文档 §5.5） */
export interface PriceView {
  base: Money;
  display: Record<CurrencyCode, number>;
  rateUpdatedAt: ISODate;
}

export interface SiteLocale {
  code: LocaleCode;
  nativeName: string;
  englishName: string;
  direction: 'LTR' | 'RTL';
  defaultCurrency: CurrencyCode;
}
export interface SiteCurrency {
  code: CurrencyCode;
  symbol: string;
  name: string;
  exponent: number;
}
export interface SiteView {
  name: string;
  logo: Image | null;
  contact: { email: string; phone: string; address: string };
  social: { platform: string; url: string | null; qr: Image | null }[];
  icp: { icpNumber: string; icpUrl: string; policeNumber: string; policeUrl: string };
  defaultLocale: LocaleCode;
  locales: SiteLocale[];
  currencies: SiteCurrency[];
  currentSeason: { id: ID; year: number; name: string } | null;
  features: Record<string, boolean>;
  shop: { orderMode: 'CONTACT_ONLY' | 'OFFLINE_CONFIRM' | 'ONLINE_PAYMENT' };
  legal: { bindingLocales: LocaleCode[] };
  auth: {
    minorAgeThreshold: number;
    minorPolicy: 'BLOCK' | 'GUARDIAN_DECLARATION';
    passwordMinLength: number;
    allowedSmsCallingCodes: string[] | '*';
  };
  /** 注册需同意：USER_AGREEMENT、PRIVACY_POLICY 的当前版本 */
  registrationConsents: ConsentItem[];
  /** 会员登记需同意：MEMBERSHIP_NOTICE、ID_INFO_NOTICE */
  membershipConsents: ConsentItem[];
  /** 未成年人注册需监护人同意 GUARDIAN_NOTICE */
  guardianConsent: ConsentItem | null;
}

export interface ConsentItem {
  key: string;
  version: number;
  title: string;
}

export interface BannerItem extends I18nInfo {
  id: ID;
  title: string;
  subtitle: string;
  imagePc: Image;
  imageMobile: Image;
  link: {
    type: 'NONE' | 'EVENT' | 'ARTICLE' | 'PRODUCT' | 'WORK' | 'PAGE' | 'URL';
    target: string | null;
    openInNewTab: boolean;
  };
}
export interface PartnerItem {
  id: ID;
  name: string;
  logo: Image | null;
  url: string | null;
}

export type RegistrationStatus = 'NOT_OPEN' | 'COMING_SOON' | 'OPEN' | 'FULL' | 'CLOSED';
export interface EventCard extends I18nInfo {
  id: ID;
  slug: string;
  name: string;
  summary: string;
  cover: Image | null;
  startAt: ISODate;
  endAt: ISODate;
  timezone: string;
  country: CountryRef;
  city: string;
  phase: 'UPCOMING' | 'ONGOING' | 'ENDED';
  registrationMode: 'CONTACT' | 'ONLINE';
  registrationStatus: RegistrationStatus;
  price: PriceView | null;
  feeUnit: 'PER_TEAM' | 'PER_PERSON';
}

export interface ArticleCard extends I18nInfo {
  id: ID;
  slug: string;
  category: { code: string; channel: 'NEWS' | 'LEARNING'; name: string };
  title: string;
  summary: string;
  cover: Image | null;
  publishedAt: ISODate;
  pinned: boolean;
}

export interface TeamRef {
  id: ID;
  slug: string;
  name: string;
  logo: Image | null;
}
export interface WorkCard extends I18nInfo {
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

export interface HomeView {
  banners: BannerItem[];
  upcomingEvents: EventCard[];
  latestNews: ArticleCard[];
  stats: { label: string; value: string }[];
  partners: PartnerItem[];
  /** P3 之前后端返回空数组 */
  featuredWorks: WorkCard[];
  /** P3 之前后端返回 null */
  currentVote: { id: ID; title: string; phase: string; endAt: ISODate } | null;
  topRanking: RankingEntry[];
}

export interface CSItem {
  id: ID;
  name: string;
  phone: string | null;
  wechatId: string | null;
  email: string | null;
  workingHours: string;
}
