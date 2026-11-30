import { Injectable } from '@nestjs/common';
import { Env } from '../config/env';
import { AliyunSafety } from './aliyun-safety';
import { DashscopeClinic } from './dashscope-clinic';
import { BizException } from '../common/errors/biz.exception';

export interface ContentSafetyProvider {
  inspect(input: {
    requestId: string;
    text: string;
    imageIds: string[];
    attachments?: { fileId: string; kind: string }[];
  }): Promise<{
    provider: string;
    verdict: 'PASS' | 'REVIEW' | 'BLOCK';
    reason: string;
    pending?: boolean;
  }>;
}
export interface ClinicDraftProvider {
  draft(input: {
    requestId: string;
    workId: string;
    questions: string;
    anchors: { startMs: number; endMs?: number }[];
    video?: { url: string; durationSec: number };
  }): Promise<{
    provider: string;
    generatedAt: string;
    points: { anchor: { startMs: number; endMs?: number }; body: string }[];
  }>;
}
@Injectable()
export class CommunityProviders {
  constructor(env: Env, safety: AliyunSafety) {
    if (env.get('CLINIC_AI_MODE') === 'DASHSCOPE')
      this.clinic = new DashscopeClinic({
        baseUrl: env.get('CLINIC_AI_BASE_URL'),
        apiKey: env.get('CLINIC_AI_API_KEY'),
        model: env.get('CLINIC_AI_MODEL'),
      });
    else if (env.get('CLINIC_AI_MODE') === 'OFF')
      this.clinic = {
        draft: async () => {
          throw new BizException('FEATURE_DISABLED', 503, { key: 'CLINIC_AI_MODE' });
        },
      };
    if (env.get('CONTENT_SAFETY_MODE') === 'ALIYUN') this.safety = safety;
    else if (env.get('CONTENT_SAFETY_MODE') === 'OFF')
      this.safety = {
        inspect: async () => ({ provider: 'OFF', verdict: 'REVIEW', reason: 'SAFETY_OFF' }),
      };
  }
  readonly clinic: ClinicDraftProvider = {
    draft: async ({ anchors }) => ({
      provider: 'MOCK',
      generatedAt: new Date().toISOString(),
      points: (anchors.length ? anchors : [{ startMs: 0 }]).map((anchor) => ({
        anchor,
        body: '模拟初评：请专家核对该时段的节拍、队形与动作；此草稿未分析真实视频。',
      })),
    }),
  };
  // The mock exercises moderation only; approval is not a real safety check.
  readonly safety: ContentSafetyProvider = {
    inspect: async ({ text }) => ({
      provider: 'MOCK',
      verdict: text.includes('[mock:block]')
        ? 'BLOCK'
        : text.includes('[mock:review]')
          ? 'REVIEW'
          : 'PASS',
      reason: 'Local simulated content safety',
    }),
  };
}
