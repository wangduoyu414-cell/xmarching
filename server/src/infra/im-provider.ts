import { Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Env } from '../config/env';
import { TencentIm } from './tencent-im';
import { BizException } from '../common/errors/biz.exception';
export interface ImProvider {
  provider: 'MOCK' | 'OFF' | 'TENCENT_IM';
  credentials(userId: string): Promise<{
    provider: 'MOCK' | 'TENCENT_IM';
    sdkAppId: string;
    userId: string;
    userSig: string;
    expiresAt: string;
  }>;
  group(spaceId: string): Promise<string>;
  deliver(input: {
    messageId: string;
    senderId: string;
    receiverId?: string;
    groupId?: string;
    silent: boolean;
    kind: string;
    text: string;
    fileId?: string;
    payloadHash: string;
  }): Promise<{ provider: string; messageId: string }>;
  recall(
    messageId: string,
    target?: { senderId: string; receiverId?: string; groupId?: string },
  ): Promise<void>;
  verifyCallback(input: {
    messageId: string;
    payloadHash: string;
    timestamp: string;
    signature: string;
  }): boolean;
  protectedPreview(input: {
    fileId: string;
    watermark: string;
    expiresAt: string;
  }): Promise<{ provider: string; previewUrl?: string; simulation?: string }>;
}
@Injectable()
export class ImProviders {
  constructor(env: Env) {
    if (env.get('IM_PROVIDER') === 'TENCENT_IM') this.im = new TencentIm(env);
    else if (env.get('IM_PROVIDER') === 'OFF') {
      const off = async (): Promise<never> => {
        throw new BizException('UPSTREAM_UNAVAILABLE', 503, { reason: 'IM_OFF' });
      };
      this.im = {
        provider: 'OFF',
        credentials: off,
        group: off,
        deliver: off,
        recall: off,
        protectedPreview: off,
        verifyCallback: () => false,
      };
    }
  }
  // This signed bridge is for the MOCK adapter. A real vendor adapter must translate and verify
  // its own callback protocol; these are deliberately not Tencent SDK credentials or signatures.
  readonly im: ImProvider = {
    provider: 'MOCK',
    credentials: async (userId) => ({
      provider: 'MOCK',
      sdkAppId: 'MOCK',
      userId,
      userSig: 'MOCK:' + userId,
      expiresAt: new Date(Date.now() + 300000).toISOString(),
    }),
    group: async (spaceId) => 'MOCK:' + spaceId,
    deliver: async ({ messageId }) => ({ provider: 'MOCK', messageId }),
    recall: async () => {},
    verifyCallback: ({ messageId, payloadHash, timestamp, signature }) => {
      const secret = process.env.IM_CALLBACK_SECRET;
      if (
        !secret ||
        secret.length < 32 ||
        !/^\d{10,13}$/.test(timestamp) ||
        !/^[a-f0-9]{64}$/.test(signature) ||
        Math.abs(Date.now() - Number(timestamp)) > 300000
      )
        return false;
      const digest = createHmac('sha256', secret)
        .update(timestamp + ':' + messageId + ':' + payloadHash)
        .digest();
      return timingSafeEqual(digest, Buffer.from(signature, 'hex'));
    },
    protectedPreview: async ({ watermark }) => ({
      provider: 'MOCK',
      simulation: '模拟保密预览；未解密或展示原文件。' + watermark,
    }),
  };
}
