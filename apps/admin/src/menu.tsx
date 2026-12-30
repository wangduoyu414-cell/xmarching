import {
  DashboardOutlined,
  FileTextOutlined,
  PlayCircleOutlined,
  SafetyOutlined,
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
  /** 不在菜单里显示；叶子仍是真实页面，路由与旧链接保留 */
  hideInMenu?: boolean;
  children?: MenuNode[];
}

/** 一级菜单按 7 个域组织（C4）；叶子路径与权限码与重组前完全一致，守卫见 menu.test.ts */
export const MENU: MenuNode[] = [
  {
    path: '/domain/operations',
    name: ['运营台', 'Operations'],
    icon: <DashboardOutlined />,
    children: [
      {
        path: '/',
        name: ['运营台首页', 'Operations home'],
        permission: 'ecosystem_operations:read',
      },
      {
        path: '/ecosystem/operations',
        name: ['生态运营台', 'Ecosystem operations'],
        permission: 'ecosystem_operations:read',
        hideInMenu: true,
      },
      {
        path: '/dashboard',
        name: ['仪表盘', 'Dashboard'],
        permission: 'dashboard:view',
      },
      {
        path: '/ecosystem/metrics',
        name: ['生态数据', 'Ecosystem metrics'],
        permission: 'ecosystem_operations:read',
      },
    ],
  },
  {
    path: '/domain/website',
    name: ['官网与内容', 'Website & content'],
    icon: <FileTextOutlined />,
    children: [
      {
        path: '/content/daily',
        name: ['日常内容编辑', 'Daily content editing'],
        permission: 'editor:access',
      },
      {
        path: '/domain/website/home',
        name: ['首页、单页与社媒', 'Home, pages & social'],
        children: [
          {
            path: '/display/banners',
            name: ['焦点轮播', 'Home banners'],
            permission: 'banner:read',
          },
          {
            path: '/display/partners',
            name: ['合作方标志', 'Partners'],
            permission: 'partner:read',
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
            path: '/pages',
            name: ['单页与协议', 'Pages & policies'],
            permission: 'page:read',
          },
        ],
      },
      {
        path: '/domain/website/articles',
        name: ['文章与资讯', 'Articles & news'],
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
    ],
  },
  {
    path: '/domain/events',
    name: ['赛事与成绩', 'Events & results'],
    icon: <TrophyOutlined />,
    children: [
      {
        path: '/domain/events/main',
        name: ['赛事安排', 'Event planning'],
        children: [
          {
            path: '/events/seasons',
            name: ['赛季', 'Seasons'],
            permission: 'season:read',
          },
          {
            path: '/events/list',
            name: ['赛事', 'Events'],
            permission: 'event:read',
          },
          {
            path: '/events/registrations',
            name: ['报名', 'Registrations'],
            permission: 'registration:read',
          },
        ],
      },
      {
        path: '/domain/events/season-work',
        name: ['赛期工作', 'Season operations'],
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
        ],
      },
      {
        path: '/domain/events/review',
        name: ['赛季回顾', 'Season review'],
        children: [
          {
            path: '/review/teams',
            name: ['队伍', 'Teams'],
            permission: 'team:read',
          },
          {
            path: '/review/works',
            name: ['作品视频', 'Works'],
            permission: 'work:read',
          },
          {
            path: '/review/votes',
            name: ['投票活动', 'Voting'],
            permission: 'vote:read',
          },
          {
            path: '/review/results',
            name: ['成绩', 'Results'],
            permission: 'result:write',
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
        ],
      },
    ],
  },
  {
    path: '/domain/learning',
    name: ['学堂与直播', 'Learning & live'],
    icon: <PlayCircleOutlined />,
    children: [
      {
        path: '/domain/learning/courses',
        name: ['课程与学习', 'Courses & learning'],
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
        path: '/domain/learning/live',
        name: ['直播与频道', 'Live & channels'],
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
        ],
      },
    ],
  },
  {
    path: '/domain/community',
    name: ['社区与档案', 'Community & archives'],
    icon: <TeamOutlined />,
    children: [
      {
        path: '/domain/community/content',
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
            path: '/ecosystem/industry-reports',
            name: ['行业报告', 'Industry reports'],
            permission: 'ecosystem_operations:read',
          },
        ],
      },
      {
        path: '/domain/community/records',
        name: ['认证与档案', 'Verification & records'],
        children: [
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
        ],
      },
      {
        path: '/domain/community/orgs',
        name: ['组织与学校', 'Organizations & schools'],
        children: [
          {
            path: '/ecosystem/organizations',
            name: ['机构档案', 'Organizations'],
            permission: 'ecosystem_organizations:read',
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
        path: '/domain/community/members',
        name: ['会员与联盟', 'Members & alliance'],
        children: [
          {
            path: '/members/users',
            name: ['注册用户', 'Users'],
            permission: 'user:read',
          },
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
          {
            path: '/about/stats',
            name: ['联盟数字', 'Alliance statistics'],
            permission: 'about:read',
          },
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
        path: '/domain/community/messages',
        name: ['留言与订阅', 'Messages & subscriptions'],
        children: [
          {
            path: '/messages',
            name: ['留言', 'Messages'],
            permission: 'message:read',
          },
          {
            path: '/newsletter',
            name: ['邮件订阅', 'Newsletter'],
            permission: 'newsletter:read',
          },
        ],
      },
    ],
  },
  {
    path: '/domain/commerce',
    name: ['交易与财务', 'Commerce & finance'],
    icon: <ShoppingCartOutlined />,
    children: [
      {
        path: '/domain/commerce/store',
        name: ['商城', 'Store'],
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
        path: '/domain/commerce/orders',
        name: ['订单与营收', 'Orders & revenue'],
        children: [
          {
            path: '/orders',
            name: ['订单管理', 'Orders'],
            permission: 'order:read',
          },
          {
            path: '/revenue',
            name: ['营收统计', 'Revenue'],
            permission: 'revenue:read',
          },
          {
            path: '/settings/currencies',
            name: ['币种与汇率', 'Currencies & rates'],
            permission: 'setting:read',
          },
        ],
      },
      {
        path: '/domain/commerce/market',
        name: ['市场与结算', 'Market & settlements'],
        children: [
          {
            path: '/ecosystem/market',
            name: ['创作者市场', 'Creator market'],
            permission: 'ecosystem_market:read',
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
            path: '/ecosystem/settlements',
            name: ['平台收款与结算', 'Payments and settlements'],
            permission: 'ecosystem_matching:read',
          },
          {
            path: '/ecosystem/org-membership',
            name: ['机构会员与产品', 'Organization membership and products'],
            permission: 'ecosystem_organizations:read',
          },
        ],
      },
    ],
  },
  {
    path: '/domain/system',
    name: ['系统与权限', 'System & permissions'],
    icon: <SafetyOutlined />,
    children: [
      {
        path: '/domain/system/accounts',
        name: ['账号与权限', 'Accounts & permissions'],
        children: [
          {
            path: '/system/admins',
            name: ['管理员', 'Admins'],
            permission: 'admin:manage',
          },
          {
            path: '/system/roles',
            name: ['角色', 'Roles'],
            permission: 'admin:manage',
          },
          {
            path: '/system/audit-logs',
            name: ['操作日志', 'Audit log'],
            permission: 'audit:read',
          },
          {
            path: '/ecosystem/identity',
            name: ['身份与范围角色', 'Identity & scope roles'],
            permission: 'ecosystem_foundation:read',
          },
        ],
      },
      {
        path: '/domain/system/features',
        name: ['功能与策略', 'Features & policies'],
        children: [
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
            path: '/ecosystem/moderation',
            name: ['审核与治理', 'Moderation and governance'],
            permission: 'ecosystem_moderation:read',
          },
        ],
      },
      {
        path: '/domain/system/settings',
        name: ['站点设置', 'Site settings'],
        children: [
          {
            path: '/settings/site',
            name: ['站点配置', 'Site'],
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
    ],
  },
];

/** 全部叶子菜单（有页面的项） */
export function menuLeaves(nodes: MenuNode[] = MENU): MenuNode[] {
  return nodes.flatMap((node) => (node.children ? menuLeaves(node.children) : [node]));
}

/** 按权限过滤；子菜单全被过滤掉的分组也不显示 */
export function visibleMenu(
  nodes: MenuNode[],
  can: (permission?: string) => boolean,
  exchangeRates = false,
): MenuNode[] {
  return nodes.flatMap((node) => {
    if (node.hideInMenu || (!exchangeRates && node.path === '/settings/currencies')) return [];
    if (!node.children) return can(node.permission) ? [node] : [];
    const children = visibleMenu(node.children, can, exchangeRates);
    return children.length ? [{ ...node, children }] : [];
  });
}
