import { analyticsEnabled, recordActivity } from '../ecosystem/activity-facts';
import { policyMinor } from '../ecosystem/policies';
import { TeamInvites } from '../ecosystem/team-invites';
import { lockConfiguration } from '../site/configuration';
import { Injectable } from '@nestjs/common';
import { assertOAuthProof, attachOAuth, lockOAuth, OAuthProof } from './oauth-identity';
import argon2 from 'argon2';
import { Response } from 'express';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Env } from '../../config/env';
import { RedisStore } from '../../infra/redis';
import { Providers } from '../../infra/providers';
import { Prisma, User } from '../../generated/prisma/client';
import { HttpRequest } from '../../common/http';
import { BizException } from '../../common/errors/biz.exception';
import { sha256, token } from '../../common/crypto';
import { redact } from '../../common/logging';
import { resolveText } from '../../common/i18n';
import { lockAccount } from './account-state';
import { Files } from '../files/files';
import { Sessions } from './sessions';
import { Verification, CodeTarget, canRecoverStudent } from './verification';
import { Consents, REGISTRATION_CONSENTS } from './consents';
import { AuthPolicy, Settings, businessDate } from '../site/settings';
import { Notifications } from '../notifications/notifications';
import {
  RegisterDto,
  StudentRegisterDto,
  StudentGuardianDto,
  UpdateMeDto,
  UserLoginDto,
  ResetPasswordDto,
  ChangePasswordDto,
  VerifyDto,
  Channel,
  ProfileDto,
  GuardianDto,
  ConsentInputDto,
} from './user.dto';

