import { PERMISSIONS } from '../../src/domain/auth/permissions';
const grants = (prefixes: string[], extra: string[] = []) =>
  PERMISSIONS.filter((p) => prefixes.includes(p.split(':')[0]) || extra.includes(p));
export const ROLES = [
  {
    code: 'DAILY_EDITOR',
    name: '日常内容编辑（受限）',
    permissions: [
      'editor:access',
      'article:read',
      'article:content',
      'catalog:content',
      'page:read',
      'page:ABOUT_INTRO:write',
      'event:read',
      'event:content',
      'product:read',
      'product:content',
      'setting:content',
      'file:content',
    ],
  },
  {
    code: 'DAILY_PUBLISHER',
    name: '日常内容发布',
    permissions: [
      'editor:access',
      'article:read',
      'article:publish',
      'page:read',
      'page:ABOUT_INTRO:publish',
      'website:publish',
    ],
  },
  { code: 'SUPER_ADMIN', name: '超级管理员', permissions: [...PERMISSIONS] },
  {
    code: 'CONTENT_EDITOR',
    name: '内容编辑',
    permissions: grants(
      ['banner', 'partner', 'article', 'about', 'expert', 'team', 'work', 'course', 'file'],
      [
        'dashboard:view',
        'page:read',
        'page:write',
        'season:read',
        'event:read',
        'event:write',
        'event:publish',
        'cs:read',
        'translation:run',
      ],
    ),
  },
  {
    code: 'EVENT_OPERATOR',
    name: '赛事运营',
    permissions: grants(
      ['season', 'event', 'registration', 'team', 'work', 'vote', 'message', 'file'],
      ['dashboard:view', 'result:write', 'translation:run'],
    ),
  },
  {
    code: 'SHOP_OPERATOR',
    name: '商城运营',
    permissions: grants(
      ['product', 'order', 'cs', 'message', 'file'],
      ['dashboard:view', 'inventory:adjust', 'user:read', 'user:view_contact'],
    ),
  },
  {
    code: 'FINANCE',
    name: '财务',
    permissions: grants(
      ['revenue'],
      ['dashboard:view', 'order:read', 'order:export', 'registration:read', 'registration:export'],
    ),
  },
  {
    code: 'MEMBERSHIP_OFFICER',
    name: '会员专员',
    permissions: grants(
      ['message'],
      [
        'dashboard:view',
        'membership:read',
        'membership:review',
        'membership:export',
        'user:read',
        'user:view_contact',
      ],
    ),
  },
  {
    code: 'VIEWER',
    name: '只读',
    permissions: PERMISSIONS.filter((p) => p.endsWith(':read') || p === 'dashboard:view'),
  },
];
