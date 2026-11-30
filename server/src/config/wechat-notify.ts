export function validateWechatNotify(env: Record<string, string>, errors: string[]) {
  env.WECHAT_NOTIFY_MODE ||= 'OFF';
  if (!['OFF', 'LIVE'].includes(env.WECHAT_NOTIFY_MODE))
    errors.push('WECHAT_NOTIFY_MODE: use OFF or LIVE');
  if (env.WECHAT_NOTIFY_MODE !== 'LIVE') return;
  for (const [key, pattern] of Object.entries({
    OAUTH_WECHAT_MP_CLIENT_ID: /^wx[0-9a-f]{16}$/,
    OAUTH_WECHAT_MP_CLIENT_SECRET: /^[A-Za-z0-9_-]{24,128}$/,
    WECHAT_NOTIFY_ACCOUNT: /^gh_[A-Za-z0-9]{1,32}$/,
    WECHAT_NOTIFY_TOKEN: /^[A-Za-z0-9]{3,32}$/,
    WECHAT_NOTIFY_AES_KEY: /^[A-Za-z0-9+/]{43}$/,
  }))
    if (!pattern.test(env[key] ?? '')) errors.push(`${key}: required for WeChat notifications`);
}
