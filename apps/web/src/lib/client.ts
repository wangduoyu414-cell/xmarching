/**
 * 浏览器端调用接口：同源 /api（开发时由 Next 转发，生产由 Nginx 转发）。
 * 只能在客户端组件里用；服务端渲染取数见 ./api.ts。
 */
import {
  ApiError,
  createApiClient,
  unwrap,
  type Payload,
  type paths,
  type ResponseData,
} from '@xmarching/api-types';

export type Me = ResponseData<'/api/v1/me', 'get'>;
export type Country = ResponseData<'/api/v1/countries', 'get'>[number];
export type ConsentReq = Me['pendingConsents'][number];
export type DeletionState = ResponseData<'/api/v1/me/deletion', 'get'>;
type AcceptConsentsBody = NonNullable<
  paths['/api/v1/me/consents']['post']['requestBody']
>['content']['application/json'];
/** 可以同意的协议 key */
export type ConsentKey = AcceptConsentsBody['items'][number]['key'];

export const api = createApiClient({ app: 'web' });

/**
 * 后端按这个语言返回名称类文字（如会员等级名称）。
 * 每次请求时读页面当前语言，不在挂载时设置：子组件的请求比外层的副作用先发出。
 */
function requestLocale(): string {
  return (typeof document !== 'undefined' && document.documentElement.lang) || 'zh-CN';
}

const DEVICE_KEY = 'xm_device_id';
/** 发送验证码按设备限频（04 文档 §1.3），没有设备号时后端跳过这一维度 */
function deviceId(): string | null {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

api.use({
  onRequest({ request }) {
    request.headers.set('Accept-Language', requestLocale());
    const id = deviceId();
    if (id) request.headers.set('X-Device-Id', id);
    return request;
  },
});

export function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401 && error.code === 'UNAUTHENTICATED';
}

let refreshing: Promise<boolean> | null = null;

/** 访问令牌 2 小时过期，用刷新 Cookie 换新的；同一时间只发一次 */
function refreshSession(): Promise<boolean> {
  refreshing ??= unwrap(api.POST('/api/v1/auth/refresh'))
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

/** 调用接口并去掉外层 { data }；登录过期时先续期一次再重试 */
export async function call<D>(send: Send<D>): Promise<Payload<D>> {
  try {
    return await unwrap(send());
  } catch (error) {
    if (isUnauthenticated(error) && (await refreshSession())) return unwrap(send());
    throw error;
  }
}
