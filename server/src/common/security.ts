import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOperation,
  ApiSecurity,
  ApiExtension,
} from '@nestjs/swagger';
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  SetMetadata,
  Type,
  applyDecorators,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Response } from 'express';
import { writeRestriction } from '../config/intake';
import { Env } from '../config/env';
import { Sessions } from '../domain/auth/sessions';
import { AdminAuth } from '../domain/auth/admin-auth';
import { Db } from '../infra/prisma';
import { BizException } from './errors/biz.exception';
import { Consents } from '../domain/auth/consents';
import { Settings } from '../domain/site/settings';
import { HttpRequest } from './http';
import { RateLimit } from './redis-tools';
export const AdminAudience = () =>
  applyDecorators(SetMetadata('audience', 'admin'), ApiCookieAuth('xm_admin_at'), ApiBearerAuth());
export function Public(): ClassDecorator & MethodDecorator {
  return ((target: object, key?: string | symbol, descriptor?: PropertyDescriptor) => {
    if (descriptor) {
      SetMetadata('public', true)(target, key!, descriptor);
      ApiOperation({ security: [] })(target, key!, descriptor);
    } else {
      SetMetadata('public', true)(target as Type<unknown>);
      ApiSecurity({})(target as Type<unknown>);
    }
  }) as ClassDecorator & MethodDecorator;
}
// Signature verification is mandatory in each explicitly decorated provider endpoint.
export const ProviderCallback = () =>
  applyDecorators(SetMetadata('providerCallback', true), ApiExtension('x-provider-callback', true));
const navigationReads = new Set([
  '/api/v1/me',
  '/api/v1/me/notifications/unread-count',
  '/api/v1/me/personas',
  '/api/v1/me/scopes',
  '/api/v1/me/org-memberships',
  '/api/v1/im/unread-count',
  '/api/v1/studio/creators',
  '/api/v1/features',
  '/api/v1/tab-config',
]);
type ClassroomAction = 'class' | 'message';
export const ClassroomTraffic = (action: ClassroomAction = 'class') =>
  SetMetadata('classroomTraffic', action);
export const RequireConsents = () => SetMetadata('consents', true);
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata('permissions', permissions);
export const RequireAnyPermissions = (...permissions: string[]) =>
  SetMetadata('anyPermissions', permissions);
