import { Injectable } from '@nestjs/common';
import { randomInt, timingSafeEqual, randomUUID, createHmac } from 'node:crypto';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { RedisStore } from '../../infra/redis';
import { Providers } from '../../infra/providers';
import { Env } from '../../config/env';
import { Settings, AuthPolicy, businessDate } from '../site/settings';
import { Notifications } from '../notifications/notifications';
import { HttpRequest } from '../../common/http';
import { BizException } from '../../common/errors/biz.exception';
import { logger, redact } from '../../common/logging';
import { sha256 } from '../../common/crypto';
import { Channel, CodeScene, PhoneDto, SendCodeDto } from './user.dto';
import { User, VerificationLogResult } from '../../generated/prisma/client';
import { assertOAuthProof, OAuthProof } from './oauth-identity';
import { OAUTH_FEATURES } from '../../config/oauth';
export interface CodeTarget {
  channel: Channel;
  value: string;
  phone?: PhoneDto;
  // A parent's number can also belong to a separate account or several children.
  proofUserId?: string;
}
export function guardianCodeScope(scene: CodeScene, channel: Channel, username?: string) {
  if (scene !== 'GUARDIAN_REGISTER' && scene !== 'GUARDIAN_RESET') return '';
  if (channel !== 'SMS' || !username || !/^(?![0-9]+$)[A-Za-z0-9_.-]{2,50}$/.test(username))
    throw new BizException('VALIDATION_FAILED');
  // One parent may confirm multiple siblings. The code is tied to one login and
  // one purpose. Phone, device and IP rate limits remain shared across logins.
  return ':' + sha256(username.toLowerCase());
}

