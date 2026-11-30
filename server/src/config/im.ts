export function validateIm(env: Record<string, string>, errors: string[]) {
  env.IM_PROVIDER ||= env.NODE_ENV === 'production' ? 'OFF' : 'MOCK';
  if (
    !['OFF', 'MOCK', 'TENCENT_IM'].includes(env.IM_PROVIDER) ||
    (env.NODE_ENV === 'production' && env.IM_PROVIDER === 'MOCK')
  )
    errors.push('IM_PROVIDER: use OFF or TENCENT_IM in production');
  if (env.IM_PROVIDER !== 'TENCENT_IM') return;
  if (
    !/^\d{1,10}$/.test(env.IM_SDK_APP_ID ?? '') ||
    Number(env.IM_SDK_APP_ID) < 1 ||
    Number(env.IM_SDK_APP_ID) > 0xffffffff
  )
    errors.push('IM_SDK_APP_ID: application id required');
  if (!/^[a-fA-F0-9]{64}$/.test(env.IM_USER_SIG_KEY ?? ''))
    errors.push('IM_USER_SIG_KEY: signing key required');
  if (
    !/^[A-Za-z0-9_-]{1,32}$/.test(env.IM_ADMIN_ID ?? '') ||
    /^[0-9A-HJKMNP-TV-Z]{26}$/.test(env.IM_ADMIN_ID ?? '')
  )
    errors.push('IM_ADMIN_ID: dedicated administrator, not an app user id');
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(env.IM_CALLBACK_TOKEN ?? ''))
    errors.push('IM_CALLBACK_TOKEN: native callback token required');
  if (env.IM_CALLBACK_GUARDS_CONFIRMED !== 'true')
    errors.push(
      'IM_CALLBACK_GUARDS_CONFIRMED: configure fail-closed before-send/create/join callbacks; prohibit client callback bypass',
    );
}
