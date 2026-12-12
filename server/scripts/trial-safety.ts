/** The rehearsal runner never boots Nest, workers, seeders or provider adapters. */
export class TrialError extends Error {}

export function trialEnvironment(env: NodeJS.ProcessEnv) {
  if (env.NODE_ENV === 'production')
    throw new TrialError('Trial data refuses NODE_ENV=production.');
  const raw = env.TRIAL_DATABASE_URL;
  if (!raw)
    throw new TrialError('Set TRIAL_DATABASE_URL to a dedicated local test/trial database.');
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new TrialError('Invalid TRIAL_DATABASE_URL.');
  }
  const database = url.pathname.slice(1);
  if (
    url.protocol !== 'mysql:' ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    !/^xmarching_(test|trial)(?:_[a-z0-9]+)?$/.test(database) ||
    url.search ||
    url.hash
  )
    throw new TrialError(
      'Trial data requires a loopback MySQL host and dedicated xmarching_test[_name] or xmarching_trial[_name] database.',
    );
  if (env.TRIAL_OUTBOUND !== 'OFF')
    throw new TrialError('Set TRIAL_OUTBOUND=OFF before any trial database access.');
  const modes = [
    'SMS_PROVIDER',
    'PAYMENT_MODE',
    'VOD_PROVIDER',
    'RTC_PROVIDER',
    'IM_PROVIDER',
    'OAUTH_MODE',
    'COMPANION_MODE',
    'CONTENT_PACK_AI_MODE',
    'CONTENT_SAFETY_MODE',
    'OPS_DIGEST_MODE',
    'TRTC_RECORDING_MODE',
    'WECOM_CS_MODE',
    'WECHAT_NOTIFY_MODE',
    'WX_PLATFORM_MODE',
    'ALIPAY_PLATFORM_MODE',
    'CLINIC_AI_MODE',
    'ALIPAY_ENV',
    'TRANSLATE_PROVIDER',
    'FX_PROVIDER',
  ];
  for (const key of modes)
    if (env[key] && !['MOCK', 'OFF'].includes(env[key]!))
      throw new TrialError(`${key} must be MOCK/OFF for trial data.`);
  if (env.OPS_DIGEST_WECOM_WEBHOOK)
    throw new TrialError('Remove OPS_DIGEST_WECOM_WEBHOOK for trial data.');
  if (env.SMTP_HOST && !['localhost', '127.0.0.1', '::1'].includes(env.SMTP_HOST))
    throw new TrialError('Trial data refuses a remote SMTP host.');
  return { url: raw, database, host: url.hostname };
}

export type TrialScenario = 'teaching' | 'event';
export type TrialMode = 'dry-run' | 'apply' | 'reset';
export function trialArgs(args: string[]) {
  let scenario: TrialScenario | undefined;
  let mode: TrialMode = 'dry-run';
  let modeSet = false;
  let confirmDatabase = '';
  let confirmScenario = '';
  let anchor: string | undefined;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--scenario') {
      const next = args[++index];
      if (next !== 'teaching' && next !== 'event')
        throw new TrialError('Choose --scenario teaching or event.');
      scenario = next;
    } else if (arg === '--apply' || arg === '--reset' || arg === '--dry-run') {
      if (modeSet) throw new TrialError('Choose exactly one trial mode.');
      mode = arg.slice(2) as TrialMode;
      modeSet = true;
    } else if (arg === '--confirm-database') confirmDatabase = args[++index] ?? '';
    else if (arg === '--confirm-scenario') confirmScenario = args[++index] ?? '';
    else if (arg === '--anchor') anchor = args[++index];
    else
      throw new TrialError(
        'Unknown trial argument. Use --scenario teaching|event [--dry-run|--apply|--reset].',
      );
  }
  if (!scenario) throw new TrialError('Choose --scenario teaching or event.');
  if (anchor && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000Z$/.test(anchor))
    throw new TrialError('--anchor must be an ISO UTC instant ending in .000Z.');
  return { scenario, mode, confirmDatabase, confirmScenario, anchor };
}

export function trialWriteApproval(args: ReturnType<typeof trialArgs>, database: string) {
  if (
    args.mode !== 'dry-run' &&
    (args.confirmDatabase !== database || args.confirmScenario !== args.scenario)
  )
    throw new TrialError('Writes require exact --confirm-database and --confirm-scenario values.');
}
