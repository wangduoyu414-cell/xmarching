export type AdminHomeKind = 'operations' | 'dashboard' | 'editor';

/** 默认首页优先使用运营台；没有运营权限时保留原工作台的功能导览。 */
export function adminHomeKind(can: (permission?: string) => boolean): AdminHomeKind {
  if (can('ecosystem_operations:read')) return 'operations';
  if (can('editor:access') && !can('dashboard:view')) return 'editor';
  return 'dashboard';
}
