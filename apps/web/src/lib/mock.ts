/**
 * 接口完成前的示例数据。结构与 03 文档一致，文字取自设计稿。
 * 后端每完成一个模块，就在 API_LIVE 里加上它的名字，页面改用真实接口（见 src/lib/api.ts）。
 */
import type {
  ArticleCard,
  CSItem,
  EventCard,
  HomeView,
  Image,
  PriceView,
  SiteView,
  WorkCard,
} from './types';

// 与后端 MOCK 汇率、取整规则一致（01 文档 §4、§19）
const RATES: Record<string, [rate: number, exponent: number, unit: number]> = {
  USD: [0.13889, 2, 100],
  EUR: [0.12821, 2, 100],
  JPY: [21.0, 0, 10],
  KRW: [190.5, 0, 100],
  TWD: [4.5, 2, 100],
  HKD: [1.08, 2, 100],
  GBP: [0.10989, 2, 100],
};

export function mockPrice(cny: number): PriceView {
  const base = cny * 100;
  const display: Record<string, number> = { CNY: base };
  for (const [code, [rate, exponent, unit]] of Object.entries(RATES)) {
    const raw = (base / 100) * rate * 10 ** exponent;
    display[code] = Math.round(raw / unit) * unit;
  }
  return {
    base: { amount: base, currency: 'CNY' },
    display,
    rateUpdatedAt: '2026-11-01T00:00:00Z',
  };
}

const image = (url: string, alt = ''): Image => ({ id: url, url, width: null, height: null, alt });

/** 后端按语言回落：zh-TW → zh-CN；ja、ko、es、fr、de → en（协作文档 §5.4） */
function pick<T>(locale: string, zh: T, en: T): { value: T; locale: string; isFallback: boolean } {
  if (locale === 'zh-CN') return { value: zh, locale, isFallback: false };
  if (locale === 'zh-TW') return { value: zh, locale: 'zh-CN', isFallback: true };
  return { value: en, locale: 'en', isFallback: locale !== 'en' };
}

export function mockSite(locale: string): SiteView {
  const zhText = pick(locale, true, false).value;
  const text = pick(
    locale,
    { name: 'xmarching 国际行进艺术联盟', address: '美国纽约州 艺术大道 123 号' },
    {
      name: 'xmarching International Marching Arts Alliance',
      address: '123 Art Avenue, Global Arts Center, NY 10001',
    },
  ).value;
  return {
    name: text.name,
    logo: null,
    contact: { email: 'info@xmarching.org', phone: '+1 (555) 123-4567', address: text.address },
    social: [
      { platform: 'wechat', url: null, qr: null },
      { platform: 'weibo', url: 'https://weibo.com/', qr: null },
      { platform: 'xiaohongshu', url: 'https://www.xiaohongshu.com/', qr: null },
      { platform: 'youtube', url: 'https://www.youtube.com/', qr: null },
    ],
    icp: { icpNumber: '', icpUrl: 'https://beian.miit.gov.cn/', policeNumber: '', policeUrl: '' },
    defaultLocale: 'zh-CN',
    locales: [
      {
        code: 'zh-CN',
        nativeName: '简体中文',
        englishName: 'Simplified Chinese',
        direction: 'LTR',
        defaultCurrency: 'CNY',
      },
      {
        code: 'en',
        nativeName: 'English',
        englishName: 'English',
        direction: 'LTR',
        defaultCurrency: 'USD',
      },
      {
        code: 'zh-TW',
        nativeName: '繁體中文',
        englishName: 'Traditional Chinese',
        direction: 'LTR',
        defaultCurrency: 'TWD',
      },
      {
        code: 'ja',
        nativeName: '日本語',
        englishName: 'Japanese',
        direction: 'LTR',
        defaultCurrency: 'JPY',
      },
      {
        code: 'ko',
        nativeName: '한국어',
        englishName: 'Korean',
        direction: 'LTR',
        defaultCurrency: 'KRW',
      },
      {
        code: 'es',
        nativeName: 'Español',
        englishName: 'Spanish',
        direction: 'LTR',
        defaultCurrency: 'EUR',
      },
      {
        code: 'fr',
        nativeName: 'Français',
        englishName: 'French',
        direction: 'LTR',
        defaultCurrency: 'EUR',
      },
      {
        code: 'de',
        nativeName: 'Deutsch',
        englishName: 'German',
        direction: 'LTR',
        defaultCurrency: 'EUR',
      },
    ],
    currencies: [
      { code: 'CNY', symbol: '¥', name: 'Chinese Yuan', exponent: 2 },
      { code: 'USD', symbol: '$', name: 'US Dollar', exponent: 2 },
      { code: 'EUR', symbol: '€', name: 'Euro', exponent: 2 },
      { code: 'JPY', symbol: '¥', name: 'Japanese Yen', exponent: 0 },
      { code: 'KRW', symbol: '₩', name: 'South Korean Won', exponent: 0 },
      { code: 'TWD', symbol: 'NT$', name: 'New Taiwan Dollar', exponent: 2 },
      { code: 'HKD', symbol: 'HK$', name: 'Hong Kong Dollar', exponent: 2 },
      { code: 'GBP', symbol: '£', name: 'Pound Sterling', exponent: 2 },
    ],
    currentSeason: { id: 'season-2026', year: 2026, name: '2026' },
    features: {},
    shop: { orderMode: 'OFFLINE_CONFIRM' },
    legal: { bindingLocales: ['zh-CN', 'en'] },
    auth: {
      minorAgeThreshold: 14,
      minorPolicy: 'GUARDIAN_DECLARATION',
      passwordMinLength: 8,
      allowedSmsCallingCodes: '*',
    },
    registrationConsents: [
      { key: 'USER_AGREEMENT', version: 1, title: zhText ? '用户协议' : 'User Agreement' },
      { key: 'PRIVACY_POLICY', version: 1, title: zhText ? '隐私政策' : 'Privacy Policy' },
    ],
    membershipConsents: [
      {
        key: 'MEMBERSHIP_NOTICE',
        version: 1,
        title: zhText ? '会员登记须知' : 'Membership Notice',
      },
      {
        key: 'ID_INFO_NOTICE',
        version: 1,
        title: zhText ? '证件信息处理告知书' : 'ID Information Notice',
      },
    ],
    guardianConsent: {
      key: 'GUARDIAN_NOTICE',
      version: 1,
      title: zhText ? '监护人告知书' : 'Guardian Notice',
    },
  };
}

