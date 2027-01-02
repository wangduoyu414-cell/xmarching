import { Injectable } from '@nestjs/common';
import { ClassroomSessions } from './classroom-sessions';
import { JwtService } from '@nestjs/jwt';
import { Response } from 'express';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Env } from '../../config/env';
import { Prisma } from '../../generated/prisma/client';
import { token, sha256 } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
export type Audience = 'admin' | 'user';
export interface Principal {
  id: string;
  sessionId: string;
  typ: Audience;
  mustChangePassword?: boolean;
  permissions: string[];
}
const settings = (typ: Audience) =>
  typ === 'admin'
    ? {
        access: 'xm_admin_at',
        refresh: 'xm_admin_rt',
        path: '/api/admin',
        refreshPath: '/api/admin/v1/auth',
        seconds: 1800,
        refreshSeconds: 43200,
        secret: 'JWT_ADMIN_SECRET',
      }
    : {
        access: 'xm_at',
        refresh: 'xm_rt',
        path: '/',
        refreshPath: '/api/v1/auth',
        seconds: 7200,
        refreshSeconds: 2592000,
        secret: 'JWT_USER_SECRET',
      };
@Injectable()
export class Sessions {
  private readonly jwt = new JwtService();
  private readonly classrooms: ClassroomSessions;
  constructor(
    private readonly db: Db,
    private readonly env: Env,
  ) {
    this.classrooms = new ClassroomSessions(db);
  }
  private values(typ: Audience, owner: string, ip: string, ua: string, familyId = ulid()) {
    const refresh = token(),
      id = ulid();
    const row = {
      id,
      familyId,
      refreshTokenHash: sha256(refresh),
      ip: ip.slice(0, 45),
      ua: ua.slice(0, 255),
      expiresAt: new Date(Date.now() + settings(typ).refreshSeconds * 1000),
    };
    return { refresh, row, owner };
  }
  async issue(
    typ: Audience,
    owner: string,
    res: Response,
    ip: string,
    ua: string,
    tx: Prisma.TransactionClient = this.db.client,
    wxIdentityId?: string,
  ) {
    const v = this.values(typ, owner, ip, ua);
    if (typ === 'admin') await tx.adminSession.create({ data: { ...v.row, adminId: owner } });
    else await tx.userSession.create({ data: { ...v.row, userId: owner, wxIdentityId } });
    this.cookies(typ, owner, v.row.id, v.refresh, res);
  }
  private cookies(typ: Audience, owner: string, sid: string, refresh: string, res: Response) {
    const s = settings(typ);
    const access = this.jwt.sign(
      { sub: owner, sid, typ },
      { secret: this.env.get(s.secret), algorithm: 'HS256', expiresIn: s.seconds },
    );
    res.cookie(s.access, access, {
      httpOnly: true,
      secure: this.env.isProduction,
      sameSite: 'lax',
      path: s.path,
      maxAge: s.seconds * 1000,
    });
    res.cookie(s.refresh, refresh, {
      httpOnly: true,
      secure: this.env.isProduction,
      sameSite: 'lax',
      path: s.refreshPath,
      maxAge: s.refreshSeconds * 1000,
    });
  }
  clear(typ: Audience, res: Response) {
    const s = settings(typ);
    for (const [name, path] of [
      [s.access, s.path],
      [s.refresh, s.refreshPath],
    ])
      res.clearCookie(name, {
        httpOnly: true,
        secure: this.env.isProduction,
        sameSite: 'lax',
        path,
      });
  }
  async rotate(typ: Audience, refresh: string | undefined, res: Response, ip: string, ua: string) {
    if (!refresh) throw new BizException('UNAUTHENTICATED');
    const hash = sha256(refresh);
    const initial =
      typ === 'admin'
        ? await this.db.client.adminSession.findUnique({ where: { refreshTokenHash: hash } })
        : await this.db.client.userSession.findUnique({ where: { refreshTokenHash: hash } });
    if (!initial) {
      this.clear(typ, res);
      throw new BizException('UNAUTHENTICATED');
    }
    const ownerId = 'adminId' in initial ? initial.adminId : initial.userId;
    const result = await this.db.client.$transaction(
      async (tx) => {
        // Account-before-session lock order matches credential changes and account deletion.
        if (typ === 'admin')
          await tx.$queryRaw`SELECT id FROM admins WHERE id=${ownerId} FOR UPDATE`;
        else await tx.$queryRaw`SELECT id FROM users WHERE id=${ownerId} FOR UPDATE`;
        const table = typ === 'admin' ? Prisma.sql`admin_sessions` : Prisma.sql`user_sessions`;
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM ${table} WHERE refresh_token_hash=${hash} FOR UPDATE`,
        );
        const old =
          typ === 'admin'
            ? await tx.adminSession.findUnique({ where: { refreshTokenHash: hash } })
            : await tx.userSession.findUnique({ where: { refreshTokenHash: hash } });
        if (!old) return null;
        if (old.revokedAt) {
          if (typ === 'admin')
            await tx.adminSession.updateMany({
              where: { familyId: old.familyId },
              data: { revokedAt: new Date() },
            });
          else
            await tx.userSession.updateMany({
              where: { familyId: old.familyId },
              data: { revokedAt: new Date(), revokeReason: 'REUSE_DETECTED' },
            });
          return null;
        }
        if (old.expiresAt <= new Date()) return null;
        const owner = 'adminId' in old ? old.adminId : old.userId;
        const account =
          typ === 'admin'
            ? await tx.admin.findUnique({ where: { id: owner } })
            : await tx.user.findUnique({ where: { id: owner } });
        if (
          !account ||
          account.status === 'DISABLED' ||
          account.status === 'DELETED' ||
          ('deletedAt' in account && account.deletedAt)
        )
          return null;
        if (account.status === 'DELETION_PENDING')
          throw new BizException('ACCOUNT_DELETION_PENDING');
        if ('mustChangePassword' in account && account.mustChangePassword)
          throw new BizException('FORBIDDEN', 403, { reason: 'MUST_CHANGE_PASSWORD' });
        const v = this.values(typ, owner, ip, ua, old.familyId);
        if (typ === 'admin') {
          await tx.adminSession.create({ data: { ...v.row, adminId: owner } });
          await tx.adminSession.update({
            where: { id: old.id },
            data: { revokedAt: new Date(), replacedById: v.row.id },
          });
        } else {
          await tx.userSession.create({
            data: {
              ...v.row,
              userId: owner,
              wxIdentityId: 'wxIdentityId' in old ? old.wxIdentityId : null,
            },
          });
          await tx.userSession.update({
            where: { id: old.id },
            data: { revokedAt: new Date(), replacedById: v.row.id, revokeReason: 'ROTATED' },
          });
        }
        return v;
      },
      { isolationLevel: 'ReadCommitted' },
    );
    if (!result) {
      this.clear(typ, res);
      throw new BizException('UNAUTHENTICATED');
    }
    this.cookies(typ, result.owner, result.row.id, result.refresh, res);
    return { ok: true };
  }
  private claims(typ: Audience, access: string) {
    let claims: { sub: string; sid: string; typ: Audience };
    try {
      claims = this.jwt.verify(access, {
        secret: this.env.get(settings(typ).secret),
        algorithms: ['HS256'],
      });
      if (claims.typ !== typ || !claims.sub || !claims.sid) throw new Error();
      return claims;
    } catch {
      throw new BizException('UNAUTHENTICATED');
    }
  }
  async verifyClassroom(access: string) {
    const claims = this.claims('user', access);
    const row = await this.classrooms.find(claims.sid);
    if (
      !row ||
      row.userId !== claims.sub ||
      row.expiresAt <= new Date() ||
      row.status === 'DELETED'
    )
      throw new BizException('UNAUTHENTICATED');
    if (row.status === 'DISABLED') throw new BizException('ACCOUNT_DISABLED');
    const principal: Principal = {
      id: row.userId,
      sessionId: row.id,
      typ: 'user',
      permissions: [],
    };
    return { principal, status: row.status };
  }
  async verify(typ: Audience, access: string): Promise<Principal> {
    const claims = this.claims(typ, access);
    const session =
      typ === 'admin'
        ? await this.db.client.adminSession.findUnique({ where: { id: claims.sid } })
        : await this.db.client.userSession.findUnique({
            where: { id: claims.sid },
            select: { id: true, userId: true, expiresAt: true, revokedAt: true },
          });
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      ('adminId' in session ? session.adminId : session.userId) !== claims.sub
    )
      throw new BizException('UNAUTHENTICATED');
    const admin =
      typ === 'admin'
        ? await this.db.client.admin.findUnique({
            where: { id: claims.sub },
            select: { id: true, status: true, deletedAt: true, mustChangePassword: true },
          })
        : null;
    const account =
      typ === 'admin'
        ? admin
        : await this.db.client.user.findUnique({
            where: { id: claims.sub },
            select: { id: true, status: true },
          });
    if (!account || account.status === 'DELETED' || admin?.deletedAt)
      throw new BizException('UNAUTHENTICATED');
    if (account.status === 'DISABLED') throw new BizException('ACCOUNT_DISABLED');
    return {
      id: account.id,
      sessionId: session.id,
      typ,
      permissions: [],
      ...(admin ? { mustChangePassword: admin.mustChangePassword } : {}),
    };
  }
  async logout(p: Principal, res: Response) {
    if (p.typ === 'admin')
      await this.db.client.adminSession.updateMany({
        where: { id: p.sessionId },
        data: { revokedAt: new Date() },
      });
    else
      await this.db.client.userSession.updateMany({
        where: { id: p.sessionId },
        data: { revokedAt: new Date(), revokeReason: 'LOGOUT' },
      });
    this.clear(p.typ, res);
  }
}
