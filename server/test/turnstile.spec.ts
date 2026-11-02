import { Env, validateEnv } from '../src/config/env';
import { Turnstile } from '../src/infra/turnstile';
import { testEnv } from './env';

describe('Turnstile verification boundary', () => {
  const values = {
    ...testEnv(),
    CAPTCHA_PROVIDER: 'TURNSTILE',
    CAPTCHA_APP_ID: 'sitekey',
    CAPTCHA_SECRET: 'private-key',
    WEB_ORIGIN: 'https://www.example.test',
    ADMIN_ORIGIN: 'https://admin.example.test',
  };
  const env = (overrides = {}) =>
    ({
      get: (k: string) => (({ ...values, ...overrides }) as Record<string, string>)[k] ?? '',
      isProduction: false,
    }) as Env;
  const input = { ticket: 'widget-token', ip: '192.0.2.1', scene: 'sendCode' };
  afterEach(() => jest.restoreAllMocks());
  it('sends server-side verification and binds tokens to the correct hostname and action', async () => {
    const fetcher = jest.spyOn(global, 'fetch');
    for (const [result, expected] of [
      [{ success: true, hostname: 'www.example.test', action: 'sendCode' }, true],
      [{ success: true, hostname: 'evil.test', action: 'sendCode' }, false],
      [{ success: true, hostname: 'www.example.test', action: 'vote' }, false],
      [{ success: true }, false],
      [{ success: 'true', hostname: 'www.example.test', action: 'sendCode' }, false],
      [{ success: false, 'error-codes': ['timeout-or-duplicate'] }, false],
      [null, false],
    ] as const) {
      fetcher.mockResolvedValueOnce(Response.json(result));
      expect(await new Turnstile(env()).verify(input)).toBe(expected);
    }
    expect((fetcher.mock.calls[0][1]?.body as URLSearchParams).get('response')).toBe(input.ticket);
    expect((fetcher.mock.calls[0][1]?.body as URLSearchParams).get('remoteip')).toBe(input.ip);
    fetcher.mockResolvedValueOnce(
      Response.json({ success: true, hostname: 'www.example.test', action: 'ADMIN_LOGIN' }),
    );
    expect(await new Turnstile(env()).verify({ ...input, scene: 'ADMIN_LOGIN' })).toBe(false);
    fetcher.mockResolvedValueOnce(
      Response.json({ success: true, hostname: 'admin.example.test', action: 'ADMIN_LOGIN' }),
    );
    expect(await new Turnstile(env()).verify({ ...input, scene: 'ADMIN_LOGIN' })).toBe(true);
  });
  it('fails closed for HTTP errors, timeouts, malformed JSON and oversized tokens', async () => {
    const fetcher = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('', { status: 503 }))
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(new Response('invalid json'));
    for (let i = 0; i < 3; i++) expect(await new Turnstile(env()).verify(input)).toBe(false);
    expect(await new Turnstile(env()).verify({ ...input, ticket: 'a'.repeat(2049) })).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
  it('permits the documented dummy response only with non-production test keys', async () => {
    const key = '1x0000000000000000000000000000000AA';
    jest
      .spyOn(global, 'fetch')
      .mockImplementation(async () =>
        Response.json({ success: true, hostname: 'localhost', action: 'test' }),
      );
    const dummy = { ...input, ticket: 'XXXX.DUMMY.TOKEN.XXXX' };
    expect(await new Turnstile(env({ CAPTCHA_SECRET: key })).verify(dummy)).toBe(true);
    expect(await new Turnstile(env({ CAPTCHA_SECRET: key })).verify(input)).toBe(false);
    jest
      .spyOn(global, 'fetch')
      .mockImplementation(async () =>
        Response.json({
          success: true,
          hostname: 'example.com',
          metadata: { result_with_testing_key: true },
        }),
      );
    expect(await new Turnstile(env({ CAPTCHA_SECRET: key })).verify(dummy)).toBe(true);
    expect(await new Turnstile(env()).verify(dummy)).toBe(false);
    expect(await new Turnstile(env()).verify(input)).toBe(false);
    expect(() => validateEnv(values)).not.toThrow();
    expect(() => validateEnv({ ...values, CAPTCHA_SECRET: '' })).toThrow('CAPTCHA_SECRET');
    expect(() => validateEnv({ ...values, NODE_ENV: 'production', CAPTCHA_SECRET: key })).toThrow(
      'test keys are prohibited',
    );
    expect(() =>
      validateEnv({
        ...values,
        NODE_ENV: 'production',
        CAPTCHA_APP_ID: '1x00000000000000000000AA',
      }),
    ).toThrow('test keys are prohibited');
  });
});
