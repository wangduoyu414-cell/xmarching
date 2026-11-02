import 'reflect-metadata';
import { generateKeyPairSync, createHash } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { Env, validateEnv } from '../src/config/env';
import { oauthAvailable, oauthFeatures } from '../src/config/oauth';
import { OAuthPlatforms } from '../src/infra/oauth-platforms';
import { decrypt } from '../src/common/crypto';
import { testEnv } from './env';

const jwt = new JwtService();
const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
const privateKey = rsa.privateKey.export({ type: 'pkcs8', format: 'pem' });
const ec = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const jwk = {
  ...rsa.publicKey.export({ format: 'jwk' }),
  kid: 'fixture-key',
  alg: 'RS256',
  use: 'sig',
};
const json = (v: unknown) =>
  new Response(JSON.stringify(v), { headers: { 'content-type': 'application/json' } });
function setup() {
  const raw: Record<string, string> = {
    ...testEnv(),
    OAUTH_MODE: 'LIVE',
    WEB_ORIGIN: 'https://web.example.test',
  };
  for (const provider of ['GOOGLE', 'APPLE', 'QQ', 'WECHAT_OPEN', 'WECHAT_MP'])
    Object.assign(raw, {
      [`OAUTH_${provider}_CLIENT_ID`]: provider + '-app',
      [`OAUTH_${provider}_CLIENT_SECRET`]: 'fixture-secret',
      [`OAUTH_${provider}_REDIRECT_URI`]: 'https://web.example.test/auth/' + provider,
    });
  Object.assign(raw, {
    OAUTH_APPLE_PRIVATE_KEY: ec.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    OAUTH_APPLE_TEAM_ID: 'TEAM123456',
    OAUTH_APPLE_KEY_ID: 'KEY1234567',
  });
  const values = validateEnv(raw);
  const env = { values, get: (k: string) => values[k] ?? '' } as Env;
  return { env, adapter: new OAuthPlatforms(env) };
}
afterEach(() => jest.restoreAllMocks());

test('LIVE capabilities need complete credentials and exact website HTTPS callbacks; production rejects MOCK', () => {
  const { env, adapter } = setup();
  expect(oauthAvailable(env, 'XHS')).toBe(false);
  expect(() => validateEnv({ ...env.values, NODE_ENV: 'production', OAUTH_MODE: 'MOCK' })).toThrow(
    'OAUTH_MODE',
  );
  expect(() => validateEnv({ ...env.values, OAUTH_QQ_CLIENT_SECRET: '' })).toThrow(
    'OAUTH_QQ_CLIENT_SECRET',
  );
  expect(() =>
    validateEnv({ ...env.values, OAUTH_GOOGLE_REDIRECT_URI: 'https://foreign.example/callback' }),
  ).toThrow('OAUTH_GOOGLE_REDIRECT_URI');
  expect(() =>
    adapter.prepare('GOOGLE', 'https://web.example.test/arbitrary', 'state', false),
  ).toThrow('VALIDATION_FAILED');
  env.values.OAUTH_GOOGLE_CLIENT_SECRET = '';
  expect(oauthFeatures(env, { googleLogin: true, qqLogin: true, xhsLogin: true })).toMatchObject({
    googleLogin: false,
    qqLogin: true,
    xhsLogin: false,
  });
});

