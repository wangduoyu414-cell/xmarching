import type { Bilingual } from './i18n';

/** 03 文档的原有权限，加已交付生态模块的权限。 */
export const PERMISSIONS = [
  'file:content',
  'editor:access',
  'article:content',
  'event:content',
  'product:content',
  'setting:content',
  'website:publish',
  'page:ABOUT_INTRO:write',
  'page:ABOUT_INTRO:publish',
  'dashboard:view',
  'banner:read',
  'banner:write',
  'partner:read',
  'partner:write',
  'article:read',
  'article:write',
  'article:publish',
  'page:read',
  'page:write',
  'page:publish',
  'about:read',
  'about:write',
  'expert:read',
  'expert:write',
  'season:read',
  'season:write',
  'event:read',
  'event:write',
  'event:publish',
  'registration:read',
  'registration:process',
  'registration:export',
  'result:write',
  'team:read',
  'team:write',
  'work:read',
  'work:write',
  'vote:read',
  'vote:write',
  'vote:moderate',
  'product:read',
  'product:write',
  'inventory:adjust',
  'order:read',
  'order:process',
  'order:export',
  'revenue:read',
  'revenue:export',
  'user:read',
  'user:view_contact',
  'user:manage',
  'user:export',
  'membership:read',
  'membership:review',
  'membership:reveal_id',
  'membership:export',
  'message:read',
  'message:reply',
  'newsletter:read',
  'newsletter:export',
  'cs:read',
  'cs:write',
  'notification_template:read',
  'notification_template:write',
  'setting:read',
  'setting:write',
  'translation:run',
  'search:manage',
  'file:read',
  'file:write',
  'admin:manage',
  'audit:read',
  'ecosystem_foundation:read',
  'ecosystem_foundation:write',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const RESOURCE_NAMES: Record<string, Bilingual> = {
  dashboard: ['工作台', 'Dashboard'],
  editor: ['日常编辑', 'Daily editing'],
  banner: ['轮播图', 'Banners'],
  partner: ['合作方 Logo', 'Partners'],
  article: ['文章与分类', 'Articles'],
  page: ['单页与协议', 'Pages & policies'],
  about: ['联盟信息', 'About'],
  expert: ['专家团队', 'Experts'],
  season: ['赛季', 'Seasons'],
  event: ['赛事', 'Events'],
  registration: ['报名', 'Registrations'],
  result: ['成绩', 'Results'],
  team: ['队伍', 'Teams'],
  work: ['作品视频', 'Works'],
  vote: ['投票', 'Voting'],
  product: ['商品', 'Products'],
  inventory: ['库存', 'Inventory'],
  order: ['订单', 'Orders'],
  revenue: ['营收统计', 'Revenue'],
  user: ['注册用户', 'Users'],
  membership: ['会员', 'Memberships'],
  message: ['留言', 'Messages'],
  newsletter: ['邮件订阅', 'Newsletter'],
  cs: ['客服', 'Customer service'],
  notification_template: ['通知模板', 'Notification templates'],
  setting: ['配置', 'Settings'],
  website: ['官网图文', 'Website content'],
  translation: ['机器翻译', 'Translation'],
  search: ['搜索索引', 'Search index'],
  file: ['素材库', 'Media library'],
  admin: ['管理员与角色', 'Admins & roles'],
  audit: ['操作日志', 'Audit log'],
  ecosystem_foundation: ['生态身份、范围与配置', 'Identity, scopes & configuration'],
};

const ACTION_NAMES: Record<string, Bilingual> = {
  'ABOUT_INTRO:write': ['联盟介绍草稿', 'About introduction draft'],
  'ABOUT_INTRO:publish': ['发布联盟介绍', 'Publish about introduction'],
  access: ['进入', 'Access'],
  content: ['核准内容编辑', 'Approved content editing'],
  view: ['查看', 'View'],
  read: ['查看', 'View'],
  write: ['编辑', 'Edit'],
  publish: ['发布', 'Publish'],
  process: ['处理', 'Process'],
  export: ['导出', 'Export'],
  review: ['审核', 'Review'],
  reveal_id: ['查看完整证件号', 'Reveal ID numbers'],
  view_contact: ['查看完整联系方式', 'View full contacts'],
  manage: ['管理', 'Manage'],
  moderate: ['处理异常票', 'Moderate'],
  adjust: ['调整', 'Adjust'],
  run: ['执行', 'Run'],
  reply: ['回复', 'Reply'],
};

export interface PermissionGroup {
  resource: string;
  name: Bilingual;
  items: { code: Permission; name: Bilingual }[];
}

/** 按资源分组，用于角色编辑 */
export const PERMISSION_GROUPS: PermissionGroup[] = PERMISSIONS.reduce<PermissionGroup[]>(
  (groups, code) => {
    const [resource, ...parts] = code.split(':');
    const action = parts.join(':');
    let group = groups.find((g) => g.resource === resource);
    if (!group) {
      group = { resource, name: RESOURCE_NAMES[resource] ?? [resource, resource], items: [] };
      groups.push(group);
    }
    group.items.push({ code, name: ACTION_NAMES[action] ?? [action, action] });
    return groups;
  },
  [],
);
