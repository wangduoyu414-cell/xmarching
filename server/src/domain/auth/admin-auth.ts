import { Injectable } from '@nestjs/common';
import { Response } from 'express';
import argon2 from 'argon2';
import { generateSecret, generateURI, verify } from 'otplib';
import { Db } from '../../infra/prisma';
import { RedisStore } from '../../infra/redis';
import { Env } from '../../config/env';
import { Providers } from '../../infra/providers';
import { BizException } from '../../common/errors/biz.exception';
import { decrypt, encrypt, token, sha256 } from '../../common/crypto';
import { PERMISSIONS } from './permissions';
import { Sessions, Principal } from './sessions';
import { LoginDto, MfaDto, PasswordDto } from './dto';
import { Audit, AuditActor } from '../../common/audit';
@Injectable()
export class AdminAuth {
  constructor(
    private readonly db: Db,
    private readonly redis: RedisStore,
    private readonly env: Env,
    private readonly providers: Providers,
    private readonly sessions: Sessions,
    private readonly audit: Audit,
  ) {}
  async roles(id: string) {
    const links = await this.db.client.adminRole.findMany({ where: { adminId: id } });
    return this.db.client.role.findMany({ where: { id: { in: links.map((l) => l.roleId) } } });
  }
  async me(id: string) {
    const a = await this.db.client.admin.findUnique({ where: { id } });
    if (!a || a.deletedAt) throw new BizException('UNAUTHENTICATED');
    const roles = await this.roles(id);
    return {
      id: a.id,
      username: a.username,
      displayName: a.displayName,
      roles: roles.map((r) => ({ code: r.code, name: r.name })),
      permissions: roles.some((r) => r.code === 'SUPER_ADMIN')
        ? [...PERMISSIONS]
        : [...new Set(roles.flatMap((r) => r.permissions as string[]))].sort(),
      totpEnabled: a.totpEnabled,
      mustChangePassword: a.mustChangePassword,
    };
  }
  private lockKey(username: string) {
    return 'admin-lock:' + sha256(username.toLowerCase());
  }
  private failKey(username: string) {
    return 'admin-fail:' + sha256(username.toLowerCase());
  }
  async login(input: LoginDto, res: Response, ip: string, ua: string) {
    if (
      !(await this.providers.captcha.verify({
        ticket: input.captchaTicket,
        ip,
        scene: 'ADMIN_LOGIN',
      }))
    )
      throw new BizException('CAPTCHA_FAILED');
    const ttl = await this.redis.client.ttl(this.lockKey(input.username));
    if (ttl > 0) throw new BizException('TOO_MANY_LOGIN_ATTEMPTS', 429, undefined, ttl);
    const admin = await this.db.client.admin.findUnique({ where: { username: input.username } });
    if (admin?.lockedUntil && admin.lockedUntil > new Date())
      throw new BizException(
        'TOO_MANY_LOGIN_ATTEMPTS',
        429,
        undefined,
        Math.ceil((+admin.lockedUntil - Date.now()) / 1000),
      );
    if (!admin || admin.deletedAt || !(await argon2.verify(admin.passwordHash, input.password))) {
      const n = Number(
        await this.redis.client.eval(
          `local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],900) end; if n>=5 then redis.call('SET',KEYS[2],'1','EX',1800) end;return n`,
          2,
          this.failKey(input.username),
          this.lockKey(input.username),
        ),
      );
      if (admin)
        await this.db.client.admin.update({
          where: { id: admin.id },
          data: {
            failedLoginCount: n,
            ...(n >= 5 ? { lockedUntil: new Date(Date.now() + 1800000) } : {}),
          },
        });
      await this.audit.write({
        adminId: admin?.id ?? null,
        action: 'admin.login_failed',
        resourceType: 'admin',
        ip,
        ua,
      });
      if (n >= 5) throw new BizException('TOO_MANY_LOGIN_ATTEMPTS', 429, undefined, 1800);
      throw new BizException('LOGIN_FAILED');
    }
    if (admin.status !== 'ACTIVE') throw new BizException('ACCOUNT_DISABLED');
    if (admin.totpEnabled) {
      const mfaTicket = token();
      await this.redis.client.set(
        'mfa:' + sha256(mfaTicket),
        JSON.stringify({ adminId: admin.id, attempts: 0, credential: this.credential(admin) }),
        'EX',
        300,
      );
      return { mfaRequired: true as const, mfaTicket };
    }
    return this.finish(admin.id, res, ip, ua, this.credential(admin));
  }
  private credential(a: {
    passwordHash: string;
    totpSecretCipher: string | null;
    totpEnabled: boolean;
  }) {
    return sha256(a.passwordHash + ':' + a.totpSecretCipher + ':' + a.totpEnabled);
  }
  private async finish(id: string, res: Response, ip: string, ua: string, credential: string) {
    const a = await this.db.client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM admins WHERE id=${id} FOR UPDATE`;
      const current = await tx.admin.findUnique({ where: { id } });
      if (
        !current ||
        current.deletedAt ||
        current.status !== 'ACTIVE' ||
        this.credential(current) !== credential
      )
        throw new BizException('LOGIN_FAILED');
      const ttl = await this.redis.client.ttl(this.lockKey(current.username));
      if (ttl > 0 || (current.lockedUntil && current.lockedUntil > new Date()))
        throw new BizException('TOO_MANY_LOGIN_ATTEMPTS', 429, undefined, Math.max(ttl, 1));
      const updated = await tx.admin.update({
        where: { id },
        data: {
          failedLoginCount: 0,
          lockedUntil: null,
          lastLoginAt: new Date(),
          lastLoginIp: ip.slice(0, 45),
        },
      });
      await this.sessions.issue('admin', id, res, ip, ua, tx);
      await this.audit.write(
        {
          adminId: id,
          action: 'admin.login_success',
          resourceType: 'admin',
          resourceId: id,
          ip,
          ua,
        },
        tx,
      );
      return updated;
    });
    await this.redis.client.del(this.failKey(a.username), this.lockKey(a.username));
    return { admin: await this.me(id) };
  }
  async mfa(input: MfaDto, res: Response, ip: string, ua: string) {
    const key = 'mfa:' + sha256(input.mfaTicket);
    const raw = (await this.redis.client.eval(
      `local raw=redis.call('GET',KEYS[1]); if not raw then return false end; local data=cjson.decode(raw); data.attempts=data.attempts+1; if data.attempts>5 then redis.call('DEL',KEYS[1]); return false end; redis.call('SET',KEYS[1],cjson.encode(data),'KEEPTTL'); return cjson.encode(data)`,
      1,
      key,
    )) as string | null;
    if (!raw) throw new BizException('LOGIN_FAILED');
    const info = JSON.parse(raw) as { adminId: string; attempts: number; credential: string };
    const a = await this.db.client.admin.findUnique({ where: { id: info.adminId } });
    if (
      !a ||
      a.deletedAt ||
      a.status !== 'ACTIVE' ||
      !a.totpEnabled ||
      !a.totpSecretCipher ||
      this.credential(a) !== info.credential
    )
      throw new BizException('LOGIN_FAILED');
    if (!(await this.validCode(a.totpSecretCipher, input.code))) {
      if (info.attempts >= 5) await this.redis.client.del(key);
      await this.audit.write({
        adminId: a.id,
        action: 'admin.mfa_failed',
        resourceType: 'admin',
        ip,
        ua,
      });
      throw new BizException('LOGIN_FAILED');
    }
    const consumed = await this.redis.client.getdel(key);
    if (!consumed) throw new BizException('LOGIN_FAILED');
    return this.finish(a.id, res, ip, ua, info.credential);
  }
  private async validCode(cipher: string, code: string) {
    const result = await verify({
      secret: decrypt(cipher, this.env),
      token: code,
      epochTolerance: 30,
    });
    return result.valid;
  }
  async changePassword(p: Principal, input: PasswordDto, actor: AuditActor) {
    const a = await this.db.client.admin.findUniqueOrThrow({ where: { id: p.id } });
    if (
      input.newPassword.toLowerCase() === a.username.toLowerCase() ||
      !(await argon2.verify(a.passwordHash, input.oldPassword))
    )
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'oldPassword', message: 'Invalid password' },
      ]);
    const hash = await argon2.hash(input.newPassword, { type: argon2.argon2id });
    await this.db.client.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM admins WHERE id=${p.id} FOR UPDATE`;
      const liveSession = await tx.adminSession.findFirst({
        where: { id: p.sessionId, adminId: p.id, revokedAt: null, expiresAt: { gt: new Date() } },
      });
      if (!liveSession) throw new BizException('UNAUTHENTICATED');
      const changed = await tx.admin.updateMany({
        where: { id: p.id, passwordHash: a.passwordHash },
        data: { passwordHash: hash, mustChangePassword: false },
      });
      if (changed.count !== 1) throw new BizException('UNAUTHENTICATED');
      await tx.adminSession.updateMany({
        where: { adminId: p.id, id: { not: p.sessionId } },
        data: { revokedAt: new Date() },
      });
      await this.audit.write(
        {
          ...actor,
          action: 'admin.change_password',
          resourceType: 'admin',
          resourceId: p.id,
          after: { password: '***', mustChangePassword: false },
        },
        tx,
      );
    });
  }
  async setup(id: string) {
    const a = await this.db.client.admin.findUniqueOrThrow({ where: { id } });
    if (a.totpEnabled) throw new BizException('INVALID_STATE_TRANSITION');
    const secret = generateSecret();
    await this.redis.client.set('totp-pending:' + id, encrypt(secret, this.env), 'EX', 300);
    return { secret, otpauthUrl: generateURI({ issuer: 'xmarching', label: a.username, secret }) };
  }
  async toggle(id: string, code: string, enable: boolean, actor: AuditActor) {
    const a = await this.db.client.admin.findUniqueOrThrow({ where: { id } });
    const cipher = enable ? await this.redis.client.get('totp-pending:' + id) : a.totpSecretCipher;
    if (!cipher || !(await this.validCode(cipher, code)))
      throw new BizException('VERIFY_CODE_INVALID');
    if (enable && a.totpEnabled) throw new BizException('INVALID_STATE_TRANSITION');
    await this.db.client.$transaction(async (tx) => {
      await tx.admin.update({
        where: { id },
        data: { totpEnabled: enable, totpSecretCipher: enable ? cipher : null },
      });
      await this.audit.write(
        {
          ...actor,
          action: enable ? 'admin.enable_2fa' : 'admin.disable_2fa',
          resourceType: 'admin',
          resourceId: id,
          after: { totpEnabled: enable },
        },
        tx,
      );
    });
    await this.redis.client.del('totp-pending:' + id);
  }
}