test('Google exchanges the server-held PKCE verifier and validates signed identity without trusting provider email', async () => {
  const { adapter } = setup();
  const auth = adapter.prepare('GOOGLE', 'https://web.example.test/auth/GOOGLE', 'state', false);
  const authorize = new URL(auth.url);
  expect(authorize.searchParams.get('code_challenge')).toBe(
    createHash('sha256').update(auth.saved.verifier).digest('base64url'),
  );
  let exchanged = false;
  const fetcher = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    expect(init?.redirect).toBe('error');
    if (String(url).endsWith('/certs')) return json({ keys: [jwk] });
    expect(String(url)).toBe('https://oauth2.googleapis.com/token');
    const body = init?.body as URLSearchParams;
    expect(body.get('code_verifier')).toBe(auth.saved.verifier);
    expect(body.get('redirect_uri')).toBe(auth.saved.redirect);
    exchanged = true;
    return json({
      id_token: jwt.sign(
        { nonce: auth.saved.oidcNonce, name: 'Player', email: 'untrusted@example.test' },
        {
          privateKey,
          keyid: jwk.kid,
          algorithm: 'RS256',
          issuer: 'https://accounts.google.com',
          audience: auth.saved.clientId,
          subject: 'google-subject',
          expiresIn: 600,
        },
      ),
    });
  });
  const proof = await adapter.exchange('GOOGLE', 'c'.repeat(300), auth.saved);
  expect(exchanged).toBe(true);
  expect(proof).toEqual({
    provider: 'GOOGLE',
    openId: 'google-subject',
    unionId: null,
    profile: { nickname: 'Player', avatarUrl: null },
    issuedAt: expect.any(Number),
  });
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test('Google rejects wrong signature, audience, issuer, nonce, expiry and unknown key without leaking token bodies', async () => {
  const { adapter } = setup();
  const { saved } = adapter.prepare(
    'GOOGLE',
    'https://web.example.test/auth/GOOGLE',
    'state',
    false,
  );
  const base = {
    iss: 'https://accounts.google.com',
    aud: saved.clientId,
    sub: 'subject',
    nonce: saved.oidcNonce,
    exp: Math.floor(Date.now() / 1000) + 600,
  };
  let encoded = '';
  const fetcher = jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (u) =>
      String(u).endsWith('/certs') ? json({ keys: [jwk] }) : json({ id_token: encoded }),
    );
  for (const patch of [
    { aud: 'other' },
    { iss: 'https://evil.example' },
    { nonce: 'other' },
    { exp: 1 },
    { exp: undefined },
    { azp: 'other' },
  ]) {
    encoded = jwt.sign(
      Object.fromEntries(
        Object.entries({ ...base, ...patch }).filter(([, value]) => value !== undefined),
      ),
      { privateKey, keyid: jwk.kid, algorithm: 'RS256' },
    );
    await expect(adapter.exchange('GOOGLE', 'private-code', saved)).rejects.toThrow('LOGIN_FAILED');
  }
  encoded = jwt.sign(base, { privateKey, keyid: 'untrusted-kid', algorithm: 'RS256' });
  await expect(adapter.exchange('GOOGLE', 'private-code', saved)).rejects.toThrow('LOGIN_FAILED');
  encoded = jwt.sign(base, { secret: 'attacker-key', keyid: jwk.kid, algorithm: 'HS256' });
  await expect(adapter.exchange('GOOGLE', 'private-code', saved)).rejects.toThrow('LOGIN_FAILED');
  const impostor = generateKeyPairSync('rsa', { modulusLength: 2048 });
  encoded = jwt.sign(base, {
    privateKey: impostor.privateKey.export({ type: 'pkcs8', format: 'pem' }),
    keyid: jwk.kid,
    algorithm: 'RS256',
  });
  await expect(adapter.exchange('GOOGLE', 'private-code', saved)).rejects.toThrow('LOGIN_FAILED');
  expect(fetcher.mock.calls.filter(([u]) => String(u).endsWith('/certs'))).toHaveLength(1);
});

