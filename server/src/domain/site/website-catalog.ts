import copy from './website-copy.json';
import { BizException } from '../../common/errors/biz.exception';
type Copy = Record<string, Record<string, string>>;
const originals: Copy = copy;
export const websiteLocales = Object.freeze(Object.keys(originals['home.tagline']));
const artwork: Record<string, [string, string, string]> = {
  'review.poster': ['赛季回顾 · 2026 缩略图', '/brand/season-wide.webp', '16 / 9'],
  'home.defaultScene': ['首页 · 看台默认背景', '/art/scenes/x-field.webp', '1600 / 893'],
  'home.events': ['首页 · 赛事入口', '/editions/2a84f70/art/doors/events.webp', '16 / 10'],
  'home.academy': ['首页 · 了解学堂入口', '/art/doors/academy.webp', '16 / 10'],
  'home.community': ['首页 · 社区入口', '/art/doors/community.webp', '16 / 10'],
  'home.experts': ['首页 · 名人堂入口', '/editions/2a84f70/art/doors/experts.webp', '16 / 10'],
  'home.about': ['首页 · 关于我们入口', '/editions/2a84f70/art/doors/about.webp', '16 / 10'],
  'about.hall': ['关于我们 · 联盟介绍照片', '/brand/about-hall.jpg', '1400 / 990'],
  'learning.formation': ['了解学堂 · 队形', '/art/scenes/x-field.webp', '16 / 9'],
  'learning.coach': ['了解学堂 · 教练', '/art/doors/academy.webp', '16 / 9'],
  'learning.checkin': ['了解学堂 · 打卡', '/art/scenes/parade.webp', '16 / 9'],
  'learning.MARCHING': ['课程方向 · 行进', '/art/courses/brass.webp', '1 / 1'],
  'learning.PERCUSSION': ['课程方向 · 打击乐', '/art/courses/percussion.webp', '1 / 1'],
  'learning.COLOR_GUARD': ['课程方向 · 旗舞', '/art/courses/guard.webp', '1 / 1'],
  'learning.DRILL_DESIGN': [
    '课程方向 · 队形设计',
    '/editions/2a84f70/art/courses/conducting.webp',
    '1 / 1',
  ],
  'event.wide': ['赛季海报 · 桌面', '/brand/season-wide.webp', '16 / 9'],
  'event.tall': ['赛季海报 · 手机', '/editions/2a84f70/brand/season-tall.webp', '4 / 3'],
  'event.compact': ['赛季海报 · 横条', '/brand/season-wide.webp', '3 / 1'],
  'nav.logo': ['页头 · 联盟标志', '/brand/logo.png', '720 / 247'],
  'footer.logo': ['页脚 · 联盟标志', '/brand/logo.png', '720 / 247'],
  'account.logo': ['登录页 · 电脑标志', '/brand/logo.png', '720 / 247'],
  'accountMobile.logo': ['登录页 · 手机标志', '/brand/logo.png', '720 / 247'],
  'membership.logo': ['会员卡 · 联盟标志', '/brand/logo.png', '720 / 247'],
  'meta.share': ['分享 · 默认封面', '/editions/2a84f70/brand/share-card.jpg', '1200 / 630'],
  'meta.favicon': ['浏览器 · 网站图标', '/icon.svg', '1 / 1'],
};
for (const [name, label, file, aspect] of [
  ['Entrance', '入口', 'entrance', '1200 / 674'],
  ['Plaque', '铭牌', 'plaque', '900 / 693'],
  ['Hall', '操练室', 'hall', '4 / 3'],
  ['Lecture', '授课现场', 'lecture', '1200 / 619'],
  ['Classroom', '多媒体教室', 'classroom', '16 / 9'],
]) {
  const path = '/brand/base-' + file + '.jpg';
  artwork['education.photo' + name] = [
    '教育 · ' + label,
    path,
    name === 'Plaque' ? aspect : '4 / 5',
  ];
  if (name !== 'Entrance') artwork['home.base' + name] = ['首页 · 基地' + label, path, aspect];
}
for (const [key, label, file] of [
  ['search', '搜索无结果', 'no-results'],
  ['registrations', '无报名', 'no-registration'],
  ['messages', '无消息', 'no-messages'],
  ['lost', '页面未找到', 'not-found'],
  ['paused', '维护中', 'maintenance'],
  ['success', '办理成功', 'success'],
  ['orders', '无订单', 'no-orders'],
  ['favorites', '无收藏', 'no-favorites'],
])
  artwork['status.' + key] = [
    '提示插图 · ' + label,
    (['search', 'success'].includes(key) ? '/editions/2a84f70' : '') +
      '/art/empty/' +
      file +
      '.webp',
    '1 / 1',
  ];
