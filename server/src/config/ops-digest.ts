export function validateOpsDigest(env: Record<string, string>, errors: string[]) {
  env.OPS_DIGEST_MODE ||= env.NODE_ENV === 'production' ? 'OFF' : 'MOCK';
  if (
    !['OFF', 'MOCK', 'LIVE'].includes(env.OPS_DIGEST_MODE) ||
    (env.NODE_ENV === 'production' && env.OPS_DIGEST_MODE === 'MOCK')
  )
    errors.push('OPS_DIGEST_MODE: use OFF or LIVE in production');
  if (env.OPS_DIGEST_WECOM_WEBHOOK) {
    try {
      const u = new URL(env.OPS_DIGEST_WECOM_WEBHOOK);
      if (
        u.origin !== 'https://qyapi.weixin.qq.com' ||
        u.pathname !== '/cgi-bin/webhook/send' ||
        u.username ||
        u.password ||
        u.hash ||
        [...u.searchParams.keys()].join() !== 'key' ||
        !/^[A-Za-z0-9_-]{20,128}$/.test(u.searchParams.get('key') ?? '')
      )
        throw Error();
    } catch {
      errors.push('OPS_DIGEST_WECOM_WEBHOOK: use the official HTTPS robot URL');
    }
  }
  if (
    env.OPS_DIGEST_MODE === 'LIVE' &&
    env.EMAIL_PROVIDER !== 'SMTP' &&
    !env.OPS_DIGEST_WECOM_WEBHOOK
  )
    errors.push('OPS_DIGEST_MODE: LIVE requires SMTP or a WeCom robot');
}
