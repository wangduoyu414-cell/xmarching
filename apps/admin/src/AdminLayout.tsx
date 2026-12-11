import {
  GlobalOutlined,
  LogoutOutlined,
  ReadOutlined,
  SafetyCertificateOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { ProLayout, type MenuDataItem } from '@ant-design/pro-components';
import { Dropdown } from 'antd';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { useAuth } from './auth';
import { LogoMark } from './components/Logo';
import { WEB_ORIGIN } from './config';
import { ADMIN_EN_ENABLED, useI18n } from './i18n';
import { MENU, visibleMenu, type MenuNode } from './menu';

export function AdminLayout() {
  const { me, can, logout } = useAuth();
  const { t, pick, locale, setLocale } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();

  const toMenuData = (nodes: MenuNode[]): MenuDataItem[] =>
    nodes.map((node) => ({
      path: node.path,
      name: pick(node.name),
      icon: node.icon,
      children: node.children ? toMenuData(node.children) : undefined,
    }));

  return (
    <ProLayout
      title="xmarching"
      logo={<LogoMark size={28} />}
      layout="mix"
      fixSiderbar
      fixedHeader
      siderWidth={224}
      location={{ pathname: location.pathname }}
      route={{ path: '/', children: toMenuData(visibleMenu(MENU, can)) }}
      menuItemRender={(item, dom) => (item.path ? <Link to={item.path}>{dom}</Link> : dom)}
      onMenuHeaderClick={() => navigate('/')}
      token={{
        header: { colorBgHeader: '#ffffff', colorHeaderTitle: '#1a3a5c' },
        sider: { colorMenuBackground: '#ffffff' },
      }}
      actionsRender={() => [
        <a
          key="site"
          href={`${WEB_ORIGIN}/zh-cn`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}
        >
          <GlobalOutlined />
          <span>{t('common.viewSite')}</span>
        </a>,
        <a
          key="learn"
          href={`${WEB_ORIGIN}/learn`}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}
        >
          <ReadOutlined />
          <span>{t('common.viewAcademy')}</span>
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
        icon: <UserOutlined />,
        size: 'small',
        title: me?.displayName,
        render: (_, dom) => (
          <Dropdown
            menu={{
              items: [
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
            {dom}
          </Dropdown>
        ),
      }}
    >
      <Outlet />
    </ProLayout>
  );
}
