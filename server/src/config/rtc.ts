export function validateRtc(env: Record<string, string>, errors: string[]) {
  env.RTC_PROVIDER ||= env.NODE_ENV === 'production' ? 'OFF' : 'MOCK';
  if (
    !['MOCK', 'OFF', 'TRTC'].includes(env.RTC_PROVIDER) ||
    (env.NODE_ENV === 'production' && env.RTC_PROVIDER === 'MOCK')
  )
    errors.push('RTC_PROVIDER: use OFF or TRTC in production; MOCK is local only');
  if (env.RTC_PROVIDER !== 'TRTC') return;
  if (
    !/^\d{1,10}$/.test(env.TRTC_SDK_APP_ID ?? '') ||
    Number(env.TRTC_SDK_APP_ID) < 1 ||
    Number(env.TRTC_SDK_APP_ID) > 0xffffffff
  )
    errors.push('TRTC_SDK_APP_ID: required unsigned application id');
  if (!/^[a-fA-F0-9]{64}$/.test(env.TRTC_USER_SIG_KEY ?? ''))
    errors.push('TRTC_USER_SIG_KEY: required 64-character signing key');
  if (env.TRTC_ADVANCED_PERMISSION_ENABLED !== 'true')
    errors.push(
      'TRTC_ADVANCED_PERMISSION_ENABLED: enable advanced room permissions in Tencent console first',
    );
}
