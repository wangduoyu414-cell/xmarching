import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { INestApplication } from '@nestjs/common';
import { OpenAPIObject, SchemaObject, ReferenceObject } from '@nestjs/swagger';
import { Response } from 'express';
import { ulid } from 'ulid';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Sessions } from '../src/domain/auth/sessions';
import { PERMISSIONS } from '../src/domain/auth/permissions';
import { ResponseContract } from './support/openapi-contract';

interface PlannedRoute {
  method: string;
  path: string;
  implementation: string;
  audience: string;
  operationId: string;
}
const manifest = JSON.parse(
  readFileSync(resolve(__dirname, '../../contracts/plan-10-routes.json'), 'utf8'),
) as { operations: PlannedRoute[] };

describe('full plan draft routes through real HTTP, sessions, MySQL and Redis', () => {
  let app: INestApplication, db: Db, doc: OpenAPIObject, contract: ResponseContract;
  const userId = ulid(),
    adminId = ulid(),
    limitedId = ulid(),
    roleId = ulid();
  const cookies: Record<string, string[]> = {};
  async function issue(typ: 'user' | 'admin', id: string, key: string) {
    cookies[key] = [];
    await app.get(Sessions).issue(
      typ,
      id,
      {
        cookie(name: string, value: string) {
          cookies[key].push(name + '=' + value);
          return this;
        },
      } as Response,
      '127.0.0.1',
      'plan-contract-fixture',
    );
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await db.client.user.create({
      data: {
        id: userId,
        nickname: 'Contract fixture',
        locale: 'zh-CN',
        status: 'ACTIVE',
        isMinor: false,
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
      },
    });
    for (const id of [adminId, limitedId])
      await db.client.admin.create({
        data: {
          id,
          username: 'contract_' + id,
          displayName: 'Contract fixture',
          passwordHash: 'unusable-fixture-hash',
          status: 'ACTIVE',
          mustChangePassword: false,
          totpEnabled: false,
        },
      });
    await db.client.role.create({
      data: {
        id: roleId,
        code: 'contract_' + roleId,
        name: 'Contract fixture',
        permissions: [...PERMISSIONS],
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId, roleId } });
    await issue('user', userId, 'user');
    await issue('admin', adminId, 'admin');
    await issue('admin', limitedId, 'limited');
    await app.init();
    doc = document(app);
    contract = new ResponseContract(doc);
  });
  afterAll(async () => {
    if (db) {
      await db.client.userSession.deleteMany({ where: { userId } });
      await db.client.adminSession.deleteMany({ where: { adminId: { in: [adminId, limitedId] } } });
      await db.client.adminRole.deleteMany({ where: { roleId } });
      await db.client.role.deleteMany({ where: { id: roleId } });
      await db.client.admin.deleteMany({ where: { id: { in: [adminId, limitedId] } } });
      await db.client.user.deleteMany({ where: { id: userId } });
    }
    await app?.close();
  });
  function sample(input: SchemaObject | ReferenceObject): unknown {
    if ('$ref' in input) return sample(doc.components!.schemas![input.$ref.split('/').at(-1)!]);
    if (input.enum) return input.enum[0];
    if (input.allOf) return Object.assign({}, ...input.allOf.map(sample));
    if (input.oneOf) return sample(input.oneOf[0]);
    if (input.type === 'object' || input.properties)
      return Object.fromEntries(
        (input.required ?? []).map((key) => [key, sample(input.properties![key])]),
      );
    if (input.type === 'array')
      return Array.from({ length: input.minItems ?? 0 }, () => sample(input.items!));
    if (input.type === 'boolean') return false;
    if (input.type === 'number' || input.type === 'integer') return input.minimum ?? 1;
    if (input.format === 'date-time') return '2027-01-01T00:00:00.000Z';
    if (input.format === 'date') return '2027-01-01';
    if (input.format === 'uri') return 'https://example.test/fixture';
    return 'fixture';
  }
  test('every authorized valid draft operation returns its own 501 envelope; no wildcard fallback', async () => {
    for (const route of manifest.operations.filter((r) => r.implementation === 'draft')) {
      const path = route.path.replace(/\{[^}]+\}/g, 'fixture');
      const method = route.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
      const op = doc.paths[route.path][method]!;
      const query: Record<string, unknown> = {};
      for (const parameter of op.parameters ?? [])
        if ('in' in parameter && parameter.in === 'query' && parameter.required)
          query[parameter.name] = sample(parameter.schema!);
      let req = request(app.getHttpServer())
        [method](path)
        .query(query)
        .set('Idempotency-Key', randomUUID())
        .set({
          Origin: route.audience === 'admin' ? 'http://localhost:3002' : 'http://localhost:3001',
          'X-Requested-With': route.audience === 'admin' ? 'xmarching-admin' : 'xmarching-web',
        });
      if (route.audience !== 'public') req = req.set('Cookie', cookies[route.audience]);
      if (op.requestBody && 'content' in op.requestBody)
        req = req.send(sample(op.requestBody.content['application/json'].schema!) as object);
      const response = await req;
      expect({
        operation: route.operationId,
        status: response.status,
        details: response.body.error?.details,
      }).toEqual({
        operation: route.operationId,
        status: 501,
        details: { module: expect.any(String), operationId: route.operationId },
      });
      contract.assert(method, path, response);
      expect(response.body.error.code).toBe('NOT_IMPLEMENTED');
    }
  }, 120000);
  test('authentication, administrator permission, CSRF and validation execute before draft handlers', async () => {
    const api = request(app.getHttpServer());
    await api.get('/api/v1/me/personas').expect(401);
    await api.get('/api/admin/v1/policy-keys').expect(401);
    await api.get('/api/admin/v1/policy-keys').set('Cookie', cookies.limited).expect(403);
    await api.get('/api/admin/v1/policy-keys').set('Cookie', cookies.user).expect(401);
    await api
      .post('/api/v1/me/personas')
      .set('Cookie', cookies.user)
      .send({ persona: 'STUDENT', primary: true })
      .expect(403);
    await api
      .post('/api/v1/me/personas')
      .set('Cookie', cookies.user)
      .set({ Origin: 'http://localhost:3001', 'X-Requested-With': 'xmarching-web' })
      .set('Idempotency-Key', randomUUID())
      .send({ persona: 'SUPER_ADMIN', primary: true })
      .expect(400);
    for (const value of [{ kind: 'BOOL' }, { kind: 'constructor' }, { kind: '__proto__' }]) {
      await api
        .put('/api/v1/me/policies/chat.dm.student')
        .set('Cookie', cookies.user)
        .set({
          Origin: 'http://localhost:3001',
          'X-Requested-With': 'xmarching-web',
          'Idempotency-Key': randomUUID(),
        })
        .send({ value, reason: 'contract fixture', version: 0 })
        .expect(400);
    }
    await api.get('/api/v1/this-route-is-not-in-the-plan').expect(404);
  });
  test('comparison uses the lowercase format values documented in Appendix B', async () => {
    const api = request(app.getHttpServer());
    const path = '/api/v1/requests/{id}/comparison';
    const url = path.replace('{id}', ulid());
    const adminUrl = url.replace('/api/v1/', '/api/admin/v1/');
    const enabled = (await db.client.featureFlag.findUnique({ where: { key: 'matching' } }))
      ?.enabled;
    expect(doc.paths[path].get).toMatchObject({
      'x-implementation': 'implemented',
      parameters: expect.arrayContaining([
        expect.objectContaining({
          name: 'format',
          in: 'query',
          required: true,
          schema: { type: 'string', enum: ['xlsx', 'pdf'] },
        }),
      ]),
    });
    for (const format of ['xlsx', 'pdf']) {
      await api.get(url).query({ format }).expect(401);
      // This user has no birth date. With matching enabled, the adult check rejects them.
      const denied = await api.get(url).set('Cookie', cookies.user).query({ format }).expect(403);
      contract.assert('get', url, denied);
      expect(denied.body.error.code).toBe(enabled ? 'FORBIDDEN' : 'FEATURE_DISABLED');
      // A permitted reader reaches the actual lookup. The request ID is deliberately absent.
      const missing = await api
        .get(adminUrl)
        .set('Cookie', cookies.admin)
        .query({ format })
        .expect(404);
      contract.assert('get', adminUrl, missing);
      expect(missing.body.error.code).toBe('NOT_FOUND');
    }
    for (const query of [{ format: 'XLSX' }, { format: 'PDF' }, {}]) {
      const invalid = await api.get(url).set('Cookie', cookies.user).query(query).expect(400);
      expect(invalid.body.error.code).toBe('VALIDATION_FAILED');
    }
  });
});
