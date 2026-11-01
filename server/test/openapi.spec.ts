import 'reflect-metadata';
import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { createApp, document } from '../src/bootstrap';
import { testEnv } from './env';
describe('A0-10 Swagger and generated contract without dependency connections', () => {
  let app: INestApplication;
  beforeAll(async () => {
    Object.assign(process.env, testEnv(), { OPENAPI_EXPORT: 'true' });
    app = await createApp();
    await app.init();
  });
  afterAll(async () => {
    await app.close();
    delete process.env.OPENAPI_EXPORT;
  });
  test('Swagger UI can be served', async () => {
    await request(app.getHttpServer()).get('/api/docs/').expect(200);
  });
  test('response and authentication schemas have valid references', () => {
    const doc = document(app);
    expect(doc.paths['/api/admin/v1/auth/login'].post?.security).toEqual([]);
    expect(doc.paths['/api/admin/v1/roles'].post?.security).toContainEqual({ xm_admin_at: [] });
    const walk = (value: unknown) => {
      if (!value || typeof value !== 'object') return;
      if ('$ref' in value) {
        const path = String(value.$ref);
        if (path.startsWith('#/'))
          expect(
            path
              .slice(2)
              .split('/')
              .reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], doc),
          ).toBeDefined();
      }
      for (const child of Object.values(value)) walk(child);
    };
    walk(doc);
    expect(doc.components?.schemas?.SiteP0).toBeDefined();
  });
});