const doors = [
  ['events', '赛事', 'events', 'Season {year}'],
  ['academy', '学堂', 'aboutAcademy', 'Academy'],
  ['community', '社区', 'community', 'Community'],
  ['experts', '名人堂', 'experts', 'Hall of Fame'],
  ['about', '关于我们', 'about', 'About Us'],
];
// New messages default to setting:write, even when added under a public-facing section.
// Only headings, descriptive copy and the explicitly listed illustrations are delegated.
const dailySlots = new Set<string>();
function display(group: string, keys: string) {
  for (const key of keys.trim().split(/\s+/)) dailySlots.add(group + '.' + key);
}
display(
  'home',
  `
  baseClassroom baseHall baseLead baseLecture basePlaqueAlt baseText baseTitle brandLine brandName
  door.fallbackEvent door.fallbackExpert door.fallbackLesson door.fallbackQuestion
  door.featuredExpert door.hotQuestion door.nextEvent door.todayLesson
  drillCaption entryAbout entryAcademy entryCommunity entryEducation entryExperts entryLearning entrySeason
  eventsTitle focusTitle hallTitle heroAbout heroAlt heroCaption heroName heroPlate
  lens lensAll lensBrass lensDrums lensGuard newsTitle partnersTitle pastEvents ranking
  reviewTitle reviewWorks seasonIllustration section set1 set2 set3 storyTitle tagline voteTitle
`,
);
display(
  'about',
  `
  basesTitle businessTitle gallery hallTitle joinText joinTitle leadersTitle photoAlt quote
  regionalLegend regionalMap regionalTile regionalTitle storyTitle
`,
);
for (const name of ['exchange', 'performance', 'platform', 'training'])
  display('about.business.' + name, 'title text');
