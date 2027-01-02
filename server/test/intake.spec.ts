import { canWrite, communityWrites, validateIntake, writeRestriction } from '../src/config/intake';
import { requireOrderIntake } from '../src/domain/orders/intake';

const values = (input: Record<string, string>) => ({ get: (key: string) => input[key] ?? '' });
const invite = values({ USER_WRITE_MODE: 'INVITED', USER_WRITE_IDS: 'alpha, beta' });
const closed = values({ USER_WRITE_MODE: 'READ_ONLY' });
const write = (path: string, id?: string, scene?: string) => ({
  path: '/api/v1/' + path,
  method: 'POST',
  id,
  scene,
});

describe('release scope', () => {
  it('requires explicit write and community settings on the acceptance site only', () => {
    const check = (env: Record<string, string>) => {
      const errors: string[] = [];
      validateIntake(env, errors);
      return errors;
    };
    const site = { ACCEPTANCE_SITE: 'true' };
    const defaults = { ...site, USER_WRITE_MODE: 'READ_ONLY', COMMUNITY_READ_ONLY: 'true' };
    expect(check({})).toEqual([]);
    expect(check(site)).toHaveLength(2);
    expect(check({ ...site, COMMUNITY_READ_ONLY: 'true' })).toHaveLength(1);
    expect(check({ ...site, USER_WRITE_MODE: 'OPEN' })).toHaveLength(1);
    expect(check(defaults)).toEqual([]);
    expect(check({ ...defaults, USER_WRITE_MODE: '' })).toHaveLength(1);
    expect(check({ ...defaults, COMMUNITY_READ_ONLY: '' })).toHaveLength(1);
    expect(check({ ...defaults, USER_WRITE_MODE: 'OPEN', COMMUNITY_READ_ONLY: 'false' })).toEqual(
      [],
    );
    const invited = { ...defaults, USER_WRITE_MODE: 'INVITED', USER_WRITE_IDS: 'alpha' };
    expect(check(invited)).toEqual([]);
    expect(canWrite(values(invited), 'alpha')).toBe(true);
    expect(communityWrites(values(invited), 'alpha')).toBe(false);
  });
  it.each<Record<string, string>>([
    { USER_WRITE_MODE: 'open' },
    { USER_WRITE_MODE: 'INVITED' },
    { USER_WRITE_MODE: 'INVITED', USER_WRITE_IDS: 'alpha', USER_WRITE_UNTIL: 'not-a-date' },
    { USER_WRITE_MODE: 'OPEN', USER_WRITE_UNTIL: '2028-01-01T00:00:00Z' },
    { USER_WRITE_MODE: 'INVITED', USER_WRITE_IDS: 'alpha, ' },
    { USER_WRITE_IDS: '*' },
    { ORDER_INTAKE_CLOSED: 'ORDER,NOT_AN_ORDER' },
    { COMMUNITY_READ_ONLY: 'yes' },
  ])('rejects unsafe configuration %j', (input) => {
    const errors: string[] = [];
    validateIntake(input, errors);
    expect(errors.length).toBeGreaterThan(0);
  });
  it('stops writing at the trial deadline even while the existing session is still valid', () => {
    const config = {
      USER_WRITE_MODE: 'INVITED',
      USER_WRITE_IDS: 'alpha',
      USER_WRITE_UNTIL: '2000-01-01T00:00:00Z',
    };
    const errors: string[] = [];
    validateIntake(config, errors);
    expect(errors).toEqual([]);
    const expired = values(config);
    expect(canWrite(expired, 'alpha')).toBe(false);
    expect(communityWrites(expired, 'alpha')).toBe(false);
    expect(writeRestriction(expired, write('orders', 'alpha'))).toBe('TRIAL_WRITE_RESTRICTED');
    expect(writeRestriction(expired, write('auth/logout', 'alpha'))).toBeUndefined();
  });
  it('limits writes to explicit existing users without changing public reads', () => {
    expect(canWrite(values({}))).toBe(true);
    expect(canWrite(invite, 'alpha')).toBe(true);
    expect(canWrite(invite, 'alp')).toBe(false);
    expect(canWrite(invite, 'Beta')).toBe(false);
    expect(writeRestriction(invite, write('posts', 'beta'))).toBeUndefined();
    expect(writeRestriction(invite, write('posts', 'else'))).toBe('TRIAL_WRITE_RESTRICTED');
    expect(writeRestriction(closed, { ...write('posts'), method: 'GET' })).toBeUndefined();
    expect(writeRestriction(closed, write('posts', 'alpha'))).toBe('TRIAL_WRITE_RESTRICTED');
  });
  it('allows only lesson playback through the read-only gate, leaving progress and edits closed', () => {
    const lesson = 'lessons/01ARZ3NDEKTSV4RRFFQ69G5FAV';
    for (const env of [closed, invite]) {
      expect(writeRestriction(env, write(lesson + '/play'))).toBeUndefined();
      expect(writeRestriction(env, write(lesson + '/play', 'other'))).toBeUndefined();
      for (const path of [lesson + '/progress', lesson + '/play/edit', 'lessons/x/play', 'posts'])
        expect(writeRestriction(env, write(path, 'other'))).toBe('TRIAL_WRITE_RESTRICTED');
      expect(writeRestriction(env, { ...write(lesson + '/play'), method: 'DELETE' })).toBe(
        'TRIAL_WRITE_RESTRICTED',
      );
    }
  });
  it('allows existing sign-in, recovery and deletion, closes every registration channel even to invited users', () => {
    for (const path of [
      'auth/login',
      'auth/logout',
      'auth/refresh',
      'auth/password/reset',
      'me/deletion',
      'me/deletion/cancel',
    ])
      expect(writeRestriction(closed, write(path))).toBeUndefined();
    for (const scene of ['LOGIN', 'RESET_PASSWORD', 'DELETE_ACCOUNT', 'GUARDIAN_RESET'])
      expect(writeRestriction(closed, write('auth/codes', undefined, scene))).toBeUndefined();
    for (const path of [
      'auth/register',
      'auth/register-student',
      'AUTH/CODES/',
      'auth/oauth/start',
    ])
      expect(writeRestriction(invite, write(path, 'alpha', 'REGISTER'))).toBe(
        'TRIAL_REGISTRATION_CLOSED',
      );
    expect(writeRestriction(invite, { ...write('auth/oauth/finish'), method: 'GET' })).toBe(
      'TRIAL_REGISTRATION_CLOSED',
    );
  });
  it('can turn off community writes alone and keeps unrelated actions available', () => {
    const read = values({ COMMUNITY_READ_ONLY: 'true' });
    expect(communityWrites(read, 'alpha')).toBe(false);
    for (const path of [
      'POSTS/',
      'comments/id',
      'reactions',
      'clinics/x',
      'clinic-submissions',
      'community/commercial',
    ])
      expect(writeRestriction(read, write(path, 'alpha'))).toBe('COMMUNITY_READ_ONLY');
    expect(writeRestriction(read, write('registrations', 'alpha'))).toBeUndefined();
  });
  it('stops only the listed business at order creation', () => {
    const keys = [
      'ORDER',
      'MARKET_ORDER',
      'DRIVE_ORDER',
      'LEARN_ORDER',
      'MATCHING_DEAL',
      'REGISTRATION',
      'ORG_SUBSCRIPTION',
    ] as const;
    const errors: string[] = [];
    validateIntake({ ORDER_INTAKE_CLOSED: keys.join(', ') }, errors);
    expect(errors).toEqual([]);
    for (const key of keys) {
      expect(() => requireOrderIntake(' ' + key + ' ', key)).toThrow();
      expect(() =>
        requireOrderIntake(keys.filter((other) => other !== key).join(','), key),
      ).not.toThrow();
    }
  });
});
