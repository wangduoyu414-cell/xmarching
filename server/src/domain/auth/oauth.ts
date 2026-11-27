import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Response } from 'express';
import { Env } from '../../config/env';
import { Db } from '../../infra/prisma';
import { RedisStore } from '../../infra/redis';
import { HttpRequest } from '../../common/http';
import { BizException } from '../../common/errors/biz.exception';
import { sha256, token } from '../../common/crypto';
import { redact } from '../../common/logging';
import { RateLimit } from '../../common/redis-tools';
import { OAuthPlatforms, PlatformAuthorization } from '../../infra/oauth-platforms';
import { oauthAvailable, OAUTH_FEATURES } from '../../config/oauth';
import { Settings } from '../site/settings';
import { UserIdentityProvider } from '../../generated/prisma/client';
import { Sessions } from './sessions';
import { UserAuth } from './user-auth';
import { Verification } from './verification';
import {
  activeOAuthGrant,
  assertOAuthProof,
  attachOAuth,
  findOAuth,
  lockOAuth,
  OAuthProof,
  revokeAppleGrant,
} from './oauth-identity';
import { OAUTH_PROVIDERS, OAuthBindDto, OAuthLoginDto, OAuthQueryDto } from './oauth.dto';
interface OAuthState {
  provider: UserIdentityProvider;
  redirect: string;
  nonce: string;
  mode?: string;
  platform?: PlatformAuthorization;
}
@Injectable()
export class OAuth {
  constructor(
    private readonly env: Env,
    private readonly db: Db,
    private readonly redis: RedisStore,
    private readonly settings: Settings,
    private readonly sessions: Sessions,
    private readonly users: UserAuth,
    private readonly codes: Verification,
    private readonly rate: RateLimit,
    private readonly platforms: OAuthPlatforms,
  ) {}
  mockOnly() {
    if (
      this.env.get('OAUTH_MODE') !== 'MOCK' ||
      !['development', 'test'].includes(this.env.get('NODE_ENV'))
    )
      throw new BizException('FEATURE_DISABLED');
  }
  provider(value: string): UserIdentityProvider {
    if (!OAUTH_PROVIDERS.includes(value as UserIdentityProvider))
      throw new BizException('VALIDATION_FAILED');
    return value as UserIdentityProvider;
  }
  async enabled(provider: UserIdentityProvider) {
    if (
      !oauthAvailable(this.env, provider) ||
      !(await this.settings.get<Record<string, boolean>>('features'))[OAUTH_FEATURES[provider]]
    )
      throw new BizException('FEATURE_DISABLED');
  }
  safeUrl(value: string) {
    let url: URL;
    try {
      url = new URL(value, this.env.get('WEB_ORIGIN'));
    } catch {
      throw new BizException('VALIDATION_FAILED');
    }
    if (url.origin !== this.env.get('WEB_ORIGIN') || url.username || url.password)
      throw new BizException('VALIDATION_FAILED');
    url.hash = '';
    return url;
  }
  async authorize(value: string, input: OAuthQueryDto, req: HttpRequest, res: Response) {
    const provider = this.provider(value);
    await this.enabled(provider);
    if (
      (provider === 'WECHAT_OPEN' && input.env !== 'PC') ||
      (provider === 'WECHAT_MP' && input.env !== 'WECHAT')
    )
      throw new BizException('FEATURE_DISABLED');
    await this.rate.check('oauth:authorize:' + req.ip, 30, 60000);
    const state = token(),
      nonce = token(),
      redirect = this.safeUrl(input.redirect).href;
    const live =
      this.env.get('OAUTH_MODE') === 'LIVE'
        ? this.platforms.prepare(provider, redirect, state, input.env !== 'PC')
        : null;
    await this.redis.client.set(
      'oauth:state:' + sha256(state),
      JSON.stringify({
        provider,
        redirect,
        nonce: sha256(nonce),
        mode: this.env.get('OAUTH_MODE'),
        platform: live?.saved,
      }),
      'EX',
      600,
    );
    res.cookie('xm_oauth', nonce, {
      httpOnly: true,
      secure: this.env.isProduction,
      sameSite: 'lax',
      path: '/',
      maxAge: 600000,
    });
    const url = new URL('/api/internal/mock-oauth/' + provider, this.env.get('APP_BASE_URL'));
    url.searchParams.set('state', state);
    return { url: live?.url ?? url.href, state };
  }
  async mockGrant(value: string, state: string, account: string) {
    this.mockOnly();
    const provider = this.provider(value);
    await this.enabled(provider);
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(account) || !/^[A-Za-z0-9_-]{20,128}$/.test(state))
      throw new BizException('VALIDATION_FAILED');
    const raw = await this.redis.client.get('oauth:state:' + sha256(state));
    if (!raw) throw new BizException('VERIFY_CODE_INVALID');
    const saved = JSON.parse(raw) as OAuthState;
    if (saved.provider !== provider) throw new BizException('VERIFY_CODE_INVALID');
    const code = token(),
      proof: OAuthProof = {
        provider,
        openId: 'mock:' + account,
        unionId: provider.startsWith('WECHAT_') ? 'mock-union:' + account : null,
        profile: { nickname: 'MOCK ' + account, avatarUrl: null },
      };
    await this.redis.client.set(
      'oauth:code:' + sha256(code),
      JSON.stringify({ state: sha256(state), proof }),
      'EX',
      120,
    );
    const redirect = this.safeUrl(saved.redirect);
    redirect.searchParams.set('code', code);
    redirect.searchParams.set('state', state);
    return redirect.href;
  }
  async login(value: string, input: OAuthLoginDto, req: HttpRequest, res: Response, lang: string) {
    const provider = this.provider(value);
    await this.enabled(provider);
    await this.rate.check('oauth:login:' + req.ip, 30, 60000);
    const raw = await this.redis.client.getdel('oauth:state:' + sha256(input.state));
    if (!raw) throw new BizException('VERIFY_CODE_INVALID');
    const state = JSON.parse(raw) as OAuthState;
    if (
      state.provider !== provider ||
      (state.mode ?? 'MOCK') !== this.env.get('OAUTH_MODE') ||
      state.nonce !== sha256(String(req.cookies?.xm_oauth ?? ''))
    )
      throw new BizException('VERIFY_CODE_INVALID');
    let proof: OAuthProof;
    if (this.env.get('OAUTH_MODE') === 'LIVE') {
      if (!state.platform) throw new BizException('VERIFY_CODE_INVALID');
      proof = await this.platforms.exchange(provider, input.code, state.platform);
    } else {
      this.mockOnly();
      const code = await this.redis.client.getdel('oauth:code:' + sha256(input.code));
      if (!code) throw new BizException('VERIFY_CODE_INVALID');
      const saved = JSON.parse(code) as { state: string; proof: OAuthProof };
      if (saved.state !== sha256(input.state) || saved.proof.provider !== provider)
        throw new BizException('VERIFY_CODE_INVALID');
      proof = saved.proof;
    }
    proof.mode = this.env.get('OAUTH_MODE');
    if (proof.mode === 'LIVE') proof.clientId = this.platforms.value(provider, 'CLIENT_ID');
    const id = await this.db.client.$transaction(
      async (tx) => {
        await lockOAuth(tx, proof);
        await activeOAuthGrant(tx, proof);
        const identity = await findOAuth(tx, proof);
        if (!identity) return null;
        await this.users.lockUser(tx, identity.userId);
        const currentIdentity = await findOAuth(tx, proof);
        if (!currentIdentity || currentIdentity.userId !== identity.userId)
          throw new BizException('LOGIN_FAILED');
        const wxIdentityId = await attachOAuth(tx, proof, identity.userId);
        await tx.user.update({
          where: { id: identity.userId },
          data: { lastLoginAt: new Date(), lastLoginIp: (req.ip ?? '').slice(0, 45) },
        });
        await this.sessions.issue(
          'user',
          identity.userId,
          res,
          req.ip ?? '',
          req.get('user-agent') ?? '',
          tx,
          wxIdentityId,
        );
        return identity.userId;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    if (id) return this.users.result(id, lang);
    const bindTicket = token();
    await this.redis.client.set(
      'oauth:bind:' + sha256(bindTicket),
      JSON.stringify(proof),
      'EX',
      1800,
    );
    return { needBind: true, bindTicket, profile: proof.profile, expiresIn: 1800 };
  }
  async bind(input: OAuthBindDto, req: HttpRequest, res: Response, lang: string) {
    const key = 'oauth:bind:' + sha256(input.bindTicket),
      raw = await this.redis.client.get(key);
    if (!raw) throw new BizException('VERIFY_CODE_INVALID');
    const proof = JSON.parse(raw) as OAuthProof;
    assertOAuthProof(proof, this.env);
    await this.enabled(proof.provider);
    const target = await this.codes.target(input.channel, input.phone, input.email);
    await this.codes.consume(target, 'BIND', input.code);
    if (!(await this.redis.client.getdel(key))) throw new BizException('VERIFY_CODE_INVALID');
    const id = await this.db.client.$transaction(
      async (tx) => {
        await lockOAuth(tx, proof);
        await this.users.contactLocks(tx, [target]);
        const user = await tx.user.findUnique({
          where:
            target.channel === 'SMS'
              ? { verifiedPhoneKey: target.value }
              : { verifiedEmailKey: target.value },
        });
        if (!user) return null;
        const current = await this.users.lockUser(tx, user.id, true);
        if (
          (target.channel === 'SMS' ? current.verifiedPhoneKey : current.verifiedEmailKey) !==
          target.value
        )
          throw new BizException('VERIFY_CODE_INVALID');
        const wxIdentityId = await attachOAuth(tx, proof, user.id);
        await tx.user.update({
          where: { id: user.id },
          data: { lastLoginAt: new Date(), lastLoginIp: (req.ip ?? '').slice(0, 45) },
        });
        await this.sessions.issue(
          'user',
          user.id,
          res,
          req.ip ?? '',
          req.get('user-agent') ?? '',
          tx,
          wxIdentityId,
        );
        return user.id;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    if (id) return this.users.result(id, lang);
    const registerTicket = token();
    await this.redis.client.set(
      'register:' + sha256(registerTicket),
      JSON.stringify({ ...target, oauth: proof }),
      'EX',
      1800,
    );
    return {
      needRegister: true,
      registerTicket,
      channel: target.channel,
      targetMasked: String(redact(target.value, target.channel === 'SMS' ? 'phone' : 'email')),
      expiresIn: 1800,
    };
  }
  async identities(id: string) {
    return this.db.client.userIdentity.findMany({
      where: { userId: id },
      select: { provider: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
  }
  async appleNotification(payload: string) {
    const event = await this.platforms.appleEvent(payload);
    if (!['consent-revoked', 'account-deleted'].includes(event.type)) return;
    const proof: OAuthProof = {
      provider: 'APPLE',
      openId: event.openId,
      unionId: null,
      profile: { nickname: null, avatarUrl: null },
    };
    await this.db.client.$transaction(
      async (tx) => {
        await lockOAuth(tx, proof);
        const key = 'apple-event:' + sha256(event.id).slice(0, 52);
        await tx.$executeRaw`INSERT INTO sequences (name,value,created_at,updated_at) VALUES (${key},0,NOW(3),NOW(3)) ON DUPLICATE KEY UPDATE value=value`;
        const seen = await tx.sequence.findUniqueOrThrow({ where: { name: key } });
        if (seen.value > 0) return;
        const row = await findOAuth(tx, proof);
        // Account deletion also locks the user before the revocation watermark.
        if (row) await tx.$queryRaw`SELECT id FROM users WHERE id=${row.userId} FOR UPDATE`;
        await revokeAppleGrant(tx, event.openId, event.time);
        if (row?.tokenCipher && this.platforms.appleIssuedAt(row.tokenCipher) <= event.time) {
          // The OAuth lock excludes a new grant; encryption-key rotation can change only the ciphertext.
          await tx.userIdentity.deleteMany({ where: { id: row.id } });
          await this.users.revoke(tx, row.userId, 'APPLE_AUTHORIZATION_REVOKED');
        }
        await tx.sequence.update({ where: { name: key }, data: { value: 1 } });
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
  async unlink(value: string, req: HttpRequest) {
    const provider = this.provider(value),
      p = req.principal!;
    const identities = await this.db.client.userIdentity.findMany({
      where: { userId: p.id, provider },
      orderBy: { openId: 'asc' },
    });
    await this.db.client.$transaction(
      async (tx) => {
        for (const i of identities)
          await lockOAuth(tx, {
            provider: i.provider,
            openId: i.openId,
            unionId: i.unionId,
            profile: { nickname: null, avatarUrl: null },
          });
        const user = await this.users.lockUser(tx, p.id, true, p.sessionId);
        if (
          !user.verifiedPhoneKey &&
          !user.verifiedEmailKey &&
          !(await tx.userIdentity.count({ where: { userId: p.id, provider: { not: provider } } }))
        )
          throw new BizException('INVALID_STATE_TRANSITION');
        const current = await tx.userIdentity.findMany({ where: { userId: p.id, provider } });
        const apple = current.filter((row) => row.provider === 'APPLE');
        await this.platforms.revokeAppleMany(apple.map((row) => row.tokenCipher));
        for (const row of apple)
          if (row.tokenCipher)
            await revokeAppleGrant(tx, row.openId, Math.floor(Date.now() / 1000));
        await tx.userIdentity.deleteMany({ where: { userId: p.id, provider } });
        await this.users.revoke(tx, p.id, 'IDENTITY_UNLINKED', p.sessionId);
      },
      { isolationLevel: 'ReadCommitted', timeout: 20000 },
    );
  }
  async jssdk(value: string) {
    const url = this.safeUrl(value).href,
      timestamp = Math.floor(Date.now() / 1000),
      nonceStr = token();
    let appId = 'mock-wechat-app',
      ticket = 'mock-ticket';
    if (this.env.get('OAUTH_MODE') === 'MOCK') this.mockOnly();
    else {
      if (!oauthAvailable(this.env, 'WECHAT_MP')) throw new BizException('FEATURE_DISABLED');
      appId = this.platforms.value('WECHAT_MP', 'CLIENT_ID');
      const key = 'oauth:wechat:ticket:' + sha256(appId),
        lock = key + ':lock',
        owner = token();
      const cached = await this.redis.client.get(key);
      if (cached) ticket = cached;
      else {
        if (!(await this.redis.client.set(lock, owner, 'EX', 30, 'NX')))
          throw new BizException('RATE_LIMITED', 429, undefined, 2);
        try {
          const latest = await this.redis.client.get(key);
          if (latest) ticket = latest;
          else {
            const fresh = await this.platforms.wechatTicket();
            ticket = fresh.ticket;
            await this.redis.client.set(key, ticket, 'EX', fresh.expiresIn);
          }
        } finally {
          await this.redis.client.eval(
            "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0",
            1,
            lock,
            owner,
          );
        }
      }
    }
    return {
      appId,
      timestamp,
      nonceStr,
      signature: createHash('sha1')
        .update(`jsapi_ticket=${ticket}&noncestr=${nonceStr}&timestamp=${timestamp}&url=${url}`)
        .digest('hex'),
    };
  }
}