for (const page of ['home', 'about']) {
  display(page, 'storyNodes');
  display(page + '.story.origin', 'title text');
  for (const year of ['2008', '2015', '2024', '2025'])
    display(page + '.story.y' + year, 'year title text');
}
display('home', 'partnerEvent');
for (const [name] of doors) display('home', 'tile.' + name + ' tileEn.' + name);
display(
  'education',
  `
  baseTitle guideTitle lead leadText legendBattery legendBrass legendGuard
  photoClassroom photoEntrance photoHall photoLecture photosTitle plaqueAlt
  teacherText1 teacherText2 teacherTitle trainingTitle
`,
);
display(
  'learning',
  `
  academySub activitiesTitle author categories coursesTitle featureCheckinText featureCheckinTitle
  featureCoachText featureCoachTitle featureFormationText featureFormationTitle guideText guideTitle
  heroTitle neighbors related tags
`,
);
display('experts', 'mapStats mapTitle specialties wallTitle');
display(
  'pages',
  `
  about aboutSub education educationSub experts expertsSub learning learningSub
  search searchSub season seasonSub shop shopSub teams teamsSub
`,
);
display(
  'community',
  `
  activeTeams answeredQuestions clinics clock counts experts expertsSub explore filters forYou
  joinSub latest newOrgs orgs orgsSub recommended review reviewSub searchPlaceholder shows
  sub teams teamsSub title yearbook yearbookSub
`,
);
display(
  'event',
  'about currentSeason gallery internationalTeams itinerary map planningTitle related seasonNews works',
);
display('eventExtras', 'discussion judges summary');
display(
  'review',
  'moreFromEvent rankingsSub rankingsTitle resultsTitle seasons subtitle teamWorks title winnersTitle worksTitle',
);
display(
  'archive',
  'about categories credits music orgs orgsSub person resume season show team teamGear teamShows theme videos',
);
display('yearbook', 'events results shows sub teams title');
display('clinics', 'critiques questions sub submissions title');
display('qa', 'answersTitle relatedCards sub title');
display('gear', 'brand category orgs ranking rankingSub specs sub teams title');
display('knowledge', 'authors courses gear items keyPoints mistakes skills topic');
display('opportunity', 'description sub title');
display('editorial', 'related');
display('shop', 'categories details searchPlaceholder');
display('socialHub', 'intro profileIntro title');
display('search', 'placeholder');
display(
  'nav',
  'about aboutAcademy academy community education events experts home learning season shop',
);
display('footer', 'brandLine intro quickLinks social');
display('footer.quick', 'academy community experts education');
display('meta', 'description title');
display(
  'image.home',
  'defaultScene events academy community experts about basePlaque baseHall baseLecture baseClassroom',
);
display('image.review', 'poster');
display('image.about', 'hall');
display('image.education', 'photoEntrance photoPlaque photoHall photoLecture photoClassroom');
display('image.learning', 'formation coach checkin MARCHING PERCUSSION COLOR_GUARD DRILL_DESIGN');
display('image.event', 'wide tall compact');
display(
  'captions.home',
  'collaborations hall_of_fame latest_news our_story season_review training_base',
);
display(
  'captions.about',
  'about_us hall_of_fame our_story outstanding_marchers_in_china social_media training_bases what_we_do who_we_are',
);
display('captions.about_bases_slug', 'gallery');
display('captions.community_clinics', 'clinics');
display('captions.community_clinics_id', 'clinic');
display('captions.community_opportunities', 'opportunities');
display('captions.community_questions', 'q_a');
display(
  'captions.education',
  'education ensembles_and_events inside_the_base teacher_training training_base training_news',
);
display('captions.event', 'about gallery season_news shows');
display('captions.experts', 'around_the_world hall_of_fame the_wall');
display('captions.gear', 'gear ranking');
display('captions.gear_slug', 'bands specifications');
display('captions.learning', 'courses related training_and_study_tours');
display('captions.orgs', 'organizations');
display('captions.orgs_slug', 'about');
display('captions.people_slug', 'record');
display('captions.review', 'rankings season_review shows winners');
display('captions.review_rankings', 'rankings');
display('captions.home', 'recent upcoming');
display('captions.season', 'title discussion post_event_pack season_news');
display('captions.yearbook', 'title');
display('captions.inquirySummary', 'title');
display('captions.shop', 'shop');
display('captions.shop_slug', 'details');
display('captions.shows_id', 'credits music results videos');
display('captions.teams', 'bands');
display('captions.teams_slug', 'archive gear_wall results shows');
display('captions.works_id', 'more_shows');

