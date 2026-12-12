import { navigationMemory, navigationOwner } from './navigation-memory';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { Result, Spin } from 'antd';
import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { call, client, isUnauthenticated, queryClient, type AdminMe } from './api';
import { useI18n } from './i18n';

export const ME_KEY = ['me'] as const;

interface AuthValue {
  me: AdminMe | null;
  loading: boolean;
  can: (permission?: string) => boolean;
  setMe: (me: AdminMe | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

async function fetchMe(): Promise<AdminMe | null> {
  try {
    return (await call(() => client.GET('/api/admin/v1/auth/session'))).admin;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

// 任何接口在刷新后仍返回 401，说明登录已失效：清掉当前管理员，路由守卫会跳到登录页
queryClient.getQueryCache().subscribe((event) => {
  if (
    event.type === 'updated' &&
    isUnauthenticated(event.action.type === 'error' && event.action.error)
  )
    queryClient.setQueryData(ME_KEY, null);
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const meQuery = useQuery({ queryKey: ME_KEY, queryFn: fetchMe, staleTime: 60_000 });
  const me = meQuery.data ?? null;
  const owner = navigationOwner(me);
  useEffect(() => navigationMemory.clear(), [owner]);

  const setMe = useCallback(
    (value: AdminMe | null) => {
      navigationMemory.clear();
      qc.removeQueries({ predicate: (query) => query.queryKey[0] !== ME_KEY[0] });
      qc.setQueryData(ME_KEY, value);
    },
    [qc],
  );
  const logout = useCallback(async () => {
    try {
      await call(() => client.POST('/api/admin/v1/auth/logout'));
    } finally {
      navigationMemory.clear();
      // 不能用 qc.clear()：它会删掉正在被订阅的 me 查询，页面仍拿着旧的登录态
      qc.setQueryData(ME_KEY, null);
      qc.removeQueries({ predicate: (query) => query.queryKey[0] !== ME_KEY[0] });
    }
  }, [qc]);

  const value = useMemo<AuthValue>(
    () => ({
      me,
      loading: meQuery.isPending,
      // 前端只决定显示什么，真正的权限校验在后端
      can: (permission) => !permission || !!me?.permissions.includes(permission),
      setMe,
      logout,
    }),
    [me, meQuery.isPending, setMe, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}

function FullPageSpin() {
  return (
    <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}>
      <Spin size="large" />
    </div>
  );
}

/** 需要登录的页面。必须改密码时，除改密码页外都跳过去（后端同样只放行这几个接口）。 */
export function RequireAuth({ allowPasswordChange = false }: { allowPasswordChange?: boolean }) {
  const { me, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullPageSpin />;
  if (!me) {
    const from = location.pathname + location.search;
    return <Navigate to={`/login?from=${encodeURIComponent(from)}`} replace />;
  }
  if (me.mustChangePassword && !allowPasswordChange)
    return <Navigate to="/change-password" replace />;
  return <Outlet key={navigationOwner(me)} />;
}

export function RequirePermission({
  permission,
  children,
}: {
  permission?: string;
  children: ReactNode;
}) {
  const { can } = useAuth();
  const { t } = useI18n();
  if (!can(permission))
    return <Result status="403" title={t('forbidden.title')} subTitle={t('forbidden.desc')} />;
  return children;
}
