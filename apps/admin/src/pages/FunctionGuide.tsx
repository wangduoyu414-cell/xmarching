import { useExchangeRates } from '../exchange-rates';
import {
  ArrowRightOutlined,
  CalendarOutlined,
  FileTextOutlined,
  GlobalOutlined,
  ProfileOutlined,
  SafetyOutlined,
  SearchOutlined,
  ShopOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { Button, Card, Empty, Input } from 'antd';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import type { Bilingual } from '../i18n';
import { useI18n } from '../i18n';
import { MENU, menuLeaves, visibleMenu } from '../menu';
import './function-guide.css';

const sections = [
  {
    key: 'ecosystem',
    title: ['社区生态与职责', 'Ecosystem & responsibilities'],
    hint: [
      '处理运营待办、配置自动化与摘要；指派范围角色，管理策略、底栏、地区和赛季阶段。',
      'Handle operations tasks, automation and digests; manage scoped responsibilities, policies, navigation, regions and season phases.',
    ],
    icon: <TeamOutlined />,
    paths: ['/ecosystem', '/dashboard'],
  },
  {
    key: 'content',
    title: ['官网内容与素材', 'Website content & media'],
    hint: [
      '更新首页、发布文章和单页，管理在线课程、培训研学报名与图片文件。',
      'Update the homepage, publish articles and pages, run online courses and activity sign-ups, and manage media.',
    ],
    icon: <FileTextOutlined />,
    paths: ['/content', '/display', '/articles', '/learning', '/pages', '/settings/files'],
  },
  {
    key: 'events',
    title: ['赛事与回顾', 'Events & season review'],
    hint: [
      '安排赛季和赛事，处理报名，维护作品、投票与成绩。',
      'Plan events, process entries, and manage performances, voting and results.',
    ],
    icon: <CalendarOutlined />,
    paths: ['/events', '/review'],
  },
  {
    key: 'members',
    title: ['会员与沟通', 'Members & communication'],
    hint: [
      '管理会员资料、回复留言，维护客服与订阅。',
      'Manage memberships, reply to messages, and maintain support and subscriptions.',
    ],
    icon: <TeamOutlined />,
    paths: [
      '/members',
      '/messages',
      '/newsletter',
      '/settings/customer-services',
      '/settings/notification-templates',
    ],
  },
  {
    key: 'shop',
    title: ['商城与财务', 'Shop & finance'],
    hint: ['维护商品、处理订单，查看收入。', 'Manage products and orders and review revenue.'],
    icon: <ShopOutlined />,
    paths: ['/shop', '/orders', '/revenue', '/settings/currencies'],
  },
  {
    key: 'about',
    title: ['联盟资料', 'Alliance directory'],
    hint: [
      '更新联盟成员、基地、专家和对外展示的统计数字。',
      'Maintain alliance profiles, bases, experts and published figures.',
    ],
    icon: <ProfileOutlined />,
    paths: ['/about'],
  },
  {
    key: 'site',
    title: ['站点与语言', 'Site & languages'],
    hint: [
      '配置站点、官方社媒与地区，管理语言、术语和翻译。',
      'Configure the site, social accounts, regions, languages and translations.',
    ],
    icon: <GlobalOutlined />,
    paths: [
      '/settings/site',
      '/settings/home-hero',
      '/settings/social',
      '/settings/locales',
      '/settings/countries',
      '/settings/glossary',
      '/settings/translations',
    ],
  },
  {
    key: 'system',
    title: ['系统与账号', 'System & accounts'],
    hint: [
      '维护管理员和角色，查看操作日志，设置个人账号安全。',
      'Manage administrators and roles, review the audit log and secure your account.',
    ],
    icon: <SafetyOutlined />,
    paths: ['/system', '/account/security'],
  },
] satisfies {
  key: string;
  title: Bilingual;
  hint: Bilingual;
  icon: React.ReactNode;
  paths: string[];
}[];

export function guideSections(
  can: (permission?: string) => boolean,
  search = '',
  exchangeRates = false,
) {
  const entries = [
    ...menuLeaves(visibleMenu(MENU, can, exchangeRates)).filter((n) => n.path !== '/'),
    { path: '/account/security', name: ['账号安全', 'Account security'] as Bilingual },
  ];
  const words = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return sections
    .map((s) => ({
      ...s,
      entries: entries.filter(
        (n) =>
          s.paths.some((path) => n.path === path || n.path.startsWith(path + '/')) &&
          words.every((word) =>
            [...s.title, ...n.name].some((label) => label.toLocaleLowerCase().includes(word)),
          ),
      ),
    }))
    .filter((s) => s.entries.length);
}

export function FunctionGuide({ can }: { can: (permission?: string) => boolean }) {
  const { pick, t } = useI18n(),
    id = useId();
  const [search, setSearch] = useState('');
  const groups = guideSections(can, search, useExchangeRates());
  const count = groups.reduce((sum, group) => sum + group.entries.length, 0);
  return (
    <Card title={<span id={id}>{t('dashboard.modules')}</span>} className="desk-guide">
      <nav aria-labelledby={id}>
        <div className="desk-guide__intro">
          <p>{t('dashboard.modulesHint')}</p>
          <Input
            prefix={<SearchOutlined aria-hidden="true" />}
            allowClear
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={pick(['搜索后台功能', 'Search admin tools'])}
            placeholder={pick(['搜索功能，如「报名」', 'Find a tool, e.g. Orders'])}
          />
        </div>
        <p className="desk-guide__count" aria-live="polite">
          {pick([
            groups.length + ' 个分区 · ' + count + ' 个入口',
            groups.length + ' sections · ' + count + ' destinations',
          ])}
        </p>
        {groups.length ? (
          <div className="desk-guide__groups">
            {groups.map((s) => (
              <section key={s.key} aria-labelledby={id + '-' + s.key}>
                <h3 id={id + '-' + s.key}>
                  <span aria-hidden="true">{s.icon}</span>
                  {pick(s.title)}
                </h3>
                <p>{pick(s.hint)}</p>
                <ul>
                  {s.entries.map((n) => (
                    <li key={n.path}>
                      <Link to={n.path}>
                        {pick(n.name)}
                        <ArrowRightOutlined aria-hidden="true" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={pick(['没有找到匹配的功能', 'No matching tools'])}
          >
            <Button onClick={() => setSearch('')}>
              {pick(['显示全部功能', 'Show all tools'])}
            </Button>
          </Empty>
        )}
      </nav>
    </Card>
  );
}
