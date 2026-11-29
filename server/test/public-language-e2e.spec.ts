import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp } from '../src/bootstrap';

describe('FR-34 public GET language parameter', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createApp();
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
  });
  test('all reported query DTOs accept lang while still rejecting unknown fields', async () => {
    for (const path of [
      '/spaces',
      '/questions/similar',
      '/comments?targetType=POST&targetId=00000000000000000000000000',
      '/clinics',
      '/clinic-submissions',
      '/camps',
      '/learning/team-rankings',
      '/challenges',
      '/learn-packages',
      '/market/items',
      '/opportunities',
      '/rfq-templates',
      '/reviews',
      '/schools',
      '/wechat/jssdk-config?url=http%3A%2F%2Flocalhost%3A3001%2Fzh-cn',
      '/payment-options?businessType=ORDER',
    ]) {
      const url = '/api/v1' + path + (path.includes('?') ? '&' : '?') + 'lang=en';
      const res = await request(app.getHttpServer()).get(url);
      // Feature-off/not-found is expected in the test DB; query validation must succeed first.
      expect({ path, status: [200, 403, 404].includes(res.status) }).toEqual({
        path,
        status: true,
      });
      const unknown = await request(app.getHttpServer())
        .get(url + '&unexpectedField=1')
        .expect(400);
      expect(JSON.stringify(unknown.body)).toContain('unexpectedField');
    }
  });
});
