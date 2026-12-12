import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import request from 'supertest';
import { PlanFoundationPublicController } from '../src/api/public/plan-foundation.controller';
import { SecurityGuard } from '../src/common/security';
import { ErrorsFilter, ResponseInterceptor } from '../src/common/http';
import { Env } from '../src/config/env';
import { Idempotency, RateLimit } from '../src/common/redis-tools';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';
import { AdminAuth } from '../src/domain/auth/admin-auth';
import { Consents } from '../src/domain/auth/consents';
import { Settings } from '../src/domain/site/settings';
import { EcosystemFeatures } from '../src/domain/ecosystem/features';
import { EcosystemIdentity } from '../src/domain/ecosystem/identity';
import { EcosystemPolicies } from '../src/domain/ecosystem/policies';

describe('public intake capability snapshot', () => {
  let app: INestApplication;
  let config: Record<string, string>;
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [PlanFoundationPublicController],
      providers: [
        { provide: Env, useValue: { get: (key: string) => config[key] ?? '' } },
        {
          provide: Sessions,
          useValue: {
            verify: async (_type: string, id: string) => ({
              id,
              typ: 'user',
              permissions: [],
              sessionId: 'session',
            }),
          },
        },
        {
          provide: Db,
          useValue: { client: { user: { findUnique: async () => ({ status: 'ACTIVE' }) } } },
        },
        { provide: RateLimit, useValue: { check: async () => {} } },
        ...[
          AdminAuth,
          Consents,
          Settings,
          EcosystemFeatures,
          EcosystemIdentity,
          EcosystemPolicies,
          Idempotency,
        ].map((provide) => ({ provide, useValue: {} })),
        { provide: APP_GUARD, useClass: SecurityGuard },
      ],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalFilters(new ErrorsFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();
  });
  beforeEach(() => {
    config = {
      USER_WRITE_MODE: 'INVITED',
      USER_WRITE_IDS: 'invited,secret-user',
      ORDER_INTAKE_CLOSED: 'LEARN_ORDER,MARKET_ORDER',
    };
  });
  afterAll(() => app.close());
  const get = (id?: string) => {
    const call = request(app.getHttpServer()).get('/api/v1/intake');
    return id ? call.set('Authorization', 'Bearer ' + id) : call;
  };
  it('is anonymous-readable and never publicly cacheable or discloses the invitation list', async () => {
    const res = await get().expect(200).expect('Cache-Control', 'private, no-store');
    expect(res.body.data).toEqual({
      writeEnabled: false,
      registrationEnabled: false,
      oauthEnabled: false,
      closedOrderTypes: ['MARKET_ORDER', 'LEARN_ORDER'],
    });
    expect(JSON.stringify(res.body)).not.toContain('secret-user');
  });
  it('evaluates the current actor and trial expiry even with an existing session', async () => {
    expect((await get('invited').expect(200)).body.data.writeEnabled).toBe(true);
    expect((await get('other').expect(200)).body.data.writeEnabled).toBe(false);
    config.USER_WRITE_UNTIL = '2000-01-01T00:00:00Z';
    expect((await get('invited').expect(200)).body.data.writeEnabled).toBe(false);
  });
  it('separates new registration from ordinary existing-account login and business closure', async () => {
    config.USER_WRITE_MODE = 'OPEN';
    expect((await get().expect(200)).body.data).toMatchObject({
      writeEnabled: true,
      registrationEnabled: true,
      oauthEnabled: true,
    });
    config.USER_WRITE_MODE = 'READ_ONLY';
    expect((await get('invited').expect(200)).body.data.writeEnabled).toBe(false);
  });
});
