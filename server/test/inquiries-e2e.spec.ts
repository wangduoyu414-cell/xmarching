import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';
import { FeatureFlag } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';

describe('results publication, discussion and private inquiry lifecycle', () => {
  let app: INestApplication, db: Db, contract: ResponseContract, flags: FeatureFlag[];
  const admin = ulid(),
    role = ulid(),
    leader = ulid(),
    outsider = ulid(),
    minor = ulid(),
    team = ulid(),
    otherTeam = ulid(),
    event = ulid(),
    season = ulid(),
    registration = ulid(),
    show = ulid(),
    file = ulid(),
    proof = ulid(),
    ua = 'inquiries-' + ulid();
  let space = ulid(),
    ownSpace = false;
  const users = [leader, outsider, minor],
    keys = ['season', 'community', 'graph', 'operations'],
    cookies: Record<string, string[]> = {};
  function http(
    who: string | null,
    method: 'get' | 'post' | 'patch' | 'put',
    path: string,
    body?: object,
    key = randomUUID(),
  ) {
    const back = who === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path;
    const req = request(app.getHttpServer())
      [method](url)
      .set('Cookie', who ? cookies[who] : [])
      .set({
        Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
        'User-Agent': ua,
        'Idempotency-Key': key,
      });
    if (body) req.send(body);
    return req.expect((res) => {
      if (res.status < 300) contract.assert(method, url.split('?')[0], res);
    });
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    flags = await db.client.featureFlag.findMany({ where: { key: { in: keys } } });
    for (const key of keys)
      await db.client.featureFlag.upsert({
        where: { key },
        create: { key, enabled: true },
        update: { enabled: true },
      });
    await db.client.admin.create({
      data: {
        id: admin,
        username: ua,
        displayName: 'Inquiry test',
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
        name: 'Inquiry test',
        permissions: [
          'ecosystem_season:read',
          'ecosystem_season:write',
          'ecosystem_operations:read',
          'ecosystem_operations:write',
          'audit:read',
          'result:write',
          'event:read',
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
          nickname: 'Inquiry participant',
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
          persona: 'ENTHUSIAST',
          primary: true,
          status: 'SELF_DECLARED',
        },
      });
      await db.client.trustLevel.create({
        data: { userId: id, level: 2, computedAt: new Date(), reasons: [] },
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
    for (const id of [team, otherTeam])
      await db.client.team.create({
        data: {
          id,
          slug: id.toLowerCase(),
          name: { 'zh-CN': 'Inquiry team' },
          country: 'CN',
          city: {},
          type: 'SCHOOL',
          socials: [],
          status: 'PUBLISHED',
        },
      });
    for (const [userId, teamId] of [
      [leader, team],
      [outsider, otherTeam],
    ]) {
      await db.client.scopeRole.create({
        data: {
          id: ulid(),
          userId,
          role: 'TEAM_ADMIN',
          scopeType: 'TEAM',
          scopeId: teamId,
          status: 'ACTIVE',
          assignedBy: admin,
        },
      });
      await db.client.verification.create({
        data: {
          id: userId === leader ? proof : ulid(),
          subjectType: 'TEAM',
          subjectId: teamId,
          type: 'TEAM_OFFICIAL',
          applicantId: userId,
          evidenceFileIds: [],
          status: 'APPROVED',
        },
      });
      await db.client.verification.create({
        data: {
          id: ulid(),
          subjectType: 'USER',
          subjectId: userId,
          type: 'REAL_NAME',
          applicantId: userId,
          evidenceFileIds: [],
          status: 'APPROVED',
        },
      });
    }
    const years = (await db.client.season.findMany({ select: { year: true } })).map((s) => s.year);
    await db.client.season.create({
      data: {
        id: season,
        year: Array.from({ length: 150 }, (_, i) => 2050 + i).find((y) => !years.includes(y))!,
        name: { 'zh-CN': 'Inquiry season' },
        notice: {},
        scheduleNote: {},
        isCurrent: true,
        status: 'PUBLISHED',
      },
    });
    await db.client.event.create({
      data: {
        id: event,
        slug: ua.toLowerCase(),
        seasonId: season,
        name: { 'zh-CN': 'Inquiry event' },
        summary: {},
        description: {},
        startAt: new Date(Date.now() - 2 * 86400000),
        endAt: new Date(Date.now() - 86400000),
        timezone: 'Asia/Shanghai',
        country: 'CN',
        city: {},
        venue: {},
        divisions: [],
        priceOverrides: {},
        notes: {},
        allowInvitationLetter: false,
        featured: false,
        status: 'PUBLISHED',
        publishedAt: new Date(Date.now() - 86400000),
        seo: {},
      },
    });
    await db.client.show.create({
      data: {
        id: show,
        source: 'MANUAL',
        teamId: team,
        seasonId: season,
        title: { 'zh-CN': 'Inquiry show' },
        status: 'PUBLISHED',
      },
    });
    await db.client.registration.create({
      data: {
        id: registration,
        no: 'I' + ulid().slice(-12),
        targetType: 'EVENT',
        targetId: event,
        userId: leader,
        teamId: team,
        showId: show,
        teamName: 'Inquiry team',
        teamNameKey: ua,
        country: 'CN',
        city: 'Beijing',
        leaderName: 'Leader',
        leaderPhoneCountryCode: '+86',
        leaderPhone: '13800000000',
        leaderEmail: 'inquiry@example.test',
        memberCount: 30,
        needInvitationLetter: false,
        attachments: [],
        quote: {},
        status: 'CONFIRMED',
        locale: 'zh-CN',
        submittedAt: new Date(),
      },
    });
    await db.client.file.create({
      data: {
        id: file,
        ownerType: 'USER',
        ownerId: leader,
        bucket: 'PRIVATE',
        objectKey: ua + '.pdf',
        purpose: 'REGISTRATION_ATTACHMENT',
        originalName: 'evidence.pdf',
        mime: 'application/pdf',
        size: 100,
        status: 'READY',
      },
    });
    const existingSpace = await db.client.space.findUnique({ where: { code: 'general' } });
    if (existingSpace) space = existingSpace.id;
    else {
      ownSpace = true;
      await db.client.space.create({
        data: {
          id: space,
          code: 'general',
          name: 'Inquiry discussion',
          kind: 'SQUARE_SECTION',
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
          tier: 'PUBLIC',
        },
      });
    }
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
      const cases = await db.client.moderationCase.findMany({
        where: { authorUserId: { in: users } },
        select: { id: true },
      });
      const inquiries = await db.client.resultsInquiry.findMany({
        where: { eventId: event },
        select: { id: true },
      });
      await db.client.opsTask.deleteMany({
        where: { refId: { in: [...cases, ...inquiries].map((r) => r.id) } },
      });
      await db.client.moderationCase.deleteMany({ where: { authorUserId: { in: users } } });
      await db.client.comment.deleteMany({ where: { authorUserId: { in: users } } });
      const posts = await db.client.communityPost.findMany({
        where: { authorUserId: { in: users } },
        select: { id: true },
      });
      await db.client.entityTag.deleteMany({
        where: { contentId: { in: posts.map((p) => p.id) } },
      });
      await db.client.communityPost.deleteMany({ where: { authorUserId: { in: users } } });
      if (ownSpace) await db.client.space.deleteMany({ where: { id: space } });
      await db.client.resultsInquiry.deleteMany({ where: { eventId: event } });
      await db.client.registration.deleteMany({ where: { id: registration } });
      await db.client.resultCorrection.deleteMany({ where: { eventId: event } });
      await db.client.eventResult.deleteMany({ where: { eventId: event } });
      await db.client.show.deleteMany({ where: { id: show } });
      await db.client.event.deleteMany({ where: { id: event } });
      await db.client.season.deleteMany({ where: { id: season } });
      await db.client.scopeRole.deleteMany({ where: { userId: { in: users } } });
      await db.client.verification.deleteMany({ where: { applicantId: { in: users } } });
      await db.client.team.deleteMany({ where: { id: { in: [team, otherTeam] } } });
      await db.client.file.deleteMany({ where: { id: file } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.activityEvent.deleteMany({ where: { userId: { in: users } } });
      await db.client.userPersona.deleteMany({ where: { userId: { in: users } } });
      await db.client.trustLevel.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.auditLog.deleteMany({ where: { OR: [{ ua }, { adminId: admin }] } });
      await db.client.adminRole.deleteMany({ where: { adminId: admin } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      await db.client.policySetting.deleteMany({ where: { scopeType: 'EVENT', scopeId: event } });
      for (const key of keys) {
        const old = flags.find((f) => f.key === key);
        if (old)
          await db.client.featureFlag.update({ where: { key }, data: { enabled: old.enabled } });
        else await db.client.featureFlag.deleteMany({ where: { key } });
      }
    } finally {
      await app?.close();
    }
  });
  test('fixed release clock, certified participation, private replies and curated summary', async () => {
    const result = { teamId: team, showId: show, place: 1, totalScore: 90, captions: [] };
    await http(admin, 'put', `events/${event}/results`, {
      published: true,
      items: [result],
    }).expect(200);
    const released = (await db.client.event.findUniqueOrThrow({ where: { id: event } }))
      .resultsPublishedAt!;
    await http(admin, 'put', `events/${event}/results`, {
      published: true,
      expectedRevision: (await http(admin, 'get', `events/${event}/results/workspace`).expect(200))
        .body.data.revision,
      correctionReason: 'Transcription corrected',
      items: [{ ...result, totalScore: 91 }],
    }).expect(200);
    expect(
      (await db.client.event.findUniqueOrThrow({ where: { id: event } })).resultsPublishedAt,
    ).toEqual(released);
    const settings = (await http(admin, 'get', `events/${event}/results-settings`).expect(200)).body
      .data;
    await http(admin, 'patch', `events/${event}/results-settings`, {
      judgeNames: ['林老师'],
      scoringExplanation: { 'zh-CN': '音乐与视觉分项', en: 'Music and visual captions' },
      version: settings.version,
    }).expect(200);
    const discussion = (
      await http(null, 'get', `events/${event}/results-discussion?lang=en`).expect(200)
    ).body.data;
    expect(discussion).toMatchObject({
      cooldownActive: true,
      inquiryEnabled: true,
      scoringExplanation: 'Music and visual captions',
      locale: 'en',
      isFallback: false,
    });
    const post = {
      spaceId: space,
      type: 'UPDATE',
      title: '关于林老师的意见',
      body: '希望理解这些建议',
      visibility: 'PUBLIC',
      structured: { eventId: event },
    };
    const p = (await http(leader, 'post', 'posts', post).expect(200)).body.data;
    expect(
      (await db.client.moderationCase.findFirstOrThrow({ where: { targetId: p.id } })).trigger,
    ).toBe('RESULTS_COOLDOWN');
    await db.client.communityPost.update({ where: { id: p.id }, data: { status: 'PUBLISHED' } });
    const comment = (
      await http(leader, 'post', 'comments', {
        targetType: 'POST',
        targetId: p.id,
        body: '林老师提出的建议',
        visibility: 'PUBLIC',
      }).expect(200)
    ).body.data;
    expect(
      (await db.client.moderationCase.findFirstOrThrow({ where: { targetId: comment.id } }))
        .trigger,
    ).toBe('RESULTS_COOLDOWN');
    const showComment = (
      await http(leader, 'post', 'comments', {
        targetType: 'SHOW',
        targetId: show,
        body: '这项评分怎么理解？',
        visibility: 'PUBLIC',
      }).expect(200)
    ).body.data;
    expect(
      (await db.client.moderationCase.findFirstOrThrow({ where: { targetId: showComment.id } }))
        .trigger,
    ).toBe('RESULTS_COOLDOWN');
    await db.client.verification.updateMany({
      where: { applicantId: leader, type: 'REAL_NAME' },
      data: { validTo: new Date(Date.now() - 1000) },
    });
    await http(leader, 'post', 'posts', post).expect(403);
    await http(minor, 'post', 'posts', post).expect(403);
    const body = {
        teamId: team,
        registrationId: registration,
        item: '音乐分项',
        question: '私密问题含真实队名',
        evidenceFileIds: [file],
      },
      key = randomUUID();
    await http(outsider, 'post', `events/${event}/inquiries`, {
      ...body,
      teamId: otherTeam,
    }).expect(403);
    await http(minor, 'post', `events/${event}/inquiries`, body).expect(403);
    let inquiry = (await http(leader, 'post', `events/${event}/inquiries`, body, key).expect(200))
      .body.data;
    expect(
      (await http(leader, 'post', `events/${event}/inquiries`, body, key).expect(200)).body.data.id,
    ).toBe(inquiry.id);
    expect(await db.client.resultsInquiry.count({ where: { eventId: event } })).toBe(1);
    const task = await db.client.opsTask.findUniqueOrThrow({
      where: {
        source_refType_refId: { source: 'INQUIRY', refType: 'RESULTS_INQUIRY', refId: inquiry.id },
      },
    });
    expect(task.slaDueAt.toISOString()).toBe(inquiry.answerDueAt);
    await http(outsider, 'get', `inquiries/${inquiry.id}`).expect(404);
    await http(outsider, 'get', `inquiries/${inquiry.id}/files/${file}`).expect(404);
    await http(leader, 'get', `inquiries/${inquiry.id}/files/${file}`).expect(200);
    await db.client.verification.update({
      where: { id: proof },
      data: { validTo: new Date(Date.now() - 1000) },
    });
    await http(leader, 'get', `inquiries/${inquiry.id}/files/${file}`).expect(404);
    await http(leader, 'post', `events/${event}/inquiries`, body, key).expect(404);
    await db.client.verification.update({ where: { id: proof }, data: { validTo: null } });
    inquiry = (
      await http(admin, 'post', `inquiries/${inquiry.id}/action`, {
        action: 'ACCEPT',
        reason: '已受理',
        version: inquiry.version,
      }).expect(200)
    ).body.data;
    await http(admin, 'post', `ops/tasks/${task.id}/transition`, {
      version: task.version,
      action: 'DONE',
      decision: 'APPROVE',
      reason: '过期待办答复',
    }).expect(409);
    expect(
      (await http(leader, 'get', `inquiries/${inquiry.id}`).expect(200)).body.data,
    ).toMatchObject({ status: 'ACCEPTED', version: inquiry.version });
    await http(admin, 'post', `inquiries/${inquiry.id}/answer`, {
      answer: '联盟答复',
      publishAnonymized: true,
      version: inquiry.version,
    }).expect(400);
    inquiry = (
      await http(admin, 'post', `inquiries/${inquiry.id}/answer`, {
        answer: '给该团的私密答复',
        publishAnonymized: true,
        publicSummary: '音乐分项按公布的评分定义核对，已说明评分依据。',
        version: inquiry.version,
      }).expect(200)
    ).body.data;
    expect((await db.client.opsTask.findUniqueOrThrow({ where: { id: task.id } })).status).toBe(
      'DONE',
    );
    expect(
      await db.client.notification.count({ where: { userId: leader, key: 'inquiry_result' } }),
    ).toBe(1);
    expect((await http(leader, 'get', 'me/inquiries').expect(200)).body.data.items[0].answer).toBe(
      '给该团的私密答复',
    );
    expect(
      (await http(null, 'get', `events/${event}/inquiry-summary`).expect(200)).body.data.published,
    ).toBe(false);
    const summaryYear = (await db.client.season.findUniqueOrThrow({ where: { id: season } })).year;
    expect(
      (await http(null, 'get', `seasons/${summaryYear}/inquiry-summary`).expect(200)).body.data,
    ).toEqual({ year: summaryYear, published: false, events: [] });
    await db.client.season.update({ where: { id: season }, data: { isCurrent: false } });
    const summary = (await http(null, 'get', `events/${event}/inquiry-summary`).expect(200)).body
      .data;
    expect(summary.items).toEqual(['音乐分项按公布的评分定义核对，已说明评分依据。']);
    expect(JSON.stringify(summary)).not.toContain(body.question);
    expect(JSON.stringify(summary)).not.toContain(team);
    const seasonSummary = (
      await http(null, 'get', `seasons/${summaryYear}/inquiry-summary`).expect(200)
    ).body.data;
    expect(seasonSummary.events).toEqual([{ ...summary, eventName: 'Inquiry event' }]);
    expect(JSON.stringify(seasonSummary)).not.toContain(body.question);
    inquiry = (
      await http(admin, 'patch', `inquiries/${inquiry.id}/publication`, {
        publishAnonymized: false,
        version: inquiry.version,
      }).expect(200)
    ).body.data;
    expect(
      (await http(null, 'get', `events/${event}/inquiry-summary`).expect(200)).body.data.items,
    ).toEqual([]);
    expect(
      (await http(null, 'get', `seasons/${summaryYear}/inquiry-summary`).expect(200)).body.data
        .events[0].items,
    ).toEqual([]);
    await http(admin, 'post', `inquiries/${inquiry.id}/action`, {
      action: 'CLOSE',
      reason: '已归档',
      version: inquiry.version,
    }).expect(200);
    const privateText = '内部问询内容' + ulid();
    const answered: string[] = [];
    const taskIds: string[] = [];
    for (const decision of ['APPROVE', 'REJECT', 'DIRECT_REJECT']) {
      const created = (
        await http(leader, 'post', `events/${event}/inquiries`, {
          ...body,
          question: privateText + decision,
        }).expect(200)
      ).body.data;
      const entry = await db.client.opsTask.findUniqueOrThrow({
        where: {
          source_refType_refId: {
            source: 'INQUIRY',
            refType: 'RESULTS_INQUIRY',
            refId: created.id,
          },
        },
      });
      answered.push(created.id);
      taskIds.push(entry.id);
      const reason =
        decision === 'DIRECT_REJECT' ? privateText.padEnd(2000, '字') : privateText + decision;
      if (decision === 'DIRECT_REJECT') {
        await http(admin, 'post', `inquiries/${created.id}/action`, {
          version: created.version,
          action: 'REJECT',
          reason,
        }).expect(200);
      } else {
        const completed = await http(admin, 'post', 'ops/tasks/batch', {
          tasks: [{ id: entry.id, version: entry.version }],
          command: { action: 'DONE', version: entry.version, decision, reason },
        }).expect(200);
        expect(completed.body.data).toMatchObject([{ id: entry.id, status: 'DONE' }]);
        expect(JSON.stringify(completed.body)).not.toContain(privateText);
      }
      const answer = (await http(leader, 'get', `inquiries/${created.id}`).expect(200)).body.data;
      expect(answer).toMatchObject({
        status: decision === 'APPROVE' ? 'ANSWERED' : 'REJECTED',
        answer: reason,
        publishAnonymized: false,
      });
      await http(outsider, 'get', `inquiries/${created.id}`).expect(404);
    }
    const logs = await db.client.auditLog.findMany({
      where: { resourceId: { in: [...answered, ...taskIds] } },
    });
    expect(logs.filter((r) => r.action === 'ops.done')).toHaveLength(2);
    expect(logs).toContainEqual(expect.objectContaining({ action: 'inquiry.reject' }));
    expect(logs).toContainEqual(expect.objectContaining({ action: 'ops.domain_complete' }));
    expect(JSON.stringify(logs)).not.toContain(privateText);
    const historic = [
      { resourceType: 'ops_tasks', resourceId: taskIds[0], action: 'ops.done' },
      { resourceType: 'ops_tasks', resourceId: taskIds[2], action: 'ops.domain_complete' },
      { resourceType: 'RESULTS_INQUIRY', resourceId: answered[2], action: 'inquiry.reject' },
      { resourceType: 'ops_tasks', resourceId: ulid(), action: 'ops.done' },
    ];
    for (const old of historic) {
      const auditId = ulid();
      await db.client.auditLog.create({
        data: {
          ...old,
          id: auditId,
          adminId: admin,
          ip: '127.0.0.1',
          ua,
          reason: privateText,
          before: { status: 'OPEN', question: privateText },
          after: { status: 'DONE', reason: privateText, answer: privateText },
        },
      });
      const page = (await http(admin, 'get', 'audit-logs?resourceId=' + old.resourceId).expect(200))
        .body.data;
      expect(page.items).toContainEqual(
        expect.objectContaining({
          id: auditId,
          reason: null,
          before: { status: 'OPEN' },
          after: { status: 'DONE' },
        }),
      );
      expect(JSON.stringify(page)).not.toContain(privateText);
      expect((await db.client.auditLog.findUniqueOrThrow({ where: { id: auditId } })).reason).toBe(
        privateText,
      );
    }
    const manual = (
      await http(admin, 'post', 'ops/tasks', {
        source: 'SYSTEM',
        refType: 'MANUAL',
        refId: ulid(),
        title: '现场确认',
        priority: 1,
        slaDueAt: '2099-01-01T00:00:00Z',
      }).expect(200)
    ).body.data;
    try {
      await http(admin, 'post', `ops/tasks/${manual.id}/transition`, {
        action: 'DONE',
        version: manual.version,
        reason: '核对完成',
      }).expect(200);
      expect(
        (await http(admin, 'get', 'audit-logs?resourceId=' + manual.id).expect(200)).body.data
          .items,
      ).toContainEqual(expect.objectContaining({ action: 'ops.done', reason: '核对完成' }));
    } finally {
      await db.client.opsTask.deleteMany({ where: { id: manual.id } });
    }
    await db.client.event.update({
      where: { id: event },
      data: { resultsPublishedAt: new Date(Date.now() - 8 * 86400000) },
    });
    await http(leader, 'post', `events/${event}/inquiries`, body).expect(403);
    await db.client.featureFlag.update({ where: { key: 'season' }, data: { enabled: false } });
    await http(leader, 'get', 'me/inquiries').expect(403);
    await http(null, 'get', `events/${event}/results-discussion`).expect(403);
  });
});