test('Apple uses code/query without profile scopes, signs ES256 client secrets and encrypts revocable credentials', async () => {
  const { env, adapter } = setup();
  const auth = adapter.prepare('APPLE', 'https://web.example.test/auth/APPLE', 'state', false);
  expect(new URL(auth.url).searchParams.get('scope')).toBeNull();
  expect(new URL(auth.url).searchParams.get('response_mode')).toBe('query');
  let revoked = false;
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (u, init) => {
    if (String(u).endsWith('/keys')) return json({ keys: [jwk] });
    const body = init?.body as URLSearchParams;
    const client = jwt.verify(body.get('client_secret')!, {
      publicKey: ec.publicKey.export({ type: 'spki', format: 'pem' }),
      algorithms: ['ES256'],
      issuer: 'TEAM123456',
      audience: 'https://appleid.apple.com',
      subject: 'APPLE-app',
    });
    expect(client.exp - client.iat).toBe(300);
    if (String(u).endsWith('/revoke')) {
      expect(body.get('token')).toBe('private-refresh');
      revoked = true;
      return new Response(null, { status: 200 });
    }
    return json({
      refresh_token: 'private-refresh',
      id_token: jwt.sign(
        { nonce: auth.saved.oidcNonce },
        {
          privateKey,
          keyid: jwk.kid,
          algorithm: 'RS256',
          issuer: 'https://appleid.apple.com',
          audience: auth.saved.clientId,
          subject: 'apple.subject',
          expiresIn: 600,
        },
      ),
    });
  });
  const proof = await adapter.exchange('APPLE', 'authorization-code', auth.saved);
  expect(proof.tokenCipher).not.toContain('private-refresh');
  expect(JSON.parse(decrypt(proof.tokenCipher!, env))).toMatchObject({
    clientId: 'APPLE-app',
    refreshToken: 'private-refresh',
  });
  await adapter.revokeApple(proof.tokenCipher!);
  expect(revoked).toBe(true);
});

test('QQ validates app ownership and WeChat validates openId and unionId before returning a proof', async () => {
  const { adapter } = setup();
  let invalid = false;
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (u) => {
    const url = new URL(String(u));
    if (url.host === 'graph.qq.com') {
      expect(url.searchParams.get('fmt')).toBe('json');
      return json(
        url.pathname.endsWith('/me')
          ? { client_id: invalid ? 'other' : 'QQ-app', openid: 'qq-user' }
          : { access_token: 'qq-token' },
      );
    }
    return json(
      url.pathname.endsWith('/userinfo')
        ? { openid: invalid ? 'other-user' : 'wx-user', unionid: 'wx-union', nickname: 'Player' }
        : { openid: 'wx-user', unionid: 'wx-union', access_token: 'wx-token' },
    );
  });
  const qq = adapter.prepare('QQ', 'https://web.example.test/auth/QQ', 'state', true);
  expect((await adapter.exchange('QQ', 'code', qq.saved)).openId).toBe('qq-user');
  invalid = true;
  await expect(adapter.exchange('QQ', 'code', qq.saved)).rejects.toThrow('LOGIN_FAILED');
  invalid = false;
  for (const p of ['WECHAT_OPEN', 'WECHAT_MP'] as const) {
    const auth = adapter.prepare(p, 'https://web.example.test/auth/' + p, 'state', false);
    expect((await adapter.exchange(p, 'code', auth.saved)).unionId).toBe('wx-union');
    invalid = true;
    await expect(adapter.exchange(p, 'code', auth.saved)).rejects.toThrow('LOGIN_FAILED');
    invalid = false;
  }
});

test('Apple notifications require Apple signatures/app ownership and support events without exp', async () => {
  const { adapter } = setup();
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(json({ keys: [jwk] }));
  const event = {
    type: 'consent-revoked',
    sub: 'apple.subject',
    event_time: Math.floor(Date.now() / 1000),
  };
  const signed = (audience: string) =>
    jwt.sign(
      { events: event, jti: 'notification-1' },
      {
        privateKey,
        keyid: jwk.kid,
        algorithm: 'RS256',
        issuer: 'https://appleid.apple.com',
        audience,
      },
    );
  expect(await adapter.appleEvent(signed('APPLE-app'))).toMatchObject({
    id: 'notification-1',
    openId: 'apple.subject',
    type: 'consent-revoked',
  });
  await expect(adapter.appleEvent(signed('foreign-app'))).rejects.toThrow('UNAUTHENTICATED');
  await expect(adapter.appleEvent('invalid')).rejects.toThrow('UNAUTHENTICATED');
});
