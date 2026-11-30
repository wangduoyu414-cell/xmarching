export function validateWecom(env: Record<string, string>, errors: string[]) {
  env.WECOM_CS_MODE ||= 'OFF';
  if (!['OFF', 'LIVE'].includes(env.WECOM_CS_MODE)) errors.push('WECOM_CS_MODE: use OFF or LIVE');
  if (env.WECOM_CS_MODE !== 'LIVE') return;
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(env.WECOM_CORP_ID ?? ''))
    errors.push('WECOM_CORP_ID: required');
  if (!/^[A-Za-z0-9_-]{24,128}$/.test(env.WECOM_KF_SECRET ?? ''))
    errors.push('WECOM_KF_SECRET: customer-service API secret required');
  if (!/^[A-Za-z0-9]{3,32}$/.test(env.WECOM_CALLBACK_TOKEN ?? ''))
    errors.push('WECOM_CALLBACK_TOKEN: 3 to 32 alphanumeric characters');
  if (!/^[A-Za-z0-9+/]{43}$/.test(env.WECOM_CALLBACK_AES_KEY ?? ''))
    errors.push('WECOM_CALLBACK_AES_KEY: 43-character EncodingAESKey required');
  try {
    const map = JSON.parse(env.WECOM_KF_SERVICES);
    if (
      !map ||
      Array.isArray(map) ||
      typeof map !== 'object' ||
      !Object.keys(map).length ||
      Object.keys(map).length > 50 ||
      Object.entries(map).some(
        ([k, v]) =>
          !/^[A-Za-z0-9_-]{1,64}$/.test(k) ||
          typeof v !== 'string' ||
          !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(v),
      )
    )
      throw Error();
  } catch {
    errors.push(
      'WECOM_KF_SERVICES: JSON mapping of open_kfid to existing customer-service record ID required',
    );
  }
}
