import type { Bilingual } from './i18n';

import { PERMISSIONS } from './permission-codes';
export { PERMISSIONS };

export type Permission = (typeof PERMISSIONS)[number];

const known = new Set<string>(PERMISSIONS);
export const unknownPermissions = (codes: string[]) => codes.filter((code) => !known.has(code));

export function replacePermissions(
  value: string[],
  scope: readonly string[],
  next: readonly string[],
) {
  return [...new Set([...value.filter((code) => !scope.includes(code)), ...next])];
}

export function rolePermissionChange(
  role: { code: string; permissions: string[] } | 'new',
  selected: string[],
) {
  if (role === 'new')
    return { permissions: selected.filter((code) => known.has(code)), removed: [] };
  if (role.code === 'SUPER_ADMIN') return { permissions: undefined, removed: [] };
  const next = replacePermissions(
    role.permissions,
    PERMISSIONS,
    selected.filter((code) => known.has(code)),
  );
  const removed = role.permissions.filter((code) => !next.includes(code));
  const changed = removed.length || next.some((code) => !role.permissions.includes(code));
  return { permissions: changed ? next : undefined, removed };
}

const RESOURCE_NAMES: Record<string, Bilingual> = {
  dashboard: ['工作台', 'Dashboard'],
  editor: ['日常编辑', 'Daily editing'],
  banner: ['轮播图', 'Banners'],
  partner: ['合作方 Logo', 'Partners'],
  article: ['文章与分类', 'Articles'],
  course: ['在线课程', 'Online courses'],
  catalog: ['展示资料图文', 'Display content'],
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
  ecosystem_companion: ['AI 陪练与转老师', 'AI coaching and handoffs'],
  ecosystem_im: ['频道与聊天', 'Channels and chat'],
  ecosystem_claims: ['认证与认领', 'Verification and claims'],
  ecosystem_community: ['社区与问答', 'Community and questions'],
  ecosystem_gear: ['装备库与装备墙', 'Equipment library and team gear'],
  ecosystem_graph: ['人物与节目档案', 'People and shows'],
  ecosystem_knowledge: ['知识卡与专题', 'Knowledge and topics'],
  ecosystem_learning: ['学堂教学与订单', 'Learning and orders'],
  ecosystem_live: ['直播与出勤', 'Live sessions and attendance'],
  ecosystem_market: ['创作者市场', 'Creator market'],
  ecosystem_matching: ['需求对接与结算', 'Matching and settlements'],
  ecosystem_moderation: ['审核与治理', 'Moderation and governance'],
  ecosystem_operations: ['生态运营台', 'Ecosystem operations'],
  ecosystem_organizations: ['机构与会员', 'Organizations and memberships'],
  ecosystem_schools: ['学校与监护', 'Schools and guardians'],
  ecosystem_season: ['赛期值守与赛后内容', 'Event operations and content'],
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
    const name: Bilingual =
      code === 'article:publish'
        ? [
            '发布资讯（发布学堂文章还需编辑权限）',
            'Publish news (learning articles also require Edit)',
          ]
        : (ACTION_NAMES[action] ?? [action, action]);
    group.items.push({ code, name });
    return groups;
  },
  [],
);
