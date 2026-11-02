import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, createPublicKey, JsonWebKeyInput } from 'node:crypto';
import { Env } from '../config/env';
import { oauthAvailable } from '../config/oauth';
import { BizException } from '../common/errors/biz.exception';
import { decrypt, encrypt, token } from '../common/crypto';
import type { OAuthProof } from '../domain/auth/oauth-identity';
import type { UserIdentityProvider } from '../generated/prisma/client';

export interface PlatformAuthorization {
  clientId: string;
  redirect: string;
  oidcNonce: string;
  verifier: string;
}
type ObjectData = Record<string, unknown>;
const object = (v: unknown): ObjectData => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('Invalid provider response');
  return v as ObjectData;
};
const str = (v: unknown, max = 8192) => {
  if (typeof v !== 'string' || !v || v.length > max) throw new Error('Invalid provider response');
  return v;
};
const identity = (v: unknown) => {
  const id = str(v, 128);
  if (!/^[A-Za-z0-9_.-]+$/.test(id)) throw new Error('Invalid provider identity');
  return id;
};
const profile = (data: ObjectData) => {
  let avatarUrl: string | null = null;
  if (typeof data.picture === 'string' && data.picture.length <= 2000) {
    try {
      const u = new URL(data.picture);
      if (u.protocol === 'https:' && !u.username && !u.password) avatarUrl = u.href;
    } catch {
      /* Profile is optional. */
    }
  }
  return {
    nickname: typeof data.name === 'string' ? data.name.slice(0, 100) || null : null,
    avatarUrl,
  };
};