const EVENTS = {
  zh: [
    ['2026 亚洲行进艺术锦标赛', '亚洲分赛区年度总决赛，乐团与打击乐两个组别。', '上海', '中国'],
    [
      '2027 欧洲冬季室内赛',
      '室内打击乐与彩旗队专项赛事，冬季集训后同步开赛。',
      '阿姆斯特丹',
      '荷兰',
    ],
    [
      '2027 北美春季巡回赛',
      '北美分赛区巡回赛首站，评审团由名人堂专家组成。',
      '印第安纳波利斯',
      '美国',
    ],
  ],
  en: [
    [
      '2026 Asia Marching Arts Championships',
      'The Asia division finals, with band and percussion classes.',
      'Shanghai',
      'China',
    ],
    [
      '2027 European Winter Indoor Series',
      'Indoor percussion and color guard events after the winter camp.',
      'Amsterdam',
      'Netherlands',
    ],
    [
      '2027 North American Spring Tour',
      'Opening stop of the North American tour, judged by Hall of Fame experts.',
      'Indianapolis',
      'United States',
    ],
  ],
} as const;

const NEWS = {
  zh: [
    [
      '2026 赛季全球报名通道正式开启',
      'xmarching 国际行进艺术联盟正式宣布 2026 赛季报名通道开启，包含北美、欧洲及亚洲分赛区。',
      '新闻',
    ],
    [
      '专家团队扩充：欢迎 5 位国际大师加入名人堂',
      '为了提升评选的专业性与国际视野，本月我们迎来了 5 位在行进管乐领域享有盛誉的专家。',
      '公告',
    ],
    [
      '夏季国际研学营：探索行进艺术的发源地',
      '今年的夏季研学营将带领学员前往具有深厚行进艺术传统的基地，进行为期两周的深度体验。',
      '研学活动',
    ],
  ],
  en: [
    [
      'Registration for the 2026 season is now open',
      'xmarching has opened registration for the 2026 season across the North American, European and Asian divisions.',
      'News',
    ],
    [
      'Five international masters join the Hall of Fame',
      'To raise the professional standard and global view of our judging, five renowned marching music experts joined us this month.',
      'Announcement',
    ],
    [
      'Summer study tour: visiting the birthplace of marching arts',
      'This summer the study tour takes students to bases with a deep marching tradition for two weeks of hands-on learning.',
      'Study tour',
    ],
  ],
} as const;

const WORKS = {
  zh: [
    ['《破晓》', '上海蓝鹰行进乐团'],
    ['《光之城》', '阿姆斯特丹狮子鼓号队'],
    ['《风之歌》', '印第安纳之魂鼓号队'],
  ],
  en: [
    ['Daybreak', 'Shanghai Blue Eagles Marching Band'],
    ['City of Light', 'Amsterdam Lions Drum Corps'],
    ['Song of the Wind', 'Spirit of Indiana Drum Corps'],
  ],
} as const;

