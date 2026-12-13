import { describe, expect, it, vi } from 'vitest';
import { menuLeaves } from '../menu';
import { guideSections } from './FunctionGuide';

vi.mock('../i18n', () => ({ useI18n: () => ({}) }));
const paths = (can: (p?: string) => boolean, search?: string) =>
  guideSections(can, search).flatMap((s) => s.entries.map((n) => n.path));
describe('workbench feature guide', () => {
  it('gives the restricted editor its daily workspace without configuration or operations', () => {
    expect(paths((permission) => permission === 'editor:access')).toEqual([
      '/content/daily',
      '/account/security',
    ]);
  });
  it('hides rates by default even from a full administrator', () => {
    expect(paths(() => true)).not.toContain('/settings/currencies');
    expect(paths(() => true, '汇率')).toEqual([]);
  });
  it('gives every available destination exactly one home with FX enabled', () => {
    expect(
      guideSections(() => true, '', true)
        .flatMap((s) => s.entries.map((n) => n.path))
        .sort(),
    ).toEqual(
      [
        // 生态运营台与首页重复：不进菜单、也不进使用指南（路由与旧链接保留）
        ...menuLeaves()
          .map((n) => n.path)
          .filter((p) => p !== '/' && p !== '/ecosystem/operations'),
        '/account/security',
      ].sort(),
    );
  });
  it('removes restricted destinations and empty sections before searching', () => {
    const registrationOnly = (p?: string) => p === 'registration:read';
    expect(paths(registrationOnly)).toEqual([
      '/learning/enrollments',
      '/events/registrations',
      '/account/security',
    ]);
    expect(paths(registrationOnly, 'Orders')).toEqual([]);
    expect(paths(registrationOnly, '报名')).toEqual([
      '/learning/enrollments',
      '/events/registrations',
    ]);
    expect(paths(registrationOnly, 'EVENTS regi')).toEqual(['/events/registrations']);
  });
});
