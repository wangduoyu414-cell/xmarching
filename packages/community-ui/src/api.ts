'use client';

import { ApiError, createApiClient, unwrap, type Payload } from '@xmarching/api-types';

export const communityApi = createApiClient({ app: 'web' });

communityApi.use({
  onRequest({ request }) {
    const lang = (typeof document !== 'undefined' && document.documentElement.lang) || 'zh-CN';
    request.headers.set('Accept-Language', lang);
    return request;
  },
});

/** 写操作 UUID v4 幂等键 */
export function communityIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

let refreshing: Promise<boolean> | null = null;

function refreshSession(): Promise<boolean> {
  refreshing ??= unwrap(communityApi.POST('/api/v1/auth/refresh'))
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

export async function communityCall<D>(send: Send<D>): Promise<Payload<D>> {
  try {
    return await unwrap(send());
  } catch (error) {
    if (
      error instanceof ApiError &&
      error.status === 401 &&
      error.code === 'UNAUTHENTICATED' &&
      (await refreshSession())
    ) {
      return unwrap(send());
    }
    throw error;
  }
}

const LAYER_LABEL: Record<string, string> = {
  PLATFORM: '平台',
  REGION: '地区',
  SCHOOL: '学校',
  TEAM: '乐团',
  CHANNEL: '频道',
  PARENT: '家长',
  USER: '个人',
};

const FEATURE_LABEL: Record<string, string> = {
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
  commercial: '商业合作',
  cloudBand: '云乐团',
};

export interface ErrorLabels {
  posterBusy?: (seconds: number) => string;
  unauthenticated?: string;
  guardianRequired?: string;
  minorRestricted?: string;
  policyDenied?: string;
  featureDisabled?: (feature: string) => string;
  network?: string;
  fallback?: string;
}

/** 统一可读错误说明：区分海报排队 503、功能开关、策略层拦截与家长同意 */
export function communityErrorText(error: unknown, labels: ErrorLabels = {}): string {
  if (error instanceof ApiError) {
    const details = (error.details ?? {}) as {
      reason?: string;
      feature?: string;
      key?: string;
      scopeType?: string;
      layer?: string;
    };
    if (error.status === 503 && details.reason === 'POSTER_BUSY') {
      const wait = error.retryAfter ?? 5;
      return labels.posterBusy
        ? labels.posterBusy(wait)
        : `海报正在排队生成，请约 ${wait} 秒后重试。`;
    }
    if (error.code === 'FEATURE_DISABLED') {
      const name = FEATURE_LABEL[details.feature ?? ''] ?? (details.feature || '这项功能');
      return labels.featureDisabled
        ? labels.featureDisabled(name)
        : `“${name}”暂未开放（平台开关）。`;
    }
    if (error.code === 'GUARDIAN_CONSENT_REQUIRED') {
      return labels.guardianRequired ?? '这项操作需要先获得家长同意。';
    }
    if (error.code === 'MINOR_RESTRICTED') {
      return labels.minorRestricted ?? '当前账号受未成年人保护规则限制，无法执行此操作。';
    }
    if (error.code === 'POLICY_DENIED') {
      const layer = details.scopeType || details.layer;
      if (layer && LAYER_LABEL[layer]) {
        return (
          labels.policyDenied ??
          `当前操作受${LAYER_LABEL[layer]}层开关限制${details.key ? `（${details.key}）` : ''}。`
        );
      }
      return labels.policyDenied ?? (error.message || '当前开关设置不允许此操作。');
    }
    if (error.status === 401) {
      return labels.unauthenticated ?? '请先登录后再操作。';
    }
    if (error.code === 'NETWORK_ERROR') {
      return labels.network ?? '网络不太稳定，请稍后再试。';
    }
    return error.message || labels.fallback || '操作没有成功，请稍后再试。';
  }
  return labels.fallback ?? '操作没有成功，请稍后再试。';
}
