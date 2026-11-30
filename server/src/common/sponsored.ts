import {
  applyDecorators,
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
  UseInterceptors,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { mergeMap } from 'rxjs';
import { Sponsors } from '../domain/ecosystem/sponsors';
import { SponsorType } from '../domain/ecosystem/sponsors.dto';
import { HttpRequest } from './http';
import { Settings } from '../domain/site/settings';
@Injectable()
export class SponsorViewInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly sponsors: Sponsors,
    private readonly settings: Settings,
  ) {}
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const type = this.reflector.get<SponsorType>('sponsor:type', ctx.getHandler());
    const req = ctx.switchToHttp().getRequest<HttpRequest>();
    ctx.switchToHttp().getResponse().setHeader('Cache-Control', 'private, no-store');
    return next.handle().pipe(
      mergeMap(async (value: unknown) => {
        const root = value as Record<string, unknown>;
        const key = type === 'YEARBOOK' ? 'year' : 'id';
        const field = Array.isArray(root?.items)
          ? 'items'
          : Array.isArray(root?.courses)
            ? 'courses'
            : Array.isArray(root?.events) && type === 'EVENT'
              ? 'events'
              : null;
        const rows = (Array.isArray(value) ? value : field ? root[field] : [value]) as Record<
          string,
          unknown
        >[];
        const map = await this.sponsors.views(
          type,
          rows.map((r) => String(r[key])),
          req.principal,
          await this.settings.language(req),
        );
        const updated = rows.map((r) => ({ ...r, sponsor: map.get(String(r[key])) ?? null }));
        return Array.isArray(value) ? updated : field ? { ...root, [field]: updated } : updated[0];
      }),
    );
  }
}
export const Sponsored = (type: SponsorType) =>
  applyDecorators(SetMetadata('sponsor:type', type), UseInterceptors(SponsorViewInterceptor));
