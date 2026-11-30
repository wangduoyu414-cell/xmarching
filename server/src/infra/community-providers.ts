import { Injectable } from '@nestjs/common';
import { Env } from '../config/env';
import { AliyunSafety } from './aliyun-safety';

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
export interface DigestDeliveryProvider {
  deliver(input: { requestId: string; userId: string; notificationId: string }): Promise<{
    provider: string;
    delivered: boolean;
  }>;
}
export interface ClinicDraftProvider {
  draft(input: {
    requestId: string;
    workId: string;
    questions: string;
    anchors: { startMs: number; endMs?: number }[];
  }): Promise<{
    provider: string;
    generatedAt: string;
    points: { anchor: { startMs: number; endMs?: number }; body: string }[];
  }>;
}
@Injectable()
export class CommunityProviders {
  constructor(env: Env, safety: AliyunSafety) {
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
  // These mocks exercise the workflow only; neither safety approval nor WeChat delivery is real.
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
  readonly digest: DigestDeliveryProvider = {
    deliver: async () => ({ provider: 'MOCK', delivered: false }),
  };
}
