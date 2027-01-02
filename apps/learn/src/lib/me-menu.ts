/**
 * “我的”页的入口清单（B3）。链接地址不要改；文字和说明负责人可以改，改了同步改测试。
 */
export type MeLink = { label: string; href: string; hint?: string };

/** 档案类入口的一行说明：这几种“记录”名字相近，给中学生分清楚 */
export const ARCHIVE_HINTS = {
  checkin: '每天练习打卡攒的印章。',
  participation: '参加过的每场演出一张。',
  certs: '考过的认证和累计学时。',
  resume: '可以导出给学校、乐团看的个人经历。',
  annual: '每年自动生成的一页总结。',
  credits: '别人把你写进作品或成绩时，要你确认一下。',
} as const;

export const ME_LINKS = {
  drive: { label: '作品云盘', href: '/me/drive', hint: '备份行进与乐谱工程文件。' },
  resume: { label: '我的履历', href: '/me/resume', hint: ARCHIVE_HINTS.resume },
  participation: {
    label: '参演卡',
    href: '/me/participation-cards',
    hint: ARCHIVE_HINTS.participation,
  },
  credits: { label: '署名确认', href: '/me/credits', hint: ARCHIVE_HINTS.credits },
  claim: { label: '认领', href: '/claim' },
  certs: { label: '认证与学时', href: '/me/certs', hint: ARCHIVE_HINTS.certs },
  alumni: { label: '毕业与校友', href: '/me/alumni' },
  annual: { label: '年度回顾', href: '/me/annual-review', hint: ARCHIVE_HINTS.annual },
  companion: { label: 'AI 伴学助手', href: '/companion' },
  handoffs: { label: '请老师答疑', href: '/me/companion-handoffs' },
  camps: { label: '学习营与挑战', href: '/camps' },
  live: { label: '直播课表', href: '/live' },
  opportunities: { label: '机会与投递', href: '/opportunities?tab=applied' },
  requests: { label: '需求单', href: '/requests' },
  org: { label: '我的机构', href: '/org' },
  market: { label: '作品市场', href: '/market' },
  studio: { label: '创作中心', href: '/studio' },
  entitlements: { label: '开通与兑换码', href: '/me/entitlements' },
  checkin: { label: '打卡与印章册', href: '/checkin', hint: ARCHIVE_HINTS.checkin },
  privacy: { label: '隐私设置', href: '/me/privacy' },
  moderation: { label: '审核与申诉', href: '/me/moderation' },
} satisfies Record<string, MeLink>;

export type MeLinkKey = keyof typeof ME_LINKS;

export type MeGroup = { title: string; keys: MeLinkKey[]; adultOnly?: boolean };

/** 成年人看到的分组，顺序和原来一样 */
export const ME_GROUPS: MeGroup[] = [
  {
    title: '履历与档案',
    keys: ['drive', 'resume', 'participation', 'credits', 'claim', 'certs', 'alumni', 'annual'],
  },
  { title: '伴学与共练', keys: ['companion', 'handoffs', 'camps', 'live'] },
  {
    title: '对接与市场',
    keys: ['opportunities', 'requests', 'org', 'market', 'studio'],
    adultOnly: true,
  },
  { title: '学堂设置', keys: ['entitlements', 'checkin', 'privacy', 'moderation'] },
];

/**
 * 未成年人首屏只放这 5 项，按页面上的顺序：我的学习；“常用”里的打卡与印章册、参演卡、
 * 隐私设置；让家长绑定我。其余收进默认折叠的“更多成长档案”。
 */
export const MINOR_FIRST_SCREEN = [
  'learning',
  'checkin',
  'participation',
  'privacy',
  'guardian',
] as const;

/** 未成年人首屏“常用”列表里的入口 */
export const MINOR_COMMON: MeLinkKey[] = ['checkin', 'participation', 'privacy'];

/** 未成年人“更多成长档案”里的分组：去掉首屏已有的，“对接与市场”照旧不给看 */
export function minorMoreGroups(): MeGroup[] {
  const first = new Set<string>(MINOR_FIRST_SCREEN);
  return ME_GROUPS.filter((g) => !g.adultOnly)
    .map((g) => ({ ...g, keys: g.keys.filter((k) => !first.has(k)) }))
    .filter((g) => g.keys.length > 0);
}
