import { BizException } from '../src/common/errors/biz.exception';
import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { Body, Controller, Get, INestApplication, Post } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { IsString, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import request from 'supertest';
import type { Response, NextFunction } from 'express';
import {
  Public,
  SecurityGuard,
  AdminAudience,
  RequirePermissions,
  RequireConsents,
} from '../src/common/security';
import { ErrorsFilter, HttpRequest, ResponseInterceptor, validationPipe } from '../src/common/http';
import { Env } from '../src/config/env';
import { Db } from '../src/infra/prisma';
import { RateLimit } from '../src/common/redis-tools';
import { Sessions } from '../src/domain/auth/sessions';
import { AdminAuth } from '../src/domain/auth/admin-auth';
import { Consents } from '../src/domain/auth/consents';
import { Settings } from '../src/domain/site/settings';
import { testEnv } from './env';
import { logger } from '../src/common/logging';
class Contact {
  @IsString() phone!: string;
}
class Input {
  @ValidateNested() @Type(() => Contact) contact!: Contact;
}
@AdminAudience()
@RequirePermissions('admin:manage')
@Controller('api/admin/v1/probe')
class AdminProbe {
  @Get() get() {
    return { secret: true };
  }
}
@Public()
@Controller('api/v1/test')
class TestController {
  @Get('error') error() {
    throw new Error(
      'Prisma validation failed\nemail: alice@example.test\npasswordHash: secret-hash',
    );
  }
  @Post('nested') nested(@Body() input: Input) {
    return input;
  }
}
@Controller('api/v1/consent-probe')
class ConsentProbe {
  @Get() read() {
    return { ok: true };
  }
  @RequireConsents() @Post() write() {
    return { ok: true };
  }
}
describe('P0 HTTP contracts (in-process; no infrastructure)', () => {
  let app: INestApplication;
  const pendingConsents = jest.fn().mockResolvedValue([]);
  beforeAll(async () => {
    Object.assign(process.env, testEnv());
    const module = await Test.createTestingModule({
      controllers: [TestController, AdminProbe, ConsentProbe],
      providers: [
        Env,
        {
          provide: Db,
          useValue: { client: { user: { findUnique: async () => ({ status: 'ACTIVE' }) } } },
        },
        {
          provide: Sessions,
          useValue: {
            verify: jest.fn(async (typ: string) => {
              if (typ === 'admin') throw new BizException('UNAUTHENTICATED');
              return { id: 'user', sessionId: 'session', typ: 'user', permissions: [] };
            }),
          },
        },
        { provide: AdminAuth, useValue: {} },
        { provide: Consents, useValue: { pending: pendingConsents } },
        { provide: Settings, useValue: { language: async () => 'en' } },
        { provide: RateLimit, useValue: { check: async () => {} } },
        { provide: APP_GUARD, useClass: SecurityGuard },
      ],
    }).compile();
    app = module.createNestApplication();
    app.use((req: HttpRequest, _res: Response, next: NextFunction) => {
      req.requestId = 'test-request';
      next();
    });
    app.useGlobalPipes(validationPipe());
    app.useGlobalFilters(new ErrorsFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();
  });
  afterAll(() => app.close());
  test('pending reconsent blocks consent-required writes but not reads', async () => {
    pendingConsents.mockResolvedValue([{ key: 'PRIVACY_POLICY', version: 2 }]);
    await request(app.getHttpServer())
      .get('/api/v1/consent-probe')
      .set('Authorization', 'Bearer test')
      .expect(200);
    await request(app.getHttpServer())
      .post('/api/v1/consent-probe')
      .set('Authorization', 'Bearer test')
      .set('X-Requested-With', 'xmarching-web')
      .expect(403)
      .expect((r) => expect(r.body.error.code).toBe('CONSENT_REQUIRED'));
    pendingConsents.mockResolvedValue([]);
    await request(app.getHttpServer())
      .post('/api/v1/consent-probe')
      .set('Authorization', 'Bearer test')
      .set('X-Requested-With', 'xmarching-web')
      .expect(201);
  });
  test('A0-2 missing route has the standard 404 envelope', async () => {
    const r = await request(app.getHttpServer()).get('/missing').expect(404);
    expect(r.body).toMatchObject({ error: { code: 'NOT_FOUND' }, requestId: 'test-request' });
  });
  test('A0-3 internal error omits sensitive message and logs stack frames', async () => {
    const log = jest.spyOn(logger, 'error').mockImplementation(() => {});
    const r = await request(app.getHttpServer()).get('/api/v1/test/error').expect(500);
    expect(r.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(r.body)).not.toContain('alice@example.test');
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret-hash');
    expect(JSON.stringify(log.mock.calls)).not.toContain('alice@example.test');
    expect(log).toHaveBeenCalledWith(
      expect.objectContaining({ stack: expect.stringContaining('TestController.error') }),
      'Request failed',
    );
    log.mockRestore();
  });
  test('A0-4 nested field path in HTTP validation response', async () => {
    const r = await request(app.getHttpServer())
      .post('/api/v1/test/nested')
      .set('Origin', 'http://localhost:3001')
      .set('X-Requested-With', 'xmarching-web')
      .send({ contact: { phone: 123 } })
      .expect(400);
    expect(r.body.error).toMatchObject({
      code: 'VALIDATION_FAILED',
      details: [{ field: 'contact.phone', message: expect.any(String) }],
    });
  });
  test('A0-12 CSRF rejects missing marker, evil origin and no origin', async () => {
    const path = '/api/v1/test/nested';
    await request(app.getHttpServer())
      .post(path)
      .set('Origin', 'http://localhost:3001')
      .send({})
      .expect(403);
    await request(app.getHttpServer())
      .post(path)
      .set('X-Requested-With', 'xmarching-web')
      .set('Origin', 'https://localhost:3001.attacker.test')
      .send({})
      .expect(403);
    await request(app.getHttpServer())
      .post(path)
      .set('X-Requested-With', 'xmarching-web')
      .send({})
      .expect(403);
  });
  test('admin audience is taken from controller metadata even with mixed-case route', async () => {
    await request(app.getHttpServer())
      .get('/api/Admin/v1/probe')
      .set('Authorization', 'Bearer user-token')
      .expect(401);
  });
  test('A0-12 valid origin and marker succeed', async () => {
    const r = await request(app.getHttpServer())
      .post('/api/v1/test/nested')
      .set('Origin', 'http://localhost:3001')
      .set('X-Requested-With', 'xmarching-web')
      .send({ contact: { phone: '123' } })
      .expect(201);
    expect(r.body).toEqual({ data: { contact: { phone: '123' } } });
  });
});
