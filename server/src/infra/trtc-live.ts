import { createRequire } from 'node:module';
import { Env } from '../config/env';
import { BizException } from '../common/errors/biz.exception';
import type { LiveProvider, LiveRole } from './live-provider';
// 1.0.2 declares duplicate package main entries; use the published SDK file explicitly.
const { Api } = createRequire(__filename)('tls-sig-api-v2/TLSSigAPIv2.js') as {
  Api: new (
    appId: number,
    key: string,
  ) => {
    genUserSig(userId: string, expires: number): string;
    genPrivateMapKeyWithStringRoomID(
      userId: string,
      expires: number,
      roomId: string,
      privileges: number,
    ): string;
  };
};
// Room entry + receive audio/video/screen. Only staff create rooms or share screens.
export const trtcPrivileges: Record<LiveRole, number> = {
  HOST: 255,
  ASSISTANT: 255,
  GUEST: 190,
  VIEWER: 170,
};
export class TrtcLive implements LiveProvider {
  readonly provider = 'TRTC' as const;
  private readonly signer: InstanceType<typeof Api>;
  constructor(private readonly env: Env) {
    this.signer = new Api(Number(env.get('TRTC_SDK_APP_ID')), env.get('TRTC_USER_SIG_KEY'));
  }
  async credentials(input: Parameters<LiveProvider['credentials']>[0]) {
    if (
      !/^[A-Za-z0-9_-]{1,32}$/.test(input.userId) ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(input.sessionId) ||
      !Object.hasOwn(trtcPrivileges, input.role) ||
      !Number.isInteger(input.ttlSeconds) ||
      input.ttlSeconds < 1
    )
      throw new BizException('VALIDATION_FAILED');
    const ttl = Math.min(300, input.ttlSeconds);
    return {
      provider: this.provider,
      sdkAppId: this.env.get('TRTC_SDK_APP_ID'),
      roomId: input.sessionId,
      userSig: this.signer.genUserSig(input.userId, ttl),
      privateMapKey: this.signer.genPrivateMapKeyWithStringRoomID(
        input.userId,
        ttl,
        input.sessionId,
        trtcPrivileges[input.role],
      ),
      expiresAt: new Date((Math.floor(Date.now() / 1000) + ttl) * 1000).toISOString(),
    };
  }
  async recording(): ReturnType<LiveProvider['recording']> {
    // A TRTC recording id is not an Aliyun VOD video id. Never fabricate a playable replay.
    return { provider: this.provider, status: 'FAILED' };
  }
}
