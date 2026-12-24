import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useSyncExternalStore,
} from 'react';
import { api, call, isUnauthenticated, type Me } from './client';
import { TEACH_TAB_KEYS } from './teach';

/**
 * 当前用户，未登录为 null。学堂是会员端，每次进入都向后端确认一次登录状态。
 * 官网用本地标记 xm_signed_in 记住“登录过”，这里顺手同步，官网页头据此决定要不要请求 /me。
 */
const HINT_KEY = 'xm_signed_in';
const REVISION_KEY = 'xm_session_revision';
const ME_KEY = ['me'] as const;
export const SessionPaused = createContext(false);
export type SessionHold = 'checking' | 'failed' | null;

/** 会话被锁定时释放正在使用的采集设备，不卸载已完成的本地草稿。 */
export function useSessionPause(release: () => void) {
  const paused = useContext(SessionPaused);
  const onPause = useEffectEvent(release);
  useEffect(() => {
    if (paused) onPause();
  }, [paused]);
}

function sessionHint() {
  try {
    return localStorage.getItem(HINT_KEY) === '1' ? localStorage.getItem(REVISION_KEY) || '1' : '';
  } catch {
    return '';
  }
}

function setSignedInHint(on: boolean, logout = false) {
  try {
    if (on) localStorage.setItem(HINT_KEY, '1');
    else localStorage.removeItem(HINT_KEY);
    if (logout) localStorage.removeItem(REVISION_KEY);
  } catch {
    // 存不了也不影响登录本身
  }
}

async function fetchMe({ signal }: { signal: AbortSignal }): Promise<Me | null> {
  const before = sessionHint();
  try {
    const me = await call(() => api.GET('/api/v1/me', { signal, cache: 'no-store' }));
    signal.throwIfAborted();
    if (before !== sessionHint()) throw new Error('登录状态已变化，请重新核对。');
    setSignedInHint(true);
    // 学堂遵循服务端的未满 18 周岁业务规则，官网保留注册声明年龄口径。
    return { ...me, isMinor: me.policyMinor ?? me.isMinor };
  } catch (error) {
    if (!signal.aborted && before === sessionHint() && isUnauthenticated(error)) {
      setSignedInHint(false);
      return null;
    }
    throw error;
  }
}

// 网络断开时也要立即得到失败结果，不能让前台核验无限停在 paused。
const meQuery = {
  queryKey: ME_KEY,
  queryFn: fetchMe,
  networkMode: 'always',
  retry: false,
} as const;

export function useMe() {
  const query = useQuery({ ...meQuery, staleTime: 60_000 });
  // 后台重查失败时保留上一次确认的身份。Providers 统一遮蔽并锁定页面，编辑器不能卸载。
  return {
    me: query.data ?? null,
    loading: query.isPending,
    error: query.data ? null : query.error,
  };
}

export function verifySession(client: QueryClient) {
  return client.fetchQuery({ ...meQuery, staleTime: 0 }).catch(() => {
    // 由 watchSession 接收查询结果。首次加载失败仍由 useMe 呈现。
  });
}

