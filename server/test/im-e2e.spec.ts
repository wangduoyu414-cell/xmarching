import { CommunityProviders } from '../src/infra/community-providers';
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { randomUUID, createHmac, createHash } from 'node:crypto';
import { Env } from '../src/config/env';
import { TencentIm } from '../src/infra/tencent-im';
import { ImProviders } from '../src/infra/im-provider';
import { Providers } from '../src/infra/providers';
import sharp from 'sharp';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Jobs } from '../src/jobs/jobs';
import { Sessions } from '../src/domain/auth/sessions';
import { Im, imPayloadHash } from '../src/domain/ecosystem/im';
import { FeatureFlag, PolicySetting } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';

describe('IM policies, current membership and confidential access', () => {
  let app: INestApplication,
    db: Db,
    contract: ResponseContract,
    flags: FeatureFlag[],
    quiet: PolicySetting | null,
    visibility: PolicySetting | null;
  const run = ulid(),
    admin = ulid(),
    role = ulid(),
    school = ulid(),
    team = ulid(),
    otherTeam = ulid();
  const adult = ulid(),
    peer = ulid(),
    minor = ulid(),
    guardian = ulid(),
    stranger = ulid(),
    file = ulid();
  const users = [adult, peer, minor, guardian, stranger],
    teams = [team, otherTeam],
    cookies: Record<string, string[]> = {},
    ua = 'im-' + run;
  const secret = process.env.IM_CALLBACK_SECRET,
    keys = ['im'];
  function http(who: string | null, method: 'get' | 'post' | 'patch', path: string, body?: object) {
    const back = who === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path;
    const r = request(app.getHttpServer())
      [method](url)
      .set('Cookie', who ? cookies[who] : [])
      .set({
        Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
        'User-Agent': ua,
        'Idempotency-Key': randomUUID(),
      });
    if (body) r.send(body);
    return r.expect((res) => {
      if (res.status < 300) contract.assert(method, url.split('?')[0], res);
    });
  }
  beforeAll(async () => {
    process.env.IM_CALLBACK_SECRET = 'im-test-' + randomUUID();
    app = await createApp();
    db = app.get(Db);
    // Keep dispatch deterministic while exercising the actual production sender below.
    app.get(Jobs).register('im.dispatch', async () => ({ deferredForTest: true }));
    app.get(Jobs).register('im.members', async () => ({ deferredForTest: true }));
    flags = await db.client.featureFlag.findMany({ where: { key: { in: keys } } });
    visibility = await db.client.policySetting.findUnique({
      where: {
        key_scopeType_scopeId: {
          key: 'guardian.visibility',
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
        },
      },
    });
    await db.client.featureFlag.upsert({
      where: { key: 'im' },
      create: { key: 'im', enabled: true },
      update: { enabled: true },
    });
    quiet = await db.client.policySetting.findUnique({
      where: {
        key_scopeType_scopeId: {
          key: 'notify.quietHours',
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
        },
      },
    });
    await db.client.policySetting.upsert({
      where: {
        key_scopeType_scopeId: {
          key: 'notify.quietHours',
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
        },
      },
      create: {
        id: ulid(),
        key: 'notify.quietHours',
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
        value: { kind: 'TIME_RANGE', start: '00:00', end: '00:00', timezone: 'Asia/Shanghai' },
        updatedBy: admin,
      },
      update: {
        value: { kind: 'TIME_RANGE', start: '00:00', end: '00:00', timezone: 'Asia/Shanghai' },
      },
    });
    await db.client.admin.create({
      data: {
        id: admin,
        username: ua,
        displayName: 'IM test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: role,
        code: ua,
        name: 'IM test',
        permissions: [
          'ecosystem_im:read',
          'ecosystem_im:write',
          'ecosystem_moderation:read',
          'ecosystem_moderation:write',
        ],
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    const pages = await db.client.page.findMany({
      where: { key: { in: ['USER_AGREEMENT', 'PRIVACY_POLICY'] } },
    });
    for (const id of users) {
      await db.client.user.create({
        data: {
          id,
          nickname: 'IM ' + id.slice(-4),
          status: 'ACTIVE',
          isMinor: id === minor,
          birthDate: new Date(id === minor ? '2012-01-01' : '1990-01-01'),
          locale: 'zh-CN',
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      await db.client.userPersona.create({
        data: {
          id: ulid(),
          userId: id,
          persona: 'STUDENT',
          primary: true,
          status: 'SELF_DECLARED',
        },
      });
      await db.client.consent.createMany({
        data: pages.map((p) => ({
          id: ulid(),
          userId: id,
          docKey: p.key as 'USER_AGREEMENT' | 'PRIVACY_POLICY',
          version: p.currentVersion,
          locale: 'zh-CN',
          acceptedAt: new Date(),
          ip: '127.0.0.1',
          ua,
        })),
      });
    }
    await db.client.school.create({
      data: {
        id: school,
        name: 'IM school',
        aliases: [],
        regionCode: 'CN-BJ',
        type: 'SECONDARY',
        status: 'ACTIVE',
        source: 'ADMIN',
      },
    });
    for (const id of teams)
      await db.client.team.create({
        data: {
          id,
          schoolId: school,
          slug: ua + '-' + id,
          name: { 'zh-CN': 'IM team' },
          country: 'CN',
          city: { 'zh-CN': '北京' },
          type: 'SCHOOL',
          socials: [],
          status: 'PUBLISHED',
        },
      });
    for (const id of [adult, peer, minor]) {
      await db.client.schoolAffiliation.create({
        data: {
          id: ulid(),
          userId: id,
          schoolId: school,
          enrollYear: 2026,
          status: 'APPROVED',
          via: 'ADMIN',
        },
      });
      await db.client.teamMember.create({
        data: {
          id: ulid(),
          teamId: id === peer ? otherTeam : team,
          userId: id,
          role: 'MEMBER',
          sectionCode: 'brass',
          status: 'CONFIRMED',
          joinMethod: 'INVITE',
        },
      });
    }
    await db.client.scopeRole.create({
      data: {
        id: ulid(),
        userId: adult,
        role: 'TEAM_ADMIN',
        scopeType: 'TEAM',
        scopeId: team,
        status: 'ACTIVE',
        assignedBy: admin,
      },
    });
    await db.client.guardianBinding.create({
      data: {
        id: ulid(),
        childUserId: minor,
        guardianUserId: guardian,
        relationship: 'PARENT',
        status: 'APPROVED',
      },
    });
    await db.client.file.create({
      data: {
        id: file,
        bucket: 'PRIVATE',
        purpose: 'IM_MEDIA',
        objectKey: 'tests/im/' + run + '.png',
        originalName: 'test.png',
        mime: 'image/png',
        size: 100,
        ownerType: 'USER',
        ownerId: adult,
        status: 'READY',
      },
    });
    await app.get(Providers).storage.putObject(
      'PRIVATE',
      'tests/im/' + run + '.png',
      await sharp({ create: { width: 400, height: 200, channels: 3, background: '#ffffff' } })
        .png()
        .toBuffer(),
      'image/png',
    );
    await app.init();
    contract = new ResponseContract(document(app));
    for (const id of [admin, ...users]) {
      cookies[id] = [];
      await app.get(Sessions).issue(
        id === admin ? 'admin' : 'user',
        id,
        {
          cookie(n: string, v: string) {
            cookies[id].push(n + '=' + v);
            return this;
          },
        } as Response,
        '127.0.0.1',
        ua,
      );
    }
  });
  afterAll(async () => {
    try {
      await db.client.imReadState.deleteMany({ where: { userId: { in: users } } });
      await db.client.imAccessLog.deleteMany({ where: { userId: { in: users } } });
      await db.client.imMessage.deleteMany({ where: { senderId: { in: users } } });
      await db.client.imConversation.deleteMany({
        where: { OR: [{ userA: { in: users } }, { userB: { in: users } }] },
      });
      await db.client.imAccount.deleteMany({ where: { userId: { in: users } } });
      await db.client.imChannel.deleteMany({ where: { createdBy: { in: [admin, ...users] } } });
      const spaces = await db.client.space.findMany({
        where: { scopeId: { in: teams } },
        select: { id: true },
      });
      await db.client.spaceMember.deleteMany({
        where: { spaceId: { in: spaces.map((s) => s.id) } },
      });
      await db.client.space.deleteMany({ where: { id: { in: spaces.map((s) => s.id) } } });
      await db.client.policySetting.deleteMany({ where: { scopeId: school } });
      const quietWhere = { key: 'notify.quietHours', scopeType: 'PLATFORM', scopeId: 'PLATFORM' };
      if (quiet)
        await db.client.policySetting.update({
          where: { key_scopeType_scopeId: quietWhere },
          data: {
            value: quiet.value!,
            version: quiet.version,
            updatedBy: quiet.updatedBy,
            updatedAt: quiet.updatedAt,
            locked: quiet.locked,
          },
        });
      else await db.client.policySetting.deleteMany({ where: quietWhere });
      const visibilityWhere = {
        key: 'guardian.visibility',
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
      };
      if (visibility)
        await db.client.policySetting.update({
          where: { key_scopeType_scopeId: visibilityWhere },
          data: {
            value: visibility.value!,
            version: visibility.version,
            updatedAt: visibility.updatedAt,
          },
        });
      else await db.client.policySetting.deleteMany({ where: visibilityWhere });
      await db.client.file.deleteMany({ where: { id: file } });
      await app.get(Providers).storage.deleteObject('PRIVATE', 'tests/im/' + run + '.png');
      await db.client.scopeRole.deleteMany({ where: { scopeId: { in: teams } } });
      await db.client.teamMember.deleteMany({ where: { teamId: { in: teams } } });
      await db.client.schoolAffiliation.deleteMany({ where: { schoolId: school } });
      await db.client.guardianBinding.deleteMany({ where: { childUserId: minor } });
      await db.client.team.deleteMany({ where: { id: { in: teams } } });
      await db.client.school.deleteMany({ where: { id: school } });
      await db.client.auditLog.deleteMany({ where: { OR: [{ adminId: admin }, { ua }] } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.adminRole.deleteMany({ where: { adminId: admin } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      for (const f of flags)
        await db.client.featureFlag.update({ where: { key: f.key }, data: { enabled: f.enabled } });
      if (!flags.length) await db.client.featureFlag.deleteMany({ where: { key: 'im' } });
    } finally {
      if (secret === undefined) delete process.env.IM_CALLBACK_SECRET;
      else process.env.IM_CALLBACK_SECRET = secret;
      await app?.close();
    }
  });
  test('native IM recovers uncertain delivery once, recalls it and removes former group members', async () => {
    const config: Record<string, string> = {
      IM_SDK_APP_ID: '1400000001',
      IM_USER_SIG_KEY: 'a'.repeat(64),
      IM_ADMIN_ID: 'backend',
      IM_CALLBACK_TOKEN: 'c'.repeat(32),
    };
    const calls: { path: string; body: Record<string, unknown> }[] = [];
    let loseResponse = true;
    const send: typeof fetch = async (url, init) => {
      const path = new URL(String(url)).pathname,
        body = JSON.parse(String(init?.body));
      calls.push({ path, body });
      const result: Record<string, unknown> = { ActionStatus: 'OK', ErrorCode: 0 };
      if (path.endsWith('/sendmsg')) {
        if (loseResponse) throw new Error('lost response');
        result.MsgKey = '1_2_3';
      }
      if (path.endsWith('/add_group_member'))
        result.MemberList = [{ Member_Account: adult, Result: 1 }];
      if (path.endsWith('/get_group_member_info'))
        result.MemberList = [{ Member_Account: stranger }];
      return new globalThis.Response(JSON.stringify(result));
    };
    const provider = new TencentIm({ get: (key: string) => config[key] ?? '' } as Env, send);
    const replaced = jest.replaceProperty(app.get(ImProviders), 'im', provider);
    const inspect = jest
      .spyOn(app.get(CommunityProviders).safety, 'inspect')
      .mockResolvedValue({ provider: 'MOCK', verdict: 'PASS', reason: 'NO_RISK_DETECTED' });
    const callback = (body: Record<string, unknown>, valid = true) => {
      const time = String(Math.floor(Date.now() / 1000));
      return request(app.getHttpServer())
        .post('/api/internal/tencent-im/callback')
        .query({
          SdkAppid: config.IM_SDK_APP_ID,
          RequestTime: time,
          Sign: valid
            ? createHash('sha256')
                .update(config.IM_CALLBACK_TOKEN + time)
                .digest('hex')
            : '0'.repeat(64),
          CallbackCommand: body.CallbackCommand,
        })
        .send(body);
    };
    try {
      const group = (
        await http(adult, 'post', 'im/groups', {
          teamId: team,
          name: 'Native IM',
          memberIds: [minor],
          tier: 'CONFIDENTIAL',
        }).expect(200)
      ).body.data;
      expect((await http(adult, 'get', 'im/usersig').expect(200)).body.data.provider).toBe(
        'TENCENT_IM',
      );
      const c = (await http(adult, 'post', 'im/conversations', { userId: peer }).expect(200)).body
        .data;
      const m = (
        await http(adult, 'post', 'im/messages', {
          conversationId: c.id,
          kind: 'TEXT',
          text: 'Private delivery content',
        }).expect(200)
      ).body.data;
      await app.get(Im).dispatch();
      expect((await db.client.imMessage.findUniqueOrThrow({ where: { id: m.id } })).status).toBe(
        'UNCERTAIN',
      );
      await app.get(Im).dispatch();
      expect(calls.filter((r) => r.path.endsWith('/sendmsg'))).toHaveLength(1);
      const sent = calls.find((r) => r.path.endsWith('/sendmsg'))!.body;
      expect(JSON.stringify(sent)).not.toContain('Private delivery content');
      const body = {
        CallbackCommand: 'C2C.CallbackAfterSendMsg',
        From_Account: adult,
        To_Account: peer,
        CloudCustomData: sent.CloudCustomData,
        MsgKey: '1_2_3',
        SendMsgResult: 0,
      };
      await callback(body, false).expect(403);
      await callback(body).expect(200, { ActionStatus: 'OK', ErrorCode: 0, ErrorInfo: '' });
      const delivered = await db.client.imMessage.findUniqueOrThrow({ where: { id: m.id } });
      expect(delivered.status).toBe('SENT');
      await callback(body).expect(200);
      expect((await db.client.imMessage.findUniqueOrThrow({ where: { id: m.id } })).version).toBe(
        delivered.version,
      );
      expect(
        (await callback({ CallbackCommand: 'C2C.CallbackBeforeSendMsg' }).expect(200)).body
          .ErrorCode,
      ).toBe(1);
      await http(adult, 'post', `im/messages/${m.id}/recall`, {
        version: delivered.version,
      }).expect(200);
      expect(
        calls.some((r) => r.path.endsWith('/admin_msgwithdraw') && r.body.MsgKey === '1_2_3'),
      ).toBe(true);
      await app.get(Im).reconcileMembers();
      const row = await db.client.imChannel.findUniqueOrThrow({ where: { id: group.id } });
      expect(
        calls.some(
          (r) =>
            r.path.endsWith('/delete_group_member') &&
            r.body.GroupId === row.vendorGroupId &&
            JSON.stringify(r.body.MemberToDel_Account) === JSON.stringify([stranger]),
        ),
      ).toBe(true);
      // A signed failure notification is not delivery success.
      loseResponse = false;
    } finally {
      replaced.restore();
      inspect.mockRestore();
    }
  });
  test('pending vendor review waits and resumes delivery only after a passing result', async () => {
    const c = (await http(adult, 'post', 'im/conversations', { userId: minor }).expect(200)).body
      .data;
    if (c.status === 'PENDING')
      await http(minor, 'patch', 'im/conversations/' + c.id, {
        action: 'ACCEPT',
        version: c.version,
      }).expect(200);
    const provider = app.get(CommunityProviders).safety;
    const inspect = jest.spyOn(provider, 'inspect').mockResolvedValue({
      provider: 'ALIYUN',
      verdict: 'REVIEW',
      reason: 'SCAN_PENDING',
      pending: true,
    });
    try {
      const m = (
        await http(adult, 'post', 'im/messages', {
          conversationId: c.id,
          kind: 'TEXT',
          text: '检测中消息',
        }).expect(200)
      ).body.data;
      expect(m.status).toBe('PENDING_REVIEW');
      await app.get(Im).dispatch();
      expect((await db.client.imMessage.findUniqueOrThrow({ where: { id: m.id } })).status).toBe(
        'PENDING_REVIEW',
      );
      inspect.mockResolvedValue({
        provider: 'ALIYUN',
        verdict: 'PASS',
        reason: 'NO_RISK_DETECTED',
      });
      await app.get(Im).dispatch();
      expect((await db.client.imMessage.findUniqueOrThrow({ where: { id: m.id } })).status).toBe(
        'SENT',
      );
      await db.client.imMessage.deleteMany({ where: { id: m.id } });
    } finally {
      inspect.mockRestore();
    }
  });
  test('FR-50 summaries exclude blocked messages and read cursors preserve newly delivered unread messages', async () => {
    const conversation = (
      await http(adult, 'post', 'im/conversations', { userId: peer }).expect(200)
    ).body.data;
    const group = (
      await http(adult, 'post', 'im/groups', {
        teamId: team,
        name: '未读测试群',
        memberIds: [minor],
        tier: 'CONFIDENTIAL',
      }).expect(200)
    ).body.data;
    const first = ulid(),
      second = ulid(),
      blocked = ulid(),
      groupMessage = ulid();
    const base = {
      senderId: peer,
      kind: 'TEXT',
      text: '新消息，中文标点。',
      safety: {},
      status: 'SENT',
      expiresAt: new Date(Date.now() + 86400000),
    };
    const start = new Date(Date.now() - 10000),
      later = new Date(+start + 1000);
    await db.client.imMessage.createMany({
      data: [
        {
          ...base,
          id: first,
          conversationId: conversation.id,
          receiverId: adult,
          createdAt: start,
          updatedAt: start,
        },
        {
          ...base,
          id: second,
          conversationId: conversation.id,
          receiverId: adult,
          createdAt: later,
          updatedAt: later,
        },
        {
          ...base,
          id: blocked,
          conversationId: conversation.id,
          receiverId: adult,
          status: 'BLOCKED',
          text: '不能出现在预览',
        },
        { ...base, id: groupMessage, channelId: group.id, senderId: minor },
      ],
    });
    const list = (await http(adult, 'get', 'im/conversations').expect(200)).body.data.items.find(
      (c: { id: string }) => c.id === conversation.id,
    );
    expect(list).toMatchObject({ unreadCount: 2, lastMessage: { id: second, text: base.text } });
    const channel = (await http(adult, 'get', 'im/channels/' + group.id).expect(200)).body.data;
    expect(channel).toMatchObject({ unreadCount: 1, lastMessage: { text: '保密消息' } });
    expect((await http(adult, 'get', 'im/unread-count').expect(200)).body.data).toMatchObject({
      total: 3,
    });
    expect(
      (
        await http(adult, 'post', 'im/read', {
          conversationId: conversation.id,
          lastMessageId: first,
        }).expect(200)
      ).body.data.unreadCount,
    ).toBe(1);
    expect(
      (
        await http(adult, 'post', 'im/read', {
          conversationId: conversation.id,
          lastMessageId: second,
        }).expect(200)
      ).body.data.unreadCount,
    ).toBe(0);
    expect(
      (
        await http(adult, 'post', 'im/read', {
          conversationId: conversation.id,
          lastMessageId: first,
        }).expect(200)
      ).body.data.lastReadMessageId,
    ).toBe(second);
    await http(stranger, 'post', 'im/read', {
      conversationId: conversation.id,
      lastMessageId: second,
    }).expect(403);
    await http(adult, 'post', 'im/read', {
      conversationId: conversation.id,
      lastMessageId: groupMessage,
    }).expect(404);
    await db.client.imMessage.update({
      where: { id: first },
      data: { updatedAt: new Date(), text: '延迟送达' },
    });
    expect(
      (await http(adult, 'get', 'im/conversations').expect(200)).body.data.items.find(
        (c: { id: string }) => c.id === conversation.id,
      ).unreadCount,
    ).toBe(1);
    await db.client.imMessage.update({ where: { id: first }, data: { status: 'RECALLED' } });
    expect(
      (await http(adult, 'get', 'im/conversations').expect(200)).body.data.items.find(
        (c: { id: string }) => c.id === conversation.id,
      ).lastMessage.id,
    ).toBe(second);
    await http(adult, 'post', 'im/read', {
      channelId: group.id,
      lastMessageId: groupMessage,
    }).expect(200);
    expect((await http(adult, 'get', 'im/unread-count').expect(200)).body.data.total).toBe(0);
  });
  test('policy changes stop queued DM; confidential groups and guardians enforce their boundaries', async () => {
    expect((await http(adult, 'get', 'im/usersig').expect(200)).body.data.provider).toBe('MOCK');
    const conversation = (
      await http(adult, 'post', 'im/conversations', { userId: peer }).expect(200)
    ).body.data;
    const queued = (
      await http(adult, 'post', 'im/messages', {
        conversationId: conversation.id,
        kind: 'TEXT',
        text: 'Before restriction',
      }).expect(200)
    ).body.data;
    expect(queued.status).toBe('QUEUED');
    const row = await db.client.imMessage.findUniqueOrThrow({ where: { id: queued.id } }),
      payloadHash = imPayloadHash(row),
      timestamp = String(Date.now());
    const signature = createHmac('sha256', process.env.IM_CALLBACK_SECRET!)
      .update(timestamp + ':' + row.id + ':' + payloadHash)
      .digest('hex');
    const callback = () =>
      http(null, 'post', 'im/callback/before-send', { messageId: row.id, payloadHash }).set({
        'X-Im-Timestamp': timestamp,
        'X-Im-Signature': signature,
      });
    expect((await callback().expect(200)).body.data.allowed).toBe(true);
    await http(null, 'post', 'im/callback/before-send', { messageId: row.id, payloadHash })
      .set({ 'X-Im-Timestamp': timestamp, 'X-Im-Signature': '0'.repeat(64) })
      .expect(403);
    await db.client.policySetting.create({
      data: {
        id: ulid(),
        key: 'chat.dm.student',
        scopeType: 'SCHOOL',
        scopeId: school,
        value: { kind: 'ENUM', choice: 'TEAM' },
        updatedBy: admin,
      },
    });
    expect((await callback().expect(200)).body.data.allowed).toBe(false);
    await app.get(Im).dispatch();
    expect((await db.client.imMessage.findUniqueOrThrow({ where: { id: row.id } })).status).toBe(
      'BLOCKED',
    );
    await http(adult, 'post', 'im/messages', {
      conversationId: conversation.id,
      kind: 'TEXT',
      text: 'Denied now',
    }).expect(403);
    await http(stranger, 'get', 'im/messages?conversationId=' + conversation.id).expect(403);
    const group = (
      await http(minor, 'post', 'im/groups', {
        teamId: team,
        name: 'Private practice',
        tier: 'CONFIDENTIAL',
        memberIds: [adult],
      }).expect(200)
    ).body.data;
    expect(group.status).toBe('PENDING');
    await http(minor, 'post', 'im/messages', {
      channelId: group.id,
      kind: 'TEXT',
      text: 'Too early',
    }).expect(403);
    const approved = (
      await http(adult, 'patch', 'im/channels/' + group.id, {
        version: group.version,
        status: 'ACTIVE',
      }).expect(200)
    ).body.data;
    await http(peer, 'get', 'im/channels/' + group.id).expect(403);
    await http(minor, 'post', 'im/messages', {
      channelId: group.id,
      kind: 'LINK',
      text: 'https://example.org',
    }).expect(403);
    const media = (
      await http(adult, 'post', 'im/messages', {
        channelId: group.id,
        kind: 'IMAGE',
        fileId: file,
      }).expect(200)
    ).body.data;
    await app.get(Im).dispatch();
    const preview = (await http(minor, 'get', `im/messages/${media.id}/file`).expect(200)).body
      .data;
    expect(preview).toMatchObject({
      provider: 'PRIVATE_PREVIEW',
      downloadAllowed: false,
      forwardAllowed: false,
    });
    expect(preview.previewMime).toBe('image/png');
    const previewPath = new URL(preview.previewUrl).pathname + new URL(preview.previewUrl).search;
    const readPreview = (who: string) =>
      request(app.getHttpServer())
        .get(previewPath)
        .set('Cookie', cookies[who])
        .set('User-Agent', ua);
    const bytes = await readPreview(minor)
      .expect(200)
      .expect('Content-Type', /image\/png/);
    expect(bytes.body.length).toBeGreaterThan(100);
    await readPreview(minor).set('Range', 'bytes=0-15').expect(206).expect('Content-Length', '16');
    await readPreview(adult).expect(404);
    await db.client.imChannel.update({ where: { id: group.id }, data: { status: 'ARCHIVED' } });
    await readPreview(minor).expect(403);
    await db.client.imChannel.update({ where: { id: group.id }, data: { status: 'ACTIVE' } });
    expect(preview.watermark).toContain(minor.slice(-8));
    await http(adult, 'get', 'files/' + file + '/url').expect(404);
    await http(minor, 'post', 'im/messages', {
      channelId: group.id,
      kind: 'IMAGE',
      forwardFromId: media.id,
    }).expect(403);
    const dm = (await http(minor, 'post', 'im/conversations', { userId: adult }).expect(200)).body
      .data;
    await http(minor, 'post', 'im/messages', {
      conversationId: dm.id,
      kind: 'TEXT',
      text: 'Private student content',
    }).expect(200);
    await app.get(Im).dispatch();
    await http(guardian, 'get', `guardians/${minor}/im-contacts`).expect(403);
    await db.client.policySetting.upsert({
      where: {
        key_scopeType_scopeId: {
          key: 'guardian.visibility',
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
        },
      },
      create: {
        id: ulid(),
        key: 'guardian.visibility',
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
        updatedBy: admin,
        value: {
          kind: 'OBJECT',
          fields: [
            { key: 'learningReport', value: 'true' },
            { key: 'dmContactList', value: 'true' },
          ],
        },
      },
      update: {
        value: {
          kind: 'OBJECT',
          fields: [
            { key: 'learningReport', value: 'true' },
            { key: 'dmContactList', value: 'true' },
          ],
        },
      },
    });
    const contacts = (await http(guardian, 'get', `guardians/${minor}/im-contacts`).expect(200))
      .body.data;
    expect(contacts).toHaveLength(1);
    expect(Object.keys(contacts[0]).sort()).toEqual(['displayName', 'lastMessageAt', 'userId']);
    await http(guardian, 'get', 'im/messages?conversationId=' + dm.id).expect(403);
    await http(stranger, 'get', `guardians/${minor}/im-contacts`).expect(403);
    const flagged = (
      await http(adult, 'post', 'im/messages', {
        channelId: group.id,
        kind: 'TEXT',
        text: '[mock:review] needs moderation',
      }).expect(200)
    ).body.data;
    expect(flagged.status).toBe('PENDING_REVIEW');
    expect(
      (
        await http(minor, 'get', 'im/messages?channelId=' + group.id).expect(200)
      ).body.data.items.some((x: { id: string }) => x.id === flagged.id),
    ).toBe(false);
    await http(admin, 'patch', 'im-moderation/' + flagged.id, {
      version: flagged.version,
      decision: 'APPROVE',
    }).expect(200);
    await app.get(Im).dispatch();
    const logs = (await http(admin, 'get', 'im-access-logs?channelId=' + group.id).expect(200)).body
      .data.items;
    expect(logs.some((r: { action: string }) => r.action === 'PREVIEW')).toBe(true);
    await db.client.teamMember.updateMany({
      where: { teamId: team, userId: minor },
      data: { status: 'REMOVED' },
    });
    await http(minor, 'get', `im/messages/${media.id}/file`).expect(403);
    await db.client.imChannel.update({
      where: { id: approved.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await app.get(Im).expire();
    await http(adult, 'get', 'im/channels/' + group.id).expect(403);
    await db.client.featureFlag.update({ where: { key: 'im' }, data: { enabled: false } });
    await http(adult, 'get', 'im/channels').expect(403);
  });
  test('FR-42 roster references require a current shared team and obey school restrictions', async () => {
    await db.client.featureFlag.update({ where: { key: 'im' }, data: { enabled: true } });
    await db.client.teamMember.updateMany({
      where: { teamId: team, userId: adult },
      data: { status: 'REMOVED' },
    });
    await db.client.userPersona.updateMany({
      where: { userId: adult },
      data: { persona: 'TEACHER', status: 'SELF_DECLARED' },
    });
    await db.client.teamMember.updateMany({
      where: { teamId: team, userId: minor },
      data: { status: 'CONFIRMED' },
    });
    const member = await db.client.teamMember.findFirstOrThrow({
      where: { teamId: team, userId: minor },
    });
    const foreign = await db.client.teamMember.findFirstOrThrow({
      where: { teamId: otherTeam, userId: peer },
    });
    await http(adult, 'post', 'im/conversations', {}).expect(400);
    await http(adult, 'post', 'im/conversations', {
      userId: minor,
      teamMemberId: member.id,
    }).expect(400);
    await http(stranger, 'post', 'im/conversations', { teamMemberId: member.id }).expect(404);
    await http(adult, 'post', 'im/conversations', { teamMemberId: foreign.id }).expect(404);
    const conversation = (
      await http(adult, 'post', 'im/conversations', { teamMemberId: member.id }).expect(200)
    ).body.data;
    expect(conversation.status).toBe('ACTIVE');
    expect(
      (await http(adult, 'post', 'im/conversations', { userId: minor }).expect(200)).body.data.id,
    ).toBe(conversation.id);
    await db.client.teamMember.update({
      where: { id: member.id },
      data: { toYear: new Date().getUTCFullYear() - 1 },
    });
    await http(adult, 'post', 'im/conversations', { teamMemberId: member.id }).expect(404);
    await db.client.teamMember.update({ where: { id: member.id }, data: { toYear: null } });
    const policyScope = { key: 'chat.dm.student', scopeType: 'SCHOOL', scopeId: school };
    await db.client.policySetting.upsert({
      where: { key_scopeType_scopeId: policyScope },
      create: {
        id: ulid(),
        ...policyScope,
        value: { kind: 'ENUM', choice: 'OFF' },
        updatedBy: admin,
      },
      update: { value: { kind: 'ENUM', choice: 'OFF' } },
    });
    const denied = await http(adult, 'post', 'im/conversations', {
      teamMemberId: member.id,
    }).expect(403);
    expect(JSON.stringify(denied.body)).toContain('chat.dm.student');
    await http(adult, 'post', 'im/conversations', { userId: minor }).expect(403);
    await db.client.policySetting.update({
      where: { key_scopeType_scopeId: policyScope },
      data: { value: { kind: 'ENUM', choice: 'TEAM' } },
    });
    await db.client.scopeRole.updateMany({
      where: { userId: adult, scopeType: 'TEAM', scopeId: team },
      data: { endsAt: new Date(Date.now() - 1000) },
    });
    await http(adult, 'post', 'im/conversations', { teamMemberId: member.id }).expect(404);
    await http(adult, 'post', 'im/conversations', { userId: minor }).expect(403);
  });
});
