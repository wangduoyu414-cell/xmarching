import { adminHomeKind } from '../home';
import type { Bilingual } from '../i18n';
import { MENU, menuLeaves, visibleMenu, type MenuNode } from '../menu';
import { canOpenDailyAbout } from '../pages/dailyContent';

type Can = (permission?: string) => boolean;

// Only regroup entries that cross the original menu sections. The original groups
// supply all other workspaces, including any authorized pages added in the future.
const combined: { domain: string; name: Bilingual; paths: string[] }[] = [
  {
    domain: '/domain/operations',
    name: ['运营与数据', 'Operations and data'],
    paths: ['/', '/dashboard', '/ecosystem/metrics'],
  },
  {
    domain: '/domain/events',
    name: ['赛事管理', 'Event management'],
    paths: [
      '/events/seasons',
      '/events/list',
      '/events/registrations',
      '/ecosystem/checklists',
      '/ecosystem/event-operations',
      '/review/results',
      '/ecosystem/inquiries',
      '/ecosystem/content-packs',
    ],
  },
  {
    domain: '/domain/community',
    name: ['人物与任职', 'People and roles'],
    paths: ['/ecosystem/graph', '/about/experts', '/about/leaders', '/about/specialties'],
  },
  {
    domain: '/domain/commerce',
    name: ['商品、订单与营收', 'Products, orders and revenue'],
    paths: ['/shop/products', '/shop/categories', '/orders', '/revenue'],
  },
  {
    domain: '/domain/commerce',
    name: ['币种与汇率', 'Currencies & rates'],
    paths: ['/settings/currencies'],
  },
  {
    domain: '/domain/system',
    name: ['语言与翻译', 'Languages and translation'],
    paths: [
      '/settings/locales',
      '/settings/glossary',
      '/settings/translations',
      '/ecosystem/terms',
    ],
  },
];
const regrouped = new Set(combined.flatMap((group) => group.paths));

function coveredByDaily(path: string, can: Can) {
  switch (path) {
    case '/articles/list':
    case '/articles/categories':
      return !can('article:write');
    case '/articles/marketing':
      return !can('article:write') && !can('revenue:read');
    case '/pages':
      return canOpenDailyAbout(can) && !can('page:write') && !can('page:publish');
    case '/events/list':
      return !can('event:write') && !can('event:publish');
    case '/shop/products':
      return !can('product:write') && !can('inventory:adjust');
    case '/shop/categories':
      return !can('product:write');
    case '/settings/home-hero':
    case '/settings/social':
      return can('setting:content') && !can('setting:write');
    case '/display/banners':
      return can('catalog:content') && !can('banner:write');
    case '/display/partners':
      return can('catalog:content') && !can('partner:write');
    case '/about/experts':
      return can('catalog:content') && !can('expert:write');
    case '/about/bases':
    case '/about/stats':
    case '/about/leaders':
      return can('catalog:content') && !can('about:write');
    default:
      return false;
  }
}

export interface Workspace {
  name: Bilingual;
  items: MenuNode[];
}

export function workspaceNavigation(can: Can, pathname: string, exchangeRates = false) {
  const home = adminHomeKind(can);
  const visible = menuLeaves(visibleMenu(MENU, can, exchangeRates)).filter(
    (node) => home !== 'editor' || !coveredByDaily(node.path, can),
  );
  const entries = new Map(visible.map((node) => [node.path, node]));
  // Both home routes render the same operations page. The dashboard also has a home alias.
  const current =
    pathname === '/ecosystem/operations'
      ? '/'
      : pathname === '/' && home === 'dashboard'
        ? '/dashboard'
        : pathname;
  const active = visible.find(
    (node) => current === node.path || current.startsWith(node.path + '/'),
  );
  const groups: Workspace[] = [];
  const sidebar = MENU.flatMap((domain): MenuNode[] => {
    const workspaces = [
      ...combined
        .filter((group) => group.domain === domain.path)
        .map((group) => ({
          name: group.name,
          items: group.paths.flatMap((path) => entries.get(path) ?? []),
        })),
      ...(domain.children ?? []).map((section) => ({
        name: section.name,
        items: menuLeaves([section]).filter(
          (node) => entries.has(node.path) && !regrouped.has(node.path),
        ),
      })),
    ].filter((group) => group.items.length);
    groups.push(...workspaces);
    const links = workspaces.map(({ name, items }) => ({
      ...items[0]!,
      name: items.length > 1 ? name : items[0]!.name,
    }));
    if (!links.length) return [];
    if (links.length === 1) return [{ ...links[0]!, icon: domain.icon }];
    return [{ ...domain, children: links }];
  });
  const workspace = active && groups.find((group) => group.items.includes(active));
  return { sidebar, groups, workspace, active };
}
