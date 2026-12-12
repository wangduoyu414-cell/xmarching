import { Navigate } from 'react-router';
import { RequirePermission, useAuth } from './auth';
import { OperationsPage } from './ecosystem/OperationsPage';
import { adminHomeKind } from './home';
import { DashboardPage } from './pages/DashboardPage';

/** 登录后的默认首页；无运营权限时不挂载运营台及其查询。 */
export function AdminHomePage() {
  const { can } = useAuth();
  if (adminHomeKind(can) === 'editor') return <Navigate to="/content/daily" replace />;
  if (adminHomeKind(can) === 'dashboard') return <DashboardPage />;
  return (
    <RequirePermission permission="ecosystem_operations:read">
      <OperationsPage />
    </RequirePermission>
  );
}
