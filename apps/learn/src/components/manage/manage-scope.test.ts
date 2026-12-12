import { describe, expect, it } from 'vitest';
import { initialScope, managementScopes, scopeKey, scopeName, selectedScope } from './manage-scope';

const team = {
  scopeType: 'TEAM',
  scopeId: 'A',
  name: '同名团',
  status: 'ACTIVE',
  role: 'TEAM_COACH',
} as const;
const other = { ...team, scopeId: 'B' };
const school = { ...team, scopeType: 'SCHOOL', role: 'SCHOOL_ADMIN' } as const;
const scopes = managementScopes([school, team, other]);

describe('学校与乐团管理范围', () => {
  it('排除无权或失效角色，兼任时同一团只保留一个入口', () => {
    expect(
      managementScopes([
        team,
        { ...team, role: 'TEAM_ADMIN' },
        { ...other, status: 'REVOKED' },
        { ...other, role: 'SECTION_LEADER' },
        { ...other, role: 'SCHOOL_ADMIN' },
        { ...school, status: 'EXPIRED' },
        { ...other, status: 'PLACEHOLDER' },
      ]),
    ).toEqual([{ type: 'TEAM', id: 'A', role: 'TEAM_ADMIN', name: '同名团' }]);
  });
  it('同名、同编号跨类型都有独立的切换标识', () => {
    expect(scopes.map(scopeKey)).toEqual(['TEAM:A', 'TEAM:B', 'SCHOOL:A']);
    expect(scopes.map((s) => scopeName(s, scopes))).toEqual([
      '同名团（A）',
      '同名团（B）',
      '同名团',
    ]);
    expect(selectedScope(scopes, initialScope(scopes, 'SCHOOL:A'))?.type).toBe('SCHOOL');
  });
  it('指定旧对象时不能默认切到其他组织，即使只剩一个', () => {
    const remaining = managementScopes([other]);
    expect(selectedScope(remaining, initialScope(remaining, 'TEAM:A'))).toBeUndefined();
    expect(selectedScope(scopes, initialScope(scopes, 'REGION:A'))).toBeUndefined();
    expect(selectedScope([], initialScope([]))).toBeUndefined();
  });
  it('无目标进入时固定首个范围；名单重排、撤权都不改变选择', () => {
    const first = initialScope(scopes);
    expect(first).toBe('TEAM:A');
    expect(selectedScope(managementScopes([other, team]), first)?.id).toBe('A');
    expect(selectedScope(managementScopes([school, other]), first)).toBeUndefined();
  });
});
