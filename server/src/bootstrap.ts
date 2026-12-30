import { documentTransport } from './common/openapi';
import { documentPolicyValues } from './domain/ecosystem/policy-value';
import { ErrorResponseDto } from './common/response.dto';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { ulid } from 'ulid';
import * as Sentry from '@sentry/node';
import { mountNewsAgent } from './api/news-mcp';
import { AppModule } from './app.module';
import { Env } from './config/env';
import { trustedProxies } from './config/proxy';
import { ErrorsFilter, HttpRequest, ResponseInterceptor, validationPipe } from './common/http';
import { Response, NextFunction } from 'express';
import { RESULTS_PUT_LIMIT, resultSizeError } from './domain/results/result-size';
import { logger } from './common/logging';
export function document(app: INestApplication) {
  return documentTransport(
    documentPolicyValues(
      SwaggerModule.createDocument(
        app,
        new DocumentBuilder()
          .setTitle('xmarching backend')
          .setVersion('0.1.0')
          .setDescription('xmarching backend API')
          .addCookieAuth('xm_admin_at', { type: 'apiKey', in: 'cookie' }, 'xm_admin_at')
          .addCookieAuth('xm_at', { type: 'apiKey', in: 'cookie' }, 'xm_at')
          .addCookieAuth('xm_admin_rt', { type: 'apiKey', in: 'cookie' }, 'xm_admin_rt')
          .addCookieAuth('xm_rt', { type: 'apiKey', in: 'cookie' }, 'xm_rt')
          .addBearerAuth()
          .build(),
        { extraModels: [ErrorResponseDto] },
      ),
    ),
  );
}
export async function createApp() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    rawBody: true,
  });
  const env = app.get(Env);
  app.getHttpAdapter().getInstance().set('case sensitive routing', true);
  app
    .getHttpAdapter()
    .getInstance()
    .set('trust proxy', trustedProxies(env.get('TRUST_PROXY')));
  if (env.get('SENTRY_DSN')) Sentry.init({ dsn: env.get('SENTRY_DSN') });
  app.use(helmet());
  app.use(cookieParser());
  app.use((req: HttpRequest, res: Response, next: NextFunction) => {
    const input = req.get('x-request-id');
    req.requestId = input && /^[A-Za-z0-9._-]{1,80}$/.test(input) ? input : ulid();
    res.setHeader('X-Request-Id', req.requestId);
    const start = Date.now();
    res.on('finish', () =>
      logger.info(
        {
          requestId: req.requestId,
          method: req.method,
          path: req.path,
          status: res.statusCode,
          durationMs: Date.now() - start,
        },
        'Request completed',
      ),
    );
    next();
  });
  app.enableCors({
    origin: [env.get('WEB_ORIGIN'), env.get('ADMIN_ORIGIN')],
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'X-Device-Id',
      'X-Request-Id',
      'Idempotency-Key',
    ],
    exposedHeaders: ['X-Request-Id', 'Retry-After'],
  });
  app.useBodyParser('json', {
    limit: RESULTS_PUT_LIMIT,
    type: (request) => {
      const req = request as HttpRequest;
      return (
        req.method === 'PUT' &&
        /^\/api\/admin\/v1\/events\/[^/]+\/results\/?$/.test(req.path) &&
        !!req.is('application/json')
      );
    },
  });
  app.use((error: { type?: string }, _req: HttpRequest, _res: Response, next: NextFunction) =>
    next(error?.type === 'entity.too.large' ? resultSizeError() : error),
  );
  // A custom JSON parser suppresses Nest's default registration. Keep its defaults for every other route.
  app.useBodyParser('json');
  app.useBodyParser('urlencoded', { extended: false, limit: '8kb' });
  mountNewsAgent(app);
  app.useGlobalPipes(validationPipe());
  app.useGlobalFilters(new ErrorsFilter());
  app.useGlobalInterceptors(new ResponseInterceptor());
  if (env.get('SWAGGER_ENABLED') === 'true') SwaggerModule.setup('api/docs', app, document(app));
  app.enableShutdownHooks();
  return app;
}
