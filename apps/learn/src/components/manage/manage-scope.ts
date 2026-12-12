import type { ScopeRole } from '@/lib/teach';

export type ManagedScope = {
  type: 'REGION' | 'SCHOOL' | 'TEAM';
  id: string;
  name: string;
  role: ScopeRole['role'];
};

export function scopeKey(scope: Pick<ManagedScope, 'type' | 'id'>) {
  return scope.type + ':' + scope.id;
}

/** 同名时显示可核对的组织编号，避免两个切换按钮完全相同。 */
export function scopeName(scope: ManagedScope, choices: ManagedScope[]) {
  return choices.some((s) => s.type === scope.type && s.id !== scope.id && s.name === scope.name)
    ? scope.name + '（' + scope.id + '）'
    : scope.name;
}

type Role = Pick<ScopeRole, 'scopeType' | 'scopeId' | 'role' | 'status' | 'name' | 'label'>;
const order = { TEAM: 0, SCHOOL: 1, REGION: 2 };

/** 仅显示有管理入口的有效范围。同团兼任管理和教练时保留管理角色。 */
export function managementScopes(roles: readonly Role[]): ManagedScope[] {
  const unique = new Map<string, ManagedScope>();
  for (const { scopeType: type, scopeId: id, role, status, name, label } of roles) {
    if (status !== 'ACTIVE' || !id) continue;
    if (type !== 'TEAM' && type !== 'SCHOOL' && type !== 'REGION') continue;
    if (
      !(type === 'REGION' && role === 'REGION_ADMIN') &&
      !(type === 'SCHOOL' && role === 'SCHOOL_ADMIN') &&
      !(type === 'TEAM' && (role === 'TEAM_ADMIN' || role === 'TEAM_COACH'))
    )
      continue;
    const key = scopeKey({ type, id });
    if (!unique.has(key) || role === 'TEAM_ADMIN')
      unique.set(key, { type, id, name: name || label || id, role });
  }
  return [...unique.values()].sort((a, b) => order[a.type] - order[b.type]);
}

/** 只在初次无目标进入时给默认值。刷新名单后沿用已选编号，不跟随列表顺序。 */
export function initialScope(scopes: ManagedScope[], requested?: string) {
  return requested ?? (scopes[0] && scopeKey(scopes[0]));
}

export function selectedScope(scopes: ManagedScope[], key: string | undefined) {
  return scopes.find((s) => scopeKey(s) === key);
}
