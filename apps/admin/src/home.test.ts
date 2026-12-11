import { describe, expect, it } from 'vitest';
import { adminHomeKind } from './home';

describe('admin home', () => {
  it('有运营权限时默认进入运营台', () => {
    expect(adminHomeKind((permission) => permission === 'ecosystem_operations:read')).toBe(
      'operations',
    );
  });

  it('没有运营权限时回到按权限筛选的原工作台', () => {
    expect(adminHomeKind(() => false)).toBe('dashboard');
  });
});