export function mockHome(locale: string): HomeView {
  const lang = pick(locale, 'zh' as const, 'en' as const);
  const info = { locale: lang.locale, isFallback: lang.isFallback };
  const zh = lang.value === 'zh';
  const covers = ['/mock/news-1.jpg', '/mock/news-2.jpg', '/mock/news-3.jpg'];

  const eventDates: [
    string,
    string,
    EventCard['registrationStatus'],
    EventCard['registrationMode'],
    number | null,
  ][] = [
    ['2026-12-12T01:00:00Z', '2026-12-13T10:00:00Z', 'OPEN', 'ONLINE', 2800],
    ['2027-02-20T09:00:00Z', '2027-02-21T17:00:00Z', 'COMING_SOON', 'CONTACT', 3200],
    ['2027-04-10T14:00:00Z', '2027-04-11T23:00:00Z', 'NOT_OPEN', 'CONTACT', null],
  ];
  const timezones = ['Asia/Shanghai', 'Europe/Amsterdam', 'America/Indiana/Indianapolis'];
  const countryCodes = ['CN', 'NL', 'US'];

  const upcomingEvents: EventCard[] = EVENTS[lang.value].map(
    ([name, summary, city, country], i) => {
      const [startAt, endAt, registrationStatus, registrationMode, fee] = eventDates[i]!;
      return {
        ...info,
        id: `event-${i + 1}`,
        slug: ['asia-championships-2026', 'europe-winter-2027', 'north-america-spring-2027'][i]!,
        name,
        summary,
        cover: i === 0 ? image('/mock/stage.jpg', name) : null,
        startAt,
        endAt,
        timezone: timezones[i]!,
        country: { code: countryCodes[i]!, name: country },
        city,
        phase: 'UPCOMING',
        registrationMode,
        registrationStatus,
        price: fee === null ? null : mockPrice(fee),
        feeUnit: 'PER_TEAM',
      };
    },
  );

  const latestNews: ArticleCard[] = NEWS[lang.value].map(([title, summary, categoryName], i) => ({
    ...info,
    id: `article-${i + 1}`,
    slug: ['season-2026-registration-open', 'hall-of-fame-new-experts', 'summer-study-tour-2026'][
      i
    ]!,
    category: {
      code: i === 2 ? 'STUDY_TOUR' : i === 1 ? 'ANNOUNCEMENT' : 'NEWS',
      channel: i === 2 ? 'LEARNING' : 'NEWS',
      name: categoryName,
    },
    title,
    summary,
    cover: image(covers[i]!, title),
    publishedAt: ['2026-06-15T02:00:00Z', '2026-06-10T02:00:00Z', '2026-06-05T02:00:00Z'][i]!,
    pinned: i === 0,
  }));

  const season = { id: 'season-2026', year: 2026, name: '2026' };
  const featuredWorks: WorkCard[] = WORKS[lang.value].map(([title, teamName], i) => ({
    ...info,
    id: `work-${i + 1}`,
    title,
    cover: image(['/mock/news-3.jpg', '/mock/stage.jpg', '/mock/news-1.jpg'][i]!, title),
    durationSec: [612, 548, 575][i]!,
    team: { id: `team-${i + 1}`, slug: `team-${i + 1}`, name: teamName, logo: null },
    season,
    likeCount: [3260, 2814, 1977][i]!,
    viewCount: [48210, 39102, 27755][i]!,
  }));

  return {
    banners: [
      {
        ...info,
        id: 'banner-1',
        title: zh
          ? 'xmarching — 国际行进艺术联盟'
          : 'xmarching — International Marching Arts Alliance',
        subtitle: 'Connecting the World Through Marching Arts',
        imagePc: image('/mock/stage.jpg'),
        imageMobile: image('/mock/stage.jpg'),
        link: { type: 'PAGE', target: 'season', openInNewTab: false },
      },
      {
        ...info,
        id: 'banner-2',
        title: NEWS[lang.value][0][0],
        subtitle: zh
          ? '北美、欧洲及亚洲分赛区同步开放报名'
          : 'North American, European and Asian divisions open together',
        imagePc: image('/mock/news-3.jpg'),
        imageMobile: image('/mock/news-3.jpg'),
        link: { type: 'ARTICLE', target: 'season-2026-registration-open', openInNewTab: false },
      },
    ],
    upcomingEvents,
    latestNews,
    stats: zh
      ? [
          { label: '联盟会员单位', value: '150+' },
          { label: '覆盖国家和地区', value: '30+' },
          { label: '认证训练基地', value: '12' },
        ]
      : [
          { label: 'Member organizations', value: '150+' },
          { label: 'Countries and regions', value: '30+' },
          { label: 'Certified training bases', value: '12' },
        ],
    partners: ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((letter) => ({
      id: `partner-${letter}`,
      name: zh ? `合作方 ${letter}` : `Partner ${letter}`,
      logo: null,
      url: null,
    })),
    featuredWorks,
    currentVote: {
      id: 'vote-2026',
      title: zh ? '2026 赛季最喜爱的节目' : 'Favorite Show of the 2026 Season',
      phase: 'VOTING',
      endAt: '2026-11-30T15:59:59Z',
    },
    topRanking: featuredWorks.map((work, i) => ({
      rank: i + 1,
      work,
      team: work.team ?? undefined,
      voteCount: [12840, 11205, 9876][i],
    })),
  };
}

export function mockCustomerServices(locale: string): CSItem[] {
  const zh = pick(locale, true, false).value;
  return [
    {
      id: 'cs-1',
      name: zh ? '赛事与报名咨询' : 'Events and registration',
      phone: '+1 (555) 123-4567',
      wechatId: 'xmarching',
      email: 'info@xmarching.org',
      workingHours: zh ? '工作日 9:00–18:00（北京时间）' : 'Weekdays 9:00–18:00 (Beijing time)',
    },
  ];
}
