import { navigationMemory, navigationOwner } from './navigation-memory';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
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
export function useSessionErrors(cache: QueryClient) {
  useEffect(
    () =>
      cache.getQueryCache().subscribe((event) => {
        if (
          event.type === 'updated' &&
          isUnauthenticated(event.action.type === 'error' && event.action.error)
        )
          queryClient.setQueryData(ME_KEY, null);
      }),
    [cache],
  );
}

const SESSION_CHANNEL = 'xmarching:admin-session';
function announceChange() {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(SESSION_CHANNEL);
  channel.postMessage('session-changed');
  channel.close();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const meQuery = useQuery({
    queryKey: ME_KEY,
    queryFn: fetchMe,
    staleTime: 60_000,
    refetchOnWindowFocus: 'always',
  });
  const me = meQuery.data ?? null;
  const owner = navigationOwner(me);
  useEffect(() => navigationMemory.clear(), [owner]);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(SESSION_CHANNEL);
    channel.onmessage = () => {
      void qc.invalidateQueries({ queryKey: ME_KEY });
    };
    return () => channel.close();
  }, [qc]);
  const setMe = useCallback(
    (value: AdminMe | null) => {
      navigationMemory.clear();
      void qc.cancelQueries({ queryKey: ME_KEY });
      qc.setQueryData(ME_KEY, value);
      announceChange();
    },
    [qc],
  );
  const logout = useCallback(async () => {
    try {
      await call(() => client.POST('/api/admin/v1/auth/logout'));
    } finally {
      setMe(null);
    }
  }, [setMe]);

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
