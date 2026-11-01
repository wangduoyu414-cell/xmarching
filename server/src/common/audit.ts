import { Reflector } from '@nestjs/core';
import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  SetMetadata,
} from '@nestjs/common';
import { mergeMap } from 'rxjs';
import { ulid } from 'ulid';
import { Db } from '../infra/prisma';
import { Prisma } from '../generated/prisma/client';
import { redact } from './logging';
import type { HttpRequest } from './http';
export interface AuditActor {
  adminId: string;
  ip: string;
  ua: string;
}
export const auditActor = (req: HttpRequest): AuditActor => ({
  adminId: req.principal!.id,
  ip: req.ip ?? '',
  ua: req.get('user-agent') ?? '',
});
export function auditValue(value: unknown): Prisma.InputJsonValue {
  const json = JSON.parse(
    JSON.stringify(value, (_key, child) => (typeof child === 'bigint' ? child.toString() : child)),
  );
  return redact(json) as Prisma.InputJsonValue;
}
export const TransactionalAudit = () => SetMetadata('transactionalAudit', true);
interface AuditInput {
  adminId: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string;
  ip: string;
  ua: string;
}
@Injectable()
export class Audit {
  constructor(private readonly db: Db) {}
  async write(p: AuditInput, tx: Prisma.TransactionClient = this.db.client) {
    if (p.before && p.after && typeof p.before === 'object' && typeof p.after === 'object') {
      const before = p.before as Record<string, unknown>,
        after = p.after as Record<string, unknown>;
      const keys = Object.keys(after).filter(
        (k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]),
      );
      p = {
        ...p,
        before: Object.fromEntries(keys.map((k) => [k, before[k] ?? null])),
        after: Object.fromEntries(keys.map((k) => [k, after[k]])),
      };
    }
    return tx.auditLog.create({
      data: {
        id: ulid(),
        adminId: p.adminId,
        action: p.action,
        resourceType: p.resourceType,
        resourceId: p.resourceId ?? null,
        before: p.before === undefined ? Prisma.JsonNull : auditValue(p.before),
        after: p.after === undefined ? Prisma.JsonNull : auditValue(p.after),
        reason: p.reason,
        ip: p.ip.slice(0, 45),
        ua: p.ua.slice(0, 255),
      },
    });
  }
}
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly audit: Audit,
    private readonly reflector: Reflector,
  ) {}
  intercept(context: ExecutionContext, next: CallHandler) {
    if (
      this.reflector.getAllAndOverride<boolean>('transactionalAudit', [
        context.getHandler(),
        context.getClass(),
      ])
    )
      return next.handle();
    const req = context.switchToHttp().getRequest<HttpRequest>();
    if (req.principal?.typ !== 'admin' || !['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method))
      return next.handle();
    return next.handle().pipe(
      mergeMap(async (data) => {
        const resource = req.path.split('/')[4] ?? 'admin';
        await this.audit.write({
          adminId: req.principal!.id,
          action: `${resource}.${req.method.toLowerCase()}`,
          resourceType: resource,
          resourceId: typeof req.params.id === 'string' ? req.params.id : null,
          before: req.auditBefore,
          after: req.auditAfter ?? req.body,
          ip: req.ip ?? '',
          ua: req.get('user-agent') ?? '',
        });
        return data;
      }),
    );
  }
}
