import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { MENU, menuLeaves, visibleMenu } from '../menu';
import { PERMISSIONS } from '../permission-codes';
import { workspaceNavigation } from './navigation';
import { WorkspaceNav } from './WorkspaceNav';

vi.mock('../i18n', () => ({ useI18n: () => ({ pick: (text: string[]) => text[0] }) }));

const can =
  (...grants: string[]) =>
  (permission?: string) =>
    !permission || grants.includes(permission);
const paths = (grants: string[]) =>
  workspaceNavigation(can(...grants), '/').groups.flatMap((group) =>
    group.items.map((item) => item.path),
  );

describe('业务工作区', () => {
  it('完整权限和单项权限都保留所有原可见路由，每个路由只出现一次', () => {
    for (const grants of [[...PERMISSIONS], ...PERMISSIONS.map((code) => [code])]) {
      const original = menuLeaves(visibleMenu(MENU, can(...grants))).map((node) => node.path);
      expect(paths(grants).sort()).toEqual(original.sort());
    }
  });
  it('同一业务使用一个侧栏入口，原网址定位到正确子项', () => {
    const all = can(...PERMISSIONS);
    for (const routes of [
      ['/', '/dashboard', '/ecosystem/metrics'],
      [
        '/events/seasons',
        '/events/list',
        '/events/registrations',
        '/ecosystem/event-operations',
        '/review/results',
        '/ecosystem/inquiries',
      ],
      ['/learning/courses', '/learning/workshop', '/learning/homework', '/learning/access'],
      ['/ecosystem/graph', '/about/experts', '/about/leaders'],
      ['/shop/products', '/shop/categories', '/orders'],
      ['/settings/glossary', '/settings/translations', '/ecosystem/terms'],
    ]) {
      for (const route of routes) {
        const { workspace, sidebar, active } = workspaceNavigation(all, route);
        expect(active?.path).toBe(route);
        expect(workspace?.items.map((item) => item.path)).toEqual(expect.arrayContaining(routes));
        expect(
          menuLeaves(sidebar).filter((node) =>
            workspace?.items.some((item) => item.path === node.path),
          ),
        ).toHaveLength(1);
      }
    }
    expect(workspaceNavigation(all, '/articles/list/abc').active?.path).toBe('/articles/list');
    expect(workspaceNavigation(all, '/ecosystem/operations').active?.path).toBe('/');
    expect(workspaceNavigation(can('dashboard:view'), '/').active?.path).toBe('/dashboard');
    expect(workspaceNavigation(all, '/account/security').workspace).toBeUndefined();
  });
  it('日常岗减少重复项，另行获准的编辑、发布、库存及独立阅读入口仍可见', () => {
    const editor = [
      'editor:access',
      'article:read',
      'article:content',
      'event:read',
      'event:content',
      'product:read',
      'product:content',
      'page:read',
      'page:ABOUT_INTRO:write',
      'catalog:content',
    ];
    const publisher = [
      'editor:access',
      'article:read',
      'article:publish',
      'page:read',
      'page:ABOUT_INTRO:publish',
      'website:publish',
    ];
    expect(paths(editor)).toEqual(['/content/daily']);
    expect(paths(publisher)).toEqual(['/content/daily']);
    expect(
      paths([...editor, 'inventory:adjust', 'event:publish', 'page:publish', 'course:read']),
    ).toEqual(
      expect.arrayContaining(['/shop/products', '/events/list', '/pages', '/learning/courses']),
    );
    expect(paths([...publisher, 'article:write', 'page:write'])).toEqual(
      expect.arrayContaining([
        '/articles/list',
        '/articles/categories',
        '/articles/marketing',
        '/pages',
      ]),
    );
    expect(paths([...editor, 'banner:read', 'banner:write'])).toContain('/display/banners');
    for (const permission of ['dashboard:view', 'ecosystem_operations:read'])
      expect(paths([...editor, permission])).toContain('/articles/list');
  });
  it('桌面链接与窄屏选择器都只列授权子项，并标明当前页', () => {
    const { workspace, active, sidebar } = workspaceNavigation(
      can('registration:read', 'ecosystem_season:read'),
      '/ecosystem/inquiries',
    );
    expect(menuLeaves(sidebar).map((node) => node.path)).toContain('/events/registrations');
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <WorkspaceNav workspace={workspace!} active={active!.path} />
      </MemoryRouter>,
    );
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('href="/ecosystem/inquiries"');
    expect(html).toContain('value="/ecosystem/inquiries" selected=""');
    expect(html).not.toContain('/events/list');
    expect(html).not.toContain('/review/results');
  });
});
