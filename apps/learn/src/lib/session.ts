import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';
import { api, call, isUnauthenticated, type Me } from './client';

/**
 * 当前用户，未登录为 null。学堂是会员端，每次进入都向后端确认一次登录状态。
 * 官网用本地标记 xm_signed_in 记住“登录过”，这里顺手同步，官网页头据此决定要不要请求 /me。
 */
const HINT_KEY = 'xm_signed_in';

function setSignedInHint(on: boolean) {
  try {
    if (on) localStorage.setItem(HINT_KEY, '1');
    else localStorage.removeItem(HINT_KEY);
  } catch {
    // 存不了也不影响登录本身
  }
}

async function fetchMe(): Promise<Me | null> {
  try {
    const me = await call(() => api.GET('/api/v1/me'));
    setSignedInHint(true);
    return me;
  } catch (error) {
    if (isUnauthenticated(error)) {
      setSignedInHint(false);
      return null;
    }
    throw error;
  }
}

export function useMe() {
  const query = useQuery({ queryKey: ['me'], queryFn: fetchMe, staleTime: 60_000, retry: false });
  return { me: query.data ?? null, loading: query.isPending, error: query.error };
}

/** 统一退出：同时清除官网与学堂共用的登录会话，并回到官网首页 */
export function useLogout() {
  const queryClient = useQueryClient();
  return useCallback(async () => {
    try {
      await call(() => api.POST('/api/v1/auth/logout'));
    } catch {
      // 会话可能已失效，照样清理本地状态
    } finally {
      setSignedInHint(false);
      queryClient.clear();
      if (typeof window !== 'undefined') window.location.href = siteHref('/');
    }
  }, [queryClient]);
}

/** 学堂内的路径加上 /learn，给官网的登录页当回跳地址 */
export function learnPath(path: string): string {
  return '/learn' + (path === '/' ? '' : path);
}

const SITE_LOCALES = new Set(['zh-cn', 'zh-tw', 'en', 'ja', 'ko', 'es', 'fr', 'de']);

function readSiteLocaleCookie(): string {
  if (typeof document === 'undefined') return 'zh-cn';
  const match = document.cookie.match(/(?:^|;\s*)NEXT_LOCALE=([^;]+)/);
  const raw = match ? decodeURIComponent(match[1]!).trim().toLowerCase() : '';
  return SITE_LOCALES.has(raw) ? raw : 'zh-cn';
}

const defaultSiteLocale = () => 'zh-cn';

/** 当前官网语言前缀（SSR 默认 zh-cn，客户端同步读取 NEXT_LOCALE Cookie） */
export function useSiteLocale(): string {
  return useSyncExternalStore(noopSubscribe, readSiteLocaleCookie, defaultSiteLocale);
}

/** 登录、注册都在官网；登录后回到学堂当前页 */
export function loginHref(path: string, locale?: string): string {
  const prefix = locale ?? readSiteLocaleCookie();
  return `/${prefix}/login?from=${encodeURIComponent(learnPath(path))}`;
}

/** 官网页面（保留用户当前语言前缀） */
export function siteHref(path: string, locale?: string): string {
  const prefix = locale ?? readSiteLocaleCookie();
  return `/${prefix}` + (path === '/' ? '' : path);
}

/** 仅管理员验收账号在消费端菜单中可见管理后台快捷入口，避免向普通学员和未成年人暴露 */
export function canSeeAdminEntry(
  me: Pick<Me, 'nickname' | 'email' | 'isMinor'> | null | undefined,
): boolean {
  if (!me || me.isMinor) return false;
  const email = me.email?.address?.toLowerCase() ?? '';
  return (
    me.nickname.toLowerCase() === 'admin' ||
    email === 'admin@xmarching.local' ||
    (email.startsWith('ad') && email.endsWith('@xmarching.local'))
  );
}

/** 管理后台入口：优先读环境变量，否则按当前域名推导 */
export function adminHref(): string {
  const configured = process.env.NEXT_PUBLIC_ADMIN_ORIGIN;
  if (configured) return configured.replace(/\/$/, '');
  if (typeof window !== 'undefined') {
    const { protocol, hostname } = window.location;
    if (hostname === 'xmarching.wangduoyu.online')
      return 'https://xmarching-admin.wangduoyu.online';
    if (hostname === 'localhost' || hostname === '127.0.0.1')
      return `${protocol}//${hostname}:3002`;
    return `${protocol}//${hostname.replace(/^www\./, '').replace(/^([^.]+)/, '$1-admin')}`;
  }
  return 'https://xmarching-admin.wangduoyu.online';
}

const noopSubscribe = () => () => {};
const defaultAdminHref = () => 'https://xmarching-admin.wangduoyu.online';

export function useAdminHref(): string {
  return useSyncExternalStore(noopSubscribe, adminHref, defaultAdminHref);
}