const sectionNames: Record<string, string> = {
  home: '首页',
  about: '关于我们',
  learning: '了解学堂',
  education: '教育与基地',
  event: '赛事与赛季',
  experts: '名人堂',
  community: '社区',
  review: '赛季回顾',
  shop: '文创',
  nav: '导航',
  footer: '页脚',
  meta: '分享与搜索摘要',
  status: '提示与插图',
  pages: '页面标题',
  search: '搜索',
  membership: '会员',
  account: '账号',
  accountMobile: '移动端账号',
  socialHub: '官方社媒',
  qa: '问答',
  cs: '客服',
  archive: '档案',
  gear: '装备',
  editorial: '关联内容',
  opportunity: '机会',
  knowledge: '知识库',
  sponsor: '合作',
  clinics: '看片会',
  yearbook: '年鉴',
  eventExtras: '赛事补充',
  registration: '报名',
  tasks: '待办',
  intake: '入团',
  onlinePay: '支付',
  form: '表单',
  errors: '错误提示',
  me: '个人中心',
  legal: '协议提示',
  orders: '订单',
  userMessages: '消息',
  accountTools: '账号工具',
  enroll: '活动报名',
  verify: '证书',
  rules: '规则',
  inquirySummary: '咨询',
  confirm: '确认提示',
  season: '赛季',
  events: '赛事',
  teams: '乐团',
  news: '资讯',
  shows: '节目',
  people: '人物',
  about_bases_slug: '基地详情',
  about_disclosure: '利益披露',
  about_join: '入会',
  community_clinics: '社区看片会',
  community_clinics_id: '看片会详情',
  community_opportunities: '社区机会',
  community_questions: '社区问答',
  community_rules: '社区规则',
  events_slug_results: '赛事成绩',
  gear_slug: '装备详情',
  orgs: '机构名录',
  orgs_slug: '机构详情',
  people_slug: '人物详情',
  review_rankings: '回顾榜单',
  shop_checkout: '确认订单',
  shop_slug: '商品详情',
  shows_id: '节目详情',
  teams_slug: '乐团详情',
  works_id: '作品详情',
};
// Same text may occur as a heading, a status and an action on the same page.
const placement: Record<string, string> = {
  'account.byEmail': '登录方式',
  'account.byPhone': '登录方式',
  'account.loginSubmit': '提交按钮',
  'archive.memberRole.TEACHER': '成员身份',
  'archive.mentorRole.MENTEE': '师承关系',
  'archive.orgType.OTHER': '机构类型',
  'archive.role.OTHER': '演职分工',
  'archive.resumeKind.ALUMNI': '校友履历',
  'archive.resumeKind.TEAM_MEMBER': '队员履历',
  'community.type.CLINIC': '内容分区',
  'enroll.cta': '报名按钮',
  'event.filterGlobal': '筛选项',
  'event.role.LISTED': '赛事身份',
  'event.modeOnline': '报名方式',
  'event.registerOnline': '报名按钮',
  'knowledge.itemType.CARD': '内容类型',
  'opportunity.type.COMMERCIAL_GIG': '机会类型',
  'orders.cancelTitle': '确认窗口',
  'registration.action.CANCEL': '操作记录',
  'registration.action.RESUBMIT': '操作记录',
  'registration.action.SUBMIT': '操作记录',
  'registration.action.UPDATE': '操作记录',
  'registration.editTitle': '页面标题',
  'review.place': '成绩表',
  'review.rank': '榜单',
};

export type WebsiteField = Readonly<{
  slot: string;
  group: string;
  label: string;
  original: string;
  aspect?: string;
  restricted: boolean;
}>;
const designPresets: Record<string, [string, ...string[]]> = {
  'design.palette': ['官网主色', 'stadium', 'pine', 'indigo'],
  'design.corners': ['卡片与按钮圆角', 'standard', 'square', 'soft'],
  'design.homeOrder': ['首页栏目顺序', 'season', 'news', 'education'],
};

const catalogCache = new Map<string, ReadonlyMap<string, WebsiteField>>();
export function websiteCatalog(
  locale: string,
  includeDesign = false,
): ReadonlyMap<string, WebsiteField> {
  if (!websiteLocales.includes(locale)) throw new BizException('LOCALE_NOT_SUPPORTED');
  const cacheKey = includeDesign ? locale + ':design' : locale;
  const cached = catalogCache.get(cacheKey);
  if (cached) return cached;
  const fields = new Map<string, WebsiteField>();
  function field(slot: string, label: string, original: string, aspect?: string) {
    const [first, second] = slot.split('.');
    const caption = first === 'captions';
    const group = first === 'image' ? second : first;
    const position = caption ? second : group;
    const section = group === 'design' ? '网站设计' : (sectionNames[position] ?? position);
    const description = caption
      ? [section, '英文副标', label]
      : aspect
        ? [label]
        : [section, placement[slot], label];
    const restricted = !dailySlots.has(slot);
    fields.set(
      slot,
      Object.freeze({
        slot,
        group,
        label: description.filter(Boolean).join(' · '),
        original,
        aspect,
        restricted,
      }),
    );
  }
  for (const [key, [label, src, aspect]] of Object.entries(artwork))
    field('image.' + key, label, src, aspect);
  for (const page of ['home', 'about'])
    field(page + '.storyNodes', '联盟故事 · 节点与顺序', originals['home.storyTitle'][locale]);
  field('home.partnerEvent', '合作与交流 · 关联赛事', '01M6VFPS1MEVTE4K8NN3WN46BN');
  for (const [name, label, nav, en] of doors) {
    field('home.tile.' + name, '栏目入口 · ' + label + '标题', originals['nav.' + nav][locale]);
    field('home.tileEn.' + name, '栏目入口 · ' + label + '副标', en);
  }
  for (const year of ['2008', '2015', '2024', '2025']) {
    for (const place of ['home', 'about'])
      field(place + '.story.y' + year + '.year', year + ' 年份', year);
  }
  for (const [slot, translations] of Object.entries(originals)) {
    if (typeof translations[locale] !== 'string') continue;
    const label = slot.startsWith('captions.')
      ? translations.en || translations[locale]
      : translations['zh-CN'] || slot;
    field(slot, label, translations[locale]);
    if (slot.startsWith('home.story.') || slot === 'home.storyTitle')
      field(slot.replace('home.', 'about.'), label, translations[locale]);
  }
  if (includeDesign)
    for (const [slot, [label, original]] of Object.entries(designPresets))
      field(slot, label, original);
  catalogCache.set(cacheKey, fields);
  return fields;
}

