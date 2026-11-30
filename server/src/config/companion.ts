/** Domestic endpoint only. Credentials and model access are supplied by the account owner. */
export function validateCompanion(env: Record<string, string>, errors: string[]) {
  env.COMPANION_MODE ||= env.NODE_ENV === 'production' ? 'OFF' : 'MOCK';
  env.CONTENT_PACK_AI_MODE ||= env.NODE_ENV === 'production' ? 'OFF' : 'MOCK';
  if (
    !['OFF', 'MOCK', 'DASHSCOPE'].includes(env.CONTENT_PACK_AI_MODE) ||
    (env.NODE_ENV === 'production' && env.CONTENT_PACK_AI_MODE === 'MOCK')
  )
    errors.push('CONTENT_PACK_AI_MODE: use OFF or DASHSCOPE in production; MOCK is local only');
  if (
    !['OFF', 'MOCK', 'DASHSCOPE'].includes(env.COMPANION_MODE) ||
    (env.NODE_ENV === 'production' && env.COMPANION_MODE === 'MOCK')
  )
    errors.push('COMPANION_MODE: use OFF or DASHSCOPE in production; MOCK is local only');
  if (env.COMPANION_MODE !== 'DASHSCOPE' && env.CONTENT_PACK_AI_MODE !== 'DASHSCOPE') return;
  if (!env.COMPANION_API_KEY?.trim()) errors.push('COMPANION_API_KEY: required for DASHSCOPE');
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,127}$/.test(env.COMPANION_MODEL ?? ''))
    errors.push('COMPANION_MODEL: an enabled model ID is required');
  try {
    const u = new URL(env.COMPANION_BASE_URL);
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
    env.COMPANION_BASE_URL = u.origin + '/compatible-mode/v1';
  } catch {
    errors.push(
      'COMPANION_BASE_URL: use an official mainland China HTTPS compatible-mode/v1 endpoint',
    );
  }
}
