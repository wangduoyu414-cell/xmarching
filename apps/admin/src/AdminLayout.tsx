import {
  DownOutlined,
  GlobalOutlined,
  LogoutOutlined,
  ReadOutlined,
  SafetyCertificateOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { ProLayout, type MenuDataItem } from '@ant-design/pro-components';
import { App, Avatar, Dropdown, Grid } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { siteQuery } from './content/content';
import { ExchangeRatesEnabled } from './exchange-rates';
import { Link, Navigate, Outlet, useLocation, useMatch, useNavigate } from 'react-router';
import { useAuth } from './auth';
import { LogoMark } from './components/Logo';
import { WEB_ORIGIN } from './config';
import { ADMIN_EN_ENABLED, useI18n } from './i18n';
import type { MenuNode } from './menu';
import { ExitGuard, useExitRegistry } from './content/useExitGuard';
import { ResourceLeave } from './management/ResourceLeave';
import { workspaceNavigation } from './workspaces/navigation';
import { Launcher } from './assistance/Launcher';
import { WorkspaceSearch } from './workspaces/WorkspaceSearch';
import { WorkspaceNav } from './workspaces/WorkspaceNav';
import './admin-header.css';

export function AdminLayout() {
  const { me, can, logout } = useAuth();
  const { t, pick, locale, setLocale } = useI18n();
  const pending = useExitRegistry();
  const { modal, message } = App.useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const compact = !Grid.useBreakpoint().lg;
  const accountLabel = pick(['账号菜单', 'Account menu']);
  const site = useQuery(siteQuery);
  const exchangeRates = site.data?.features.exchangeRates === true;
  const ratesPage = useMatch('/settings/currencies');
  const { sidebar, groups, workspace, active } = workspaceNavigation(
    can,
    location.pathname,
    exchangeRates,
  );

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
      headerContentRender={() => (
        <div className="admin-header-tools">
          <WorkspaceSearch
            groups={groups}
            active={
              active?.path === '/content/daily' && new URLSearchParams(location.search).has('tab')
                ? active.path + '?tab=' + new URLSearchParams(location.search).get('tab')
                : active?.path
            }
            compact={compact}
          />
          {import.meta.env.VITE_AGENT_WORKSPACE === 'true' && me && !me.mustChangePassword && (
            <Launcher key={me.id} compact={compact} />
          )}
          {!compact && (
            <>
              <a
                href={`${WEB_ORIGIN}/zh-cn`}
                className="admin-header-link"
                aria-label={t('common.viewSite')}
                title={t('common.viewSite')}
              >
                <GlobalOutlined />
                <span>{t('common.viewSite')}</span>
              </a>
              <a
                href={`${WEB_ORIGIN}/learn`}
                className="admin-header-link"
                aria-label={t('common.viewAcademy')}
                title={t('common.viewAcademy')}
              >
                <ReadOutlined />
                <span>{t('common.viewAcademy')}</span>
              </a>
            </>
          )}
          {ADMIN_EN_ENABLED && (
            <button
              type="button"
              className="admin-header-language"
              onClick={() => setLocale(locale === 'zh-CN' ? 'en' : 'zh-CN')}
              title={t('common.language')}
              aria-label={t('common.language')}
            >
              {locale === 'zh-CN' ? (compact ? 'EN' : 'English') : '中文'}
            </button>
          )}
          <Dropdown
            trigger={compact ? ['click'] : ['hover', 'click']}
            menu={{
              className: 'admin-account-menu',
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
                {
                  key: 'logout',
                  danger: true,
                  icon: <LogoutOutlined />,
                  label: t('common.logout'),
                },
              ],
              onClick: async ({ key }) => {
                if (key === 'site') window.location.href = `${WEB_ORIGIN}/zh-cn`;
                if (key === 'learn') window.location.href = `${WEB_ORIGIN}/learn`;
                if (key === 'security') navigate('/account/security');
                if (key !== 'logout') return;
                const exit = async () => {
                  await logout();
                  navigate('/login', { replace: true });
                };
                if (!pending.size) return exit();
                if ([...pending.values()].includes('busy')) {
                  message.info(
                    pick([
                      '操作进行中，请等待完成或中止当前操作后再退出。',
                      'Finish or cancel the current operation before signing out.',
                    ]),
                  );
                  return;
                }
                modal.confirm({
                  title: pick(['放弃未保存的内容并退出？', 'Discard unsaved work and sign out?']),
                  content: pick([
                    '退出将清空本页的未保存修改和待上传列表。',
                    'Signing out clears local edits and the upload queue.',
                  ]),
                  okText: t('common.logout'),
                  cancelText: pick(['继续处理', 'Keep working']),
                  onOk: exit,
                });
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
              <span className="admin-header-name">
                {compact ? pick(['账号', 'Account']) : me?.displayName}
              </span>
              <DownOutlined aria-hidden className="admin-chevron" />
            </button>
          </Dropdown>
        </div>
      )}
    >
      {workspace && active && <WorkspaceNav workspace={workspace} active={active.path} />}
      <ExchangeRatesEnabled.Provider value={exchangeRates}>
        {ratesPage && !exchangeRates ? (
          site.isPending ? null : (
            <Navigate to="/" replace />
          )
        ) : (
          <ExitGuard.Provider value={pending}>
            <ResourceLeave>
              <Outlet />
            </ResourceLeave>
          </ExitGuard.Provider>
        )}
      </ExchangeRatesEnabled.Provider>
    </ProLayout>
  );
}