// The shipped messages use plain arguments, plural and select. Compare each
// branch separately, allowing edits to its wording and order of its arguments.
function formatSignature(value: string): string | null {
  let i = 0;
  function read(pattern: RegExp) {
    pattern.lastIndex = i;
    const match = pattern.exec(value);
    if (!match) return null;
    i = pattern.lastIndex;
    return match[1];
  }
  function message(depth: number, plural: boolean): string | null {
    if (depth > 8) return null;
    const parts: string[] = [];
    while (i < value.length && value[i] !== '}') {
      const ch = value[i++];
      if (ch === "'") {
        // A doubled apostrophe is a literal apostrophe. Quoting syntax can
        // otherwise hide a placeholder from the formatter at render time.
        if (value[i] === "'") i++;
        else if (/[{}<>]/.test(value[i]) || (plural && value[i] === '#')) return null;
      } else if (ch === '#' && plural) parts.push('#');
      else if (ch === '{') {
        const name = read(/\s*([a-zA-Z_][\w.-]*)\s*/y);
        if (!name) return null;
        if (value[i] === '}') {
          i++;
          parts.push('{' + name + '}');
          continue;
        }
        const kind = read(/,\s*(plural|select)\s*,\s*/y);
        if (!kind) return null;
        const choices = new Map<string, string>();
        while (i < value.length && value[i] !== '}') {
          const key = read(/\s*(=\d+|[\w-]+)\s*\{/y);
          if (!key || choices.has(key)) return null;
          const branchStart = i;
          const branch = message(depth + 1, kind === 'plural');
          if (branch === null || !value.slice(branchStart, i).trim() || value[i++] !== '}')
            return null;
          choices.set(key, branch);
          while (i < value.length && /\s/.test(value[i])) i++;
        }
        if (!choices.has('other') || value[i++] !== '}') return null;
        const shape = Array.from(choices, ([key, branch]) => key + '{' + branch + '}')
          .sort()
          .join('');
        parts.push('{' + name + ',' + kind + ',' + shape + '}');
      }
    }
    return parts.sort().join('');
  }
  const result = message(0, false);
  return i === value.length ? result : null;
}

export function validateWebsiteText(field: WebsiteField, text: string) {
  const fail = (message: string): never => {
    throw new BizException('VALIDATION_FAILED', 400, [{ field: 'text', message }]);
  };
  if (field.group === 'design') {
    if (!designPresets[field.slot]?.slice(1).includes(text)) fail('请选择可用的网站设计方案');
    return;
  }
  if (
    typeof text !== 'string' ||
    !text.length ||
    text.length > Math.min(3000, Math.max(120, field.original.length * 4))
  )
    fail('请检查文案长度');
  // Existing spacing, literal angle brackets and ICU punctuation are part of
  // the built-in message. Never normalize the stored copy here.
  if (text === field.original) return;
  if (!text.trim()) fail('请检查文案长度');
  if (
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(text) ||
    /<\s*[/!?a-zA-Z]/.test(text) ||
    text.replace(/[^<>]/g, '') !== field.original.replace(/[^<>]/g, '')
  )
    fail('请填写纯文本');
  const signature = formatSignature(text);
  if (signature === null || signature !== formatSignature(field.original))
    fail('请保留原文变量、复数与选择分支');
  if (/^(home|about)\.story\.y\d{4}\.year$/.test(field.slot) && !/^\d{4}$/.test(text))
    fail('请填写四位年份');
}
