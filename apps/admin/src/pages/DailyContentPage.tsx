import { PageContainer } from '@ant-design/pro-components';
import { Link, Navigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Empty, Grid, Space } from 'antd';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { call, client } from '../api';
import { dailyAboutEditor } from './dailyContent';
import { formatDateTime } from '../utils';
import { useContentLocales } from '../content/content';
import { WebsiteDesk } from '../content/WebsiteDesk';
import { DisplayCatalog } from '../content/DisplayCatalog';
import { ContactEditor, ServicePreview } from '../content/DailyContact';
import { ContentList } from '../content/DailyRecords';
import { SocialDesk } from '../management/SocialDesk';
import { request } from '../management/model';
import { webUrl } from '../config';
import { HomeHeroPage } from './HomeHeroPage';
import { dailyGroups, publishedSteps, selectDaily, type DeskItem } from './dailyWorkspace';
import './daily-workspace.css';

function AboutSummary() {
  const { pick, t } = useI18n();
  const { defaultLocale } = useContentLocales();
  const info = useQuery({
    queryKey: ['content-page', 'ABOUT_INTRO', 'summary'],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/pages/{key}', { params: { path: { key: 'ABOUT_INTRO' } } }),
      ),
    staleTime: 0,
  });
  const page = info.data;
  return (
    <Card loading={info.isPending}>
      {info.isError && <Alert type="error" message={info.error.message} />}
      {page && (
        <p>
          {page.hasPublishedSnapshot
            ? pick(['官网当前版本', 'Live version']) + ' ' + page.currentVersion
            : t('pages.neverPublished')}{' '}
          · {t('common.updatedAt')} {formatDateTime(page.updatedAt)}
        </p>
      )}
      <Space wrap>
        <Link to={dailyAboutEditor}>
          {pick(['查看正文与发布版本', 'Review introduction and versions'])} →
        </Link>
        {page?.hasPublishedSnapshot && (
          <a href={webUrl(defaultLocale, '/about')} target="_blank" rel="noreferrer">
            {pick(['查看官网', 'Open website'])} ↗
          </a>
        )}
      </Space>
    </Card>
  );
}

