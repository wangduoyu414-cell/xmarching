import type { Env } from './env';
import { INTAKE_BUSINESSES, IntakeDto } from './intake.dto';

type Settings = Pick<Env, 'get'>;

export function intakeSnapshot(env: Settings, id?: string): IntakeDto {
  const open = (env.get('USER_WRITE_MODE') || 'OPEN') === 'OPEN';
  const closed = env
    .get('ORDER_INTAKE_CLOSED')
    .split(',')
    .map((value) => value.trim());
  return {
    writeEnabled: canWrite(env, id),
    registrationEnabled: open,
    oauthEnabled: open,
    closedOrderTypes: INTAKE_BUSINESSES.filter((business) => closed.includes(business)),
  };
}

export function validateIntake(env: Record<string, string>, errors: string[]) {
  if (env.ACCEPTANCE_SITE === 'true') {
    if (env.USER_WRITE_MODE === undefined)
      errors.push('USER_WRITE_MODE must be set explicitly on the acceptance site');
    if (env.COMMUNITY_READ_ONLY === undefined)
      errors.push('COMMUNITY_READ_ONLY must be set explicitly on the acceptance site');
  }
  if (env.DRIVE_TRIAL_IDS?.trim()) {
    const ids = env.DRIVE_TRIAL_IDS.split(',').map((id) => id.trim());
    if (
      env.ACCEPTANCE_SITE !== 'true' ||
      env.USER_WRITE_MODE !== 'READ_ONLY' ||
      ids.length > 3 ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(id))
    )
      errors.push(
        'DRIVE_TRIAL_IDS requires a read-only acceptance site and up to three distinct user IDs',
      );
  }
  const mode = env.USER_WRITE_MODE ?? 'OPEN';
  if (!['OPEN', 'INVITED', 'READ_ONLY'].includes(mode))
    errors.push('USER_WRITE_MODE must be OPEN, INVITED or READ_ONLY');
  if (env.COMMUNITY_READ_ONLY !== undefined && !['true', 'false'].includes(env.COMMUNITY_READ_ONLY))
    errors.push('COMMUNITY_READ_ONLY must be true or false');
  if (env.USER_WRITE_UNTIL?.trim()) {
    const until = env.USER_WRITE_UNTIL;
    const time = Date.parse(until);
    if (
      mode !== 'INVITED' ||
      !Number.isFinite(time) ||
      new Date(time).toISOString().replace('.000Z', 'Z') !== until
    )
      errors.push(
        'USER_WRITE_UNTIL requires INVITED and a UTC timestamp such as 2027-01-10T12:00:00Z',
      );
  }
  if (mode === 'INVITED' && !env.USER_WRITE_IDS?.trim())
    errors.push('USER_WRITE_IDS required in INVITED mode');
  if (
    env.USER_WRITE_IDS?.trim() &&
    !env.USER_WRITE_IDS.split(',').every((id) => /^[0-9A-Za-z_-]{1,26}$/.test(id.trim()))
  )
    errors.push('Invalid USER_WRITE_IDS');
  if (
    env.ORDER_INTAKE_CLOSED?.trim() &&
    !env.ORDER_INTAKE_CLOSED.split(',').every(
      (key) =>
        key.trim() === 'DRIVE_ORDER' ||
        INTAKE_BUSINESSES.some((business) => business === key.trim()),
    )
  )
    errors.push('Invalid ORDER_INTAKE_CLOSED');
}

export function canWrite(env: Settings, id?: string) {
  const mode = env.get('USER_WRITE_MODE') || 'OPEN';
  const until = env.get('USER_WRITE_UNTIL');
  if (until && !(Date.parse(until) > Date.now())) return false;
  return (
    mode === 'OPEN' ||
    (mode === 'INVITED' &&
      !!id &&
      env
        .get('USER_WRITE_IDS')
        .split(',')
        .some((key) => key.trim() === id))
  );
}

export function driveTrial(env: Settings, id?: string) {
  if (env.get('ACCEPTANCE_SITE') !== 'true' || env.get('USER_WRITE_MODE') !== 'READ_ONLY')
    return false;
  const ids = env.get('DRIVE_TRIAL_IDS').trim();
  return !!ids && (id === undefined || ids.split(',').some((key) => key.trim() === id));
}

export function communityWrites(env: Settings, id?: string) {
  return env.get('COMMUNITY_READ_ONLY') !== 'true' && canWrite(env, id);
}

interface Action {
  method: string;
  path: string;
  id?: string;
  scene?: unknown;
}

// Administrative actions and authenticated provider callbacks have independent authorization.
export function writeRestriction(env: Settings, action: Action) {
  const path = action.path.toLowerCase().replace(/\/+$/, '');
  const limited = (env.get('USER_WRITE_MODE') || 'OPEN') !== 'OPEN';
  if (limited && /^\/api\/v1\/auth\/oauth(?:\/|$)/.test(path)) return 'TRIAL_REGISTRATION_CLOSED';
  if (['HEAD', 'GET', 'OPTIONS'].includes(action.method)) return;
  if (limited) {
    // Playback issues a short-lived credential. Course access is checked by Courses.play.
    if (action.method === 'POST' && /^\/api\/v1\/lessons\/[0-9a-hjkmnp-tv-z]{26}\/play$/.test(path))
      return;
    if (
      path === '/api/v1/auth/codes' &&
      typeof action.scene === 'string' &&
      ['LOGIN', 'RESET_PASSWORD', 'GUARDIAN_RESET', 'DELETE_ACCOUNT'].includes(action.scene)
    )
      return;
    if (
      /^\/api\/v1\/auth\/(?:login|logout|refresh|password\/reset)$/.test(path) ||
      /^\/api\/v1\/me\/deletion(?:\/cancel)?$/.test(path)
    )
      return;
    if (/^\/api\/v1\/auth\/(?:register(?:-student)?|codes)$/.test(path))
      return 'TRIAL_REGISTRATION_CLOSED';
    if (
      action.method === 'POST' &&
      action.id &&
      driveTrial(env, action.id) &&
      /^\/api\/v1\/me\/drive\/(?:uploads|files\/[0-9a-hjkmnp-tv-z]{26}\/(?:complete|rename|remove))$/.test(
        path,
      )
    )
      return;
    if (!canWrite(env, action.id)) return 'TRIAL_WRITE_RESTRICTED';
  }
  if (
    /^\/api\/v1\/(?:posts|comments|reactions|clinics|clinic-submissions|community\/commercial)(?:\/|$)/.test(
      path,
    ) &&
    !communityWrites(env, action.id)
  )
    return 'COMMUNITY_READ_ONLY';
}
