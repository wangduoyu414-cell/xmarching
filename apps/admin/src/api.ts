import { QueryClient } from '@tanstack/react-query';
import {
  ApiError,
  createApiClient,
  unwrap,
  type Payload,
  type ResponseData,
} from '@xmarching/api-types';
import { getLocale } from './i18n';

export type AdminMe = ResponseData<'/api/admin/v1/auth/me', 'get'>;
export type AdminListItem = ResponseData<'/api/admin/v1/admins', 'get'>['items'][number];
export type AdminDetail = ResponseData<'/api/admin/v1/admins/{id}', 'get'>;
export type Role = ResponseData<'/api/admin/v1/roles/{id}', 'get'>;
export type AuditLog = ResponseData<'/api/admin/v1/audit-logs', 'get'>['items'][number];
export type MembershipItem = ResponseData<'/api/admin/v1/memberships', 'get'>['items'][number];
export type MembershipDetail = ResponseData<'/api/admin/v1/memberships/{id}', 'get'>;
export type MembershipStatus = MembershipItem['status'];
export type MembershipLevel = ResponseData<
  '/api/admin/v1/membership-levels',
  'get'
>['items'][number];

/** 同源请求：开发时由 Vite、生产时由 Nginx 把 /api 转发给后端 */
export const client = createApiClient({ app: 'admin' });

client.use({
  onRequest({ request }) {
    request.headers.set('Accept-Language', getLocale());
    return request;
  },
});

let refreshing: Promise<boolean> | null = null;

/** 用刷新 Cookie 换新的访问令牌；同一时间只发一次 */
function refreshSession(): Promise<boolean> {
  refreshing ??= unwrap(client.POST('/api/admin/v1/auth/refresh'))
    .then(
      () => true,
      () => false,
    )
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

function waitForSession(signal?: AbortSignal) {
  signal?.throwIfAborted();
  const session = refreshSession();
  if (!signal) return session;
  return new Promise<boolean>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    void session.then((refreshed) => {
      signal.removeEventListener('abort', abort);
      resolve(refreshed);
    });
  });
}

type Send<D> = () => Promise<{ data?: D; error?: unknown; response: Response }>;

/**
 * 调用接口并去掉外层 { data }。访问令牌过期（401 UNAUTHENTICATED）时先刷新一次再重试；
 * 刷新也失败就把错误抛给调用方，由登录态逻辑跳回登录页。
 */
export async function call<D>(send: Send<D>, signal?: AbortSignal): Promise<Payload<D>> {
  try {
    return await unwrap(send());
  } catch (error) {
    if (isUnauthenticated(error) && (await waitForSession(signal))) {
      signal?.throwIfAborted();
      return unwrap(send());
    }
    throw error;
  }
}

export function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401 && error.code === 'UNAUTHENTICATED';
}

export const createAdminQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
        refetchOnWindowFocus: false,
      },
    },
  });

// Only the session lives outside the account-specific business cache.
export const queryClient = createAdminQueryClient();

/** 列表接口一页最多 100 条（协作文档 §5.2）；角色、管理员下拉框都在这个范围内 */
export const MAX_PAGE_SIZE = 100;

/**
 * 下载后台导出的 Excel（接口直接返回文件，不是 JSON）。
 * 同源请求带上登录 Cookie；出错时按统一错误格式抛出 ApiError。
 */
export async function downloadExport(
  path: string,
  query: Record<string, unknown>,
  fileName: string,
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  const send = () =>
    fetch(`${path}?${params}`, {
      credentials: 'include',
      headers: { 'X-Requested-With': 'xmarching-admin', 'Accept-Language': getLocale() },
    });
  let response = await send();
  if (response.status === 401 && (await refreshSession())) response = await send();
  if (!response.ok)
    throw ApiError.fromResponse(response, await response.json().catch(() => undefined));
  const url = URL.createObjectURL(await response.blob());
  const link = Object.assign(document.createElement('a'), { href: url, download: fileName });
  link.click();
  URL.revokeObjectURL(url);
}