function DailyTool({ item }: { item: DeskItem }) {
  const [params] = useSearchParams();
  if (item.catalog) return <DisplayCatalog resource={item.catalog} />;
  if (item.position)
    return (
      <WebsiteDesk
        startAgent={item.key === 'all' && params.get('part') === 'agent'}
        initialGroup={item.position.group}
        initialQuery={item.position.query}
        focus={item.position.focus}
      />
    );
  switch (item.key) {
    case 'page':
      return <AboutSummary />;
    case 'news-review':
      return <ContentList kind="article" pending />;
    case 'event-review':
      return <ContentList kind="event" pending />;
    case 'article':
    case 'event':
    case 'product':
      return <ContentList kind={item.key} />;
    case 'contact':
      return <ContactEditor />;
    case 'social':
      return <SocialDesk />;
    case 'service':
      return <ServicePreview />;
    case 'hero':
      return <HomeHeroPage />;
  }
  return null;
}
function ReviewCount({ item }: { item: DeskItem }) {
  const article = item.key === 'news-review';
  const count = useQuery({
    queryKey: ['daily-content', article ? 'article' : 'event', 'review-count'],
    queryFn: () =>
      request<{ total: number }>('get', article ? 'articles' : 'events', {
        query: { page: 1, pageSize: 1, queue: 'REVIEW', ...(article ? { channel: 'NEWS' } : {}) },
      }),
    staleTime: 0,
  });
  return count.data ? <span className="daily-count">{count.data.total}</span> : null;
}
function PageIndex({ entries, locale }: { entries: DeskItem[]; locale: string }) {
  const published = useQuery({
    queryKey: ['homepage-order', locale],
    enabled: !!locale,
    queryFn: async () => {
      const content = await call(() =>
        client.GET('/api/v1/website-content/{locale}', { params: { path: { locale } } }),
      );
      return content.find((entry) => entry.slot === 'design.homeOrder')?.value.text ?? 'season';
    },
  });
  const { pick } = useI18n(),
    { can } = useAuth();
  return (
    <ol className="daily-steps">
      {publishedSteps(published.data).map((step, index) => {
        const actions = step.keys
          .map((k) => entries.find((item) => item.key === k))
          .filter((x): x is DeskItem => !!x);
        return (
          <li key={step.keys[0]}>
            <span>{String(index + 1).padStart(2, '0')}</span>
            <div>
              <b>{pick(step.title)}</b>
              <small>{pick(step.note)}</small>
            </div>
            <Space wrap size={[12, 4]}>
              {actions.map((entry) => (
                <Link
                  key={entry.key}
                  to={'?tab=' + entry.key + (entry.key === 'website' ? '&part=hero' : '')}
                >
                  {entry.key === 'website'
                    ? pick(['备用背景', 'Fallback image'])
                    : pick(entry.label)}
                </Link>
              ))}
              {step.keys[0] === 'review' && can('work:read') && (
                <Link to="/review/works">{pick(['节目', 'Works'])}</Link>
              )}
              {step.keys[0] === 'review' && can('vote:read') && (
                <Link to="/review/votes">{pick(['投票', 'Votes'])}</Link>
              )}
              {!actions.length && (
                <small>{pick(['交由对应业务岗维护', 'Managed by an operator'])}</small>
              )}
            </Space>
          </li>
        );
      })}
    </ol>
  );
}
const hints = {
  inbox: [
    '仅显示你有权核对的事项。资讯、官网和赛事分别审核，已发布内容从稿件或页面查找。',
    'Review news, website drafts and events separately. Find published material in Pages and Library.',
  ],
  positions: [
    '按官网位置查找文字和图片。选择业务资料会转到对应编辑页。',
    'Choose a website position or open the underlying record.',
  ],
  records: [
    '先选资料类型。发布、改稿和直接更新按当前记录及岗位权限区分。',
    'Choose a record type. Available actions depend on role and publication status.',
  ],
  contact: [
    '站点联系方式、平台二维码与企业微信客服分别维护。',
    'Website contacts, social QR codes and service accounts are separate.',
  ],
} as const;
export function DailyContentPage() {
  const { pick } = useI18n(),
    { can } = useAuth(),
    [params] = useSearchParams();
  const { defaultLocale } = useContentLocales();
  const compact = !Grid.useBreakpoint().lg;
  const groups = dailyGroups(can),
    entries = groups.flatMap((g) => g.items);
  const { group, item } = selectDaily(groups, params.get('tab'));
  if (!item || !group)
    return (
      <Empty
        description={pick([
          '当前岗位没有可维护的内容，请核对权限。',
          'No content permissions assigned.',
        ])}
      />
    );
  if (item.href && !params.has('tab')) return <Navigate to={item.href} replace />;
  const index = item.key === 'website' && !params.has('part');
  const part = params.get('part');
  const toolKey = item.key + ':' + (item.key === 'all' && part === 'agent' ? '' : (part ?? ''));
  const pageItems = group.items.filter(
    (x) => !['hero', 'doors', 'base-photos', 'story', 'partner-event'].includes(x.key),
  );
  const view =
    item.key === 'website' && !index
      ? {
          ...item,
          position: { group: 'home', query: params.get('part') === 'hero' ? 'defaultScene' : '' },
        }
      : item;
  const showPageNav = group.key === 'positions';
  const related: Record<string, string[]> = {
    page: ['about'],
    about: ['page', 'story', 'experts', 'leaders', 'bases', 'about-stats', 'social'],
    season: ['event'],
    shop: ['product'],
    hall: ['experts', 'leaders'],
    footer: ['contact', 'social', 'service'],
    education: ['bases', 'base-photos'],
    learning: ['training'],
    hero: ['website'],
    story: ['website', 'about'],
    'partner-event': ['partners'],
    partners: ['partner-event'],
    bases: ['base-photos', 'education'],
    experts: ['leaders', 'hall'],
    leaders: ['experts'],
    banners: ['website'],
  };
  const links = (related[item.key] ?? [])
    .map((k) => entries.find((x) => x.key === k))
    .filter((x): x is DeskItem => !!x);
  const navigation = (
    <>
      <nav className="daily-nav" aria-label={pick(['日常工作', 'Daily workspace'])}>
        {groups.map((g) => (
          <Link
            key={g.key}
            aria-current={g.key === group.key ? 'page' : undefined}
            to={'?tab=' + (g.items.find((x) => !x.href) ?? g.items[0]!).key}
          >
            {pick(g.label)}
          </Link>
        ))}
      </nav>
      <p className="daily-hint">{pick([...hints[group.key as keyof typeof hints]])}</p>
      <nav className="daily-options" aria-label={pick(['工作项目', 'Content area'])}>
        {pageItems.map((x) => (
          <Link
            key={x.key}
            aria-current={x.key === item.key ? 'page' : undefined}
            to={x.href ?? '?tab=' + x.key}
          >
            {pick(x.label)}
            {x.href ? ' ↗' : ''}
            {(x.key === 'news-review' || x.key === 'event-review') && x.key !== item.key && (
              <ReviewCount item={x} />
            )}
          </Link>
        ))}
      </nav>
    </>
  );
  return (
    <PageContainer
      title={pick(['日常内容编辑', 'Daily content editing'])}
      className="daily-workspace"
    >
      {compact ? (
        <details className="daily-switch" key={item.key}>
          <summary>
            <span>
              {pick(group.label)} <span aria-hidden="true">/</span> <b>{pick(item.label)}</b>
            </span>
            <span>{pick(['切换', 'Switch'])}</span>
          </summary>
          {navigation}
        </details>
      ) : (
        navigation
      )}
      <section className="daily-body">
        <div className="daily-tools">
          <h2>{index ? pick(['首页 · 从上到下', 'Homepage sections']) : pick(item.label)}</h2>
          <Space wrap size={[12, 6]}>
            {showPageNav &&
              !index &&
              item.key !== 'website' &&
              !links.some((l) => l.key === 'website') && (
                <Link to="?tab=website">{pick(['首页位置', 'Home sections'])}</Link>
              )}
            {links.map((l) => (
              <Link key={l.key} to={l.href ?? '?tab=' + l.key}>
                {pick(l.label)}
              </Link>
            ))}
            {index && (
              <>
                {import.meta.env.VITE_AGENT_WORKSPACE === 'true' &&
                  (can('setting:content') || can('setting:write')) && (
                    <Link to="?tab=all&part=agent">
                      {pick(['Agent 批量改稿', 'Agent draft review'])}
                    </Link>
                  )}
                <Link to="?tab=website&part=all">
                  {pick(['全部首页图文', 'All homepage fields'])}
                </Link>
                <Button href={webUrl(defaultLocale, '')} target="_blank" rel="noreferrer">
                  {pick(['查看首页', 'View home'])} ↗
                </Button>
              </>
            )}
          </Space>
        </div>
        {index ? (
          <PageIndex entries={entries} locale={defaultLocale} />
        ) : (
          <DailyTool key={toolKey} item={view} />
        )}
      </section>
    </PageContainer>
  );
}
