export function validatePlatformFinance(env: Record<string, string>, errors: string[]) {
  if (
    env.ALIPAY_PLATFORM_RECEIVER_OPEN_ID &&
    !/^[A-Za-z0-9_-]{1,128}$/.test(env.ALIPAY_PLATFORM_RECEIVER_OPEN_ID)
  )
    errors.push('ALIPAY_PLATFORM_RECEIVER_OPEN_ID: invalid verified application-scoped account ID');
  for (const prefix of ['WX_PLATFORM', 'ALIPAY_PLATFORM']) {
    env[prefix + '_MODE'] ||= 'OFF';
    if (!['OFF', 'LIVE'].includes(env[prefix + '_MODE']))
      errors.push(prefix + '_MODE: use OFF or LIVE');
    if (env[prefix + '_MODE'] !== 'LIVE') continue;
    if (env.PAYMENT_MODE !== 'GATEWAY') errors.push(prefix + ': PAYMENT_MODE must be GATEWAY');
    if (env[prefix + '_PRODUCT_APPROVED'] !== 'true')
      errors.push(prefix + '_PRODUCT_APPROVED: platform collection product approval required');
    if (env[prefix + '_RECEIVER_REGISTERED'] !== 'true')
      errors.push(
        prefix +
          '_RECEIVER_REGISTERED: platform commission receiver must be registered with sellers',
      );
    if (!/^\d{8,32}$/.test(env[prefix + '_RECEIVER_ID'] ?? ''))
      errors.push(prefix + '_RECEIVER_ID: merchant/account ID required');
    if (
      !/^\d{1,5}$/.test(env[prefix + '_MAX_COMMISSION_BPS'] ?? '') ||
      Number(env[prefix + '_MAX_COMMISSION_BPS']) > 10000
    )
      errors.push(prefix + '_MAX_COMMISSION_BPS: explicit approved maximum required');
    if (
      prefix === 'ALIPAY_PLATFORM' &&
      (!/^\d{1,3}$/.test(env.ALIPAY_PLATFORM_FREEZE_DAYS ?? '') ||
        Number(env.ALIPAY_PLATFORM_FREEZE_DAYS) < 1 ||
        Number(env.ALIPAY_PLATFORM_FREEZE_DAYS) > 365)
    )
      errors.push(
        'ALIPAY_PLATFORM_FREEZE_DAYS: explicit approved account period (1–365 days) required',
      );
    if (prefix === 'ALIPAY_PLATFORM' && env.ALIPAY_ENV !== 'LIVE')
      errors.push('ALIPAY_PLATFORM: ALIPAY_ENV must be LIVE');
  }
}