/** 切号先锁定，确认更换身份后才清缓存。不同端口回前台时只读本人，不重领播放凭证。 */
export function watchSession(
  client: QueryClient,
  onChange: () => void,
  hold: (state: SessionHold) => void,
) {
  let hint = sessionHint();
  let previous = client.getQueryData<Me | null>(ME_KEY);
  const unsubscribe = client.getQueryCache().subscribe((event) => {
    if (
      event.type !== 'updated' ||
      event.query.queryKey[0] !== 'me' ||
      event.query.queryKey.length !== 1
    )
      return;
    if (event.action.type === 'error' && previous) hold('failed');
    if (event.action.type !== 'success') return;
    const current = client.getQueryData<Me | null>(ME_KEY);
    hint = sessionHint();
    hold(null);
    const changed = previous !== undefined && previous?.id !== current?.id;
    previous = current;
    if (!changed) return;
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
    client.getMutationCache().clear();
    onChange();
  });
  const sync = (foreground: boolean) => {
    const next = sessionHint();
    if (next !== hint) {
      hint = next;
      void client.cancelQueries({ queryKey: ME_KEY, exact: true });
      if (!next) {
        client.setQueryData(ME_KEY, null);
        return;
      }
      if (previous) hold('checking');
    } else if (!foreground) return;
    if (document.visibilityState === 'hidden') return;
    void verifySession(client);
  };
  const storage = (e: StorageEvent) => {
    if (e.key === null || e.key === HINT_KEY || e.key === REVISION_KEY) sync(false);
  };
  const foreground = () => sync(true);
  const restore = (e: PageTransitionEvent) => {
    if (e.persisted) foreground();
  };
  window.addEventListener('storage', storage);
  window.addEventListener('focus', foreground);
  window.addEventListener('pageshow', restore);
  document.addEventListener('visibilitychange', foreground);
  return () => {
    unsubscribe();
    window.removeEventListener('storage', storage);
    window.removeEventListener('focus', foreground);
    window.removeEventListener('pageshow', restore);
    document.removeEventListener('visibilitychange', foreground);
  };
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
      setSignedInHint(false, true);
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
const TASK_ID = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

export function taskOrigin(query: Pick<URLSearchParams, 'getAll'>) {
  const source = query.getAll('from');
  return source.length === 1 && (source[0] === 'web-me' || source[0] === 'learn-me')
    ? source[0]
    : null;
}

export function taskOrder(value: unknown) {
  return typeof value === 'string' && TASK_ID.test(value) ? value : undefined;
}

/** 当前官网语言前缀（SSR 默认 zh-cn，客户端同步读取 NEXT_LOCALE Cookie） */
export function useSiteLocale(): string {
  return useSyncExternalStore(noopSubscribe, readSiteLocaleCookie, defaultSiteLocale);
}

/** 顶栏只保留完成该页操作所需的查询参数，不转发任意 URL 或令牌。 */
export function loginReturnPath(path: string, query: Pick<URLSearchParams, 'get' | 'getAll'>) {
  const kept = new URLSearchParams();
  const one = (key: string) => (query.getAll(key).length === 1 ? query.get(key) : null);
  const id = TASK_ID;
  const from = taskOrigin(query);
  const assignment = path.startsWith('/homework/') && id.test(path.slice('/homework/'.length));
  if (from && (assignment || path === '/me/entitlements' || path === '/messages'))
    kept.set('from', from);
  if (path === '/me/entitlements') {
    const order = taskOrder(one('order'));
    if (order) kept.set('order', order);
  } else if (assignment) {
    // Retain the original paired notification target, never a free-form comment or return URL.
    const submission = one('submissionId');
    const comment = one('commentId');
    if (submission && comment && id.test(submission) && id.test(comment)) {
      kept.set('submissionId', submission);
      kept.set('commentId', comment);
    }
  } else if (path === '/messages') {
    const tab = one('tab');
    const chat = one('chat');
    if (tab === 'chat' || tab === 'notices') kept.set('tab', tab);
    if (chat && /^(?:[cp]:)?[A-Za-z0-9_-]{1,64}$/.test(chat)) kept.set('chat', chat);
  }
  if (path === '/teach' || path === '/teach/homework/new' || path === '/teach/live/new') {
    const team = query.getAll('team');
    const camp = query.getAll('camp');
    if (team.length || camp.length) {
      const key = team.length ? 'team' : 'camp';
      const value = one(key);
      // Invalid explicit targets must remain invalid after login, never become “pick first team”.
      if ((team.length && camp.length) || !value || !id.test(value)) kept.set('team', '');
      else kept.set(key, value);
    }
    if (path === '/teach/homework/new') {
      const course = one('course');
      const lesson = one('lesson');
      if (course && /^[a-z0-9][a-z0-9_-]{0,199}$/i.test(course) && lesson && id.test(lesson)) {
        kept.set('course', course);
        kept.set('lesson', lesson);
        const set = one('set');
        const count = one('count');
        if (
          set &&
          /^[\p{L}\p{N} ._-]{1,200}$/u.test(set) &&
          count &&
          /^[1-9]\d{0,4}$/.test(count)
        ) {
          kept.set('set', set);
          kept.set('count', count);
        }
      }
    }
    if (path === '/teach') {
      const tab = one('tab');
      if (TEACH_TAB_KEYS.some((key) => key === tab)) kept.set('tab', tab!);
      const live = one('live');
      if (live && id.test(live) && tab === 'live') kept.set('live', live);
    }
  } else if (path === '/community/ask') {
    const space = one('space');
    if (space && /^[a-zA-Z0-9_-]{1,64}$/.test(space)) kept.set('space', space);
  } else if (path === '/courses') {
    if (one('level') === 'BEGINNER') kept.set('level', 'BEGINNER');
    const track = one('track');
    if (track && /^[A-Z][A-Z0-9_]{0,63}$/.test(track)) kept.set('track', track);
  } else if (/^\/lessons\/[^/]+$/.test(path)) {
    const course = one('course');
    if (course && /^[a-z0-9][a-z0-9_-]{0,199}$/i.test(course)) kept.set('course', course);
    const homework = one('homework');
    if (homework && id.test(homework)) {
      kept.set('homework', homework);
      const comment = one('comment');
      if (comment && id.test(comment)) kept.set('comment', comment);
    }
  }
  const keys: Record<string, string[]> = {
    '/children/bind': ['child', 'code'],
    '/opportunities': ['apply', 'opportunityId', 'tab'],
  };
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
