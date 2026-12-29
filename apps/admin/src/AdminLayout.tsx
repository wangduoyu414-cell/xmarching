import {
  GlobalOutlined,
  LogoutOutlined,
  ReadOutlined,
  SafetyCertificateOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { ProLayout, type MenuDataItem } from '@ant-design/pro-components';
import { Avatar, Dropdown, Grid } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { siteQuery } from './content/content';
import { ExchangeRatesEnabled } from './exchange-rates';
import { Link, Navigate, Outlet, useLocation, useMatch, useNavigate } from 'react-router';
import { useAuth } from './auth';
import { LogoMark } from './components/Logo';
import { WEB_ORIGIN } from './config';
import { ADMIN_EN_ENABLED, useI18n } from './i18n';
import type { MenuNode } from './menu';
import { workspaceNavigation } from './workspaces/navigation';
import { WorkspaceSearch } from './workspaces/WorkspaceSearch';
import { WorkspaceNav } from './workspaces/WorkspaceNav';
import './admin-header.css';

export function AdminLayout() {
  const { me, can, logout } = useAuth();
  const { t, pick, locale, setLocale } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const compact = !Grid.useBreakpoint().md;
  const accountLabel = pick(['账号菜单', 'Account menu']);
  const site = useQuery(siteQuery);
  const exchangeRates = site.data?.features.exchangeRates === true;
  const ratesPage = useMatch('/settings/currencies');
  const { sidebar, groups, workspace, active } = workspaceNavigation(can, location.pathname, exchangeRates);

  const toMenuData = (nodes: MenuNode[]): MenuDataItem[] =>
    nodes.map((node) => ({
      path: node.path,
      name: pick(node.name),
      icon: node.icon,
      children: node.children ? toMenuData(node.children) : undefined,
    }));

  return (
    <ProLayout
      title="XMarching"
      logo={<LogoMark size={28} />}
      layout="mix"
      fixSiderbar
      fixedHeader
      siderWidth={224}
      location={{ pathname: workspace?.items[0]?.path ?? location.pathname }}
      route={{ path: '/', children: toMenuData(sidebar) }}
      menuItemRender={(item, dom) => (item.path ? <Link to={item.path}>{dom}</Link> : dom)}
      onMenuHeaderClick={() => navigate('/')}
      token={{
        header: {
          colorBgHeader: '#ffffff',
          colorHeaderTitle: '#1a3a5c',
          colorTextRightActionsItem: '#415366',
        },
        sider: {
          colorMenuBackground: '#ffffff',
          colorTextMenu: '#415366',
          colorTextMenuSelected: '#1a3a5c',
          colorBgMenuItemSelected: '#fff4d9',
        },
      }}
      actionsRender={() => [
        <WorkspaceSearch key="search" groups={groups} active={active?.path} compact={compact} />,
        <a
          key="site"
          href={`${WEB_ORIGIN}/zh-cn`}
          className="admin-header-link"
          aria-label={t('common.viewSite')}
          title={t('common.viewSite')}
        >
          <GlobalOutlined />
          {!compact && <span>{t('common.viewSite')}</span>}
        </a>,
        <a
          key="learn"
          href={`${WEB_ORIGIN}/learn`}
          className="admin-header-link"
          aria-label={t('common.viewAcademy')}
          title={t('common.viewAcademy')}
        >
          <ReadOutlined />
          {!compact && <span>{t('common.viewAcademy')}</span>}
        </a>,
        ...(ADMIN_EN_ENABLED
          ? [
              <a
                key="lang"
                onClick={() => setLocale(locale === 'zh-CN' ? 'en' : 'zh-CN')}
                title={t('common.language')}
              >
                {locale === 'zh-CN' ? 'English' : '中文'}
              </a>,
            ]
          : []),
      ]}
      avatarProps={{
        render: () => (
          <Dropdown
            trigger={compact ? ['click'] : ['hover', 'click']}
            menu={{
              items: [
                ...(compact && me
                  ? [{ key: 'identity', label: me.displayName, disabled: true }]
                  : []),
                {
                  key: 'site',
                  icon: <GlobalOutlined />,
                  label: t('common.viewSite'),
                },
                {
                  key: 'learn',
                  icon: <ReadOutlined />,
                  label: t('common.viewAcademy'),
                },
                { type: 'divider' },
                {
                  key: 'security',
                  icon: <SafetyCertificateOutlined />,
                  label: t('common.accountSecurity'),
                },
                { type: 'divider' },
                { key: 'logout', icon: <LogoutOutlined />, label: t('common.logout') },
              ],
              onClick: async ({ key }) => {
                if (key === 'site') window.location.href = `${WEB_ORIGIN}/zh-cn`;
                if (key === 'learn') window.location.href = `${WEB_ORIGIN}/learn`;
                if (key === 'security') navigate('/account/security');
                if (key === 'logout') {
                  await logout();
                  navigate('/login', { replace: true });
                }
              },
            }}
          >
            <button
              type="button"
              className="admin-header-account"
              aria-haspopup="menu"
              aria-label={me ? `${accountLabel} · ${me.displayName}` : accountLabel}
            >
              <Avatar size={28} icon={<UserOutlined />} />
              {!compact && <span className="admin-header-name">{me?.displayName}</span>}
            </button>
          </Dropdown>
        ),
      }}
    >
      {workspace && active && <WorkspaceNav workspace={workspace} active={active.path} />}
      <ExchangeRatesEnabled.Provider value={exchangeRates}>
        {ratesPage && !exchangeRates ? (
          site.isPending ? null : (
            <Navigate to="/" replace />
          )
        ) : (
          <Outlet />
        )}
      </ExchangeRatesEnabled.Provider>
    </ProLayout>
  );
}
