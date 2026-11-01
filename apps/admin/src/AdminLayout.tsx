import {
  GlobalOutlined,
  LogoutOutlined,
  SafetyCertificateOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { ProLayout, type MenuDataItem } from '@ant-design/pro-components';
import { Dropdown, Tooltip } from 'antd';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import { useAuth } from './auth';
import { LogoMark } from './components/Logo';
import { useI18n } from './i18n';
import { MENU, visibleMenu, type MenuNode } from './menu';

const WEB_ORIGIN = import.meta.env.VITE_WEB_ORIGIN ?? 'http://localhost:3001';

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
        header: { colorBgHeader: '#ffffff', colorHeaderTitle: '#1F4B6E' },
        sider: { colorMenuBackground: '#ffffff' },
      }}
      actionsRender={() => [
        <Tooltip key="site" title={t('common.viewSite')}>
          <a href={WEB_ORIGIN} target="_blank" rel="noreferrer" aria-label={t('common.viewSite')}>
            <GlobalOutlined />
          </a>
        </Tooltip>,
        <a
          key="lang"
          onClick={() => setLocale(locale === 'zh-CN' ? 'en' : 'zh-CN')}
          title={t('common.language')}
        >
          {locale === 'zh-CN' ? 'English' : '中文'}
        </a>,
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
                  key: 'security',
                  icon: <SafetyCertificateOutlined />,
                  label: t('common.accountSecurity'),
                },
                { type: 'divider' },
                { key: 'logout', icon: <LogoutOutlined />, label: t('common.logout') },
              ],
              onClick: async ({ key }) => {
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
