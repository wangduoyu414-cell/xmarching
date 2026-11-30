export function validateContentSafety(env: Record<string, string>, errors: string[]) {
  env.CONTENT_SAFETY_MODE ||= env.NODE_ENV === 'production' ? 'OFF' : 'MOCK';
  if (
    !['OFF', 'MOCK', 'ALIYUN'].includes(env.CONTENT_SAFETY_MODE) ||
    (env.NODE_ENV === 'production' && env.CONTENT_SAFETY_MODE === 'MOCK')
  )
    errors.push('CONTENT_SAFETY_MODE: use OFF or ALIYUN in production; MOCK is local only');
  if (env.CONTENT_SAFETY_MODE !== 'ALIYUN') return;
  for (const k of ['SAFETY_ACCESS_KEY_ID', 'SAFETY_ACCESS_KEY_SECRET'])
    if (!env[k]?.trim()) errors.push(k + ': required for ALIYUN');
  env.SAFETY_REGION ||= 'cn-shanghai';
  if (env.SAFETY_REGION !== 'cn-shanghai')
    errors.push('SAFETY_REGION: this adapter uses cn-shanghai for all four media types');
  env.SAFETY_TEXT_SERVICE ||= 'ugc_moderation_byllm_pro';
  env.SAFETY_IMAGE_SERVICE ||= 'baselineCheck';
  env.SAFETY_VIDEO_SERVICE ||= 'videoDetection';
  env.SAFETY_AUDIO_SERVICE ||= 'audio_media_detection';
  const allowed = {
    SAFETY_TEXT_SERVICE: ['ugc_moderation_byllm', 'ugc_moderation_byllm_pro'],
    SAFETY_IMAGE_SERVICE: ['baselineCheck', 'baselineCheck_pro', 'postImageCheck'],
    SAFETY_VIDEO_SERVICE: ['videoDetection', 'videoDetectionByVL'],
    SAFETY_AUDIO_SERVICE: ['audio_media_detection', 'audio_media_detection_pro'],
  };
  for (const [k, values] of Object.entries(allowed))
    if (!values.includes(env[k])) errors.push(k + ': unsupported content moderation service');
}
