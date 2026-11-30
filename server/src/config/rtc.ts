export function validateRtc(env: Record<string, string>, errors: string[]) {
  env.TRTC_RECORDING_MODE ||= 'OFF';
  if (!['OFF', 'COS'].includes(env.TRTC_RECORDING_MODE))
    errors.push('TRTC_RECORDING_MODE: use OFF or COS');
  if (env.TRTC_RECORDING_MODE === 'COS') {
    if (
      env.RTC_PROVIDER !== 'TRTC' ||
      env.VOD_PROVIDER !== 'ALIYUN' ||
      !env.VOD_COURSE_TEMPLATE_GROUP_ID
    )
      errors.push(
        'TRTC_RECORDING_MODE: requires TRTC, ALIYUN VOD and a course transcoding template',
      );
    if (!/^[a-z0-9-]+-\d{5,20}$/.test(env.TRTC_COS_BUCKET ?? ''))
      errors.push('TRTC_COS_BUCKET: private COS bucket required');
    if (!['ap-beijing', 'ap-shanghai', 'ap-guangzhou'].includes(env.TRTC_COS_REGION ?? ''))
      errors.push('TRTC_COS_REGION: mainland China bucket region required');
    for (const key of ['TRTC_COS_SECRET_ID', 'TRTC_COS_SECRET_KEY'])
      if (!/^[A-Za-z0-9]{16,128}$/.test(env[key] ?? ''))
        errors.push(key + ': recording bucket credentials required');
  }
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
  env.TRTC_REGION ||= 'ap-beijing';
  if (!['ap-beijing', 'ap-guangzhou'].includes(env.TRTC_REGION))
    errors.push('TRTC_REGION: use ap-beijing or ap-guangzhou for room controls');
  for (const key of ['TRTC_SECRET_ID', 'TRTC_SECRET_KEY'])
    if (!/^[A-Za-z0-9]{16,128}$/.test(env[key] ?? ''))
      errors.push(key + ': required for room control');
  if (!/^[A-Za-z0-9]{24,32}$/.test(env.TRTC_CALLBACK_KEY ?? ''))
    errors.push('TRTC_CALLBACK_KEY: configure a 24-32 character native event callback key');
}
