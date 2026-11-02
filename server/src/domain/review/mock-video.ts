import { createHmac, timingSafeEqual } from 'node:crypto';
import { Env } from '../../config/env';
export function mockVideoSignature(env: Env, videoId: string, expires: number) {
  return createHmac('sha256', env.get('VOD_PLAY_AUTH_KEY') || env.get('PREVIEW_SECRET'))
    .update(`${videoId}:${expires}`)
    .digest('hex');
}
export function verifyMockVideo(env: Env, videoId: string, expires: number, signature: string) {
  if (
    env.isProduction ||
    env.get('VOD_PROVIDER') !== 'MOCK' ||
    !Number.isSafeInteger(expires) ||
    expires <= Date.now() / 1000 ||
    expires > Date.now() / 1000 + 7205 ||
    !/^[a-f0-9]{64}$/.test(signature)
  )
    return false;
  return timingSafeEqual(
    Buffer.from(signature, 'hex'),
    Buffer.from(mockVideoSignature(env, videoId, expires), 'hex'),
  );
}
