import { validatePlatformFinance } from './platform-finance';
import 'dotenv/config';
import { Injectable } from '@nestjs/common';
import { trustedProxies } from './proxy';
import { isTurnstileTestKey } from '../infra/turnstile';
import { validateOAuth } from './oauth';
import { validateContentSafety } from './content-safety';
import { validateRtc } from './rtc';
import { validateCompanion } from './companion';
import { validateOpsDigest } from './ops-digest';
import { validateIntake } from './intake';
import { validateIm } from './im';
import { validateClinicAi } from './clinic-ai';
import { validateWechatNotify } from './wechat-notify';
import { validateWecom } from './wecom';

const required = [
  'DATABASE_URL',
  'REDIS_URL',
  'MEILI_HOST',
  'MEILI_MASTER_KEY',
  'JWT_USER_SECRET',
  'JWT_ADMIN_SECRET',
  'PREVIEW_SECRET',
  'HASH_PEPPER',
  'ID_ENCRYPTION_KEYS',
  'ID_ENCRYPTION_ACTIVE_KEY',
  'APP_BASE_URL',
  'WEB_ORIGIN',
  'ADMIN_ORIGIN',
  'REVALIDATE_URL',
  'REVALIDATE_SECRET',
  'STORAGE_ENDPOINT',
  'STORAGE_REGION',
  'STORAGE_ACCESS_KEY_ID',
  'STORAGE_ACCESS_KEY_SECRET',
  'STORAGE_PUBLIC_BUCKET',
  'STORAGE_PRIVATE_BUCKET',
  'CDN_BASE_URL',
  'SMTP_HOST',
  'EMAIL_FROM',
] as const;
export function validateEnv(input: NodeJS.ProcessEnv): Record<string, string> {
  const errors: string[] = [];
  const env: Record<string, string> = Object.fromEntries(
    Object.entries(input).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
  for (const key of required) if (!env[key]?.trim()) errors.push(`${key}: required`);
  for (const key of [
    'JWT_USER_SECRET',
    'JWT_ADMIN_SECRET',
    'PREVIEW_SECRET',
    'HASH_PEPPER',
    'REVALIDATE_SECRET',
  ])
    if (env[key] && env[key].length < 32) errors.push(`${key}: minimum 32 characters`);
  if (env.JWT_USER_SECRET && env.JWT_USER_SECRET === env.JWT_ADMIN_SECRET)
    errors.push('JWT_ADMIN_SECRET: must differ from JWT_USER_SECRET');
  for (const key of [
    'APP_BASE_URL',
    'WEB_ORIGIN',
    'ADMIN_ORIGIN',
    'MEILI_HOST',
    'REVALIDATE_URL',
    'STORAGE_ENDPOINT',
    'CDN_BASE_URL',
  ])
    if (env[key]) {
      try {
        const url = new URL(env[key]);
        if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
        if (['WEB_ORIGIN', 'ADMIN_ORIGIN'].includes(key) && url.origin !== env[key])
          throw new Error();
      } catch {
        errors.push(`${key}: invalid HTTP URL/origin`);
      }
    }
  for (const [key, protocol] of [
    ['DATABASE_URL', 'mysql:'],
    ['REDIS_URL', 'redis:'],
  ])
    if (env[key]) {
      try {
        const u = new URL(env[key]);
        if (u.protocol !== protocol && !(key === 'REDIS_URL' && u.protocol === 'rediss:'))
          throw new Error();
      } catch {
        errors.push(`${key}: invalid connection URL`);
      }
    }
  try {
    const keys = JSON.parse(env.ID_ENCRYPTION_KEYS ?? '{}') as Record<string, string>;
    if (
      !keys[env.ID_ENCRYPTION_ACTIVE_KEY] ||
      Object.keys(keys).some((v) => !/^[1-9]\d*$/.test(v) || Number(v) > 2147483647) ||
      Object.values(keys).some(
        (v) => typeof v !== 'string' || Buffer.from(v, 'base64').length !== 32,
      )
    )
      throw new Error();
  } catch {
    errors.push('ID_ENCRYPTION_KEYS: valid JSON with active 32-byte key required');
  }
  env.NODE_ENV ??= 'development';
  if (env.LOCAL_LEARN_ORIGIN !== undefined) {
    const web = URL.canParse(env.WEB_ORIGIN) ? new URL(env.WEB_ORIGIN) : null;
    if (
      !['development', 'test'].includes(env.NODE_ENV) ||
      !web ||
      !['localhost', '127.0.0.1', '[::1]'].includes(web.hostname) ||
      env.LOCAL_LEARN_ORIGIN !== `${web.protocol}//${web.hostname}:3081`
    )
      errors.push(
        'LOCAL_LEARN_ORIGIN: use the same loopback host and scheme as WEB_ORIGIN on port 3081 in development or test',
      );
  }
  validateOAuth(env, errors);
  validateCompanion(env, errors);
  validateContentSafety(env, errors);
  validateRtc(env, errors);
  env.PAYMENT_MODE ??= env.NODE_ENV === 'test' ? 'MOCK' : 'OFF';
  if (
    !['OFF', 'MOCK', 'GATEWAY'].includes(env.PAYMENT_MODE) ||
    (env.NODE_ENV === 'production' && env.PAYMENT_MODE === 'MOCK')
  )
    errors.push('PAYMENT_MODE: invalid mode');
  env.ALIPAY_ENV ??= 'OFF';
  if (
    !['OFF', 'SANDBOX', 'LIVE'].includes(env.ALIPAY_ENV) ||
    (env.NODE_ENV === 'production' && env.ALIPAY_ENV === 'SANDBOX')
  )
    errors.push('ALIPAY_ENV: invalid mode');
  for (const [key, allowed] of Object.entries({
    ALIPAY_METHODS: ['PC', 'WAP'],
    WX_PAY_METHODS: ['NATIVE', 'H5', 'JSAPI'],
    ALIPAY_BUSINESSES: [
      'ORDER',
      'REGISTRATION',
      'DRIVE_ORDER',
      'LEARN_ORDER',
      'ORG_SUBSCRIPTION',
      'MATCHING_DEAL',
      'MARKET_ORDER',
    ],
    WX_PAY_BUSINESSES: [
      'ORDER',
      'REGISTRATION',
      'DRIVE_ORDER',
      'LEARN_ORDER',
      'ORG_SUBSCRIPTION',
      'MATCHING_DEAL',
      'MARKET_ORDER',
    ],
  })) {
    if (
      (env[key] || '')
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean)
        .some((v) => !allowed.includes(v))
    )
      errors.push(key + ': unsupported option');
  }
  if (env.ALIPAY_ENV === 'SANDBOX' && (env.WX_PAY_MCH_ID || env.WX_PAY_METHODS))
    errors.push('Sandbox Alipay and live WeChat Pay require separate environments');
  if (
    env.PAYMENT_MODE === 'MOCK' &&
    (env.ALIPAY_ENV !== 'OFF' ||
      env.WX_PAY_MCH_ID ||
      env.WX_PAY_PRIVATE_KEY ||
      env.ALIPAY_PRIVATE_KEY)
  )
    errors.push('MOCK payments require an isolated environment without gateway credentials');
  if (env.ALIPAY_ENV === 'SANDBOX' && env.DATABASE_URL) {
    try {
      if (!/(?:_sandbox|_test)(?:_[a-z0-9]+)?$/i.test(new URL(env.DATABASE_URL).pathname))
        errors.push('ALIPAY_ENV: use a dedicated sandbox/test database for simulated receipts');
    } catch {
      /* DATABASE_URL is checked above. */
    }
  }
  env.PORT ??= '3000';
  env.LOG_LEVEL ??= 'info';
  env.JOB_CONCURRENCY ??= '2';
  if (!/^[1-4]$/.test(env.JOB_CONCURRENCY))
    errors.push('JOB_CONCURRENCY: expected a whole number from 1 to 4');
  env.TRUST_PROXY ??= '';
  try {
    trustedProxies(env.TRUST_PROXY);
  } catch {
    errors.push('TRUST_PROXY: invalid explicit proxy allowlist');
  }
  if (env.IM_CALLBACK_SECRET && env.IM_CALLBACK_SECRET.length < 32)
    errors.push('IM_CALLBACK_SECRET: minimum 32 characters when supplied');
  if (env.PAYMENT_CALLBACK_SECRET && env.PAYMENT_CALLBACK_SECRET.length < 32)
    errors.push('PAYMENT_CALLBACK_SECRET: minimum 32 characters when supplied');
  env.SMTP_PORT ??= '1025';
  for (const k of ['PORT', 'SMTP_PORT'])
    if (!/^\d+$/.test(env[k]) || +env[k] < 1 || +env[k] > 65535) errors.push(`${k}: invalid port`);
  env.VOD_PROVIDER ??= 'MOCK';
  if (!['MOCK', 'ALIYUN'].includes(env.VOD_PROVIDER))
    errors.push('VOD_PROVIDER: use MOCK or ALIYUN');
  if (env.VOD_PROVIDER === 'ALIYUN') {
    for (const key of [
      'VOD_ACCESS_KEY_ID',
      'VOD_ACCESS_KEY_SECRET',
      'VOD_PLAY_AUTH_KEY',
      'VOD_TRANSCODE_TEMPLATE_GROUP_ID',
    ])
      if (!env[key]?.trim()) errors.push(`${key}: required for ALIYUN`);
    env.VOD_REGION ||= 'ap-southeast-1';
    if (env.VOD_REGION !== 'ap-southeast-1') errors.push('VOD_REGION: ALIYUN uses ap-southeast-1');
    if (!/^[a-f0-9]{32}$/i.test(env.VOD_TRANSCODE_TEMPLATE_GROUP_ID ?? ''))
      errors.push('VOD_TRANSCODE_TEMPLATE_GROUP_ID: invalid ID');
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[A-Za-z0-9]{16,32}$/.test(env.VOD_CALLBACK_SECRET ?? ''))
      errors.push('VOD_CALLBACK_SECRET: 16-32 mixed-case alphanumeric characters required');
    if (!/^[A-Za-z0-9]{16,64}$/.test(env.VOD_PLAY_AUTH_KEY ?? ''))
      errors.push('VOD_PLAY_AUTH_KEY: invalid Type A key');
    env.VOD_URL_AUTH_VALIDITY_SECONDS ||= '1800';
    if (
      !/^\d+$/.test(env.VOD_URL_AUTH_VALIDITY_SECONDS) ||
      +env.VOD_URL_AUTH_VALIDITY_SECONDS < 1 ||
      +env.VOD_URL_AUTH_VALIDITY_SECONDS > 86400
    )
      errors.push('VOD_URL_AUTH_VALIDITY_SECONDS: use the console value, 1-86400');
    for (const key of ['VOD_PLAY_DOMAIN', 'APP_BASE_URL']) {
      try {
        const url = new URL(env[key]);
        if (
          url.protocol !== 'https:' ||
          url.origin !== env[key].replace(/\/$/, '') ||
          url.username ||
          url.password ||
          url.port
        )
          throw new Error();
      } catch {
        errors.push(`${key}: ALIYUN VOD requires a public HTTPS origin`);
      }
    }
  }
  // Course videos: optional dedicated transcoding template group (for example one that produces
  // Alibaba Cloud private-encryption HLS) and the matching playback mode.
  env.VOD_COURSE_ENCRYPTION ??= 'NONE';
  if (!['NONE', 'ALIYUN_PRIVATE'].includes(env.VOD_COURSE_ENCRYPTION))
    errors.push('VOD_COURSE_ENCRYPTION: use NONE or ALIYUN_PRIVATE');
  if (env.VOD_COURSE_ENCRYPTION === 'ALIYUN_PRIVATE' && env.VOD_PROVIDER !== 'ALIYUN')
    errors.push('VOD_COURSE_ENCRYPTION: ALIYUN_PRIVATE requires VOD_PROVIDER=ALIYUN');
  if (env.VOD_COURSE_TEMPLATE_GROUP_ID && !/^[a-f0-9]{32}$/i.test(env.VOD_COURSE_TEMPLATE_GROUP_ID))
    errors.push('VOD_COURSE_TEMPLATE_GROUP_ID: invalid ID');
  if (env.VOD_COURSE_ENCRYPTION === 'ALIYUN_PRIVATE' && !env.VOD_COURSE_TEMPLATE_GROUP_ID)
    errors.push('VOD_COURSE_TEMPLATE_GROUP_ID: required for encrypted course videos');
  env.SMS_PROVIDER ??= 'MOCK';
  if (!['MOCK', 'ALIYUN'].includes(env.SMS_PROVIDER))
    errors.push('SMS_PROVIDER: use MOCK or ALIYUN');
  if (env.SMS_PROVIDER === 'ALIYUN') {
    for (const key of [
      'SMS_ACCESS_KEY_ID',
      'SMS_ACCESS_KEY_SECRET',
      'SMS_SIGN_NAME_CN',
      'SMS_SIGN_NAME_INTL',
    ])
      if (!env[key]?.trim()) errors.push(`${key}: required for ALIYUN`);
    if (!/^(?:[A-Za-z0-9]{1,11}|[0-9]{1,15})$/.test(env.SMS_SIGN_NAME_INTL ?? ''))
      errors.push('SMS_SIGN_NAME_INTL: invalid international sender ID');
  }
  // Old deployments may already specify a provider. Only an explicit opt-in enables FX.
  env.FX_ENABLED ??= 'false';
  if (!['true', 'false'].includes(env.FX_ENABLED)) errors.push('FX_ENABLED: use true or false');
  env.FX_PROVIDER ??= env.FX_ENABLED === 'true' ? 'MOCK' : 'OFF';
  if (
    (env.FX_ENABLED === 'true' || env.FX_PROVIDER !== 'OFF') &&
    !['MOCK', 'FRANKFURTER'].includes(env.FX_PROVIDER)
  )
    errors.push('FX_PROVIDER: use MOCK or FRANKFURTER');
  env.CAPTCHA_PROVIDER ??= 'MOCK';
  if (!['MOCK', 'TURNSTILE'].includes(env.CAPTCHA_PROVIDER))
    errors.push('CAPTCHA_PROVIDER: use MOCK or TURNSTILE');
  if (env.CAPTCHA_PROVIDER === 'TURNSTILE') {
    for (const key of ['CAPTCHA_APP_ID', 'CAPTCHA_SECRET']) {
      if (!env[key]?.trim()) errors.push(`${key}: required for TURNSTILE`);
      if (env.NODE_ENV === 'production' && isTurnstileTestKey(env[key] ?? ''))
        errors.push(`${key}: Turnstile test keys are prohibited in production`);
    }
  }
  env.TRANSLATE_PROVIDER ??= 'MOCK';
  if (!['MOCK', 'AZURE', 'ALIYUN'].includes(env.TRANSLATE_PROVIDER))
    errors.push('TRANSLATE_PROVIDER: use MOCK, AZURE or ALIYUN');
  if (env.TRANSLATE_PROVIDER === 'ALIYUN') {
    for (const key of ['TRANSLATE_ACCESS_KEY_ID', 'TRANSLATE_ACCESS_KEY_SECRET'])
      if (!env[key]?.trim()) errors.push(`${key}: required for ALIYUN`);
    env.TRANSLATE_ENDPOINT ||= 'https://mt.ap-southeast-1.aliyuncs.com';
    env.TRANSLATE_REGION ||= 'ap-southeast-1';
    if (env.TRANSLATE_ENDPOINT !== 'https://mt.ap-southeast-1.aliyuncs.com')
      errors.push('TRANSLATE_ENDPOINT: use the Alibaba Cloud Singapore HTTPS endpoint');
    if (env.TRANSLATE_REGION !== 'ap-southeast-1')
      errors.push('TRANSLATE_REGION: use ap-southeast-1 for ALIYUN');
  }
  if (env.TRANSLATE_PROVIDER === 'AZURE') {
    if (!env.TRANSLATE_API_KEY?.trim()) errors.push('TRANSLATE_API_KEY: required for AZURE');
    env.TRANSLATE_ENDPOINT ||= 'https://api.cognitive.microsofttranslator.com';
    if (!/^https:\/\/api\.cognitive\.microsofttranslator\.com\/?$/.test(env.TRANSLATE_ENDPOINT))
      errors.push('TRANSLATE_ENDPOINT: use the Azure global HTTPS endpoint');
    if (env.TRANSLATE_REGION && !/^[a-z0-9-]{1,64}$/.test(env.TRANSLATE_REGION))
      errors.push('TRANSLATE_REGION: invalid Azure region');
  }
  env.STORAGE_PROVIDER ??= 'MOCK';
  env.EMAIL_PROVIDER ??= 'MOCK';
  if (!['MOCK', 'S3', 'OSS'].includes(env.STORAGE_PROVIDER))
    errors.push('STORAGE_PROVIDER: use MOCK (MinIO), S3 or OSS');
  if (env.STORAGE_PROVIDER === 'OSS') {
    const region = env.STORAGE_REGION;
    if (!/^[a-z]{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(region ?? ''))
      errors.push('STORAGE_REGION: use the Alibaba region ID without oss-');
    const endpoint = `https://oss-${region}.aliyuncs.com`;
    if (
      ![endpoint, `https://oss-${region}-internal.aliyuncs.com`].includes(
        (env.STORAGE_ENDPOINT ?? '').replace(/\/$/, ''),
      )
    )
      errors.push('STORAGE_ENDPOINT: OSS requires the matching official HTTPS regional endpoint');
    if (env.STORAGE_PUBLIC_ENDPOINT && env.STORAGE_PUBLIC_ENDPOINT.replace(/\/$/, '') !== endpoint)
      errors.push('STORAGE_PUBLIC_ENDPOINT: OSS requires its public regional HTTPS endpoint');
    for (const name of ['STORAGE_PUBLIC_BUCKET', 'STORAGE_PRIVATE_BUCKET'])
      if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(env[name] ?? ''))
        errors.push(`${name}: invalid OSS bucket name`);
    if (env.STORAGE_PUBLIC_BUCKET === env.STORAGE_PRIVATE_BUCKET)
      errors.push('STORAGE_PRIVATE_BUCKET: must differ from public bucket');
  }
  if (!['MOCK', 'SMTP'].includes(env.EMAIL_PROVIDER))
    errors.push('EMAIL_PROVIDER: use MOCK (Mailpit) or SMTP');
  if (env.EMAIL_PROVIDER === 'SMTP') {
    for (const key of ['SMTP_USER', 'SMTP_PASS'])
      if (!env[key]?.trim()) errors.push(`${key}: required for SMTP`);
  }
  validateOpsDigest(env, errors);
  env.ASSISTANCE_ENABLED ??= 'false';
  if (!['true', 'false'].includes(env.ASSISTANCE_ENABLED))
    errors.push('ASSISTANCE_ENABLED must be true or false');
  env.WEBSITE_DESIGN_ENABLED ??= 'false';
  if (!['true', 'false'].includes(env.WEBSITE_DESIGN_ENABLED))
    errors.push('WEBSITE_DESIGN_ENABLED must be true or false');
  env.NEWS_AGENT_ENABLED ??= 'false';
  if (!['true', 'false'].includes(env.NEWS_AGENT_ENABLED))
    errors.push('NEWS_AGENT_ENABLED must be true or false');
  env.SWAGGER_ENABLED ??= env.NODE_ENV === 'production' ? 'false' : 'true';
  if (env.NODE_ENV === 'production') {
    for (const key of ['APP_BASE_URL', 'WEB_ORIGIN', 'ADMIN_ORIGIN', 'CDN_BASE_URL'])
      if (env[key] && !env[key].startsWith('https://'))
        errors.push(`${key}: HTTPS required in production`);
    if (env.SEED_DEMO === 'true') errors.push('SEED_DEMO is prohibited in production');
    if (Object.entries(env).some(([k, v]) => k.endsWith('_PROVIDER') && v === 'MOCK'))
      errors.push('MOCK providers are prohibited in production');
    if (env.DEV_FIXED_VERIFY_CODE) errors.push('DEV_FIXED_VERIFY_CODE is prohibited in production');
    if (env.SWAGGER_ENABLED === 'true') errors.push('SWAGGER_ENABLED must be false in production');
  }
  validateIntake(env, errors);
  validateIm(env, errors);
  validateWecom(env, errors);
  validateWechatNotify(env, errors);
  validateClinicAi(env, errors);
  validatePlatformFinance(env, errors);
  if (errors.length) throw new Error(`Configuration invalid:\n${errors.join('\n')}`);
  return env;
}
@Injectable()
export class Env {
  readonly values = validateEnv(process.env);
  get(key: string): string {
    return this.values[key] ?? '';
  }
  get fxEnabled(): boolean {
    return this.get('FX_ENABLED') === 'true';
  }
  get isProduction(): boolean {
    return this.get('NODE_ENV') === 'production';
  }
}