@Injectable()
export class OAuthPlatforms {
  private readonly jwt = new JwtService();
  private readonly jwks = new Map<string, { keys: ObjectData[]; fetched: number }>();
  constructor(private readonly env: Env) {}
  value(provider: UserIdentityProvider, field: string) {
    return this.env.get(`OAUTH_${provider}_${field}`);
  }
  prepare(provider: UserIdentityProvider, redirect: string, state: string, mobile: boolean) {
    if (!oauthAvailable(this.env, provider) || this.env.get('OAUTH_MODE') !== 'LIVE')
      throw new BizException('FEATURE_DISABLED');
    if (redirect !== this.value(provider, 'REDIRECT_URI'))
      throw new BizException('VALIDATION_FAILED');
    const saved: PlatformAuthorization = {
      clientId: this.value(provider, 'CLIENT_ID'),
      redirect,
      oidcNonce: token(),
      verifier: token(),
    };
    let endpoint: string;
    const params: Record<string, string> = {
      client_id: saved.clientId,
      redirect_uri: redirect,
      response_type: 'code',
      state,
    };
    switch (provider) {
      case 'GOOGLE':
        endpoint = 'https://accounts.google.com/o/oauth2/v2/auth';
        Object.assign(params, {
          scope: 'openid profile',
          nonce: saved.oidcNonce,
          code_challenge_method: 'S256',
          code_challenge: createHash('sha256').update(saved.verifier).digest('base64url'),
        });
        break;
      case 'APPLE':
        endpoint = 'https://appleid.apple.com/auth/authorize';
        // No Apple name/email scope: contact verification remains in our existing bind flow.
        Object.assign(params, { response_mode: 'query', nonce: saved.oidcNonce });
        break;
      case 'QQ':
        endpoint = 'https://graph.qq.com/oauth2.0/authorize';
        params.scope = 'get_user_info';
        if (mobile) params.display = 'mobile';
        break;
      case 'WECHAT_OPEN':
      case 'WECHAT_MP':
        endpoint =
          provider === 'WECHAT_OPEN'
            ? 'https://open.weixin.qq.com/connect/qrconnect'
            : 'https://open.weixin.qq.com/connect/oauth2/authorize';
        delete params.client_id;
        Object.assign(params, {
          appid: saved.clientId,
          scope: provider === 'WECHAT_OPEN' ? 'snsapi_login' : 'snsapi_userinfo',
        });
        break;
      default:
        throw new BizException('FEATURE_DISABLED');
    }
    const url = new URL(endpoint);
    url.search = new URLSearchParams(params).toString();
    if (provider.startsWith('WECHAT_')) url.hash = 'wechat_redirect';
    return { saved, url: url.href };
  }
  private async json(url: string, params?: Record<string, string>) {
    const response = await fetch(url, {
      method: params ? 'POST' : 'GET',
      ...(params
        ? {
            body: new URLSearchParams(params),
            headers: { 'content-type': 'application/x-www-form-urlencoded' },
          }
        : {}),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('OAuth provider request failed');
    const data = object(await response.json());
    if (data.error || (data.errcode !== undefined && data.errcode !== 0))
      throw new Error('OAuth provider rejected request');
    return data;
  }
  private get(url: string, params: Record<string, string>) {
    return this.json(url + '?' + new URLSearchParams(params));
  }
  private async signedToken(
    provider: 'GOOGLE' | 'APPLE',
    raw: unknown,
    clientId: string,
    nonce?: string,
  ) {
    const encoded = str(raw, 16384);
    const decoded = this.jwt.decode(encoded, { complete: true });
    const kid = str(decoded?.header?.kid, 256);
    if (decoded?.header?.alg !== 'RS256') throw new Error('Invalid signing algorithm');
    const endpoint =
      provider === 'GOOGLE'
        ? 'https://www.googleapis.com/oauth2/v3/certs'
        : 'https://appleid.apple.com/auth/keys';
    let cached = this.jwks.get(provider);
    if (
      !cached ||
      Date.now() - cached.fetched > 600000 ||
      (!cached.keys.some((k) => k.kid === kid) && Date.now() - cached.fetched > 30000)
    ) {
      const data = await this.json(endpoint);
      if (!Array.isArray(data.keys) || data.keys.length > 20)
        throw new Error('Invalid signing keys');
      cached = { keys: data.keys.map(object), fetched: Date.now() };
      this.jwks.set(provider, cached);
    }
    const keys = cached.keys.filter(
      (k) =>
        k.kid === kid &&
        k.kty === 'RSA' &&
        (!k.alg || k.alg === 'RS256') &&
        (!k.use || k.use === 'sig'),
    );
    if (keys.length !== 1) throw new Error('Unknown signing key');
    const key = createPublicKey({ key: keys[0] as JsonWebKeyInput['key'], format: 'jwk' }).export({
      type: 'spki',
      format: 'pem',
    });
    const payload = await this.jwt.verifyAsync<ObjectData>(encoded, {
      publicKey: key,
      algorithms: ['RS256'],
      audience: clientId,
      issuer:
        provider === 'GOOGLE'
          ? ['https://accounts.google.com', 'accounts.google.com']
          : 'https://appleid.apple.com',
      ...(nonce ? { nonce } : {}),
      clockTolerance: 30,
    });
    if (
      typeof payload.iat !== 'number' ||
      !Number.isFinite(payload.iat) ||
      payload.iat > Date.now() / 1000 + 30 ||
      (payload.azp !== undefined && payload.azp !== clientId) ||
      (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== clientId)
    )
      throw new Error('Invalid identity claims');
    return payload;
  }
  private appleSecret() {
    return this.jwt.sign(
      {},
      {
        privateKey: this.value('APPLE', 'PRIVATE_KEY').replace(/\\n/g, '\n'),
        algorithm: 'ES256',
        keyid: this.value('APPLE', 'KEY_ID'),
        issuer: this.value('APPLE', 'TEAM_ID'),
        subject: this.value('APPLE', 'CLIENT_ID'),
        audience: 'https://appleid.apple.com',
        expiresIn: 300,
      },
    );
  }
  async wechatTicket() {
    try {
      const access = await this.get('https://api.weixin.qq.com/cgi-bin/token', {
        grant_type: 'client_credential',
        appid: this.value('WECHAT_MP', 'CLIENT_ID'),
        secret: this.value('WECHAT_MP', 'CLIENT_SECRET'),
      });
      const data = await this.get('https://api.weixin.qq.com/cgi-bin/ticket/getticket', {
        access_token: str(access.access_token),
        type: 'jsapi',
      });
      if (
        !Number.isInteger(data.expires_in) ||
        Number(data.expires_in) < 120 ||
        Number(data.expires_in) > 7200
      )
        throw new Error('Invalid ticket lifetime');
      return { ticket: str(data.ticket), expiresIn: Number(data.expires_in) - 60 };
    } catch {
      throw new BizException('UPSTREAM_UNAVAILABLE');
    }
  }
  async exchange(
    provider: UserIdentityProvider,
    code: string,
    saved: PlatformAuthorization,
  ): Promise<OAuthProof> {
    try {
      if (
        !oauthAvailable(this.env, provider) ||
        this.env.get('OAUTH_MODE') !== 'LIVE' ||
        saved.clientId !== this.value(provider, 'CLIENT_ID') ||
        saved.redirect !== this.value(provider, 'REDIRECT_URI')
      )
        throw new Error('Configuration changed');
      if (provider === 'GOOGLE' || provider === 'APPLE') {
        const params = {
          client_id: saved.clientId,
          client_secret:
            provider === 'GOOGLE' ? this.value(provider, 'CLIENT_SECRET') : this.appleSecret(),
          redirect_uri: saved.redirect,
          grant_type: 'authorization_code',
          code,
          ...(provider === 'GOOGLE' ? { code_verifier: saved.verifier } : {}),
        };
        const data = await this.json(
          provider === 'GOOGLE'
            ? 'https://oauth2.googleapis.com/token'
            : 'https://appleid.apple.com/auth/token',
          params,
        );
        const claims = await this.signedToken(
          provider,
          data.id_token,
          saved.clientId,
          saved.oidcNonce,
        );
        if (typeof claims.exp !== 'number') throw new Error('Missing token expiry');
        return {
          provider,
          openId: identity(claims.sub),
          unionId: null,
          profile: profile(claims),
          issuedAt: Number(claims.iat),
          ...(provider === 'APPLE'
            ? {
                tokenCipher: encrypt(
                  JSON.stringify({
                    clientId: saved.clientId,
                    refreshToken: str(data.refresh_token),
                    issuedAt: claims.iat,
                  }),
                  this.env,
                ),
              }
            : {}),
        };
      }
      if (provider === 'QQ') {
        const data = await this.get('https://graph.qq.com/oauth2.0/token', {
          client_id: saved.clientId,
          client_secret: this.value(provider, 'CLIENT_SECRET'),
          redirect_uri: saved.redirect,
          grant_type: 'authorization_code',
          code,
          fmt: 'json',
        });
        const me = await this.get('https://graph.qq.com/oauth2.0/me', {
          access_token: str(data.access_token),
          fmt: 'json',
        });
        if (me.client_id !== saved.clientId) throw new Error('Wrong QQ client');
        return { provider, openId: identity(me.openid), unionId: null, profile: profile({}) };
      }
      if (provider === 'WECHAT_OPEN' || provider === 'WECHAT_MP') {
        const data = await this.get('https://api.weixin.qq.com/sns/oauth2/access_token', {
          appid: saved.clientId,
          secret: this.value(provider, 'CLIENT_SECRET'),
          grant_type: 'authorization_code',
          code,
        });
        const openId = identity(data.openid);
        const me = await this.get('https://api.weixin.qq.com/sns/userinfo', {
          access_token: str(data.access_token),
          openid: openId,
          lang: 'zh_CN',
        });
        if (
          me.openid !== openId ||
          (data.unionid && me.unionid && data.unionid !== me.unionid) ||
          data.is_snapshotuser === 1
        )
          throw new Error('Invalid WeChat identity');
        return {
          provider,
          openId,
          unionId: me.unionid || data.unionid ? identity(me.unionid || data.unionid) : null,
          profile: profile({ name: me.nickname, picture: me.headimgurl }),
        };
      }
      throw new Error('Unsupported provider');
    } catch {
      // Never expose provider URLs, tokens, secrets, or response bodies in errors/logs.
      throw new BizException('LOGIN_FAILED');
    }
  }
  async revokeApple(cipher: string | null) {
    if (!cipher) return;
    try {
      const saved = object(JSON.parse(decrypt(cipher, this.env)));
      if (
        this.env.get('OAUTH_MODE') !== 'LIVE' ||
        saved.clientId !== this.value('APPLE', 'CLIENT_ID')
      )
        throw new Error('Apple application configuration changed');
      const response = await fetch('https://appleid.apple.com/auth/revoke', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: str(saved.clientId),
          client_secret: this.appleSecret(),
          token: str(saved.refreshToken),
          token_type_hint: 'refresh_token',
        }),
      });
      if (!response.ok) throw new Error('Apple revocation failed');
    } catch {
      throw new BizException('UPSTREAM_UNAVAILABLE');
    }
  }
  async revokeAppleMany(ciphers: (string | null)[]) {
    const results = await Promise.allSettled(ciphers.map((cipher) => this.revokeApple(cipher)));
    if (results.some((r) => r.status === 'rejected'))
      throw new BizException('UPSTREAM_UNAVAILABLE');
  }
  async appleEvent(raw: string) {
    if (this.env.get('OAUTH_MODE') !== 'LIVE' || !oauthAvailable(this.env, 'APPLE'))
      throw new BizException('FEATURE_DISABLED');
    try {
      const payload = await this.signedToken('APPLE', raw, this.value('APPLE', 'CLIENT_ID'));
      const events = object(
        typeof payload.events === 'string' ? JSON.parse(payload.events) : payload.events,
      );
      const time = Number(events.event_time);
      if (!Number.isSafeInteger(time) || time <= 0 || time > Date.now() / 1000 + 30)
        throw new Error('Invalid event time');
      return {
        id: str(payload.jti, 256),
        type: str(events.type, 50),
        openId: identity(events.sub),
        time,
      };
    } catch {
      throw new BizException('UNAUTHENTICATED');
    }
  }
  appleIssuedAt(cipher: string) {
    const data = object(JSON.parse(decrypt(cipher, this.env)));
    return typeof data.issuedAt === 'number' ? data.issuedAt : 0;
  }
}
