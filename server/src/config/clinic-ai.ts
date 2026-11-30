/** Explicit model access is supplied by the owner; MOCK cannot be enabled in production. */
export function validateClinicAi(env: Record<string, string>, errors: string[]) {
  env.CLINIC_AI_MODE ||= env.NODE_ENV === 'production' ? 'OFF' : 'MOCK';
  if (
    !['OFF', 'MOCK', 'DASHSCOPE'].includes(env.CLINIC_AI_MODE) ||
    (env.NODE_ENV === 'production' && env.CLINIC_AI_MODE === 'MOCK')
  )
    errors.push('CLINIC_AI_MODE: use OFF or DASHSCOPE in production; MOCK is local only');
  if (env.CLINIC_AI_MODE !== 'DASHSCOPE') return;
  if (env.VOD_PROVIDER !== 'ALIYUN') errors.push('CLINIC_AI_MODE: ALIYUN VOD is required');
  if (!env.CLINIC_AI_API_KEY?.trim()) errors.push('CLINIC_AI_API_KEY: required');
  if (!/^qwen(?:\d+(?:\.\d+)?)?-vl-[a-zA-Z0-9._-]{1,100}$/.test(env.CLINIC_AI_MODEL ?? ''))
    errors.push('CLINIC_AI_MODEL: an enabled Qwen-VL video-vision model ID is required');
  try {
    const u = new URL(env.CLINIC_AI_BASE_URL);
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      u.port ||
      u.search ||
      u.hash ||
      u.pathname.replace(/\/$/, '') !== '/compatible-mode/v1' ||
      !(
        u.hostname === 'dashscope.aliyuncs.com' ||
        /^[a-z0-9][a-z0-9-]*\.cn-beijing\.maas\.aliyuncs\.com$/.test(u.hostname)
      )
    )
      throw Error();
    env.CLINIC_AI_BASE_URL = u.origin + '/compatible-mode/v1';
  } catch {
    errors.push(
      'CLINIC_AI_BASE_URL: use an official mainland China HTTPS compatible-mode/v1 endpoint',
    );
  }
}
