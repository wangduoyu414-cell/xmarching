import { Injectable } from '@nestjs/common';
export type LiveRole = 'HOST' | 'ASSISTANT' | 'GUEST' | 'VIEWER';
export interface LiveProvider {
  provider: 'MOCK' | 'TRTC';
  credentials(input: {
    sessionId: string;
    userId: string;
    role: LiveRole;
    ttlSeconds: number;
  }): Promise<{
    provider: 'MOCK' | 'TRTC';
    sdkAppId: string;
    userSig: string;
    roomId: string;
    expiresAt: string;
    cdnUrl?: string;
  }>;
  recording(input: { sessionId: string; hostsOnly: true }): Promise<{
    provider: 'MOCK' | 'TRTC';
    status: 'PENDING' | 'READY' | 'FAILED';
    videoId?: string;
  }>;
}
@Injectable()
export class LiveProviders {
  // MOCK credentials are intentionally unusable with TRTC. Swap this adapter after account setup.
  readonly rtc: LiveProvider = {
    provider: 'MOCK',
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