@Injectable()
export class UserAuth {
  constructor(
    private readonly db: Db,
    private readonly redis: RedisStore,
    private readonly providers: Providers,
    private readonly sessions: Sessions,
    private readonly codes: Verification,
    private readonly consents: Consents,
    private readonly settings: Settings,
    private readonly notifications: Notifications,
    private readonly files: Files,
    private readonly env: Env,
    private readonly invites: TeamInvites,
  ) {}
  async user(id: string, tx: Prisma.TransactionClient = this.db.client) {
    const user = await tx.user.findUnique({ where: { id } });
    if (!user || user.status === 'DELETED') throw new BizException('UNAUTHENTICATED');
    if (user.status === 'DISABLED') throw new BizException('ACCOUNT_DISABLED');
    return user;
  }
  async lockUser(tx: Prisma.TransactionClient, id: string, active = false, sessionId?: string) {
    return lockAccount(tx, id, { active, sessionId });
  }
  async contactLocks(tx: Prisma.TransactionClient, targets: CodeTarget[], userId?: string) {
    // Serialize both verified claims and unverified assignments for the same contact.
    for (const name of [
      ...new Set(targets.map((t) => 'contact:' + sha256(t.value).slice(0, 56))),
    ].sort())
      await tx.$executeRaw`INSERT INTO sequences (name,value,created_at,updated_at) VALUES (${name},0,NOW(3),NOW(3)) ON DUPLICATE KEY UPDATE value=value`;
    // A verified claim can also clear another account's unverified contact.
    // Lock the owner and every affected account in the same order before callers
    // lock their own row, so reciprocal claims cannot form a user-row lock cycle.
    // The contact locks above prevent new assignments to these targets meanwhile.
    const affected = await tx.user.findMany({
      where: {
        OR: [
          ...(userId ? [{ id: userId }] : []),
          ...targets.map((t) =>
            t.channel === 'SMS'
              ? {
                  phoneCountryCode: t.phone!.countryCode,
                  phone: t.phone!.number,
                  verifiedPhoneKey: null,
                }
              : { email: t.value, verifiedEmailKey: null },
          ),
        ],
      },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    for (const user of affected)
      await tx.$queryRaw`SELECT id FROM users WHERE id=${user.id} FOR UPDATE`;
  }
  async available(tx: Prisma.TransactionClient, t: CodeTarget, userId?: string) {
    const owner = await tx.user.findFirst({
      where: {
        ...(t.channel === 'SMS' ? { verifiedPhoneKey: t.value } : { verifiedEmailKey: t.value }),
        ...(userId ? { id: { not: userId } } : {}),
      },
    });
    if (owner) throw new BizException(t.channel === 'SMS' ? 'PHONE_TAKEN' : 'EMAIL_TAKEN');
  }
  async clearUnverified(tx: Prisma.TransactionClient, t: CodeTarget, userId: string) {
    const where: Prisma.UserWhereInput = {
      id: { not: userId },
      ...(t.channel === 'SMS'
        ? { phoneCountryCode: t.phone!.countryCode, phone: t.phone!.number, verifiedPhoneKey: null }
        : { email: t.value, verifiedEmailKey: null }),
    };
    const affected = await tx.user.findMany({ where });
    await tx.user.updateMany({
      where,
      data:
        t.channel === 'SMS'
          ? { phoneCountryCode: null, phone: null, phoneVerifiedAt: null }
          : { email: null, emailVerifiedAt: null },
    });
    return affected;
  }
  async notifyRemoved(users: User[]) {
    for (const u of users) await this.notifications.user('CONTACT_REMOVED', u);
  }
  private password(
    password: string,
    user: { phone?: string | null; email?: string | null; username?: string | null },
    policy: AuthPolicy,
  ) {
    if (
      password.length < policy.passwordMinLength ||
      password.length > 32 ||
      !/[a-z]/i.test(password) ||
      !/\d/.test(password) ||
      [user.phone, user.email, user.username]
        .filter(Boolean)
        .some((x) => x!.toLowerCase() === password.toLowerCase())
    )
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'password', message: 'Password does not meet the configured policy' },
      ]);
  }
  private async profile(
    input: Partial<ProfileDto> | StudentRegisterDto,
    policy: AuthPolicy,
    registration: 'student' | 'standard',
  ) {
    if (input.nickname !== undefined) {
      if (typeof input.nickname !== 'string') throw new BizException('VALIDATION_FAILED');
      const cfg = await this.settings.get<{ sensitiveWords: string[] }>('moderation.config');
      if (cfg.sensitiveWords.some((w) => input.nickname!.toLowerCase().includes(w.toLowerCase())))
        throw new BizException('VALIDATION_FAILED');
    }
    if (
      'country' in input &&
      input.country &&
      !(await this.db.client.country.findUnique({ where: { code: input.country } }))
    )
      throw new BizException('VALIDATION_FAILED');
    if (input.birthDate === undefined) return undefined;
    const date = new Date(input.birthDate + 'T00:00:00.000Z'),
      today = businessDate();
    if (
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== input.birthDate ||
      input.birthDate > today
    )
      throw new BizException('VALIDATION_FAILED');
    let age = Number(today.slice(0, 4)) - Number(input.birthDate.slice(0, 4));
    if (today.slice(5) < input.birthDate.slice(5)) age--;
    if (age > 120) throw new BizException('VALIDATION_FAILED');
    const isMinor = age < policy.minorAgeThreshold;
    if (isMinor && policy.minorPolicy === 'BLOCK') throw new BizException('MINOR_NOT_ALLOWED');
    if (registration === 'student' && age >= 18)
      throw new BizException('VALIDATION_FAILED', 400, { field: 'birthDate' });
    if (
      age < Math.max(14, policy.minorAgeThreshold) &&
      (registration !== 'student' || !input.guardian)
    )
      throw new BizException('MINOR_CONSENT_REQUIRED');
    return { birthDate: date, isMinor };
  }
  private async guardian(
    input: GuardianDto | StudentGuardianDto | undefined,
    isMinor: boolean,
    lang: string,
    tx: Prisma.TransactionClient,
  ) {
    if (!isMinor) return { guardianName: null, guardianPhone: null, guardianConsentAt: null };
    const current = await this.consents.current(['GUARDIAN_NOTICE'], lang, tx);
    if (!input || !current[0] || input.consentVersion !== current[0].version)
      throw new BizException('MINOR_CONSENT_REQUIRED');
    return {
      guardianName: 'name' in input ? input.name : null,
      guardianPhone: input.phone.countryCode + input.phone.number,
      guardianConsentAt: new Date(),
    };
  }
  async me(id: string, lang: string) {
    const u = await this.user(id);
    const [pendingConsents, membership, deletion, avatar, locales] = await Promise.all([
      this.consents.pending(id, lang),
      this.db.client.membership.findFirst({
        where: { userId: id },
        orderBy: { submittedAt: 'desc' },
      }),
      this.db.client.accountDeletion.findFirst({
        where: { userId: id, status: 'PENDING' },
        orderBy: { requestedAt: 'desc' },
      }),
      u.avatarFileId
        ? this.db.client.file.findFirst({
            where: { id: u.avatarFileId, status: 'READY', bucket: 'PUBLIC' },
          })
        : null,
      this.db.client.locale.findMany(),
    ]);
    const level = membership
      ? await this.db.client.membershipLevel.findUnique({ where: { id: membership.levelId } })
      : null;
    return {
      id: u.id,
      ...(u.username ? { username: u.username } : {}),
      policyMinor: policyMinor(u),
      nickname: u.nickname,
      avatar: avatar
        ? {
            id: avatar.id,
            url: this.providers.storage.publicUrl(avatar.objectKey),
            width: avatar.width,
            height: avatar.height,
            alt: resolveText(avatar.alt, lang, locales).value,
          }
        : null,
      realName: u.realName ?? '',
      phone:
        u.phone && u.phoneCountryCode
          ? { countryCode: u.phoneCountryCode, number: u.phone, verified: !!u.verifiedPhoneKey }
          : null,
      email: u.email ? { address: u.email, verified: !!u.verifiedEmailKey } : null,
      birthDate: u.birthDate?.toISOString().slice(0, 10) ?? '',
      occupation: u.occupation ?? '',
      country: u.country,
      region: u.region,
      locale: u.locale,
      currency: u.currency,
      isMinor: u.isMinor,
      hasPassword: !!u.passwordHash,
      status: u.status,
      membership: membership
        ? {
            status: membership.status,
            levelName: resolveText(level?.name, lang, locales).value,
            memberNo: membership.memberNo,
            validTo: membership.validTo,
          }
        : null,
      pendingConsents,
      deletion: deletion ? { scheduledAt: deletion.scheduledAt } : null,
      createdAt: u.createdAt,
    };
  }
  async result(id: string, lang: string) {
    const user = await this.me(id, lang);
    return { user, pendingConsents: user.pendingConsents };
  }
  async register(input: RegisterDto, req: HttpRequest, res: Response, lang: string) {
    return this.createAccount(input, req, res, lang);
  }
  async registerStudent(input: StudentRegisterDto, req: HttpRequest, res: Response, lang: string) {
    return this.createAccount(input, req, res, lang, input);
  }
  private async createAccount(
    input: RegisterDto | StudentRegisterDto,
    req: HttpRequest,
    res: Response,
    lang: string,
    student?: StudentRegisterDto,
  ) {
    const policy = await this.settings.get<AuthPolicy>('auth.policy');
    const profile = (await this.profile(input, policy, student ? 'student' : 'standard'))!;
    if (!!input.registerTicket === !!input.verify) throw new BizException('VALIDATION_FAILED');
    const username = student?.username.toLowerCase();
    const parent = student?.guardian;
    if (parent && (input.registerTicket || input.verify?.channel !== 'SMS'))
      throw new BizException('VALIDATION_FAILED');
    const phone = input.phone ? await this.codes.target('SMS', input.phone) : undefined,
      email = input.email ? await this.codes.target('EMAIL', undefined, input.email) : undefined;
    if (!student && (!phone || !email)) throw new BizException('VALIDATION_FAILED');
    if (email?.value.endsWith('@xmarching.local')) throw new BizException('VALIDATION_FAILED');
    this.password(
      input.password,
      { phone: input.phone?.number, email: email?.value, username },
      policy,
    );
    let verified: CodeTarget & { oauth?: OAuthProof };
    if (parent) {
      verified = await this.codes.target('SMS', parent.phone);
      if (phone?.value === verified.value)
        throw new BizException('VALIDATION_FAILED', 400, { field: 'phone' });
      await this.codes.consume(verified, 'GUARDIAN_REGISTER', input.verify!.code, username);
    } else if (input.registerTicket) {
      const raw = await this.redis.client.getdel('register:' + sha256(input.registerTicket));
      if (!raw) throw new BizException('VERIFY_CODE_INVALID');
      verified = JSON.parse(raw) as CodeTarget;
      if (verified.value !== (verified.channel === 'SMS' ? phone?.value : email?.value))
        throw new BizException('VALIDATION_FAILED');
    } else {
      const target = input.verify!.channel === 'SMS' ? phone : email;
      if (!target) throw new BizException('VALIDATION_FAILED');
      verified = target;
      await this.codes.consume(verified, 'REGISTER', input.verify!.code);
    }
    const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
    const id = ulid();
    const { affected, membership } = await this.db.client.$transaction(
      async (tx) => {
        if (student) await lockConfiguration(tx);
        if (verified.oauth) {
          assertOAuthProof(verified.oauth, this.env);
          await lockOAuth(tx, verified.oauth);
        }
        const contacts = [phone, email].filter((t): t is CodeTarget => !!t);
        // Reserve the legacy <login>@xmarching.local alias as well. A guardian's
        // phone never becomes a student's verified or unverified login contact.
        const alias = username
          ? { channel: 'EMAIL' as const, value: username + '@xmarching.local' }
          : null;
        await this.contactLocks(tx, alias ? [...contacts, alias] : contacts);
        if (
          username &&
          alias &&
          (await tx.user.findFirst({
            where: { OR: [{ username }, { verifiedEmailKey: alias.value }] },
            select: { id: true },
          }))
        )
          throw new BizException('USERNAME_TAKEN');
        for (const contact of contacts) await this.available(tx, contact);
        await this.consents.validate(input.consents, REGISTRATION_CONSENTS, lang, tx);
        const guardian = await this.guardian(parent, !!parent, lang, tx);
        const locale = await tx.locale.findUniqueOrThrow({ where: { code: lang } });
        const cleared = parent ? [] : await this.clearUnverified(tx, verified, id);
        await tx.user.create({
          data: {
            id,
            username,
            nickname: input.nickname,
            realName: input.realName,
            phoneCountryCode: input.phone?.countryCode,
            phone: input.phone?.number,
            email: email?.value,
            ...(parent
              ? { guardianPhoneVerifiedAt: new Date() }
              : verified.channel === 'SMS'
                ? { phoneVerifiedAt: new Date(), verifiedPhoneKey: verified.value }
                : { emailVerifiedAt: new Date(), verifiedEmailKey: verified.value }),
            ...profile,
            occupation: input.occupation,
            country: 'country' in input ? input.country : undefined,
            region: 'region' in input ? input.region : undefined,
            passwordHash,
            locale: lang,
            currency: this.env.fxEnabled ? locale.defaultCurrency : 'CNY',
            status: 'ACTIVE',
            ...guardian,
            registerChannel: verified.channel,
            registeredIp: (req.ip ?? '').slice(0, 45),
            lastLoginAt: new Date(),
            lastLoginIp: (req.ip ?? '').slice(0, 45),
          },
        });
        if (await analyticsEnabled(tx))
          await recordActivity(tx, {
            type: 'signup',
            userId: id,
            targetType: 'USER',
            targetId: id,
            dedupeKey: 'signup:' + id,
          });
        const accepted: ConsentInputDto[] = input.consents.filter((c) =>
          REGISTRATION_CONSENTS.includes(c.key),
        );
        if (parent) accepted.push({ key: 'GUARDIAN_NOTICE', version: parent.consentVersion });
        await this.consents.record(id, accepted, lang, req, tx);
        if (student)
          await tx.userPersona.create({
            data: {
              id: ulid(),
              userId: id,
              persona: 'STUDENT',
              primary: true,
              status: 'SELF_DECLARED',
            },
          });
        const member = student?.inviteCode
          ? await this.invites.joinNewStudent(tx, id, student.inviteCode, {
              adminId: id,
              ip: req.ip ?? '',
              ua: req.get('user-agent') ?? '',
            })
          : null;
        const wxIdentityId = verified.oauth ? await attachOAuth(tx, verified.oauth, id) : undefined;
        await this.sessions.issue(
          'user',
          id,
          res,
          req.ip ?? '',
          req.get('user-agent') ?? '',
          tx,
          wxIdentityId,
        );
        return {
          affected: cleared,
          membership: member ? { teamId: member.teamId, joinStatus: member.status } : {},
        };
      },
      { isolationLevel: 'ReadCommitted', timeout: 30000 },
    );
    await this.notifyRemoved(affected);
    return { ...(await this.result(id, lang)), ...membership };
  }
  async login(input: UserLoginDto, req: HttpRequest, res: Response, lang: string) {
    let user: User | null;
    let expectedHash: string | null | undefined;
    let proof: CodeTarget;
    let loginKey: string | undefined;
    let loginName: string | undefined;
    if (input.method === 'PASSWORD') {
      if (!input.identifier || !input.password) throw new BizException('VALIDATION_FAILED');
      const t =
        input.identifier.type === 'USERNAME'
          ? await (async () => {
              const uname = input.identifier!.username?.trim().toLowerCase();
              if (!uname || !/^[a-z0-9_.-]{2,50}$/.test(uname))
                throw new BizException('VALIDATION_FAILED');
              return { channel: 'EMAIL' as const, value: `${uname}@xmarching.local` };
            })()
          : await this.codes.target(
              input.identifier.type === 'PHONE' ? 'SMS' : 'EMAIL',
              input.identifier.phone,
              input.identifier.email,
            );
      proof = t;
      const key = 'user-login:' + sha256(t.value),
        ipKey = 'user-login-ip:' + sha256(req.ip ?? '');
      loginKey = key;
      const locked = await this.redis.client.ttl(key + ':lock');
      if (locked > 0) throw new BizException('TOO_MANY_LOGIN_ATTEMPTS', 429, undefined, locked);
      const [failures, ipFailures] = await this.redis.client.mget(key, ipKey);
      const config = await this.settings.get<{ passwordLoginAfterFailures: number }>(
        'captcha.scenes',
      );
      if (Number(failures) >= config.passwordLoginAfterFailures || Number(ipFailures) >= 30) {
        if (!input.captchaTicket) throw new BizException('CAPTCHA_REQUIRED');
        if (
          !(await this.providers.captcha.verify({
            ticket: input.captchaTicket,
            ip: req.ip ?? '',
            scene: 'passwordLogin',
          }))
        )
          throw new BizException('CAPTCHA_FAILED');
      }
      if (input.identifier.type === 'USERNAME') {
        const username = input.identifier.username!.toLowerCase();
        user = await this.db.client.user.findUnique({ where: { username } });
        if (user) loginName = username;
        else user = await this.codes.lookup(t);
      } else user = await this.codes.lookup(t);
      if (!user?.passwordHash || !(await argon2.verify(user.passwordHash, input.password))) {
        const count = Number(
          await this.redis.client.eval(
            `local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],900); end; local p=redis.call('INCR',KEYS[2]); if p==1 then redis.call('EXPIRE',KEYS[2],3600); end; if n>=10 then redis.call('SET',KEYS[3],'1','EX',1800); end; return n;`,
            3,
            key,
            ipKey,
            key + ':lock',
          ),
        );
        if (count >= 10) throw new BizException('TOO_MANY_LOGIN_ATTEMPTS', 429, undefined, 1800);
        throw new BizException('LOGIN_FAILED');
      }
      expectedHash = user.passwordHash;
    } else {
      if (!input.code) throw new BizException('VALIDATION_FAILED');
      const target = await this.codes.target(
        input.method === 'SMS_CODE' ? 'SMS' : 'EMAIL',
        input.phone,
        input.email,
      );
      proof = target;
      await this.codes.consume(target, 'LOGIN', input.code);
      user = await this.codes.lookup(target);
      if (!user) {
        const policy = await this.settings.get<AuthPolicy>('auth.policy');
        if (!policy.smsLoginAutoRegister) throw new BizException('LOGIN_FAILED');
        const registerTicket = token();
        await this.redis.client.set(
          'register:' + sha256(registerTicket),
          JSON.stringify(target),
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
    }
    await this.db.client.$transaction(
      async (tx) => {
        const current = await this.lockUser(tx, user!.id);
        if (expectedHash !== undefined && current.passwordHash !== expectedHash)
          throw new BizException('LOGIN_FAILED');
        if (
          loginName
            ? current.username !== loginName
            : (proof.channel === 'SMS' ? current.verifiedPhoneKey : current.verifiedEmailKey) !==
              proof.value
        )
          throw new BizException('LOGIN_FAILED');
        if (loginKey) {
          const locked = Number(
            await this.redis.client.eval(
              `local ttl=redis.call('TTL',KEYS[2]); if ttl>0 then return ttl; end; redis.call('DEL',KEYS[1]); return 0;`,
              2,
              loginKey,
              loginKey + ':lock',
            ),
          );
          if (locked > 0) throw new BizException('TOO_MANY_LOGIN_ATTEMPTS', 429, undefined, locked);
        }
        // A code verified before a concurrent contact change must not log into the old account.
        if (
          current.verifiedPhoneKey !== user!.verifiedPhoneKey ||
          current.verifiedEmailKey !== user!.verifiedEmailKey
        )
          throw new BizException('LOGIN_FAILED');
        await tx.user.update({
          where: { id: current.id },
          data: { lastLoginAt: new Date(), lastLoginIp: (req.ip ?? '').slice(0, 45) },
        });
        await this.sessions.issue(
          'user',
          current.id,
          res,
          req.ip ?? '',
          req.get('user-agent') ?? '',
          tx,
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return this.result(user.id, lang);
  }
  private assertProfileChange(user: User, input: UpdateMeDto) {
    if (user.username && input.guardian)
      throw new BizException('VALIDATION_FAILED', 400, { field: 'guardian' });
    // Legacy accounts may have neither a username nor the under-14 flag.
    // Respect their current age, while still allowing a first date on an incomplete adult profile.
    if (
      input.birthDate !== undefined &&
      input.birthDate !== user.birthDate?.toISOString().slice(0, 10) &&
      (user.username || user.isMinor || (user.birthDate && policyMinor(user)))
    )
      throw new BizException('VALIDATION_FAILED', 400, { field: 'birthDate' });
  }
  async update(id: string, input: UpdateMeDto, req: HttpRequest, lang: string) {
    for (const field of ['realName', 'nickname', 'birthDate', 'occupation', 'locale'] as const)
      if (input[field] === null) throw new BizException('VALIDATION_FAILED');
    const existing = await this.user(id);
    this.assertProfileChange(existing, input);
    // A profile edit must not remove or replace the verified recovery contact.
    const keepBirthDate =
      existing.username || input.birthDate === existing.birthDate?.toISOString().slice(0, 10);
    const policy = await this.settings.get<AuthPolicy>('auth.policy'),
      profile = await this.profile(
        keepBirthDate ? { ...input, birthDate: undefined } : input,
        policy,
        'standard',
      );
    if (
      input.locale &&
      !(await this.db.client.locale.findFirst({ where: { code: input.locale, enabled: true } }))
    )
      throw new BizException('LOCALE_NOT_SUPPORTED');
    if (
      input.currency &&
      ((!this.env.fxEnabled && input.currency !== 'CNY') ||
        !(await this.db.client.currency.findFirst({
          where: { code: input.currency, enabled: true },
        })))
    )
      throw new BizException('CURRENCY_NOT_SUPPORTED');
    await this.db.client.$transaction(
      async (tx) => {
        const current = await this.lockUser(tx, id, true, req.principal?.sessionId);
        this.assertProfileChange(current, input);
        if (input.avatarFileId) {
          const avatar = await this.files.reference(tx, req.principal!, input.avatarFileId, [
            'AVATAR',
          ]);
          if (avatar.bucket !== 'PUBLIC') throw new BizException('FILE_NOT_READY');
        }
        const guardian = profile
          ? await this.guardian(input.guardian, profile.isMinor, lang, tx)
          : {};
        const { birthDate: _birth, guardian: _guardian, ...fields } = input;
        await tx.user.update({ where: { id }, data: { ...fields, ...profile, ...guardian } });
        if (profile?.isMinor)
          await this.consents.record(
            id,
            [{ key: 'GUARDIAN_NOTICE', version: input.guardian!.consentVersion }],
            lang,
            req,
            tx,
          );
      },
      { isolationLevel: 'ReadCommitted' },
    );
    return this.me(id, lang);
  }
  async revoke(tx: Prisma.TransactionClient, id: string, reason: string, except?: string) {
    await tx.userSession.updateMany({
      where: { userId: id, revokedAt: null, ...(except ? { id: { not: except } } : {}) },
      data: { revokedAt: new Date(), revokeReason: reason },
    });
  }
  async reset(input: ResetPasswordDto) {
    const t = await this.codes.target(input.channel, input.phone, input.email);
    const username = input.username?.toLowerCase();
    await this.codes.consume(
      t,
      username ? 'GUARDIAN_RESET' : 'RESET_PASSWORD',
      input.code,
      username,
    );
    const user = username
      ? await this.db.client.user.findUnique({ where: { username } })
      : await this.codes.lookup(t);
    if (username && !canRecoverStudent(user, t, username))
      throw new BizException('VERIFY_CODE_INVALID');
    if (!user) throw new BizException('VERIFY_CODE_INVALID');
    this.password(input.newPassword, user, await this.settings.get<AuthPolicy>('auth.policy'));
    const passwordHash = await argon2.hash(input.newPassword, { type: argon2.argon2id });
    await this.db.client.$transaction(
      async (tx) => {
        const current = await this.lockUser(tx, user.id, true);
        if (
          username
            ? !canRecoverStudent(current, t, username)
            : (t.channel === 'SMS' ? current.verifiedPhoneKey : current.verifiedEmailKey) !==
              t.value
        )
          throw new BizException('VERIFY_CODE_INVALID');
        await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
        await this.revoke(tx, user.id, 'PASSWORD_RESET');
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.notifications.user('PASSWORD_CHANGED', user);
  }
  async changePassword(req: HttpRequest, input: ChangePasswordDto) {
    const p = req.principal!,
      user = await this.user(p.id);
    if (user.passwordHash) {
      if (!input.oldPassword || !(await argon2.verify(user.passwordHash, input.oldPassword)))
        throw new BizException('VALIDATION_FAILED', 400, [
          { field: 'oldPassword', message: 'Invalid password' },
        ]);
    } else {
      if (!input.verify) throw new BizException('VALIDATION_FAILED');
      await this.codes.consume(
        this.codes.own(user, input.verify.channel),
        'VERIFY_OLD',
        input.verify.code,
      );
    }
    this.password(input.newPassword, user, await this.settings.get<AuthPolicy>('auth.policy'));
    const passwordHash = await argon2.hash(input.newPassword, { type: argon2.argon2id });
    await this.db.client.$transaction(
      async (tx) => {
        const current = await this.lockUser(tx, p.id, true, p.sessionId);
        if (
          current.passwordHash !== user.passwordHash ||
          current.verifiedPhoneKey !== user.verifiedPhoneKey ||
          current.verifiedEmailKey !== user.verifiedEmailKey
        )
          throw new BizException('VERIFY_CODE_INVALID');
        await tx.user.update({ where: { id: p.id }, data: { passwordHash } });
        await this.revoke(tx, p.id, 'PASSWORD_CHANGED', p.sessionId);
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.notifications.user('PASSWORD_CHANGED', user);
  }
  async verifyOld(id: string, input: VerifyDto, sessionId: string) {
    const u = await this.user(id),
      t = this.codes.own(u, input.channel);
    await this.codes.consume(t, 'VERIFY_OLD', input.code);
    await this.db.client.$transaction(
      async (tx) => {
        const current = await this.lockUser(tx, id, true, sessionId);
        if (this.codes.own(current, input.channel).value !== t.value)
          throw new BizException('VERIFY_CODE_INVALID');
      },
      { isolationLevel: 'ReadCommitted' },
    );
    const ticket = token();
    await this.redis.client.set(
      'verify-old:' + sha256(ticket),
      JSON.stringify({ userId: id, channel: input.channel, target: t.value }),
      'EX',
      900,
    );
    return { ticket, expiresIn: 900 };
  }
  private previousContact(user: User, channel: Channel): Channel {
    if (channel === 'EMAIL' && user.verifiedEmailKey) return 'EMAIL';
    if (user.verifiedPhoneKey || !user.verifiedEmailKey) return 'SMS';
    return 'EMAIL';
  }
  async changeContact(
    id: string,
    t: CodeTarget,
    code: string,
    ticket: string | undefined,
    lang: string,
    sessionId: string,
  ) {
    if (!ticket) throw new BizException('VERIFY_CODE_INVALID');
    const raw = await this.redis.client.getdel('verify-old:' + sha256(ticket));
    if (!raw) throw new BizException('VERIFY_CODE_INVALID');
    const verified = JSON.parse(raw) as { userId: string; channel: Channel; target: string };
    const u = await this.user(id),
      oldChannel = this.previousContact(u, t.channel);
    if (
      (u.guardianPhoneVerifiedAt && u.guardianPhone === t.value) ||
      t.value.endsWith('@xmarching.local')
    )
      throw new BizException('VALIDATION_FAILED');
    if (
      verified.userId !== id ||
      verified.channel !== oldChannel ||
      verified.target !== this.codes.own(u, oldChannel).value
    )
      throw new BizException('VERIFY_CODE_INVALID');
    await this.codes.consume(t, 'VERIFY_NEW', code);
    const cleared = await this.db.client.$transaction(
      async (tx) => {
        await this.contactLocks(tx, [t], id);
        const current = await this.lockUser(tx, id, true, sessionId);
        const currentOldChannel = this.previousContact(current, t.channel);
        if (currentOldChannel !== oldChannel) throw new BizException('VERIFY_CODE_INVALID');
        if (this.codes.own(current, oldChannel).value !== verified.target)
          throw new BizException('VERIFY_CODE_INVALID');
        await this.available(tx, t, id);
        const removed = await this.clearUnverified(tx, t, id);
        await tx.user.update({
          where: { id },
          data:
            t.channel === 'SMS'
              ? {
                  phoneCountryCode: t.phone!.countryCode,
                  phone: t.phone!.number,
                  verifiedPhoneKey: t.value,
                  phoneVerifiedAt: new Date(),
                }
              : { email: t.value, verifiedEmailKey: t.value, emailVerifiedAt: new Date() },
        });
        await this.revoke(tx, id, 'CONTACT_CHANGED');
        return removed;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.notifyRemoved(cleared);
    await this.notifications.original('CONTACT_CHANGED', u, oldChannel);
    return this.me(id, lang);
  }
  async verifyContact(id: string, input: VerifyDto, lang: string, sessionId: string) {
    const u = await this.user(id),
      t = this.codes.own(u, input.channel, false);
    await this.codes.consume(t, 'VERIFY_CONTACT', input.code);
    const cleared = await this.db.client.$transaction(
      async (tx) => {
        await this.contactLocks(tx, [t], id);
        const current = await this.lockUser(tx, id, true, sessionId);
        if (this.codes.own(current, input.channel, false).value !== t.value)
          throw new BizException('VERIFY_CODE_INVALID');
        await this.available(tx, t, id);
        const removed = await this.clearUnverified(tx, t, id);
        await tx.user.update({
          where: { id },
          data:
            t.channel === 'SMS'
              ? { verifiedPhoneKey: t.value, phoneVerifiedAt: new Date() }
              : { verifiedEmailKey: t.value, emailVerifiedAt: new Date() },
        });
        return removed;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    await this.notifyRemoved(cleared);
    return this.me(id, lang);
  }
}
