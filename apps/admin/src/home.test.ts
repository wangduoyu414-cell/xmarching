import { describe, expect, it } from 'vitest';
import { adminHomeKind } from './home';

describe('admin home', () => {
  it('受限编辑进入日常编辑，原仪表盘和运营岗位保留默认落点', () => {
    expect(adminHomeKind((permission) => permission === 'editor:access')).toBe('editor');
    expect(
      adminHomeKind((permission) => ['editor:access', 'dashboard:view'].includes(permission ?? '')),
    ).toBe('dashboard');
    expect(adminHomeKind(() => true)).toBe('operations');
  });
  it('有运营权限时默认进入运营台', () => {
    expect(adminHomeKind((permission) => permission === 'ecosystem_operations:read')).toBe(
      'operations',
    );
  });

  it('没有运营权限时回到按权限筛选的原工作台', () => {
    expect(adminHomeKind(() => false)).toBe('dashboard');
  });
});
