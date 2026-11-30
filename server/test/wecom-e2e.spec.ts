import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Env } from '../src/config/env';
import { Jobs } from '../src/jobs/jobs';
import { CustomerServiceEvents } from '../src/domain/content/customer-service-events';
import { nativeWechatEvent } from './support/wechat-event';
describe('WeCom customer-service native event flow', () => {
  let app: INestApplication, db: Db;
  const serviceId = ulid(),
    courseId = ulid(),
    kfId = 'wk_' + ulid(),
    vendorId = 'event_' + ulid();
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    app.get(Jobs).register('wecom.sync', async () => ({ deferredForTest: true }));
    await db.client.customerService.create({
      data: {
        id: serviceId,
        name: { 'zh-CN': 'test' },
        languages: ['zh-CN'],
        scenes: ['COURSE'],
        workingHours: {},
        autoReply: {},
        enabled: true,
        serviceUrl: 'https://work.weixin.qq.com/kf/test?enc_scene=test',
        sceneParamTemplate: '{scene}:{targetId}:{lang}',
      },
    });
    await db.client.course.create({
      data: {
        id: courseId,
        slug: 'wecom-' + courseId,
        title: { 'zh-CN': 'test' },
        track: 'brass',
        level: 'BEGINNER',
        status: 'PUBLISHED',
        publishedAt: new Date(),
        access: 'LOGIN',
      },
    });
    await app.init();
  });
  afterAll(async () => {
    await db.client.customerServiceEvent.deleteMany({ where: { serviceId } });
    await db.client.customerServiceCursor.deleteMany({ where: { kfId } });
    await db.client.customerService.deleteMany({ where: { id: serviceId } });
    await db.client.course.deleteMany({ where: { id: courseId } });
    await app.close();
  });
  test('valid encrypted callbacks pull through empty pages and retain current public context without duplicate welcomes', async () => {
    const env = app.get(Env),
      get = env.get.bind(env);
    const values: Record<string, string> = {
      WECOM_CS_MODE: 'LIVE',
      WECOM_CORP_ID: 'wwtestcorp',
      WECOM_KF_SECRET: 'test'.repeat(8),
      WECOM_CALLBACK_TOKEN: 'testToken',
      WECOM_CALLBACK_AES_KEY: Buffer.alloc(32, 3).toString('base64').slice(0, -1),
      WECOM_KF_SERVICES: JSON.stringify({ [kfId]: serviceId }),
    };
    const override = jest.spyOn(env, 'get').mockImplementation((k) => values[k] ?? get(k));
    const calls: { path: string; body: Record<string, unknown> }[] = [];
    let page = 0,
      lost = false;
    const send = jest.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const path = new URL(String(url)).pathname,
        body = init?.body ? JSON.parse(String(init.body)) : {};
      calls.push({ path, body });
      if (path.endsWith('/gettoken'))
        return new Response(
          JSON.stringify({ errcode: 0, access_token: 'test-token', expires_in: 7200 }),
        );
      if (path.endsWith('/send_msg_on_event')) {
        if (lost) throw new Error('response lost');
        return new Response(JSON.stringify({ errcode: 0, msgid: body.msgid }));
      }
      if (!path.endsWith('/sync_msg')) throw new Error('Unexpected provider request');
      page++;
      return new Response(
        JSON.stringify(
          page === 1
            ? { errcode: 0, has_more: 1, next_cursor: 'cursor-empty', msg_list: [] }
            : {
                errcode: 0,
                has_more: 0,
                next_cursor: 'cursor-saved',
                msg_list: [
                  {
                    msgid: vendorId + (lost ? '-lost' : ''),
                    send_time: Math.floor(Date.now() / 1000),
                    msgtype: 'event',
                    event: {
                      event_type: 'enter_session',
                      open_kfid: kfId,
                      external_userid: 'wm_customer',
                      scene_param: `COURSE:${courseId}:zh-CN`,
                      welcome_code: 'once-only-code',
                    },
                  },
                  {
                    msgid: 'unrelated',
                    msgtype: 'text',
                    text: { content: 'Do not store private chat' },
                  },
                ],
              },
        ),
      );
    });
    const native = nativeWechatEvent(
      `<xml><ToUserName>wwtestcorp</ToUserName><MsgType>event</MsgType><Event>kf_msg_or_event</Event><Token>callback-token</Token><OpenKfId>${kfId}</OpenKfId></xml>`,
      values.WECOM_CORP_ID,
      values.WECOM_CALLBACK_AES_KEY,
      values.WECOM_CALLBACK_TOKEN,
    );
    const endpoint = '/api/internal/wecom/callback';
    try {
      await request(app.getHttpServer())
        .post(endpoint)
        .query({ ...native.query, msg_signature: '0'.repeat(40) })
        .type('application/xml')
        .send(native.xml)
        .expect(403);
      const echo = nativeWechatEvent(
        'echo-confirmation',
        values.WECOM_CORP_ID,
        values.WECOM_CALLBACK_AES_KEY,
        values.WECOM_CALLBACK_TOKEN,
      );
      await request(app.getHttpServer())
        .get(endpoint)
        .query({ ...echo.query, echostr: echo.encrypted })
        .expect(200, 'echo-confirmation');
      await request(app.getHttpServer())
        .post(endpoint)
        .query(native.query)
        .type('application/xml')
        .send(native.xml)
        .expect(200, 'success');
      const events = app.get(CustomerServiceEvents);
      await events.sync(kfId);
      await events.sync(kfId);
      expect(calls.filter((c) => c.path.endsWith('/send_msg_on_event'))).toHaveLength(1);
      expect(calls.some((c) => c.body.cursor === 'cursor-empty')).toBe(true);
      const row = await db.client.customerServiceEvent.findUniqueOrThrow({
        where: { vendorEventId: vendorId },
      });
      expect(row).toMatchObject({ scene: 'COURSE', targetId: courseId, status: 'SENT' });
      expect(row.customerCipher).not.toContain('wm_customer');
      expect(JSON.stringify(row)).not.toContain('Do not store private chat');
      lost = true;
      await events.sync(kfId);
      await events.sync(kfId);
      expect(
        (
          await db.client.customerServiceEvent.findUniqueOrThrow({
            where: { vendorEventId: vendorId + '-lost' },
          })
        ).status,
      ).toBe('UNCERTAIN');
      expect(calls.filter((c) => c.path.endsWith('/send_msg_on_event'))).toHaveLength(2);
      await db.client.course.update({ where: { id: courseId }, data: { status: 'OFFLINE' } });
      await request(app.getHttpServer()).get('/api/admin/v1/customer-service-events').expect(401);
    } finally {
      send.mockRestore();
      override.mockRestore();
    }
  });
});
