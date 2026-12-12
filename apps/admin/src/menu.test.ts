import { describe, expect, it } from 'vitest';
import { MENU, menuLeaves, visibleMenu } from './menu';

/**
 * C4 守卫：重组前全部叶子页面路径的冻结清单。
 * '/' 为 C3 新增的运营台首页，卡片原文 81 页未包含它，实测共 82 页。
 */
const EXPECTED_LEAF_PATHS = [
  '/',
  '/about/bases',
  '/about/experts',
  '/about/leaders',
  '/about/specialties',
  '/about/stats',
  '/articles/categories',
  '/articles/list',
  '/articles/marketing',
  '/content/daily',
  '/dashboard',
  '/display/banners',
  '/display/partners',
  '/ecosystem/alumni',
  '/ecosystem/checklists',
  '/ecosystem/claims',
  '/ecosystem/community',
  '/ecosystem/companion',
  '/ecosystem/content-packs',
  '/ecosystem/elections',
  '/ecosystem/event-operations',
  '/ecosystem/gear',
  '/ecosystem/graph',
  '/ecosystem/identity',
  '/ecosystem/im',
  '/ecosystem/industry-reports',
  '/ecosystem/inquiries',
  '/ecosystem/knowledge',
  '/ecosystem/live',
  '/ecosystem/market',
  '/ecosystem/matching',
  '/ecosystem/metrics',
  '/ecosystem/moderation',
  '/ecosystem/operations',
  '/ecosystem/opportunities',
  '/ecosystem/org-membership',
  '/ecosystem/organizations',
  '/ecosystem/policies',
  '/ecosystem/resume-certificates',
  '/ecosystem/schools',
  '/ecosystem/settings',
  '/ecosystem/settlements',
  '/ecosystem/terms',
  '/ecosystem/yearbook',
  '/events/list',
  '/events/registrations',
  '/events/seasons',
  '/learning/access',
  '/learning/assessments',
  '/learning/attendance',
  '/learning/camps',
  '/learning/courses',
  '/learning/enrollments',
  '/learning/homework',
  '/learning/workshop',
  '/members/levels',
  '/members/memberships',
  '/members/users',
  '/messages',
  '/newsletter',
  '/orders',
  '/pages',
  '/revenue',
  '/review/results',
  '/review/teams',
  '/review/votes',
  '/review/works',
  '/settings/countries',
  '/settings/currencies',
  '/settings/customer-services',
  '/settings/files',
  '/settings/glossary',
  '/settings/home-hero',
  '/settings/locales',
  '/settings/notification-templates',
  '/settings/site',
  '/settings/social',
  '/settings/translations',
  '/shop/categories',
  '/shop/products',
  '/system/admins',
  '/system/audit-logs',
  '/system/roles',
];

describe('menu (C4)', () => {
  it('一级菜单恰好 7 个域，每个域都有子菜单', () => {
    expect(MENU).toHaveLength(7);
    for (const domain of MENU) expect(domain.children?.length).toBeGreaterThan(0);
  });
  it('生态运营台不在菜单里显示，但页面与旧链接保留', () => {
    const visible = menuLeaves(visibleMenu(MENU, () => true)).map((node) => node.path);
    expect(visible).not.toContain('/ecosystem/operations');
    expect(menuLeaves().map((node) => node.path)).toContain('/ecosystem/operations');
  });
  it('保留原叶子页面，并提供独立的日常内容编辑入口', () => {
    const paths = menuLeaves().map((node) => node.path);
    expect(new Set(paths).size).toBe(paths.length);
    expect([...paths].sort()).toEqual(EXPECTED_LEAF_PATHS);
  });
});
