import { describe, expect, it } from 'vitest';
import { PERMISSION_GROUPS, PERMISSIONS } from './permissions';

describe('permissions', () => {
  it('保留原权限并加入独立的日常编辑授权，没有重复', () => {
    expect(PERMISSIONS).toHaveLength(74);
    expect(new Set(PERMISSIONS).size).toBe(PERMISSIONS.length);
    expect(PERMISSIONS).toContain('website:publish');
    expect(PERMISSIONS).toContain('file:content');
    expect(PERMISSIONS).toContain('page:ABOUT_INTRO:publish');
    expect(PERMISSIONS).toContain('ecosystem_foundation:read');
    expect(PERMISSIONS).toContain('ecosystem_foundation:write');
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
