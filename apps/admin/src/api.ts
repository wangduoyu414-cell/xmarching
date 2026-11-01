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

type Send<D> = () => Promise<{ data?: D; error?: unknown; response: Response }>;

/**
 * 调用接口并去掉外层 { data }。访问令牌过期（401 UNAUTHENTICATED）时先刷新一次再重试；
 * 刷新也失败就把错误抛给调用方，由登录态逻辑跳回登录页。
 */
export async function call<D>(send: Send<D>): Promise<Payload<D>> {
  try {
    return await unwrap(send());
  } catch (error) {
    if (isUnauthenticated(error) && (await refreshSession())) return unwrap(send());
    throw error;
  }
}

export function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401 && error.code === 'UNAUTHENTICATED';
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
      refetchOnWindowFocus: false,
    },
  },
});

/** 列表接口一页最多 100 条（协作文档 §5.2）；角色、管理员下拉框都在这个范围内 */
export const MAX_PAGE_SIZE = 100;
