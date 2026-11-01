import {
  ArgumentsHost,
  CallHandler,
  Catch,
  ExceptionFilter,
  ExecutionContext,
  HttpException,
  Injectable,
  NestInterceptor,
  ValidationError,
  ValidationPipe,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { map } from 'rxjs';
import * as Sentry from '@sentry/node';
import { BizException } from './errors/biz.exception';
import { logger } from './logging';
import en from './errors/messages.en';
import zh from './errors/messages.zh-CN';
import { ErrorCode } from './errors/codes';
import type { Principal } from '../domain/auth/sessions';
export interface HttpRequest extends Request {
  requestId: string;
  principal?: Principal;
  auditBefore?: unknown;
  auditAfter?: unknown;
}
export function flattenErrors(
  errors: ValidationError[],
  prefix = '',
): { field: string; message: string }[] {
  return errors.flatMap((e) => {
    const field = prefix ? `${prefix}.${e.property}` : e.property;
    return [
      ...Object.values(e.constraints ?? {}).map((message) => ({ field, message })),
      ...flattenErrors(e.children ?? [], field),
    ];
  });
}
export function validationPipe() {
  return new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    validationError: { target: false, value: false },
    exceptionFactory: (errors) => new BizException('VALIDATION_FAILED', 400, flattenErrors(errors)),
  });
}
@Catch()
export class ErrorsFilter implements ExceptionFilter {
  catch(err: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const req = http.getRequest<HttpRequest>();
    const res = http.getResponse<Response>();
    let status = 500;
    let code: ErrorCode = 'INTERNAL_ERROR';
    let details: unknown;
    if (err instanceof BizException) {
      status = err.getStatus();
      code = err.code;
      details = err.details;
      if (err.retryAfter) res.setHeader('Retry-After', err.retryAfter);
    } else if (err instanceof HttpException) {
      status = err.getStatus();
      code =
        status === 404
          ? 'NOT_FOUND'
          : status === 401
            ? 'UNAUTHENTICATED'
            : status === 403
              ? 'FORBIDDEN'
              : status === 400
                ? 'VALIDATION_FAILED'
                : 'INTERNAL_ERROR';
    }
    if (status >= 500) {
      logger.error(
        {
          requestId: req.requestId,
          errorType: err instanceof Error ? err.name : 'Unknown',
          stack:
            err instanceof Error
              ? err.stack
                  ?.split('\n')
                  .filter((line) => /^\s+at /.test(line))
                  .join('\n')
              : undefined,
        },
        'Request failed',
      );
      if (process.env.SENTRY_DSN) Sentry.captureException(new Error('Unhandled server error'));
    }
    res.setHeader('Cache-Control', 'no-store');
    const messages = req.get('accept-language')?.toLowerCase().startsWith('zh') ? zh : en;
    res.status(status).json({
      error: { code, message: messages[code], ...(details === undefined ? {} : { details }) },
      requestId: req.requestId,
    });
  }
}
@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const res = ctx.switchToHttp().getResponse<Response>();
    return next.handle().pipe(map((data) => (res.statusCode === 204 ? undefined : { data })));
  }
}
