export type AdminHomeKind = 'operations' | 'dashboard';

/** 默认首页优先使用运营台；没有运营权限时保留原工作台的功能导览。 */
export function adminHomeKind(can: (permission?: string) => boolean): AdminHomeKind {
  return can('ecosystem_operations:read') ? 'operations' : 'dashboard';
}
