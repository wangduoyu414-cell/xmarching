import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  PERMISSION_GROUPS,
  PERMISSIONS,
  replacePermissions,
  rolePermissionChange,
} from './permissions';
import { articleAccess } from './content/articleAccess';

describe('permissions', () => {
  it('保留原权限并加入独立的日常编辑授权，没有重复', () => {
    const script = fileURLToPath(
      new URL('../../../scripts/generate-admin-permissions.mjs', import.meta.url),
    );
    execFileSync(process.execPath, [script, '--check']);
    expect(new Set(PERMISSIONS).size).toBe(PERMISSIONS.length);
    expect(PERMISSIONS).toContain('website:publish');
    expect(PERMISSIONS).toContain('file:content');
    expect(PERMISSIONS).toContain('course:write');
    expect(PERMISSIONS).toContain('catalog:content');
    expect(PERMISSIONS).toContain('page:ABOUT_INTRO:publish');
    expect(PERMISSIONS).toContain('ecosystem_foundation:read');
    expect(PERMISSIONS).toContain('ecosystem_foundation:write');
  });

  it('整组切换、全选与清空保留未知码，准确列出将撤销的授权', () => {
    const role = {
      code: 'CUSTOM',
      permissions: ['course:write', 'ecosystem_live:read', 'future:read'],
    };
    const partial = replacePermissions(role.permissions, ['course:write'], []);
    expect(rolePermissionChange(role, partial)).toEqual({
      removed: ['course:write'],
      permissions: ['future:read', 'ecosystem_live:read'],
    });
    const all = replacePermissions(partial, PERMISSIONS, PERMISSIONS);
    expect(new Set(all)).toEqual(new Set([...PERMISSIONS, 'future:read']));
    const empty = replacePermissions(all, PERMISSIONS, []);
    expect(empty).toEqual(['future:read']);
    expect(rolePermissionChange(role, [])).toEqual({
      permissions: empty,
      removed: role.permissions.slice(0, 2),
    });
    expect(rolePermissionChange(role, role.permissions).permissions).toBeUndefined();
  });

  it('新角色只提交有效授权，超级管理员不提交授权', () => {
    expect(rolePermissionChange('new', ['future:read', 'course:read'])).toEqual({
      permissions: ['course:read'],
      removed: [],
    });
    expect(
      rolePermissionChange({ code: 'SUPER_ADMIN', permissions: ['admin:manage'] }, []),
    ).toEqual({ permissions: undefined, removed: [] });
  });

  it('受限角色只允许操作已确认为资讯的文章，完整编辑与发布独立判断', () => {
    const daily = (code: string) => ['article:content', 'article:publish'].includes(code);
    expect(articleAccess(daily, 'NEWS')).toEqual({ canPublish: true, canRevise: true });
    for (const channel of ['LEARNING', undefined])
      expect(articleAccess(daily, channel)).toEqual({ canPublish: false, canRevise: false });
    expect(articleAccess((code) => code === 'article:write', 'LEARNING')).toEqual({
      canPublish: false,
      canRevise: true,
    });
    expect(articleAccess(() => true, 'LEARNING')).toEqual({ canPublish: true, canRevise: true });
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
