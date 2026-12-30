import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { getCaptchaTicket } from './captcha';
import { api, call, isUnauthenticated, type Country, type Me } from './client';

/**
 * 登录 Cookie 是 HttpOnly 的，前端读不到。用本地标记记住“登录过”，
 * 没有标记的访客不再每个页面都请求一次 /me（必然 401）。
 */
const HINT_KEY = 'xm_signed_in';
// 已登录账号切换时，'1' 不变。另发一次性版本号，不在本地存账号或凭证。
const REVISION_KEY = 'xm_session_revision';
const listeners = new Set<() => void>();
let memoryHint = '';

function readHint(): string {
  try {
    if (localStorage.getItem(HINT_KEY) !== '1') return '';
    return localStorage.getItem(REVISION_KEY) || '1';
  } catch {
    return memoryHint;
  }
}

function subscribeHint(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setSignedInHint(on: boolean, explicit = false) {
  memoryHint = on
    ? explicit
      ? crypto.getRandomValues(new Uint32Array(4)).join('-')
      : readHint() || '1'
    : '';
  try {
    if (explicit && on) localStorage.setItem(REVISION_KEY, memoryHint);
    if (on) localStorage.setItem(HINT_KEY, '1');
    else localStorage.removeItem(HINT_KEY);
    if (explicit && !on) localStorage.removeItem(REVISION_KEY);
  } catch {
    // 存不了也不影响登录本身
  }
  listeners.forEach((listener) => listener());
}

export const ME_KEY = ['me'] as const;

export function accountTask(client: QueryClient, userId: string) {
  const revision = readHint();
  const controller = new AbortController();
  const { signal } = controller;
  const check = () => {
    if (revision !== readHint() || client.getQueryData<Me | null>(ME_KEY)?.id !== userId)
      controller.abort();
  };
  const stopHint = subscribeHint(check);
  const stopQuery = client.getQueryCache().subscribe(({ query }) => {
    if (query.queryKey[0] === ME_KEY[0]) check();
  });
  signal.addEventListener(
    'abort',
    () => {
      stopHint();
      stopQuery();
    },
    { once: true },
  );
  return {
    signal,
    assertCurrent() {
      check();
      signal.throwIfAborted();
    },
    dispose: () => controller.abort(),
  };
}

/** 切换账号或离开页面时中止尚未结束的上传和收件信息核对。 */
export function useAccountTask(userId?: string) {
  const client = useQueryClient();
  const current = useRef<ReturnType<typeof accountTask> | null>(null);
  const revision = useSyncExternalStore(subscribeHint, readHint, () => '');
  useEffect(() => {
    if (!userId) return;
    const task = accountTask(client, userId);
    current.current = task;
    return () => {
      current.current = null;
      task.dispose();
    };
  }, [client, userId, revision]);
  return () => {
    const task = current.current;
    if (!task) throw new DOMException('Session ended', 'AbortError');
    task.assertCurrent();
    return task;
  };
}

function clearPersonalQueries(client: QueryClient) {
  client.removeQueries({
    predicate: (q) => q.queryKey[0] !== ME_KEY[0] && q.queryKey[0] !== 'countries',
  });
}

function replaceSession(client: QueryClient, me: Me | null) {
  void client.cancelQueries({ queryKey: ME_KEY, exact: true });
  clearPersonalQueries(client);
  client.setQueryData(ME_KEY, me);
}

/** 每个页面只监听一次。其他标签换号时先撤掉旧身份，再用当前 Cookie 获取新身份。 */
export function watchSession(client: QueryClient) {
  let previous = readHint();
  const unsubscribe = subscribeHint(() => {
    previous = readHint();
  });
  const sync = () => {
    const next = readHint();
    if (previous === next) return;
    previous = next;
    if (next) {
      clearPersonalQueries(client);
      void client.resetQueries({ queryKey: ME_KEY, exact: true });
    } else replaceSession(client, null);
    listeners.forEach((listener) => listener());
  };
  const storage = (event: StorageEvent) => {
    if (event.key === null || event.key === HINT_KEY || event.key === REVISION_KEY) sync();
  };
  window.addEventListener('storage', storage);
  window.addEventListener('pageshow', sync);
  return () => {
    unsubscribe();
    window.removeEventListener('storage', storage);
    window.removeEventListener('pageshow', sync);
  };
}

async function fetchMe(queryClient: QueryClient, signal: AbortSignal): Promise<Me | null> {
  const version = readHint();
  try {
    const me = await call(() => api.GET('/api/v1/me', { signal, cache: 'no-store' }));
    signal.throwIfAborted();
    if (version !== readHint()) throw new Error('Session changed');
    const previous = queryClient.getQueryData<Me | null>(ME_KEY);
    if (previous?.id !== me.id) clearPersonalQueries(queryClient);
    setSignedInHint(true);
    return me;
  } catch (error) {
    if (!signal.aborted && version === readHint() && isUnauthenticated(error)) {
      clearPersonalQueries(queryClient);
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
export function useMe({
  required = false,
  verifyOnFocus = false,
}: { required?: boolean; verifyOnFocus?: boolean } = {}) {
  const queryClient = useQueryClient();
  const hinted = !!useSyncExternalStore(subscribeHint, readHint, () => '');
  const enabled = hinted || required;
  const query = useQuery({
    queryKey: ME_KEY,
    queryFn: ({ signal }) => fetchMe(queryClient, signal),
    enabled,
    staleTime: required && !hinted ? 0 : 60_000,
    refetchOnWindowFocus: verifyOnFocus ? 'always' : false,
    retry: false,
  });
  return {
    me: enabled && query.isSuccess && !(verifyOnFocus && query.isFetching) ? query.data : null,
    loading: enabled && query.isLoading,
    error: enabled ? query.error : null,
    isFetching: enabled && query.isFetching,
    refetch: query.refetch,
  };
}

export function useSession() {
  const queryClient = useQueryClient();

  const signedIn = useCallback(
    (me: Me) => {
      replaceSession(queryClient, me);
      setSignedInHint(true, true);
    },
    [queryClient],
  );

  /** 退出、换绑、注销后：清掉本地登录状态和个人数据缓存 */
  const signedOut = useCallback(() => {
    replaceSession(queryClient, null);
    setSignedInHint(false, true);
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