export function canRecoverStudent(user: User | null, target: CodeTarget, username: string) {
  return (
    target.channel === 'SMS' &&
    user?.status === 'ACTIVE' &&
    user.username === username.toLowerCase() &&
    !!user.guardianPhoneVerifiedAt &&
    user.guardianPhone === target.value
  );
}
interface SendLimits {
  perTargetIntervalSec: number;
  perTargetHourly: number;
  perTargetDaily: number;
  perIpHourly: number;
  perIpDaily: number;
  perDeviceHourly?: number;
  globalDaily?: number;
  alertRatio?: number;
}
@Injectable()
export class Verification {
  constructor(
    private readonly db: Db,
    private readonly redis: RedisStore,
    private readonly providers: Providers,
    private readonly env: Env,
    private readonly settings: Settings,
    private readonly notifications: Notifications,
  ) {}
  async target(channel: Channel, phone?: PhoneDto, email?: string): Promise<CodeTarget> {
    if (channel === 'EMAIL') {
      if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        throw new BizException('VALIDATION_FAILED');
      return { channel, value: email.toLowerCase() };
    }
    if (
      !phone ||
      !/^\+\d{1,4}$/.test(phone.countryCode) ||
      !/^\d{4,14}$/.test(phone.number) ||
      phone.countryCode.length - 1 + phone.number.length > 15 ||
      (phone.countryCode === '+86' && !/^1\d{10}$/.test(phone.number))
    )
      throw new BizException('VALIDATION_FAILED');
    if (!(await this.db.client.country.findFirst({ where: { callingCode: phone.countryCode } })))
      throw new BizException('VALIDATION_FAILED');
    return { channel, value: phone.countryCode + phone.number, phone };
  }
  own(user: User, channel: Channel, verified = true): CodeTarget {
    if (
      verified &&
      channel === 'SMS' &&
      !user.verifiedPhoneKey &&
      !user.verifiedEmailKey &&
      user.username &&
      user.guardianPhoneVerifiedAt &&
      user.guardianPhone
    ) {
      return { channel, value: user.guardianPhone, proofUserId: user.id };
    }
    const value =
      channel === 'SMS'
        ? verified
          ? user.verifiedPhoneKey
          : user.phoneCountryCode && user.phone
            ? user.phoneCountryCode + user.phone
            : null
        : verified
          ? user.verifiedEmailKey
          : user.email;
    const hasVerified = channel === 'SMS' ? user.verifiedPhoneKey : user.verifiedEmailKey;
    if (!value || (!verified && hasVerified)) throw new BizException('CONTACT_NOT_VERIFIED');
    return {
      channel,
      value,
      ...(channel === 'SMS'
        ? { phone: { countryCode: user.phoneCountryCode!, number: user.phone! } }
        : {}),
    };
  }
  lookup(t: CodeTarget) {
    return this.db.client.user.findUnique({
      where: t.channel === 'SMS' ? { verifiedPhoneKey: t.value } : { verifiedEmailKey: t.value },
    });
  }
  private async log(
    t: CodeTarget,
    scene: CodeScene,
    req: HttpRequest,
    result: VerificationLogResult,
    blockReason?: string,
  ) {
    await this.db.client.verificationLog.create({
      data: {
        id: ulid(),
        channel: t.channel,
        scene,
        targetMasked: String(redact(t.value, t.channel === 'SMS' ? 'phone' : 'email')),
        targetHash: createHmac('sha256', this.env.get('HASH_PEPPER')).update(t.value).digest('hex'),
        ip: (req.ip ?? '').slice(0, 45),
        deviceId: req.get('x-device-id')?.slice(0, 64),
        result,
        blockReason,
        provider: t.channel === 'SMS' ? this.env.get('SMS_PROVIDER') : 'SMTP',
      },
    });
  }
  private async sendTarget(input: SendCodeDto, req: HttpRequest): Promise<CodeTarget> {
    if (
      input.channel !== 'SMS' ||
      input.phone ||
      !['VERIFY_OLD', 'DELETE_ACCOUNT'].includes(input.scene)
    )
      return this.target(input.channel, input.phone, input.email);
    // Students with no personal contact never need to read their guardian's phone
    // from /me. Only these two authenticated operations may use it implicitly.
    if (req.principal?.typ !== 'user') throw new BizException('UNAUTHENTICATED');
    const user = await this.db.client.user.findUniqueOrThrow({ where: { id: req.principal.id } });
    const proof = this.own(user, 'SMS');
    if (!proof.proofUserId) throw new BizException('VALIDATION_FAILED');
    const countries = await this.db.client.country.findMany({
      where: { callingCode: { in: [2, 3, 4, 5].map((n) => proof.value.slice(0, n)) } },
      select: { callingCode: true },
    });
    const countryCode = countries.map((c) => c.callingCode).sort((a, b) => b.length - a.length)[0];
    if (!countryCode) throw new BizException('VALIDATION_FAILED');
    return { ...proof, phone: { countryCode, number: proof.value.slice(countryCode.length) } };
  }
  async send(input: SendCodeDto, req: HttpRequest, lang: string) {
    guardianCodeScope(input.scene, input.channel, input.username);
    const t = await this.sendTarget(input, req);
    const policy = await this.settings.get<AuthPolicy>('auth.policy');
    if (
      t.channel === 'SMS' &&
      policy.allowedSmsCallingCodes !== '*' &&
      !policy.allowedSmsCallingCodes.includes(t.phone!.countryCode)
    ) {
      await this.log(t, input.scene, req, 'BLOCKED', 'COUNTRY_NOT_ALLOWED');
      throw new BizException('VALIDATION_FAILED');
    }
    const captcha = await this.settings.get<{ sendCode: boolean }>('captcha.scenes');
    if (
      captcha.sendCode &&
      (!input.captchaTicket ||
        !(await this.providers.captcha.verify({
          ticket: input.captchaTicket,
          ip: req.ip ?? '',
          scene: 'sendCode',
        })))
    ) {
      await this.log(t, input.scene, req, 'BLOCKED', 'CAPTCHA_FAILED');
      throw new BizException('CAPTCHA_FAILED');
    }
    if (input.scene === 'BIND') {
      const raw = input.bindTicket
        ? await this.redis.client.get('oauth:bind:' + sha256(input.bindTicket))
        : null;
      if (!raw) throw new BizException('VERIFY_CODE_INVALID');
      const proof = JSON.parse(raw) as OAuthProof;
      assertOAuthProof(proof, this.env);
      if (
        !(await this.settings.get<Record<string, boolean>>('features'))[
          OAUTH_FEATURES[proof.provider]
        ]
      )
        throw new BizException('FEATURE_DISABLED');
    }
    if (['VERIFY_OLD', 'VERIFY_NEW', 'VERIFY_CONTACT', 'DELETE_ACCOUNT'].includes(input.scene)) {
      if (req.principal?.typ !== 'user') throw new BizException('UNAUTHENTICATED');
      const user = await this.db.client.user.findUniqueOrThrow({ where: { id: req.principal.id } });
      if (user.status !== 'ACTIVE') throw new BizException('ACCOUNT_DELETION_PENDING');
      if (input.scene === 'VERIFY_NEW') {
        if (
          (user.guardianPhoneVerifiedAt && user.guardianPhone === t.value) ||
          t.value.endsWith('@xmarching.local')
        )
          throw new BizException('VALIDATION_FAILED');
        if (await this.lookup(t))
          throw new BizException(t.channel === 'SMS' ? 'PHONE_TAKEN' : 'EMAIL_TAKEN');
      } else {
        const expected = this.own(user, t.channel, input.scene !== 'VERIFY_CONTACT');
        if (expected.value !== t.value || expected.proofUserId !== t.proofUserId)
          throw new BizException('VALIDATION_FAILED');
      }
    }
    const limits = await this.settings.get<SendLimits>(
      input.channel === 'SMS' ? 'sms.limits' : 'email.limits',
    );
    if (input.scene === 'RESET_PASSWORD' && !(await this.lookup(t))) {
      await this.log(t, input.scene, req, 'BLOCKED', 'NOT_REGISTERED');
      return { cooldownSeconds: limits.perTargetIntervalSec };
    }
    await this.limit(t, input.scene, req, limits);
    if (input.scene === 'GUARDIAN_RESET') {
      const student = await this.db.client.user.findUnique({
        where: { username: input.username!.toLowerCase() },
      });
      if (!canRecoverStudent(student, t, input.username!)) {
        await this.log(t, input.scene, req, 'BLOCKED', 'NOT_REGISTERED');
        return { cooldownSeconds: limits.perTargetIntervalSec };
      }
    }
    const code =
      this.env.get('DEV_FIXED_VERIFY_CODE') || String(randomInt(0, 1000000)).padStart(6, '0');
    const key = this.key(t, input.scene, input.username);
    await this.redis.client.set(
      key,
      JSON.stringify({ hash: sha256(code + this.env.get('HASH_PEPPER')), attempts: 0 }),
      'EX',
      300,
    );
    try {
      const sent = await this.notifications.send(
        'AUTH_CODE',
        t.channel,
        t.value,
        lang,
        { code, minutes: '5' },
        undefined,
        t.phone?.countryCode,
      );
      if (!sent) throw new Error('No enabled verification template');
      await this.log(
        t,
        input.scene,
        req,
        t.channel === 'SMS' && this.env.get('SMS_PROVIDER') === 'MOCK' ? 'MOCK' : 'SENT',
      );
    } catch {
      await this.redis.client.del(key);
      await this.log(t, input.scene, req, 'FAILED');
      throw new BizException('UPSTREAM_UNAVAILABLE');
    }
    return { cooldownSeconds: limits.perTargetIntervalSec };
  }
  private async limit(t: CodeTarget, scene: CodeScene, req: HttpRequest, limits: SendLimits) {
    const day = businessDate(),
      target = sha256(t.value),
      ip = sha256(req.ip ?? '');
    const specs: [string, number, number, string][] = [
      [`target:${target}:interval`, limits.perTargetIntervalSec * 1000, 1, 'TARGET_LIMIT'],
      [`target:${target}:hour`, 3600000, limits.perTargetHourly, 'TARGET_LIMIT'],
      [`target:${target}:day:${day}`, 129600000, limits.perTargetDaily, 'TARGET_LIMIT'],
      [`ip:${ip}:hour`, 3600000, limits.perIpHourly, 'IP_LIMIT'],
      [`ip:${ip}:day:${day}`, 129600000, limits.perIpDaily, 'IP_LIMIT'],
    ];
    if (t.channel === 'SMS') {
      if (req.get('x-device-id'))
        specs.push([
          `device:${sha256(req.get('x-device-id')!)}:hour`,
          3600000,
          limits.perDeviceHourly!,
          'DEVICE_LIMIT',
        ]);
      specs.push([`global:${day}`, 129600000, limits.globalDaily!, 'GLOBAL_LIMIT']);
    }
    const now = Date.now();
    const result = (await this.redis.client.eval(
      `local now=tonumber(ARGV[1]); local rows=cjson.decode(ARGV[2]); for i,k in ipairs(KEYS) do local w=rows[i][1]; redis.call('ZREMRANGEBYSCORE',k,'-inf',now-w); if redis.call('ZCARD',k)>=rows[i][2] then local first=redis.call('ZRANGE',k,0,0,'WITHSCORES'); return {i,math.max(1,math.ceil((tonumber(first[2])+w-now)/1000))}; end; end; for i,k in ipairs(KEYS) do redis.call('ZADD',k,now,ARGV[3]); redis.call('PEXPIRE',k,rows[i][1]); end; return {0,0};`,
      specs.length,
      ...specs.map((s) => `code-limit:${t.channel}:${s[0]}`),
      now,
      JSON.stringify(specs.map((s) => [s[1], s[2]])),
      randomUUID(),
    )) as [number, number];
    if (result[0]) {
      const scope = specs[result[0] - 1][0];
      if (scope.includes(':day:') || scope.startsWith('global:'))
        result[1] = Math.max(
          1,
          Math.ceil((Date.parse(day + 'T00:00:00+08:00') + 86400000 - Date.now()) / 1000),
        );
      await this.log(t, scene, req, 'BLOCKED', specs[result[0] - 1][3]);
      throw new BizException('CODE_SEND_TOO_FREQUENT', 429, undefined, result[1]);
    }
    if (t.channel === 'SMS' && limits.globalDaily) {
      const used = await this.redis.client.zcard(`code-limit:SMS:global:${day}`);
      if (used >= limits.globalDaily * (limits.alertRatio ?? 0.8)) {
        logger.warn(
          { channel: 'SMS', day, used, limit: limits.globalDaily },
          'SMS daily usage threshold reached',
        );
        try {
          await this.notifications.alertOnce(
            'sms-alert:' + day,
            129600,
            `SMS daily usage: ${used}/${limits.globalDaily}`,
          );
        } catch {
          logger.error({ channel: 'SMS' }, 'SMS usage alert could not be queued');
        }
      }
    }
  }
  private key(t: CodeTarget, scene: CodeScene, username?: string) {
    const scope = t.proofUserId
      ? ':student:' + t.proofUserId
      : guardianCodeScope(scene, t.channel, username);
    return `vcode:${t.channel}:${scene}:${t.value}${scope}`;
  }
  async consume(t: CodeTarget, scene: CodeScene, code: string, username?: string) {
    const key = this.key(t, scene, username);
    for (let attempt = 0; attempt < 10; attempt++) {
      const raw = await this.redis.client.get(key);
      if (!raw) throw new BizException('VERIFY_CODE_INVALID');
      const value = JSON.parse(raw) as { hash: string; attempts: number };
      const supplied = Buffer.from(sha256(code + this.env.get('HASH_PEPPER')), 'hex'),
        expected = Buffer.from(value.hash, 'hex');
      const matches =
        value.attempts < 5 &&
        expected.length === supplied.length &&
        timingSafeEqual(expected, supplied);
      const next = JSON.stringify({ ...value, attempts: value.attempts + 1 });
      const done = await this.redis.client.eval(
        `if redis.call('GET',KEYS[1])~=ARGV[1] then return 0; end; if ARGV[2]=='delete' then redis.call('DEL',KEYS[1]); else redis.call('SET',KEYS[1],ARGV[3],'KEEPTTL'); end; return 1;`,
        1,
        key,
        raw,
        matches || value.attempts >= 4 ? 'delete' : 'update',
        next,
      );
      if (done) {
        if (matches) return;
        throw new BizException('VERIFY_CODE_INVALID');
      }
    }
    throw new BizException('VERIFY_CODE_INVALID');
  }
}
