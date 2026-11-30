import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Sessions } from '../src/domain/auth/sessions';
import { Opportunities } from '../src/domain/ecosystem/opportunities';
import { FeatureFlag } from '../src/generated/prisma/client';
import { Db } from '../src/infra/prisma';
import { ResponseContract } from './support/openapi-contract';

describe('opportunities, private applications and confirmed resumes', () => {
  let app: INestApplication, db: Db, contract: ResponseContract, flags: FeatureFlag[];
  const run = ulid(),
    admin = ulid(),
    role = ulid(),
    teacher = ulid(),
    adult = ulid(),
    child = ulid(),
    parent = ulid(),
    stranger = ulid(),
    team = ulid(),
    person = ulid(),
    binding = ulid();
  const users = [teacher, adult, child, parent, stranger],
    keys = ['matching', 'schools', 'graph', 'community'];
  const cookies: Record<string, string[]> = {},
    ua = 'opportunities-' + run,
    files: string[] = [],
    requestIds: string[] = [],
    templateStates: { id: string; enabled: boolean; version: number }[] = [];
  const future = (days: number) => new Date(Date.now() + days * 86400000).toISOString();
  function http(who: string | null, method: 'get' | 'post' | 'patch', path: string, body?: object) {
    const back = who === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path;
    const r = request(app.getHttpServer())
      [method](url)
      .set('Cookie', who ? cookies[who] : [])
      .set({
        Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
        'Idempotency-Key': randomUUID(),
        'User-Agent': ua,
      });
    if (body) r.send(body);
    return r.expect((res) => {
      if (res.status < 300) contract.assert(method, url.split('?')[0], res);
    });
  }
  const offerInput = (type: string, minors = false) => ({
    posterType: 'TEAM',
    posterId: team,
    type,
    title: '招募测试 ' + run,
    description: '周末合奏活动',
    requirements: '能按计划参加排练',
    regionCode: 'CN-BJ',
    startsAt: future(20),
    endsAt: future(21),
    deadline: future(10),
    acceptsMinors: minors,
    needsGuardianConsent: minors,
  });
  async function offer(type: string, minors = false) {
    const pending = (
      await http(teacher, 'post', 'opportunities', offerInput(type, minors)).expect(200)
    ).body.data;
    expect(pending.status).toBe('PENDING_REVIEW');
    await http(adult, 'get', 'opportunities/' + pending.id).expect(404);
    return (
      await http(admin, 'post', `opportunities/${pending.id}/review`, {
        version: pending.version,
        decision: 'APPROVE',
        reason: '已核对发布方与活动说明',
      }).expect(200)
    ).body.data;
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    flags = await db.client.featureFlag.findMany({ where: { key: { in: keys } } });
    for (const key of keys)
      await db.client.featureFlag.upsert({
        where: { key },
        create: { key, enabled: key !== 'community' },
        update: { enabled: key !== 'community' },
      });
    await db.client.admin.create({
      data: {
        id: admin,
        username: ua,
        displayName: '机会测试',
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
        name: '机会测试',
        builtIn: false,
        permissions: [
          'ecosystem_matching:read',
          'ecosystem_matching:write',
          'ecosystem_moderation:read',
          'ecosystem_moderation:write',
        ],
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    for (const id of users) {
      await db.client.user.create({
        data: {
          id,
          nickname: '招募参与者',
          realName: 'Test',
          locale: 'zh-CN',
          status: 'ACTIVE',
          birthDate: new Date(id === child ? '2012-01-01' : '1990-01-01'),
          isMinor: id === child,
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
    }
    const pages = await db.client.page.findMany({
      where: { key: { in: ['USER_AGREEMENT', 'PRIVACY_POLICY'] } },
    });
    await db.client.consent.createMany({
      data: users.flatMap((userId) =>
        pages.map((p) => ({
          id: ulid(),
          userId,
          docKey: p.key as 'USER_AGREEMENT' | 'PRIVACY_POLICY',
          version: p.currentVersion,
          locale: 'zh-CN',
          acceptedAt: new Date(),
          ip: '127.0.0.1',
          ua,
        })),
      ),
    });
    await db.client.team.create({
      data: {
        id: team,
        slug: ua.toLowerCase(),
        name: { 'zh-CN': '招募演示团', en: 'Recruitment team' },
        country: 'CN',
        city: { 'zh-CN': '北京' },
        type: 'SCHOOL',
        socials: [],
        status: 'PUBLISHED',
      },
    });
    await db.client.scopeRole.create({
      data: {
        id: ulid(),
        userId: teacher,
        role: 'TEAM_ADMIN',
        scopeType: 'TEAM',
        scopeId: team,
        status: 'ACTIVE',
        assignedBy: admin,
      },
    });
    await db.client.person.create({
      data: {
        id: person,
        userId: adult,
        slug: ua.toLowerCase(),
        names: { 'zh-CN': '成年演奏者' },
        displayName: '成年演奏者',
        isMinor: false,
        visibility: 'PUBLIC',
        status: 'PUBLISHED',
      },
    });
    await db.client.guardianBinding.create({
      data: {
        id: binding,
        childUserId: child,
        guardianUserId: parent,
        relationship: '父母',
        status: 'APPROVED',
        boundAt: new Date(),
      },
    });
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
      const os = await db.client.opportunity.findMany({
          where: { posterId: team },
          select: { id: true },
        }),
        ids = os.map((o) => o.id);
      const aps = await db.client.opportunityApplication.findMany({
          where: { opportunityId: { in: ids } },
          select: { id: true },
        }),
        aids = aps.map((a) => a.id);
      const cs = await db.client.comment.findMany({
        where: { targetType: 'APPLICATION', targetId: { in: aids } },
        select: { id: true },
      });
      const cases = await db.client.moderationCase.findMany({
          where: { targetId: { in: [...ids, ...cs.map((c) => c.id)] } },
          select: { id: true },
        }),
        cids = cases.map((c) => c.id);
      await db.client.communityReport.deleteMany({ where: { caseId: { in: cids } } });
      await db.client.opsTask.deleteMany({ where: { refId: { in: cids } } });
      await db.client.moderationCase.deleteMany({ where: { id: { in: cids } } });
      await db.client.comment.deleteMany({ where: { id: { in: cs.map((c) => c.id) } } });
      await db.client.opportunityApplication.deleteMany({ where: { id: { in: aids } } });
      await db.client.opportunity.deleteMany({ where: { id: { in: ids } } });
      await db.client.guardianRequest.deleteMany({ where: { bindingId: binding } });
      await db.client.guardianBinding.deleteMany({ where: { id: binding } });
      await db.client.scopeRole.deleteMany({ where: { scopeId: team } });
      await db.client.teamMember.deleteMany({ where: { teamId: team } });
      await db.client.matchingRequest.deleteMany({ where: { id: { in: requestIds } } });
      for (const t of templateStates)
        await db.client.rfqTemplate.update({
          where: { id: t.id },
          data: { enabled: t.enabled, version: t.version },
        });
      await db.client.team.deleteMany({ where: { id: team } });
      await db.client.file.deleteMany({
        where: { OR: [{ id: { in: files } }, { ownerType: 'USER', ownerId: { in: users } }] },
      });
      await db.client.activityEvent.deleteMany({
        where: { OR: [{ userId: { in: users } }, { targetId: { in: ids } }] },
      });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.contributionLedger.deleteMany({ where: { userId: { in: users } } });
      await db.client.person.deleteMany({ where: { id: person } });
      await db.client.userPersona.deleteMany({ where: { userId: { in: users } } });
      await db.client.verification.deleteMany({ where: { applicantId: { in: users } } });
      await db.client.region.deleteMany({ where: { code: { startsWith: 'CN-' + run.slice(-8) } } });
      await db.client.consent.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.auditLog.deleteMany({ where: { OR: [{ ua }, { adminId: admin }] } });
      await db.client.adminRole.deleteMany({ where: { adminId: admin } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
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
  test('used and rental reuse moderated contact and RFQ flows without personal resumes', async () => {
    const snapshot = jest
      .spyOn(app.get(Opportunities), 'snapshot')
      .mockRejectedValue(new Error('Equipment contacts must not load resumes'));
    try {
      for (const type of ['USED_EQUIPMENT', 'RENTAL_EQUIPMENT']) {
        const o = await offer(type);
        expect(o.commercial).toBe(true);
        expect(
          (await http(adult, 'get', 'opportunities/' + o.id + '?lang=en').expect(200)).body.data
            .poster,
        ).toEqual({ type: 'TEAM', slug: ua.toLowerCase(), name: 'Recruitment team' });
        await http(child, 'get', 'opportunities/' + o.id).expect(404);
        expect(
          (await http(adult, 'get', 'opportunities?type=' + type).expect(200)).body.data.items.map(
            (r: { id: string }) => r.id,
          ),
        ).toContain(o.id);
        const a = (
          await http(adult, 'post', `opportunities/${o.id}/applications`, {
            message: '咨询装备成色、交付与租期',
            attachments: [],
          }).expect(200)
        ).body.data;
        expect(a.resumeSnapshot).toEqual([]);
        expect(a.applicant).toEqual({
          displayName: '招募参与者',
          persona: 'ENTHUSIAST',
          verified: false,
        });
        const proof = await db.client.verification.create({
          data: {
            id: ulid(),
            subjectType: 'USER',
            subjectId: adult,
            applicantId: adult,
            type: 'PERFORMER',
            status: 'APPROVED',
            validTo: new Date(future(1)),
            evidenceFileIds: [],
          },
        });
        await db.client.userPersona.updateMany({
          where: { userId: adult },
          data: { persona: 'PERFORMER', status: 'VERIFIED', verificationId: proof.id },
        });
        const named = (await http(teacher, 'get', `opportunities/${o.id}/applications`).expect(200))
          .body.data.items[0];
        expect(named.applicant).toEqual({
          displayName: '招募参与者',
          persona: 'PERFORMER',
          verified: true,
        });
        await db.client.verification.update({
          where: { id: proof.id },
          data: { validTo: new Date(Date.now() - 1) },
        });
        expect(
          (await http(teacher, 'get', 'applications/' + a.id).expect(200)).body.data.applicant
            .verified,
        ).toBe(false);
        await http(null, 'get', `opportunities/${o.id}/applications`).expect(401);
        await http(stranger, 'get', 'applications/' + a.id).expect(403);
        await http(teacher, 'patch', 'opportunities/' + o.id, {
          version: o.version,
          type: 'COMMERCIAL_GIG',
        }).expect(409);
        const accepted = (
          await http(teacher, 'patch', 'applications/' + a.id, {
            version: a.version,
            action: 'ACCEPT',
          }).expect(200)
        ).body.data;
        await http(adult, 'post', `applications/${a.id}/resume`, {
          version: accepted.version,
          visibility: 'PUBLIC',
        }).expect(422);
        const t = await db.client.rfqTemplate.findUniqueOrThrow({ where: { categoryCode: type } });
        templateStates.push({ id: t.id, enabled: t.enabled, version: t.version });
        expect(t.enabled).toBe(false);
        const enabled = (
          await http(admin, 'patch', 'rfq-templates/' + t.id, {
            version: t.version,
            enabled: true,
          }).expect(200)
        ).body.data;
        expect(
          (await http(teacher, 'get', 'rfq-templates?category=' + type).expect(200)).body.data
            .items[0].id,
        ).toBe(t.id);
        const r = (
          await http(teacher, 'post', 'requests', {
            buyerType: 'TEAM',
            buyerId: team,
            categoryCode: type,
            templateVersion: enabled.version,
            fields: [
              { key: 'item', text: '测试装备' },
              { key: 'condition', choices: ['USED'] },
              { key: 'handover', text: '现场验收交接' },
              {
                key: type === 'USED_EQUIPMENT' ? 'ownership' : 'rentalPeriod',
                text: type === 'USED_EQUIPMENT' ? '合法来源凭证' : '七日租期，按约定归还',
              },
            ],
            quantity: 1,
            deliveryDate: future(30).slice(0, 10),
            currency: 'CNY',
            regionCode: 'CN-BJ',
            attachments: [],
            audience: 'ALL',
            anonymous: true,
          }).expect(200)
        ).body.data;
        requestIds.push(r.id);
        await http(teacher, 'post', `requests/${r.id}/publish`, { version: r.version }).expect(200);
      }
      expect(snapshot).not.toHaveBeenCalled();
    } finally {
      snapshot.mockRestore();
    }
  }, 30000);
  test('moderated commercial offer → private application → acceptance → applicant confirmation → withdrawal', async () => {
    const code = 'CN-' + run.slice(-8);
    await db.client.region.createMany({
      data: [
        { code, parentCode: 'CN', name: '省级测试', enabled: true },
        { code: code + '-OFF', parentCode: 'CN', name: '未启用', enabled: false },
        { code: code + '-CHILD', parentCode: code, name: '区级测试', enabled: true },
      ],
    });
    const regions = (await http(null, 'get', 'regions?lang=en').expect(200)).body.data;
    expect(regions).toContainEqual({ code, name: '省级测试', parentCode: 'CN' });
    expect(
      regions.some((r: { code: string }) =>
        ['CN', code + '-OFF', code + '-CHILD'].includes(r.code),
      ),
    ).toBe(false);
    await http(null, 'get', 'regions?unexpected=1').expect(400);
    await db.client.team.update({ where: { id: team }, data: { status: 'DRAFT' } });
    const rejected = await http(
      teacher,
      'post',
      'opportunities',
      offerInput('COMMERCIAL_GIG'),
    ).expect(403);
    expect(rejected.body.error).toMatchObject({
      code: 'POLICY_DENIED',
      details: { reason: 'TEAM_NOT_PUBLISHED' },
    });
    const outsider = await http(
      stranger,
      'post',
      'opportunities',
      offerInput('COMMERCIAL_GIG'),
    ).expect(403);
    expect(outsider.body.error.code).toBe('FORBIDDEN');
    await db.client.team.update({ where: { id: team }, data: { status: 'PUBLISHED' } });
    const o = await offer('COMMERCIAL_GIG');
    expect(o.commercial).toBe(true);
    await http(child, 'get', 'opportunities/' + o.id).expect(404);
    await http(null, 'get', 'opportunities/' + o.id).expect(404);
    expect(
      (await http(child, 'get', 'opportunities').expect(200)).body.data.items.some(
        (x: { id: string }) => x.id === o.id,
      ),
    ).toBe(false);
    const file = ulid();
    files.push(file);
    await db.client.file.create({
      data: {
        id: file,
        purpose: 'OPPORTUNITY_ATTACHMENT',
        bucket: 'PRIVATE',
        objectKey: 'opportunity-e2e/' + file + '.pdf',
        originalName: '履历.pdf',
        mime: 'application/pdf',
        size: 12,
        status: 'READY',
        ownerType: 'USER',
        ownerId: adult,
      },
    });
    const a = (
      await http(adult, 'post', `opportunities/${o.id}/applications`, {
        message: '希望参加',
        attachments: [file],
      }).expect(200)
    ).body.data;
    expect(a.applicant).toEqual({
      displayName: '招募参与者',
      persona: 'ENTHUSIAST',
      verified: false,
    });
    const proof = await db.client.verification.create({
      data: {
        id: ulid(),
        subjectType: 'USER',
        subjectId: adult,
        applicantId: adult,
        type: 'PERFORMER',
        status: 'APPROVED',
        validTo: new Date(future(1)),
        evidenceFileIds: [],
      },
    });
    await db.client.userPersona.updateMany({
      where: { userId: adult },
      data: { persona: 'PERFORMER', status: 'VERIFIED', verificationId: proof.id },
    });
    const named = (await http(teacher, 'get', `opportunities/${o.id}/applications`).expect(200))
      .body.data.items[0];
    expect(named.applicant).toEqual({
      displayName: '招募参与者',
      persona: 'PERFORMER',
      verified: true,
    });
    await db.client.verification.update({
      where: { id: proof.id },
      data: { validTo: new Date(Date.now() - 1) },
    });
    expect(
      (await http(teacher, 'get', 'applications/' + a.id).expect(200)).body.data.applicant.verified,
    ).toBe(false);
    await http(null, 'get', `opportunities/${o.id}/applications`).expect(401);
    await http(stranger, 'get', 'applications/' + a.id).expect(403);
    await http(stranger, 'get', `applications/${a.id}/files/${file}`).expect(403);
    await http(adult, 'get', 'files/' + file + '/url').expect(404);
    await http(teacher, 'get', `applications/${a.id}/files/${file}`).expect(200);
    expect(
      (await http(teacher, 'get', `opportunities/${o.id}/applications`).expect(200)).body.data
        .items[0].id,
    ).toBe(a.id);
    await http(adult, 'patch', 'applications/' + a.id, {
      action: 'ACCEPT',
      version: a.version,
    }).expect(403);
    const accepted = (
      await http(teacher, 'patch', 'applications/' + a.id, {
        action: 'ACCEPT',
        version: a.version,
      }).expect(200)
    ).body.data;
    expect(
      (await http(null, 'get', `people/${person}/resume`).expect(200)).body.data.items,
    ).toEqual([]);
    const confirmed = (
      await http(adult, 'post', `applications/${a.id}/resume`, {
        version: accepted.version,
        visibility: 'PUBLIC',
      }).expect(200)
    ).body.data;
    expect(
      (await http(null, 'get', `people/${person}/resume`).expect(200)).body.data.items,
    ).toEqual(expect.arrayContaining([expect.objectContaining({ id: a.id, kind: 'OPPORTUNITY' })]));
    await http(adult, 'post', 'comments', {
      targetType: 'APPLICATION',
      targetId: a.id,
      body: '请确认集合时间',
      visibility: 'PUBLIC',
    }).expect(403);
    await http(adult, 'post', 'comments', {
      targetType: 'APPLICATION',
      targetId: a.id,
      body: '请确认集合时间',
      visibility: 'PARTIES',
    }).expect(200);
    await http(stranger, 'get', `comments?targetType=APPLICATION&targetId=${a.id}`).expect(403);
    await http(adult, 'patch', 'applications/' + a.id, {
      action: 'WITHDRAW',
      version: confirmed.version,
    }).expect(200);
    await http(teacher, 'get', 'applications/' + a.id).expect(404);
    expect(
      (await http(null, 'get', `people/${person}/resume`).expect(200)).body.data.items,
    ).toEqual([]);
    await db.client.featureFlag.update({ where: { key: 'matching' }, data: { enabled: false } });
    await http(adult, 'get', 'opportunities/' + o.id).expect(403);
    await db.client.featureFlag.update({ where: { key: 'matching' }, data: { enabled: true } });
  });
  test('minor requires current affiliation and target-bound guardian approval; revoked approval blocks organizer', async () => {
    let o = await offer('BAND_RECRUIT', true);
    await http(child, 'get', 'opportunities/' + o.id).expect(404);
    await db.client.teamMember.create({
      data: {
        id: ulid(),
        teamId: team,
        userId: child,
        role: 'MEMBER',
        status: 'CONFIRMED',
        joinMethod: 'INVITE',
      },
    });
    await http(child, 'get', 'opportunities/' + o.id).expect(200);
    await http(child, 'post', `opportunities/${o.id}/applications`, {
      message: '报名',
      attachments: [],
    }).expect(403);
    const consent = async (v: number) =>
      (
        await http(child, 'post', 'me/guardian-requests', {
          kind: 'OPPORTUNITY',
          targetId: o.id,
          targetVersion: v,
          guardianUserId: parent,
        }).expect(200)
      ).body.data;
    const first = await consent(o.version);
    const edit = (
      await http(teacher, 'patch', 'opportunities/' + o.id, {
        version: o.version,
        description: '更新活动安排',
      }).expect(200)
    ).body.data;
    o = (
      await http(admin, 'post', `opportunities/${o.id}/review`, {
        version: edit.version,
        decision: 'APPROVE',
      }).expect(200)
    ).body.data;
    await http(parent, 'post', `guardian-requests/${first.id}/approve`, { reason: '同意' }).expect(
      409,
    );
    const c = await consent(o.version);
    await http(parent, 'post', `guardian-requests/${c.id}/approve`, {
      reason: '核对本次活动后同意',
    }).expect(200);
    const a = (
      await http(child, 'post', `opportunities/${o.id}/applications`, {
        message: '报名',
        attachments: [],
        guardianConsentId: c.id,
      }).expect(200)
    ).body.data;
    const namedChild = (
      await http(teacher, 'get', `opportunities/${o.id}/applications`).expect(200)
    ).body.data.items[0];
    expect(namedChild.applicant).toEqual({
      displayName: '招**',
      persona: 'ENTHUSIAST',
      verified: false,
    });
    await http(teacher, 'get', 'applications/' + a.id).expect(200);
    const accepted = (
      await http(teacher, 'patch', 'applications/' + a.id, {
        action: 'ACCEPT',
        version: a.version,
      }).expect(200)
    ).body.data;
    await http(child, 'post', `applications/${a.id}/resume`, {
      version: accepted.version,
      visibility: 'PUBLIC',
    }).expect(403);
    const confirmed = (
      await http(child, 'post', `applications/${a.id}/resume`, {
        version: accepted.version,
        visibility: 'TEAM',
      }).expect(200)
    ).body.data;
    await db.client.guardianBinding.update({ where: { id: binding }, data: { status: 'REVOKED' } });
    await http(teacher, 'get', 'applications/' + a.id).expect(403);
    expect(
      (await http(teacher, 'get', `opportunities/${o.id}/applications`).expect(200)).body.data
        .items,
    ).toEqual([]);
    await http(child, 'post', 'comments', {
      targetType: 'APPLICATION',
      targetId: a.id,
      body: '授权失效后',
      visibility: 'PARTIES',
    }).expect(403);
    await http(child, 'patch', 'applications/' + a.id, {
      action: 'WITHDRAW',
      version: confirmed.version,
    }).expect(200);
    await db.client.opportunity.update({
      where: { id: o.id },
      data: { deadline: new Date(Date.now() - 1000) },
    });
    await app.get(Opportunities).expire();
    expect((await db.client.opportunity.findUniqueOrThrow({ where: { id: o.id } })).status).toBe(
      'EXPIRED',
    );
  });
});
