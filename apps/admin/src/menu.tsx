import {
  BarChartOutlined,
  CalendarOutlined,
  DashboardOutlined,
  FileTextOutlined,
  MailOutlined,
  MessageOutlined,
  PictureOutlined,
  ProfileOutlined,
  ReadOutlined,
  SafetyOutlined,
  SettingOutlined,
  ShopOutlined,
  ShoppingCartOutlined,
  TeamOutlined,
  TrophyOutlined,
} from '@ant-design/icons';
import type { ReactNode } from 'react';
import type { Bilingual } from './i18n';

/** 尚未做好页面的模块（后端各期都已完成，标记只用来显示“页面开发中”） */
export type Phase = 'P1' | 'P2' | 'P3';

export interface MenuNode {
  path: string;
  name: Bilingual;
  icon?: ReactNode;
  /** 看到这个菜单需要的权限码 */
  permission?: string;
  /** 设置了表示后端接口还没做，页面显示“尚未接入” */
  phase?: Phase;
  children?: MenuNode[];
}

/** 菜单顺序按脑图“PC后台”的 9 项排列，补充项见项目规划 §3.4 */
export const MENU: MenuNode[] = [
  {
    path: '/',
    name: ['工作台', 'Dashboard'],
    icon: <DashboardOutlined />,
    permission: 'dashboard:view',
  },
  {
    path: '/display',
    name: ['轮播图', 'Banners'],
    icon: <PictureOutlined />,
    children: [
      {
        path: '/display/banners',
        name: ['首页轮播', 'Home banners'],
        permission: 'banner:read',
        phase: 'P1',
      },
      {
        path: '/display/partners',
        name: ['合作方 Logo', 'Partners'],
        permission: 'partner:read',
        phase: 'P1',
      },
    ],
  },
  {
    path: '/articles',
    name: ['新闻、公告', 'News & articles'],
    icon: <ReadOutlined />,
    children: [
      {
        path: '/articles/list',
        name: ['文章', 'Articles'],
        permission: 'article:read',
      },
      {
        path: '/articles/categories',
        name: ['文章分类', 'Categories'],
        permission: 'article:read',
      },
    ],
  },
  {
    path: '/events',
    name: ['赛事', 'Events'],
    icon: <CalendarOutlined />,
    children: [
      {
        path: '/events/seasons',
        name: ['赛季', 'Seasons'],
        permission: 'season:read',
        phase: 'P1',
      },
      { path: '/events/list', name: ['赛事', 'Events'], permission: 'event:read', phase: 'P1' },
      {
        path: '/events/registrations',
        name: ['报名', 'Registrations'],
        permission: 'registration:read',
        phase: 'P2',
      },
    ],
  },
  {
    path: '/shop',
    name: ['商城', 'Shop'],
    icon: <ShopOutlined />,
    children: [
      {
        path: '/shop/categories',
        name: ['商品分类', 'Categories'],
        permission: 'product:read',
        phase: 'P1',
      },
      {
        path: '/shop/products',
        name: ['商品', 'Products'],
        permission: 'product:read',
        phase: 'P1',
      },
    ],
  },
  {
    path: '/orders',
    name: ['订单管理', 'Orders'],
    icon: <ShoppingCartOutlined />,
    permission: 'order:read',
    phase: 'P2',
  },
  {
    path: '/revenue',
    name: ['营收统计', 'Revenue'],
    icon: <BarChartOutlined />,
    permission: 'revenue:read',
    phase: 'P2',
  },
  {
    path: '/members',
    name: ['注册成员', 'Members'],
    icon: <TeamOutlined />,
    children: [
      { path: '/members/users', name: ['注册用户', 'Users'], permission: 'user:read', phase: 'P1' },
      {
        path: '/members/memberships',
        name: ['会员登记', 'Memberships'],
        permission: 'membership:read',
      },
      {
        path: '/members/levels',
        name: ['会员等级', 'Membership levels'],
        permission: 'membership:read',
      },
    ],
  },
  {
    path: '/about',
    name: ['联盟信息', 'About'],
    icon: <ProfileOutlined />,
    children: [
      { path: '/about/stats', name: ['统计数字', 'Stats'], permission: 'about:read', phase: 'P1' },
      {
        path: '/about/bases',
        name: ['行进艺术基地', 'Bases'],
        permission: 'about:read',
        phase: 'P1',
      },
      {
        path: '/about/leaders',
        name: ['联盟成员', 'Leaders'],
        permission: 'about:read',
        phase: 'P1',
      },
      {
        path: '/about/experts',
        name: ['专家团队', 'Experts'],
        permission: 'expert:read',
        phase: 'P1',
      },
      {
        path: '/about/specialties',
        name: ['专业分类', 'Specialties'],
        permission: 'expert:read',
        phase: 'P1',
      },
    ],
  },
  {
    path: '/pages',
    name: ['单页与协议', 'Pages & policies'],
    icon: <FileTextOutlined />,
    permission: 'page:read',
  },
  {
    path: '/review',
    name: ['赛季回顾', 'Season review'],
    icon: <TrophyOutlined />,
    children: [
      { path: '/review/teams', name: ['队伍', 'Teams'], permission: 'team:read', phase: 'P3' },
      { path: '/review/works', name: ['作品视频', 'Works'], permission: 'work:read', phase: 'P3' },
      { path: '/review/votes', name: ['投票活动', 'Voting'], permission: 'vote:read', phase: 'P3' },
      {
        path: '/review/results',
        name: ['成绩', 'Results'],
        permission: 'result:write',
        phase: 'P3',
      },
    ],
  },
  {
    path: '/messages',
    name: ['留言', 'Messages'],
    icon: <MessageOutlined />,
    permission: 'message:read',
    phase: 'P2',
  },
  {
    path: '/newsletter',
    name: ['邮件订阅', 'Newsletter'],
    icon: <MailOutlined />,
    permission: 'newsletter:read',
    phase: 'P2',
  },
  {
    path: '/settings',
    name: ['设置', 'Settings'],
    icon: <SettingOutlined />,
    children: [
      {
        path: '/settings/site',
        name: ['站点配置', 'Site'],
        permission: 'setting:read',
        phase: 'P1',
      },
      {
        path: '/settings/customer-services',
        name: ['客服', 'Customer service'],
        permission: 'cs:read',
        phase: 'P1',
      },
      {
        path: '/settings/locales',
        name: ['语言', 'Languages'],
        permission: 'setting:read',
        phase: 'P1',
      },
      {
        path: '/settings/currencies',
        name: ['币种与汇率', 'Currencies & rates'],
        permission: 'setting:read',
        phase: 'P1',
      },
      {
        path: '/settings/countries',
        name: ['国家/地区', 'Countries & regions'],
        permission: 'setting:read',
        phase: 'P1',
      },
      {
        path: '/settings/glossary',
        name: ['术语表', 'Glossary'],
        permission: 'setting:read',
        phase: 'P1',
      },
      {
        path: '/settings/translations',
        name: ['翻译任务', 'Translation tasks'],
        permission: 'translation:run',
        phase: 'P1',
      },
      {
        path: '/settings/files',
        name: ['素材库', 'Media library'],
        permission: 'file:read',
        phase: 'P1',
      },
      {
        path: '/settings/notification-templates',
        name: ['通知模板', 'Notification templates'],
        permission: 'notification_template:read',
        phase: 'P2',
      },
    ],
  },
  {
    path: '/system',
    name: ['系统管理', 'System'],
    icon: <SafetyOutlined />,
    children: [
      { path: '/system/admins', name: ['管理员', 'Admins'], permission: 'admin:manage' },
      { path: '/system/roles', name: ['角色', 'Roles'], permission: 'admin:manage' },
      { path: '/system/audit-logs', name: ['操作日志', 'Audit log'], permission: 'audit:read' },
    ],
  },
];

/** 全部叶子菜单（有页面的项） */
export function menuLeaves(nodes: MenuNode[] = MENU): MenuNode[] {
  return nodes.flatMap((node) => (node.children ? menuLeaves(node.children) : [node]));
}

/** 按权限过滤；子菜单全被过滤掉的分组也不显示 */
export function visibleMenu(nodes: MenuNode[], can: (permission?: string) => boolean): MenuNode[] {
  return nodes.flatMap((node) => {
    if (!node.children) return can(node.permission) ? [node] : [];
    const children = visibleMenu(node.children, can);
    return children.length ? [{ ...node, children }] : [];
  });
}
