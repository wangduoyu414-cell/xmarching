import {
  BarChartOutlined,
  CalendarOutlined,
  DashboardOutlined,
  PlayCircleOutlined,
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

export interface MenuNode {
  path: string;
  name: Bilingual;
  icon?: ReactNode;
  /** 看到这个菜单需要的权限码 */
  permission?: string;
  children?: MenuNode[];
}

/** 菜单顺序按脑图“PC后台”的 9 项排列，补充项见项目规划 §3.4 */
export const MENU: MenuNode[] = [
  {
    path: '/ecosystem',
    name: ['社区生态', 'Ecosystem'],
    icon: <TeamOutlined />,
    children: [
      {
        path: '/ecosystem-group/learning',
        name: ['学堂与直播', 'Learning & live'],
        children: [
          {
            path: '/ecosystem/live',
            name: ['直播排期与出勤', 'Live sessions and attendance'],
            permission: 'ecosystem_live:read',
          },
          {
            path: '/ecosystem/companion',
            name: ['AI 转老师', 'AI handoffs'],
            permission: 'ecosystem_companion:read',
          },
          {
            path: '/ecosystem/im',
            name: ['频道与聊天', 'Channels and chat'],
            permission: 'ecosystem_im:read',
          },
          {
            path: '/ecosystem/schools',
            name: ['学校与监护', 'Schools and guardians'],
            permission: 'ecosystem_schools:read',
          },
          {
            path: '/ecosystem/alumni',
            name: ['毕业与校友', 'Graduation and alumni'],
            permission: 'ecosystem_schools:read',
          },
          {
            path: '/ecosystem/gear',
            name: ['装备库与装备墙', 'Equipment library and team gear'],
            permission: 'ecosystem_gear:read',
          },
        ],
      },
      {
        path: '/ecosystem-group/community',
        name: ['社区与内容', 'Community & content'],
        children: [
          {
            path: '/ecosystem/community',
            name: ['社区与问答', 'Community and questions'],
            permission: 'ecosystem_community:read',
          },
          {
            path: '/ecosystem/knowledge',
            name: ['知识卡与专题', 'Knowledge and topics'],
            permission: 'ecosystem_knowledge:read',
          },
          {
            path: '/ecosystem/terms',
            name: ['术语与搜索', 'Terms and search'],
            permission: 'ecosystem_community:read',
          },
          {
            path: '/ecosystem/graph',
            name: ['人物与节目档案', 'People and shows'],
            permission: 'ecosystem_graph:read',
          },
          {
            path: '/ecosystem/yearbook',
            name: ['年度回顾与年鉴', 'Annual reviews and yearbook'],
            permission: 'ecosystem_claims:read',
          },
          {
            path: '/ecosystem/elections',
            name: ['年度评选', 'Annual elections'],
            permission: 'ecosystem_knowledge:read',
          },
          {
            path: '/ecosystem/industry-reports',
            name: ['行业报告', 'Industry reports'],
            permission: 'ecosystem_operations:read',
          },
        ],
      },
      {
        path: '/ecosystem-group/commerce',
        name: ['赛期与交易', 'Season & market'],
        children: [
          {
            path: '/ecosystem/event-operations',
            name: ['赛期值守与直播', 'Event operations'],
            permission: 'ecosystem_season:read',
          },
          {
            path: '/ecosystem/content-packs',
            name: ['赛后内容包', 'Content packs'],
            permission: 'ecosystem_season:read',
          },
          {
            path: '/ecosystem/inquiries',
            name: ['成绩问询', 'Results inquiries'],
            permission: 'ecosystem_season:read',
          },
          {
            path: '/ecosystem/checklists',
            name: ['赛季清单', 'Season checklists'],
            permission: 'ecosystem_matching:read',
          },
          {
            path: '/ecosystem/opportunities',
            name: ['机会与投递', 'Opportunities and applications'],
            permission: 'ecosystem_matching:read',
          },
          {
            path: '/ecosystem/matching',
            name: ['需求对接与评价', 'Requests and reviews'],
            permission: 'ecosystem_matching:read',
          },
          {
            path: '/ecosystem/market',
            name: ['创作者市场', 'Creator market'],
            permission: 'ecosystem_market:read',
          },
          {
            path: '/ecosystem/settlements',
            name: ['平台收款与结算', 'Payments and settlements'],
            permission: 'ecosystem_matching:read',
          },
          {
            path: '/ecosystem/org-membership',
            name: ['机构会员与产品', 'Organization membership and products'],
            permission: 'ecosystem_organizations:read',
          },
          {
            path: '/ecosystem/organizations',
            name: ['机构档案', 'Organizations'],
            permission: 'ecosystem_organizations:read',
          },
        ],
      },
      {
        path: '/ecosystem-group/governance',
        name: ['身份与治理', 'Identity & governance'],
        children: [
          {
            path: '/ecosystem/identity',
            name: ['身份与范围角色', 'Identity & scope roles'],
            permission: 'ecosystem_foundation:read',
          },
          {
            path: '/ecosystem/claims',
            name: ['认证与认领', 'Verification and claims'],
            permission: 'ecosystem_claims:read',
          },
          {
            path: '/ecosystem/resume-certificates',
            name: ['履历与记录证明', 'Resume certificates'],
            permission: 'ecosystem_graph:read',
          },
          {
            path: '/ecosystem/moderation',
            name: ['审核与治理', 'Moderation and governance'],
            permission: 'ecosystem_moderation:read',
          },
          {
            path: '/ecosystem/settings',
            name: ['功能与界面配置', 'Features & navigation'],
            permission: 'ecosystem_foundation:read',
          },
          {
            path: '/ecosystem/policies',
            name: ['策略中心', 'Policy center'],
            permission: 'ecosystem_foundation:read',
          },
          {
            path: '/ecosystem/operations',
            name: ['运营台', 'Operations'],
            permission: 'ecosystem_operations:read',
          },
          {
            path: '/ecosystem/metrics',
            name: ['生态数据', 'Ecosystem metrics'],
            permission: 'ecosystem_operations:read',
          },
        ],
      },
    ],
  },
  {
    path: '/',
    name: ['运营台', 'Operations'],
    icon: <DashboardOutlined />,
    permission: 'ecosystem_operations:read',
  },
  {
    path: '/dashboard',
    name: ['仪表盘', 'Dashboard'],
    icon: <BarChartOutlined />,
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
      },
      {
        path: '/display/partners',
        name: ['合作方 Logo', 'Partners'],
        permission: 'partner:read',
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
      {
        path: '/articles/marketing',
        name: ['内容关联与推广', 'Content links and sources'],
        permission: 'article:read',
      },
    ],
  },
  {
    path: '/learning',
    name: ['学习交流', 'Learning'],
    icon: <PlayCircleOutlined />,
    children: [
      {
        path: '/learning/courses',
        name: ['在线课程', 'Online courses'],
        permission: 'course:read',
      },
      {
        path: '/learning/workshop',
        name: ['课程工坊', 'Curriculum workshop'],
        permission: 'ecosystem_learning:read',
      },
      {
        path: '/learning/assessments',
        name: ['练习测评', 'Practice assessments'],
        permission: 'ecosystem_learning:read',
      },
      {
        path: '/learning/homework',
        name: ['作业与点评', 'Homework and reviews'],
        permission: 'ecosystem_learning:read',
      },
      {
        path: '/learning/access',
        name: ['学习开通与订单', 'Learning access and orders'],
        permission: 'ecosystem_learning:read',
      },
      {
        path: '/learning/camps',
        name: ['学习营与挑战', 'Camps and challenges'],
        permission: 'ecosystem_learning:read',
      },
      {
        path: '/learning/attendance',
        name: ['打卡与出勤', 'Check-ins and attendance'],
        permission: 'ecosystem_learning:read',
      },
      {
        path: '/learning/enrollments',
        name: ['培训与研学报名', 'Activity sign-ups'],
        permission: 'registration:read',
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
      },
      { path: '/events/list', name: ['赛事', 'Events'], permission: 'event:read' },
      {
        path: '/events/registrations',
        name: ['报名', 'Registrations'],
        permission: 'registration:read',
      },
    ],
  },
  {
    path: '/shop',
    name: ['文创', 'Store'],
    icon: <ShopOutlined />,
    children: [
      {
        path: '/shop/categories',
        name: ['商品分类', 'Categories'],
        permission: 'product:read',
      },
      {
        path: '/shop/products',
        name: ['商品', 'Products'],
        permission: 'product:read',
      },
    ],
  },
  {
    path: '/orders',
    name: ['订单管理', 'Orders'],
    icon: <ShoppingCartOutlined />,
    permission: 'order:read',
  },
  {
    path: '/revenue',
    name: ['营收统计', 'Revenue'],
    icon: <BarChartOutlined />,
    permission: 'revenue:read',
  },
  {
    path: '/members',
    name: ['注册成员', 'Members'],
    icon: <TeamOutlined />,
    children: [
      { path: '/members/users', name: ['注册用户', 'Users'], permission: 'user:read' },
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
      { path: '/about/stats', name: ['统计数字', 'Stats'], permission: 'about:read' },
      {
        path: '/about/bases',
        name: ['行进艺术基地', 'Bases'],
        permission: 'about:read',
      },
      {
        path: '/about/leaders',
        name: ['中国区优秀行进人', 'Outstanding marchers'],
        permission: 'about:read',
      },
      {
        path: '/about/experts',
        name: ['名人堂', 'Hall of Fame'],
        permission: 'expert:read',
      },
      {
        path: '/about/specialties',
        name: ['专业方向', 'Disciplines'],
        permission: 'expert:read',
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
      { path: '/review/teams', name: ['队伍', 'Teams'], permission: 'team:read' },
      { path: '/review/works', name: ['作品视频', 'Works'], permission: 'work:read' },
      { path: '/review/votes', name: ['投票活动', 'Voting'], permission: 'vote:read' },
      {
        path: '/review/results',
        name: ['成绩', 'Results'],
        permission: 'result:write',
      },
    ],
  },
  {
    path: '/messages',
    name: ['留言', 'Messages'],
    icon: <MessageOutlined />,
    permission: 'message:read',
  },
  {
    path: '/newsletter',
    name: ['邮件订阅', 'Newsletter'],
    icon: <MailOutlined />,
    permission: 'newsletter:read',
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
      },
      {
        path: '/settings/home-hero',
        name: ['首页主图', 'Homepage hero'],
        permission: 'setting:read',
      },
      {
        path: '/settings/social',
        name: ['官方社媒账号', 'Official social accounts'],
        permission: 'setting:read',
      },
      {
        path: '/settings/customer-services',
        name: ['客服', 'Customer service'],
        permission: 'cs:read',
      },
      {
        path: '/settings/locales',
        name: ['语言', 'Languages'],
        permission: 'setting:read',
      },
      {
        path: '/settings/currencies',
        name: ['币种与汇率', 'Currencies & rates'],
        permission: 'setting:read',
      },
      {
        path: '/settings/countries',
        name: ['国家/地区', 'Countries & regions'],
        permission: 'setting:read',
      },
      {
        path: '/settings/glossary',
        name: ['术语表', 'Glossary'],
        permission: 'setting:read',
      },
      {
        path: '/settings/translations',
        name: ['翻译任务', 'Translation tasks'],
        permission: 'translation:run',
      },
      {
        path: '/settings/files',
        name: ['素材库', 'Media library'],
        permission: 'file:read',
      },
      {
        path: '/settings/notification-templates',
        name: ['通知模板', 'Notification templates'],
        permission: 'notification_template:read',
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
