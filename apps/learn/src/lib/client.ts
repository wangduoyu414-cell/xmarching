/**
 * 浏览器端调用接口：同源 /api（线上由网关转发，本机由 next.config 转发）。
 * 和官网共用 @xmarching/api-types 的客户端和类型，写请求的 X-Requested-With 与官网相同。
 */
import {
  ApiError,
  createApiClient,
  unwrap,
  type Payload,
  type ResponseData,
} from '@xmarching/api-types';

export const api = createApiClient({ app: 'web' });

api.use({
  onRequest({ request }) {
    request.headers.set('Accept-Language', 'zh-CN');
    return request;
  },
});

export type Me = ResponseData<'/api/v1/me', 'get'>;
export type Persona = ResponseData<'/api/v1/me/personas', 'get'>[number];
export type PersonaKind = Persona['persona'];
export type TabItem = ResponseData<'/api/v1/tab-config', 'get'>['tabs'][number];
export type CourseCard = ResponseData<'/api/v1/courses', 'get'>['items'][number];
export type CourseDetail = ResponseData<'/api/v1/courses/{slug}', 'get'>;
export type LessonItem = CourseDetail['lessons'][number];
export type CourseStage = ResponseData<'/api/v1/courses/{id}/stages', 'get'>[number];
export type Lesson = ResponseData<'/api/v1/lessons/{id}', 'get'>;
export type LessonPlay = ResponseData<'/api/v1/lessons/{id}/play', 'post'>;
export type MyCourse = ResponseData<'/api/v1/me/learning', 'get'>[number];

/** 写操作的幂等键：同一次提交重试时不会重复创建 */
export function idempotencyKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function isUnauthenticated(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

let refreshing: Promise<boolean> | null = null;

/** 访问令牌过期时用刷新 Cookie 换新的；同一时间只发一次 */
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
    if (
      error instanceof ApiError &&
      error.status === 401 &&
      error.code === 'UNAUTHENTICATED' &&
      (await refreshSession())
    )
      return unwrap(send());
    throw error;
  }
}

/** 平台功能开关的名称（与后台“开关中心”一致） */
const FEATURE_LABELS: Record<string, string> = {
  identity: '身份',
  policies: '分层设置',
  schools: '学校与入团',
  graph: '社区档案',
  claims: '认证与认领',
  learning: '学堂课程',
  community: '社区',
  organizations: '机构中心',
  gear: '装备库',
  matching: '需求与机会',
  live: '直播',
  im: '频道与聊天',
  companion: 'AI 伴学',
  season: '赛季运营',
  market: '创作者市场',
  knowledge: '知识卡与专题',
  yearbook: '年鉴与年度回顾',
};

/** 被功能开关挡住时，说明是哪一项（10 号计划 §3.9“无权限要说明是哪一层的开关决定的”） */
export function disabledFeature(error: unknown): string | null {
  if (!(error instanceof ApiError) || error.code !== 'FEATURE_DISABLED') return null;
  const key = (error.details as { feature?: string } | undefined)?.feature ?? '';
  return FEATURE_LABELS[key] ?? (key || '这项功能');
}

/** 给人看的错误说明 */
export function errorText(error: unknown): string {
  const feature = disabledFeature(error);
  if (feature) return `“${feature}”还没对你开放（平台开关），开放后会在消息里通知你。`;
  if (error instanceof ApiError) {
    if (error.code === 'NETWORK_ERROR') return '网络不太好，请稍后再试。';
    if (error.status === 401) return '请先登录。';
    if (error.status === 403) return '暂时没有权限查看。';
    if (error.status === 404) return '没有找到这项内容。';
    if (error.status === 501) return '这项功能还在开发中。';
    return error.message || '出了点问题，请稍后再试。';
  }
  return '出了点问题，请稍后再试。';
}
