import { Injectable } from '@nestjs/common';
import { Env } from '../config/env';
import { BizException } from '../common/errors/biz.exception';
import { TrtcLive } from './trtc-live';
export type LiveRole = 'HOST' | 'ASSISTANT' | 'GUEST' | 'VIEWER';
export interface LiveProvider {
  provider: 'MOCK' | 'TRTC' | 'OFF';
  control(input: {
    sessionId: string;
    userId?: string;
    mode: 'PUBLISH' | 'LISTEN' | 'REMOVE' | 'END';
  }): Promise<void>;
  credentials(input: {
    sessionId: string;
    userId: string;
    role: LiveRole;
    ttlSeconds: number;
  }): Promise<{
    provider: 'MOCK' | 'TRTC';
    sdkAppId: string;
    userSig: string;
    privateMapKey?: string;
    roomId: string;
    expiresAt: string;
    cdnUrl?: string;
  }>;
  recording(input: { sessionId: string; hostsOnly: true }): Promise<{
    provider: 'MOCK' | 'TRTC' | 'OFF';
    status: 'PENDING' | 'READY' | 'FAILED';
    videoId?: string;
  }>;
}
@Injectable()
export class LiveProviders {
  constructor(env: Env) {
    if (env.get('RTC_PROVIDER') === 'TRTC') this.rtc = new TrtcLive(env);
    else if (env.get('RTC_PROVIDER') === 'OFF')
      this.rtc = {
        provider: 'OFF',
        credentials: async () => {
          throw new BizException('UPSTREAM_UNAVAILABLE', 503, { reason: 'RTC_OFF' });
        },
        recording: async () => ({ provider: 'OFF', status: 'FAILED' }),
        control: async () => {
          throw new BizException('UPSTREAM_UNAVAILABLE');
        },
      };
  }
  // MOCK credentials are intentionally unusable with TRTC.
  readonly rtc: LiveProvider = {
    provider: 'MOCK',
    control: async () => {},
    credentials: async ({ sessionId, userId, role, ttlSeconds }) => ({
      provider: 'MOCK',
      sdkAppId: 'MOCK',
      userSig: `MOCK:${sessionId}:${userId}:${role}`,
      roomId: sessionId,
      expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
    }),
    recording: async ({ sessionId }) => ({ provider: 'MOCK', status: 'READY', videoId: sessionId }),
  };
}
