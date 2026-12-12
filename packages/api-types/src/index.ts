import createClient from 'openapi-fetch';
import type { components, paths } from './schema';

export type { components, paths };
export type Schemas = components['schemas'];
export type ErrorBody = Schemas['ErrorResponseDto'];
/** 后端错误码（协作文档 §5.3）；NETWORK_ERROR 表示请求没有到达服务端或没有可解析的响应 */
export type ErrorCode = ErrorBody['error']['code'] | 'NETWORK_ERROR';

export type AppName = 'web' | 'admin';

type JsonBody<R> = R extends { content: { 'application/json': infer B } } ? B : never;
type SuccessBody<Op> = Op extends { responses: infer R }
  ? JsonBody<R[keyof R & (200 | 201)]>
  : never;

/**
 * 接口成功响应 { data } 里的数据类型，按路径和方法取。
 * 不直接用 components.schemas 的名字：那是后端 DTO 类名，重构时可能变。
 */
export type ResponseData<
  P extends keyof paths,
  M extends keyof paths[P] & ('get' | 'post' | 'put' | 'patch' | 'delete'),
> = SuccessBody<paths[P][M]> extends { data: infer T } ? T : never;

/** 创建带类型的请求客户端。写请求需要的 X-Requested-With 在这里统一加上（协作文档 §5.7）。 */
export function createApiClient(options: { app: AppName; baseUrl?: string; fetch?: typeof fetch }) {
  return createClient<paths>({
    baseUrl: options.baseUrl ?? '',
    credentials: 'include',
    fetch: options.fetch,
    headers: { 'X-Requested-With': options.app === 'admin' ? 'xmarching-admin' : 'xmarching-web' },
  });
}

export type ApiClient = ReturnType<typeof createApiClient>;
export { memberTaskSources, memberPractice, memberDisplayName } from './member-tasks';
export {
  intakeBlock,
  intakeMessage,
  type IntakeStatus,
  type IntakeIntent,
  type IntakeBlock,
  type IntakeBusiness,
} from './intake';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
    readonly requestId?: string,
    /** 429 等响应的 Retry-After 头：还需等待的秒数 */
    readonly retryAfter?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  static fromResponse(response: Response, body: unknown): ApiError {
    const error = (body as Partial<ErrorBody> | undefined)?.error;
    const requestId =
      (body as Partial<ErrorBody> | undefined)?.requestId ??
      response.headers.get('X-Request-Id') ??
      undefined;
    const retryAfter = Number(response.headers.get('Retry-After')) || undefined;
    return new ApiError(
      response.status,
      error?.code ?? 'INTERNAL_ERROR',
      error?.message ?? response.statusText,
      error?.details,
      requestId,
      retryAfter,
    );
  }
}

type FetchResult<D> = { data?: D; error?: unknown; response: Response };
/** 成功响应的外层是 { data: T }；204 没有响应体 */
export type Payload<D> = D extends { data: infer T } ? T : undefined;

/** 去掉 { data } 外层；失败时抛出 ApiError。 */
export async function unwrap<D>(request: Promise<FetchResult<D>>): Promise<Payload<D>> {
  let result: FetchResult<D>;
  try {
    result = await request;
  } catch (cause) {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      cause instanceof Error ? cause.message : 'Network error',
    );
  }
  const { data, error, response } = result;
  if (error !== undefined || !response.ok) throw ApiError.fromResponse(response, error);
  const body = data as unknown;
  return (body && typeof body === 'object' && 'data' in body ? body.data : undefined) as Payload<D>;
}