@Injectable()
export class SecurityGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: Sessions,
    private readonly admins: AdminAuth,
    private readonly env: Env,
    private readonly db: Db,
    private readonly rate: RateLimit,
    private readonly consents: Consents,
    private readonly settings: Settings,
  ) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<HttpRequest>();
    const res = context.switchToHttp().getResponse<Response>();
    const admin =
      this.reflector.getAllAndOverride<string>('audience', [
        context.getHandler(),
        context.getClass(),
      ]) === 'admin';
    const typ = admin ? 'admin' : 'user';
    const isPublic = this.reflector.getAllAndOverride<boolean>('public', [
      context.getHandler(),
      context.getClass(),
    ]);
    const bearer = req.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
    const cookie = req.cookies?.[admin ? 'xm_admin_at' : 'xm_at'] as string | undefined;
    const access = bearer ?? cookie;
    const action = this.reflector.get<ClassroomAction>('classroomTraffic', context.getHandler());
    let classroomAccount: { status: string } | undefined;
    if (access) {
      try {
        if (!admin && action) {
          const verified = await this.sessions.verifyClassroom(access);
          classroomAccount = verified;
          req.principal = verified.principal;
        } else req.principal = await this.sessions.verify(typ, access);
      } catch (e) {
        if (!isPublic || bearer || action) throw e;
      }
    }
    if (!isPublic && !req.principal) throw new BizException('UNAUTHENTICATED');
    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
      !this.reflector.get<boolean>('providerCallback', context.getHandler())
    ) {
      if (req.get('x-requested-with') !== (admin ? 'xmarching-admin' : 'xmarching-web'))
        throw new BizException('FORBIDDEN');
      if (!bearer) {
        let origin = req.get('origin');
        // The local academy proxies its own /api requests. Require the actual Origin header.
        const localLearn =
          !admin &&
          req.path.startsWith('/api/v1/') &&
          !!origin &&
          origin === this.env.get('LOCAL_LEARN_ORIGIN');
        if (!origin && req.get('referer')) {
          try {
            origin = new URL(req.get('referer')!).origin;
          } catch {}
        }
        if (
          !origin ||
          (!localLearn &&
            ![this.env.get('WEB_ORIGIN'), this.env.get('ADMIN_ORIGIN')].includes(origin))
        )
          throw new BizException('FORBIDDEN');
      }
    }
    const p = req.principal;
    if (!admin && !this.reflector.get<boolean>('providerCallback', context.getHandler())) {
      const reason = writeRestriction(this.env, {
        path: req.path,
        method: req.method,
        id: p?.id,
        scene: (req.body as { scene?: unknown } | undefined)?.scene,
      });
      if (reason) throw new BizException('FEATURE_DISABLED', 403, { reason });
    }
    const required =
      this.reflector.getAllAndOverride<string[]>('permissions', [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    const anyRequired =
      this.reflector.getAllAndOverride<string[]>('anyPermissions', [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];
    if ((required.length || anyRequired.length) && p?.typ !== 'admin')
      throw new BizException('FORBIDDEN');
    if (p?.typ === 'admin') {
      const allowed = [
        'GET /api/admin/v1/auth/me',
        'GET /api/admin/v1/auth/session',
        'PUT /api/admin/v1/auth/password',
        'POST /api/admin/v1/auth/logout',
      ];
      if (p.mustChangePassword && !allowed.includes(`${req.method} ${req.path}`))
        throw new BizException('FORBIDDEN', 403, { reason: 'MUST_CHANGE_PASSWORD' });
      const permissions =
        this.reflector.getAllAndOverride<string[]>('permissions', [
          context.getHandler(),
          context.getClass(),
        ]) ?? [];
      if (permissions.length || anyRequired.length) {
        p.permissions = (await this.admins.me(p.id)).permissions;
        if (
          !permissions.every((v) => p.permissions.includes(v)) ||
          (anyRequired.length > 0 && !anyRequired.some((v) => p.permissions.includes(v)))
        )
          throw new BizException('FORBIDDEN');
      }
    }
    if (p?.typ === 'user') {
      const user =
        classroomAccount ??
        (await this.db.client.user.findUnique({
          where: { id: p.id },
          select: { status: true },
        }));
      const allowed = [
        'GET /api/v1/me',
        'GET /api/v1/me/deletion',
        'POST /api/v1/me/deletion/cancel',
        'POST /api/v1/auth/logout',
      ];
      if (user?.status === 'DELETION_PENDING' && !allowed.includes(`${req.method} ${req.path}`))
        throw new BizException('ACCOUNT_DELETION_PENDING');
      if (
        this.reflector.getAllAndOverride<boolean>('consents', [
          context.getHandler(),
          context.getClass(),
        ]) &&
        (await this.consents.pending(p.id, await this.settings.language(req))).length
      )
        throw new BizException('CONSENT_REQUIRED');
    }
    if (
      this.reflector.get<boolean>('planMutation', context.getHandler()) &&
      !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(
        req.get('idempotency-key') ?? '',
      )
    )
      throw new BizException('VALIDATION_FAILED', 400, [
        { field: 'Idempotency-Key', message: 'UUID v4 required' },
      ]);
    if (!admin && req.path !== '/api/v1/health') {
      if (p?.typ === 'user' && action === 'message') {
        await this.rate.check(`live-message:user:${p.id}`, 12, 60000);
        await this.rate.check(`live-message:network:${req.ip}`, 1200, 60000);
      } else if (p?.typ === 'user' && action === 'class') {
        await this.rate.check(`live:user:${p.id}`, 120, 60000);
        await this.rate.check(`live:network:${req.ip}`, 12000, 60000);
      } else if (p?.typ === 'user' && req.method === 'GET' && navigationReads.has(req.path)) {
        await this.rate.check(`navigation:user:${p.id}`, 60, 60000);
        await this.rate.check(`navigation:network:${req.ip}`, 6000, 60000);
      } else await this.rate.check(`public:${req.ip}`, 300, 60000);
    }
    res.setHeader(
      'Cache-Control',
      p || admin || req.method !== 'GET' ? 'private, no-store' : 'public, max-age=30',
    );
    return true;
  }
}
