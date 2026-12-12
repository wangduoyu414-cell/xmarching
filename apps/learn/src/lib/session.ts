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
    // 学堂遵循服务端的未满 18 周岁业务规则，官网保留注册声明年龄口径。
    return { ...me, isMinor: me.policyMinor ?? me.isMinor };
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

/** 顶栏只保留完成该页操作所需的查询参数，不转发任意 URL 或令牌。 */
export function loginReturnPath(path: string, query: Pick<URLSearchParams, 'get'>) {
  const keys: Record<string, string[]> = {
    '/children/bind': ['child', 'code'],
    '/opportunities': ['apply', 'opportunityId', 'tab'],
    '/messages': ['tab', 'chat'],
  };
  const kept = new URLSearchParams();
  for (const key of keys[path] ?? []) {
    const value = query.get(key);
    if (value) kept.set(key, value);
  }
  return kept.size ? path + '?' + kept.toString() : path;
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

const noopSubscribe = () => () => {};
