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
import { ecosystemCatalog } from '@xmarching/api-types/ecosystem';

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

/**
 * 被规则挡住（POLICY_DENIED）时服务端给的 details.reason → 给人看的说明。
 * 来源：server/src 里带 reason 的 POLICY_DENIED（B13 盘点，2026-12-10）。
 */
export const POLICY_REASON_TEXT: Record<string, string> = {
  QUIET_HOURS: '现在是休息时段，晚点再发。',
  GUARDIAN_CONSENT_REQUIRED: '这项操作需要家长同意。',
  ORG_CONTACT_MINOR: '机构账号不能和未成年人私聊。',
  FORWARD_DISABLED: '这个频道不允许转发。',
  CREATOR_VERIFICATION_REQUIRED: '需要先通过创作者认证，才能上架或修改作品。',
  ASSESSMENT_DISABLED: '这项测评目前没有对你开放，可能来自平台、学校或家长的设置。',
  ASSESSMENT_CONSENT_REQUIRED: '第一次使用这项测评前，需要先同意测评说明。',
  INQUIRY_WINDOW_CLOSED: '现在不在成绩问询的提交时间内。',
  TEAM_NOT_PUBLISHED: '乐团主页还没有公开，公开后才能发布机会。',
  ORGANIZATION_PAYOUT_REQUIRED: '目前只能结算给机构，个人服务方暂不支持平台结算。',
  INDIVIDUAL_PROVIDER_FEE_UNCONFIGURED: '平台还没有设置个人服务方的费率，暂时不能以个人身份接单。',
  'An ancestor has locked this policy':
    '上一级（平台、学校或乐团）已经锁定了这项设置，这里改不了。',
};

/** 规则可以由哪几层设置（与后台“分层设置”一致） */
const POLICY_LAYER: Record<string, string> = {
  PLATFORM: '平台',
  REGION: '地区',
  SCHOOL: '学校',
  TEAM: '乐团',
  PARENT: '家长',
  USER: '你自己',
};

/** 没有具体原因的 POLICY_DENIED 的说明 */
export const POLICY_DENIED_FALLBACK =
  '这项操作被当前的范围设置限制了，可能来自平台、学校或乐团的设置。有疑问可以问老师。';

/** 其他“有原因”的错误码：不再一律说“没有权限” */
const CODE_TEXT: Record<string, string> = {
  PROFILE_INCOMPLETE: '请先补充真实姓名。',
  CONSENT_REQUIRED: '需要先同意最新版本的用户协议，才能继续。',
  MINOR_CONSENT_REQUIRED: '未成年人需要先绑定家长，并取得家长同意。',
  GUARDIAN_CONSENT_REQUIRED: '这项操作需要家长同意。',
  UPSTREAM_UNAVAILABLE: '合作方的服务暂时连不上，请稍后再试。',
};

function policyDetails(error: ApiError): { reason?: string; key?: string } {
  const d = error.details;
  return d && typeof d === 'object' ? (d as { reason?: string; key?: string }) : {};
}

/** POLICY_DENIED 的说明：先看 reason，再看规则键（显示规则中文名与可设置的层级），都没有就说范围设置 */
function policyDeniedText(error: ApiError): string {
  const { reason, key } = policyDetails(error);
  if (reason && POLICY_REASON_TEXT[reason]) return POLICY_REASON_TEXT[reason];
  const policy = key ? ecosystemCatalog.policies.find((p) => p.key === key) : undefined;
  if (policy) {
    const layers = policy.scopes.map((s) => POLICY_LAYER[s] ?? s).join('、');
    return `“${policy.label}”这项设置不允许（可以由${layers}设置）。有疑问可以问老师。`;
  }
  return POLICY_DENIED_FALLBACK;
}

/** 给人看的错误说明 */
export function errorText(error: unknown): string {
  const feature = disabledFeature(error);
  if (feature) return `“${feature}”还没对你开放（平台开关），开放后会在消息里通知你。`;
  if (error instanceof ApiError) {
    if (error.code === 'NETWORK_ERROR') return '网络不太好，请稍后再试。';
    if (error.status === 401) return '请先登录。';
    if (error.code === 'POLICY_DENIED') return policyDeniedText(error);
    if (CODE_TEXT[error.code]) return CODE_TEXT[error.code];
    if (error.status === 403) return '暂时没有权限查看。';
    if (error.status === 404) return '没有找到这项内容。';
    if (error.status === 501) return '这项功能还在开发中。';
    return error.message || '出了点问题，请稍后再试。';
  }
  return '出了点问题，请稍后再试。';
}

export interface ErrorAction {
  /** 学堂内已有页面（不含 /learn 前缀，交给 next/link） */
  href: string;
  label: string;
}

/** 出错后能去哪儿处理：只链到已有页面；没有合适的下一步就返回 null */
export function errorAction(error: unknown): ErrorAction | null {
  if (!(error instanceof ApiError)) return null;
  const guardian = { href: '/me', label: '去绑定家长' };
  if (error.code === 'GUARDIAN_CONSENT_REQUIRED' || error.code === 'MINOR_CONSENT_REQUIRED')
    return guardian;
  if (error.code !== 'POLICY_DENIED') return null;
  const { reason } = policyDetails(error);
  if (reason === 'GUARDIAN_CONSENT_REQUIRED') return guardian;
  // 有具体原因的（休息时段、创作者认证、结算方式等）与范围设置无关，不给链接
  if (reason && POLICY_REASON_TEXT[reason]) return null;
  return { href: '/me/privacy', label: '查看范围设置' };
}

/** 账号已停用或不存在时，服务端在名字处统一给这几个字（直播的主讲、助教，版主看到的发布人） */
export const DISABLED_NAME = '已停用用户';
