import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import type { Response } from 'express';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Env } from '../src/config/env';
import { Jobs } from '../src/jobs/jobs';
import { Sessions } from '../src/domain/auth/sessions';
import { EcosystemPolicies } from '../src/domain/ecosystem/policies';
import { WechatNotifications } from '../src/domain/notifications/wechat-notifications';
import { nativeWechatEvent } from './support/wechat-event';
import { ResponseContract } from './support/openapi-contract';
describe('WeChat native subscription delivery', () => {
  let app: INestApplication, db: Db, service: WechatNotifications;
  const userId = ulid(),
    templateId = ulid(),
    identityId = ulid(),
    key = 'mp_' + ulid(),
    appId = 'wx0000000000000001',
    openId = 'o_test_' + ulid(),
    nativeTemplate = 'tmpl_' + ulid();
  const cookies: string[] = [];
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    service = app.get(WechatNotifications);
    app.get(Jobs).register('wechat.notifications', async () => ({ deferredForTest: true }));
    await db.client.user.create({
      data: {
        id: userId,
        nickname: '通知测试',
        locale: 'zh-CN',
        status: 'ACTIVE',
        birthDate: new Date('1990-01-01'),
        isMinor: false,
        registerChannel: 'EMAIL',
        registeredIp: '127.0.0.1',
      },
    });
    await db.client.userIdentity.create({
      data: {
        id: identityId,
        userId,
        provider: 'WECHAT_MP',
        openId,
        verifiedAppId: appId,
        profile: {},
      },
    });
    await db.client.notificationTemplate.create({
      data: {
        id: templateId,
        key,
        channel: 'WECHAT_SUBSCRIBE',
        locale: 'zh-CN',
        body: '{"thing1":"新的学习提醒","date2":"{{date}}"}',
        providerTemplateCode: nativeTemplate,
        enabled: true,
      },
    });
    await app.init();
    await app.get(Sessions).issue(
      'user',
      userId,
      {
        cookie(n: string, v: string) {
          cookies.push(n + '=' + v);
          return this;
        },
      } as Response,
      '127.0.0.1',
      'wechat-notify-e2e',
    );
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    await db.client.wechatNotice.deleteMany({ where: { userId } });
    await db.client.wechatNoticeEvent.deleteMany({ where: { appId } });
    await db.client.wechatSubscription.deleteMany({ where: { appId } });
    await db.client.notification.deleteMany({ where: { userId } });
    await db.client.notificationTemplate.deleteMany({ where: { id: templateId } });
    await db.client.userIdentity.deleteMany({ where: { id: identityId } });
    await db.client.userSession.deleteMany({ where: { userId } });
    await db.client.user.deleteMany({ where: { id: userId } });
    await app.close();
  });
  test('native grants, revocation and quiet time gate committed inbox messages; uncertain sends never repeat', async () => {
    const env = app.get(Env),
      original = env.get.bind(env),
      values: Record<string, string> = {
        WECHAT_NOTIFY_MODE: 'LIVE',
        OAUTH_WECHAT_MP_CLIENT_ID: appId,
        OAUTH_WECHAT_MP_CLIENT_SECRET: 'test-secret',
        WECHAT_NOTIFY_ACCOUNT: 'gh_test',
        WECHAT_NOTIFY_TOKEN: 'testToken',
        WECHAT_NOTIFY_AES_KEY: Buffer.alloc(32, 3).toString('base64').slice(0, -1),
      };
    jest.spyOn(env, 'get').mockImplementation((k) => values[k] ?? original(k));
    const calls: Record<string, unknown>[] = [];
    let lost = false;
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path.endsWith('stable_token'))
        return new globalThis.Response(
          JSON.stringify({ access_token: 'test-token', expires_in: 7200 }),
        );
      if (!path.endsWith('/subscribe/bizsend')) throw new Error('Unexpected provider request');
      calls.push(JSON.parse(String(init?.body)));
      if (lost) throw new Error('response lost');
      return new globalThis.Response(JSON.stringify({ errcode: 0, errmsg: 'ok' }));
    });
    const endpoint = '/api/internal/wechat/callback',
      timestamp = String(Math.floor(Date.now() / 1000)),
      nonce = '123456';
    await request(app.getHttpServer())
      .get(endpoint)
      .query({
        timestamp,
        nonce,
        echostr: 'verify',
        signature: createHash('sha1')
          .update([values.WECHAT_NOTIFY_TOKEN, timestamp, nonce].sort().join(''))
          .digest('hex'),
      })
      .expect(200, 'verify');
    const stamp = Math.floor(Date.now() / 1000);
    const event = (result: string, at = stamp, kind = 'subscribe_msg_popup_event') =>
      nativeWechatEvent(
        `<xml><ToUserName>gh_test</ToUserName><FromUserName>${openId}</FromUserName><CreateTime>${at}</CreateTime><MsgType>event</MsgType><Event>${kind}</Event><${kind === 'subscribe_msg_change_event' ? 'SubscribeMsgChangeEvent' : 'SubscribeMsgPopupEvent'}><List><TemplateId>${nativeTemplate}</TemplateId><SubscribeStatusString>${result}</SubscribeStatusString></List></${kind === 'subscribe_msg_change_event' ? 'SubscribeMsgChangeEvent' : 'SubscribeMsgPopupEvent'}></xml>`,
        appId,
        values.WECHAT_NOTIFY_AES_KEY,
        values.WECHAT_NOTIFY_TOKEN,
      );
    const callback = async (e: ReturnType<typeof event>) =>
      request(app.getHttpServer())
        .post(endpoint)
        .query(e.query)
        .type('application/xml')
        .send(e.xml)
        .expect(200, 'success');
    const notice = async () =>
      db.client.notification.create({
        data: {
          id: ulid(),
          userId,
          key,
          title: '私有标题',
          body: '私有点评绝不能外发',
          link: '/private',
        },
      });
    const status = async (id: string) =>
      (
        await db.client.wechatNotice.findUniqueOrThrow({
          where: { appId_notificationId: { appId, notificationId: id } },
        })
      ).status;
    const without = await notice();
    await service.tick();
    expect(await status(without.id)).toBe('SKIPPED');
    expect(calls).toHaveLength(0);
    const grant = event('accept');
    await request(app.getHttpServer())
      .post(endpoint)
      .query({ ...grant.query, msg_signature: '0'.repeat(40) })
      .type('application/xml')
      .send(grant.xml)
      .expect(403);
    await callback(grant);
    await callback(grant);
    const subResponse = await request(app.getHttpServer())
      .get('/api/v1/me/wechat-subscriptions')
      .set('Cookie', cookies)
      .set('User-Agent', 'wechat-notify-e2e')
      .expect(200);
    new ResponseContract(document(app)).assert(
      'get',
      '/api/v1/me/wechat-subscriptions',
      subResponse,
    );
    expect(subResponse.body.data.find((v: { key: string }) => v.key === key)).toMatchObject({
      remaining: 1,
      requiresWechatLogin: false,
    });
    const first = await notice();
    await service.tick();
    await service.tick();
    expect(await status(first.id)).toBe('ACCEPTED');
    expect(calls).toHaveLength(1);
    expect(JSON.stringify(calls)).not.toMatch(/私有点评|私有标题/);
    const used = await notice();
    await service.tick();
    expect(await status(used.id)).toBe('SKIPPED');
    await callback(event('accept', stamp + 1));
    lost = true;
    const unknown = await notice();
    await service.tick();
    await service.tick();
    expect(await status(unknown.id)).toBe('UNCERTAIN');
    expect(calls).toHaveLength(2);
    lost = false;
    await callback(event('accept', stamp + 2));
    const policies = app.get(EcosystemPolicies),
      resolve = policies.forDomain.bind(policies);
    const quiet = jest.spyOn(policies, 'forDomain').mockImplementation(
      async (...args) =>
        ({
          ...(await resolve(...args)),
          value: {
            kind: 'TIME_RANGE',
            timezone: 'Asia/Shanghai',
            start: '00:00',
            end: '23:59',
            windows: [{ startMinute: 0, endMinute: 1440 }],
          },
        }) as Awaited<ReturnType<typeof resolve>>,
    );
    const waiting = await notice();
    await service.tick();
    expect(await status(waiting.id)).toBe('QUEUED');
    expect(calls).toHaveLength(2);
    quiet.mockRestore();
    await callback(event('reject', stamp + 3, 'subscribe_msg_change_event'));
    await callback(event('accept', stamp + 1));
    await db.client.wechatNotice.updateMany({
      where: { notificationId: waiting.id },
      data: { notBefore: new Date(0) },
    });
    await service.tick();
    expect(await status(waiting.id)).toBe('SKIPPED');
    expect(calls).toHaveLength(2);
    const receipt = nativeWechatEvent(
      `<xml><ToUserName>gh_test</ToUserName><FromUserName>${openId}</FromUserName><CreateTime>${stamp + 4}</CreateTime><MsgType>event</MsgType><Event>subscribe_msg_sent_event</Event><SubscribeMsgSentEvent><List><TemplateId>${nativeTemplate}</TemplateId><MsgID>1700827132819554304</MsgID><ErrorCode>0</ErrorCode></List></SubscribeMsgSentEvent></xml>`,
      appId,
      values.WECHAT_NOTIFY_AES_KEY,
      values.WECHAT_NOTIFY_TOKEN,
    );
    await callback(receipt);
    await callback(receipt);
    expect(
      await db.client.wechatNoticeEvent.count({
        where: { appId, event: 'subscribe_msg_sent_event' },
      }),
    ).toBe(1);
    expect(await status(unknown.id)).toBe('UNCERTAIN');
    await request(app.getHttpServer()).get('/api/admin/v1/wechat-notices').expect(401);
  });
});
