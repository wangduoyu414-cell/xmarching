import { SecurityGuard } from '../src/common/security';
import { Env, validateEnv } from '../src/config/env';
import { testEnv } from './env';

const web = 'http://127.0.0.1:37603';
const learn = 'http://127.0.0.1:3081';
const base = { ...testEnv(), WEB_ORIGIN: web };
const configured = { ...base, LOCAL_LEARN_ORIGIN: learn };

test.each([
  ['development', 'http://localhost'],
  ['test', 'http://127.0.0.1'],
  ['development', 'https://[::1]'],
])('accepts an explicit matching local origin in %s on %s', (NODE_ENV, host) => {
  expect(
    validateEnv({
      ...base,
      NODE_ENV,
      WEB_ORIGIN: host + ':37603',
      LOCAL_LEARN_ORIGIN: host + ':3081',
    }).LOCAL_LEARN_ORIGIN,
  ).toBe(host + ':3081');
});

test.each([
  { NODE_ENV: 'production' },
  { NODE_ENV: 'staging' },
  { LOCAL_LEARN_ORIGIN: 'http://127.0.0.1:3082' },
  { LOCAL_LEARN_ORIGIN: 'http://localhost:3081' },
  { LOCAL_LEARN_ORIGIN: 'https://127.0.0.1:3081' },
  { LOCAL_LEARN_ORIGIN: 'http://127.0.0.1:3081/' },
  { LOCAL_LEARN_ORIGIN: 'http://127.0.0.1:3081,https://other.example' },
  { WEB_ORIGIN: 'https://example.org', LOCAL_LEARN_ORIGIN: 'https://example.org:3081' },
  { WEB_ORIGIN: 'http://127.0.0.2', LOCAL_LEARN_ORIGIN: 'http://127.0.0.2:3081' },
])('rejects an invalid local academy configuration %j', (override) => {
  expect(() => validateEnv({ ...configured, ...override })).toThrow(/LOCAL_LEARN_ORIGIN/);
});

function write(
  origin: string | undefined,
  path = '/api/v1/auth/refresh',
  admin = false,
  config: NodeJS.ProcessEnv = configured,
  referer?: string,
) {
  const values = validateEnv(config);
  const env = { get: (key: string) => values[key] ?? '' } as Env;
  const reflector = {
    get: () => undefined,
    getAllAndOverride: (key: string) => {
      if (key === 'audience') return admin ? 'admin' : 'user';
      if (key === 'public') return true;
    },
  };
  const headers: Record<string, string | undefined> = {
    origin,
    referer,
    'x-requested-with': admin ? 'xmarching-admin' : 'xmarching-web',
  };
  const unused = {} as never;
  const guard = new SecurityGuard(
    reflector as never,
    unused,
    unused,
    env,
    unused,
    { check: jest.fn() } as never,
    unused,
    unused,
  );
  return guard.canActivate({
    getHandler: jest.fn(),
    getClass: jest.fn(),
    switchToHttp: () => ({
      getRequest: () => ({ method: 'POST', path, get: (key: string) => headers[key] }),
      getResponse: () => ({ setHeader: jest.fn() }),
    }),
  } as never);
}

test('only the configured Origin header can extend non-admin user writes', async () => {
  await expect(write(learn)).resolves.toBe(true);
  await expect(write(learn, '/api/v1/lessons/lesson/play')).resolves.toBe(true);
  await expect(write(learn, undefined, false, base)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  await expect(write(web, undefined, false, base)).resolves.toBe(true);
  await expect(write(base.ADMIN_ORIGIN, '/api/admin/v1/auth/refresh', true, base)).resolves.toBe(
    true,
  );
  for (const request of [
    () => write(learn, '/api/admin/v1/auth/refresh', true),
    () => write(learn, '/api/v1/auth/refresh', true),
    () => write(learn, '/api/admin/v1/auth/refresh'),
    () => write('http://127.0.0.1:3082'),
    () => write(undefined, undefined, false, configured, learn + '/learn'),
    () => write('https://other.example', undefined, false, configured, web + '/learn'),
  ])
    await expect(request()).rejects.toMatchObject({ code: 'FORBIDDEN' });
});
