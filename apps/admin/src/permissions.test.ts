import { describe, expect, it } from 'vitest';
import { PERMISSION_GROUPS, PERMISSIONS } from './permissions';

describe('permissions', () => {
  it('与 03 文档 §3.1 一致：63 个权限码，没有重复', () => {
    expect(PERMISSIONS).toHaveLength(63);
    expect(new Set(PERMISSIONS).size).toBe(63);
  });

  it('分组覆盖全部权限码，每个资源和动作都有中英文名称', () => {
    const grouped = PERMISSION_GROUPS.flatMap((group) => group.items.map((item) => item.code));
    expect(grouped.sort()).toEqual([...PERMISSIONS].sort());
    for (const group of PERMISSION_GROUPS) {
      expect(group.name[0]).not.toBe(group.resource);
      for (const item of group.items) expect(item.name[0]).not.toBe(item.code.split(':')[1]);
    }
  });
});
