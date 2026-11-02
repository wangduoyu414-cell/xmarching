import { createPrivateKey } from 'node:crypto';
import type { Env } from './env';
import type { UserIdentityProvider } from '../generated/prisma/client';

export const OAUTH_FIELDS = {
  GOOGLE: ['CLIENT_ID', 'CLIENT_SECRET', 'REDIRECT_URI'],
  APPLE: ['CLIENT_ID', 'TEAM_ID', 'KEY_ID', 'PRIVATE_KEY', 'REDIRECT_URI'],
  QQ: ['CLIENT_ID', 'CLIENT_SECRET', 'REDIRECT_URI'],
  WECHAT_OPEN: ['CLIENT_ID', 'CLIENT_SECRET', 'REDIRECT_URI'],
  WECHAT_MP: ['CLIENT_ID', 'CLIENT_SECRET', 'REDIRECT_URI'],
} as const;
export const OAUTH_FEATURES = {
  GOOGLE: 'googleLogin',
  APPLE: 'appleLogin',
  QQ: 'qqLogin',
  WECHAT_OPEN: 'wechatLogin',
  WECHAT_MP: 'wechatLogin',
  XHS: 'xhsLogin',
} as const;
export function oauthAvailable(env: Env, provider: UserIdentityProvider) {
  if (env.get('OAUTH_MODE') === 'MOCK')
    return ['development', 'test'].includes(env.get('NODE_ENV'));
  if (env.get('OAUTH_MODE') !== 'LIVE' || provider === 'XHS') return false;
  return OAUTH_FIELDS[provider].every((field) => env.get(`OAUTH_${provider}_${field}`).trim());
}
export function oauthFeatures(env: Env, features: Record<string, boolean>) {
  return {
    ...features,
    googleLogin: Boolean(features.googleLogin && oauthAvailable(env, 'GOOGLE')),
    appleLogin: Boolean(features.appleLogin && oauthAvailable(env, 'APPLE')),
    qqLogin: Boolean(features.qqLogin && oauthAvailable(env, 'QQ')),
    wechatLogin: Boolean(
      features.wechatLogin &&
      (oauthAvailable(env, 'WECHAT_OPEN') || oauthAvailable(env, 'WECHAT_MP')),
    ),
    xhsLogin: Boolean(features.xhsLogin && oauthAvailable(env, 'XHS')),
  };
}
export function validateOAuth(env: Record<string, string>, errors: string[]) {
  env.OAUTH_MODE ??= env.NODE_ENV === 'production' ? 'LIVE' : 'MOCK';
  if (!['MOCK', 'LIVE'].includes(env.OAUTH_MODE)) errors.push('OAUTH_MODE: use MOCK or LIVE');
  if (env.NODE_ENV === 'production' && env.OAUTH_MODE === 'MOCK')
    errors.push('OAUTH_MODE: MOCK is prohibited in production');
  for (const [provider, fields] of Object.entries(OAUTH_FIELDS)) {
    const prefix = `OAUTH_${provider}_`;
    if (!fields.some((f) => env[prefix + f]?.trim())) continue;
    for (const field of fields)
      if (!env[prefix + field]?.trim())
        errors.push(`${prefix + field}: required when configuring this provider`);
    try {
      const url = new URL(env[prefix + 'REDIRECT_URI']);
      if (
        url.origin !== env.WEB_ORIGIN ||
        url.protocol !== 'https:' ||
        url.search ||
        url.hash ||
        url.username ||
        url.password
      )
        throw new Error();
    } catch {
      errors.push(
        `${prefix}REDIRECT_URI: use an exact HTTPS callback on WEB_ORIGIN without query or fragment`,
      );
    }
  }
  if (env.OAUTH_APPLE_PRIVATE_KEY) {
    try {
      const key = createPrivateKey(env.OAUTH_APPLE_PRIVATE_KEY.replace(/\\n/g, '\n'));
      if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1')
        throw new Error();
    } catch {
      errors.push('OAUTH_APPLE_PRIVATE_KEY: valid P-256 private key required');
    }
    for (const f of ['TEAM_ID', 'KEY_ID'])
      if (!/^[A-Z0-9]{10}$/.test(env['OAUTH_APPLE_' + f] ?? ''))
        errors.push(`OAUTH_APPLE_${f}: expected 10 uppercase letters/digits`);
  }
}
