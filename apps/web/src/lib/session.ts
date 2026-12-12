import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { useCallback, useSyncExternalStore } from 'react';
import { getCaptchaTicket } from './captcha';
import { api, call, isUnauthenticated, type Country, type Me } from './client';

/**
 * 登录 Cookie 是 HttpOnly 的，前端读不到。用本地标记记住“登录过”，
 * 没有标记的访客不再每个页面都请求一次 /me（必然 401）。
 */
const HINT_KEY = 'xm_signed_in';
const listeners = new Set<() => void>();

function readHint(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function subscribeHint(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === HINT_KEY) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function setSignedInHint(on: boolean) {
  try {
    if (on) localStorage.setItem(HINT_KEY, '1');
    else localStorage.removeItem(HINT_KEY);
  } catch {
    // 存不了也不影响登录本身
  }
  listeners.forEach((listener) => listener());
}

export const ME_KEY = ['me'] as const;

async function fetchMe(queryClient: ReturnType<typeof useQueryClient>): Promise<Me | null> {
  try {
    const me = await call(() => api.GET('/api/v1/me'));
    const previous = queryClient.getQueryData<Me | null>(ME_KEY);
    if (previous?.id !== me.id)
      queryClient.removeQueries({
        predicate: (q) => q.queryKey[0] !== ME_KEY[0] && q.queryKey[0] !== 'countries',
      });
    setSignedInHint(true);
    return me;
  } catch (error) {
    if (isUnauthenticated(error)) {
      queryClient.removeQueries({
        predicate: (q) => q.queryKey[0] !== ME_KEY[0] && q.queryKey[0] !== 'countries',
      });
      setSignedInHint(false);
      return null;
    }
    throw error;
  }
}

/**
 * 当前用户，未登录为 null。
 * required：需要登录的页面不看本地标记，一定向后端确认一次。
 */
export function useMe({ required = false }: { required?: boolean } = {}) {
  const queryClient = useQueryClient();
  const hinted = useSyncExternalStore(subscribeHint, readHint, () => false);
  const query = useQuery({
    queryKey: ME_KEY,
    queryFn: () => fetchMe(queryClient),
    enabled: hinted || required,
    staleTime: 60_000,
    retry: false,
  });
  return { me: query.data ?? null, loading: query.isLoading, refetch: query.refetch };
}

export function useSession() {
  const queryClient = useQueryClient();

  const signedIn = useCallback(
    (me: Me) => {
      queryClient.removeQueries({
        predicate: (q) => q.queryKey[0] !== ME_KEY[0] && q.queryKey[0] !== 'countries',
      });
      queryClient.setQueryData(ME_KEY, me);
      setSignedInHint(true);
    },
    [queryClient],
  );

  /** 退出、换绑、注销后：清掉本地登录状态和个人数据缓存 */
  const signedOut = useCallback(() => {
    setSignedInHint(false);
    queryClient.setQueryData(ME_KEY, null);
    queryClient.removeQueries({
      predicate: (query) => query.queryKey[0] !== ME_KEY[0] && query.queryKey[0] !== 'countries',
    });
  }, [queryClient]);

  const logout = useCallback(async () => {
    try {
      await call(() => api.POST('/api/v1/auth/logout'));
    } catch {
      // 会话可能已经失效，照样清掉本地状态
    } finally {
      signedOut();
    }
  }, [signedOut]);

  return { signedIn, signedOut, logout };
}

/** 国家/地区与电话区号（名称涉及合规，一律用后端返回的，协作文档 §5.4） */
export function useCountries(): Country[] {
  const locale = useLocale();
  const query = useQuery({
    queryKey: ['countries', locale],
    queryFn: () =>
      call(() => api.GET('/api/v1/countries', { params: { query: { lang: locale } } })),
    staleTime: Infinity,
  });
  return query.data ?? [];
}

export type CodeScene =
  | 'BIND'
  | 'LOGIN'
  | 'REGISTER'
  | 'GUARDIAN_REGISTER'
  | 'GUARDIAN_RESET'
  | 'RESET_PASSWORD'
  | 'VERIFY_OLD'
  | 'VERIFY_NEW'
  | 'VERIFY_CONTACT'
  | 'DELETE_ACCOUNT';

export interface PhoneValue {
  countryCode: string;
  number: string;
}

/** 发送验证码，返回需要等待的秒数（04 文档 §1.1） */
export async function sendCode(input: {
  channel: 'SMS' | 'EMAIL';
  scene: CodeScene;
  username?: string;
  phone?: PhoneValue;
  email?: string;
}): Promise<number> {
  const captchaTicket = await getCaptchaTicket('sendCode');
  const result = await call(() =>
    api.POST('/api/v1/auth/codes', { body: { ...input, captchaTicket } }),
  );
  return result.cooldownSeconds;
}
