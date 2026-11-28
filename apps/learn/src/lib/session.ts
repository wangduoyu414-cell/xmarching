import { useQuery } from '@tanstack/react-query';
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

/** 学堂内的路径加上 /learn，给官网的登录页当回跳地址 */
export function learnPath(path: string): string {
  return '/learn' + (path === '/' ? '' : path);
}

/** 登录、注册都在官网；登录后回到学堂当前页 */
export function loginHref(path: string): string {
  return `/zh-cn/login?from=${encodeURIComponent(learnPath(path))}`;
}

/** 官网页面（简体中文） */
export function siteHref(path: string): string {
  return '/zh-cn' + path;
}
