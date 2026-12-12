import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';
import { AccountDeletion } from '../src/domain/auth/account-deletion';
import { Guardians, guardianReportWeek } from '../src/domain/ecosystem/guardians';
import { FeatureFlag, Prisma } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';

describe('schools, team invitations and guardians: HTTP / MySQL / Redis', () => {
  let app: INestApplication, db: Db, contract: ResponseContract;
  const userIds = Object.fromEntries(
    ['child', 'child2', 'teacher', 'parent', 'parent2', 'stranger', 'issuer'].map((k) => [
      k,
      ulid(),
    ]),
  );
  const ids = Object.values(userIds),
    adminId = ulid(),
    limitedId = ulid(),
    roleId = ulid(),
    teamId = ulid();
  const region = 'ZZ-' + ulid().slice(-8),
    schools: string[] = [];
  const cookies: Record<string, string[]> = {};
  let schoolId: string,
    flags: FeatureFlag[] = [],
    ruleEnabled: boolean | null = null;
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
      'schools-e2e',
    );
  }
  function http(
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    who = 'admin',
    body?: object,
    key = randomUUID(),
  ) {
    const admin = ['admin', 'limited'].includes(who);
    let req = request(app.getHttpServer())
      [method](path)
      .set('Cookie', cookies[who] ?? [])
      .set({
        Origin: admin ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': admin ? 'xmarching-admin' : 'xmarching-web',
        'Idempotency-Key': key,
        'User-Agent': 'schools-e2e',
      });
    if (body !== undefined) req = req.send(body);
    return req.expect((res) => {
      if (res.status < 300) contract.assert(method, path, res);
    });
  }
  async function addSchool(name: string) {
    const row = (
      await http('post', '/api/admin/v1/schools', 'admin', {
        name,
        regionCode: region,
        type: 'OTHER',
      }).expect(200)
    ).body.data;
    schools.push(row.id);
    return row;
  }
  async function invite(who = 'teacher', maxUses = 1) {
    return (
      await http('post', '/api/v1/teams/' + teamId + '/invites', who, { maxUses }).expect(200)
    ).body.data;
  }
  async function bind(issuer: string, redeemer: string, inviteeRole: string, child: string) {
    const invitation = (
      await http('post', '/api/v1/me/guardian-invitations', issuer, { inviteeRole }).expect(200)
    ).body.data;
    const input = {
      invitationCode: invitation.code,
      childUserId: userIds[child],
      relationship: '家长',
    };
    const pending = (await http('post', '/api/v1/me/children/bind', redeemer, input).expect(200))
      .body.data;
    return { invitation, input, pending };
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    for (const [key, id] of Object.entries(userIds))
      await db.client.user.create({
        data: {
          id,
          nickname: 'Schools ' + key,
          status: 'ACTIVE',
          isMinor: key.startsWith('child'),
          birthDate: new Date(key.startsWith('child') ? '2013-01-01' : '1990-01-01'),
          locale: 'zh-CN',
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
    for (const id of [adminId, limitedId])
      await db.client.admin.create({
        data: {
          id,
          username: 'schools_' + id,
          displayName: 'Schools test',
          passwordHash: 'not-a-hash',
          status: 'ACTIVE',
          mustChangePassword: false,
          totpEnabled: false,
        },
      });
    await db.client.role.create({
      data: {
        id: roleId,
        code: 'schools_' + roleId,
        name: 'Schools test',
        permissions: [
          'ecosystem_schools:read',
          'ecosystem_schools:write',
          'ecosystem_operations:read',
          'ecosystem_operations:write',
        ],
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId, roleId } });
    await db.client.region.create({ data: { code: region, name: 'Schools test', enabled: true } });
    flags = await db.client.featureFlag.findMany({
      where: { key: { in: ['schools', 'operations', 'analytics', 'learning'] } },
    });
    await db.client.featureFlag.updateMany({
      where: { key: { in: ['schools', 'analytics', 'learning'] } },
      data: { enabled: false },
    });
    ruleEnabled =
      (await db.client.automationRule.findUnique({ where: { key: 'team.inviteAutoConfirm' } }))
        ?.enabled ?? null;
    await db.client.automationRule.upsert({
      where: { key: 'team.inviteAutoConfirm' },
      update: {},
      create: {
        id: ulid(),
        key: 'team.inviteAutoConfirm',
        enabled: false,
        params: [{ key: 'policyKey', value: 'team.inviteAutoConfirm' }],
        updatedBy: adminId,
      },
    });
    await issue('admin', adminId, 'admin');
    await issue('admin', limitedId, 'limited');
    for (const [key, id] of Object.entries(userIds)) await issue('user', id, key);
    await app.init();
    contract = new ResponseContract(document(app));
  });
  afterAll(async () => {
    try {
      if (db) {
        const requests = await db.client.schoolRequest.findMany({
          where: { requestedBy: { in: ids } },
          select: { id: true },
        });
        const affiliations = await db.client.schoolAffiliation.findMany({
          where: { schoolId: { in: schools } },
          select: { id: true },
        });
        const refs = [...requests, ...affiliations].map((r) => r.id);
        await db.client.opsTask.deleteMany({ where: { refId: { in: refs } } });
        await db.client.guardianRequest.deleteMany({ where: { childUserId: { in: ids } } });
        await db.client.guardianInvitation.deleteMany({ where: { issuerUserId: { in: ids } } });
        await db.client.guardianBinding.deleteMany({ where: { childUserId: { in: ids } } });
        const submissions = await db.client.homeworkSubmission.findMany({
          where: { userId: { in: ids } },
          select: { id: true },
        });
        await db.client.comment.deleteMany({
          where: {
            targetType: 'HOMEWORK_SUBMISSION',
            targetId: { in: submissions.map((s) => s.id) },
          },
        });
        await db.client.homeworkSubmission.deleteMany({ where: { userId: { in: ids } } });
        await db.client.checkIn.deleteMany({ where: { userId: { in: ids } } });
        await db.client.policySetting.deleteMany({ where: { scopeId: { in: ids } } });
        await db.client.teamInviteUse.deleteMany({ where: { userId: { in: ids } } });
        await db.client.teamInvite.deleteMany({ where: { teamId } });
        await db.client.teamMember.deleteMany({ where: { teamId } });
        await db.client.teamActivityChange.deleteMany({ where: { teamId } });
        await db.client.activityEvent.deleteMany({ where: { userId: { in: ids } } });
        await db.client.schoolAffiliation.deleteMany({ where: { schoolId: { in: schools } } });
        await db.client.schoolRequest.deleteMany({ where: { requestedBy: { in: ids } } });
        await db.client.scopeRole.deleteMany({ where: { assignedBy: adminId } });
        await db.client.team.deleteMany({ where: { id: teamId } });
        await db.client.school.deleteMany({ where: { id: { in: schools } } });
        await db.client.region.deleteMany({ where: { code: region } });
        await db.client.notification.deleteMany({ where: { userId: { in: ids } } });
        await db.client.userSession.deleteMany({ where: { userId: { in: ids } } });
        await db.client.accountDeletion.deleteMany({ where: { userId: { in: ids } } });
        await db.client.auditLog.deleteMany({
          where: { OR: [{ adminId }, { ua: 'schools-e2e' }] },
        });
        await db.client.adminSession.deleteMany({
          where: { adminId: { in: [adminId, limitedId] } },
        });
        await db.client.adminRole.deleteMany({ where: { roleId } });
        await db.client.role.deleteMany({ where: { id: roleId } });
        await db.client.admin.deleteMany({ where: { id: { in: [adminId, limitedId] } } });
        await db.client.user.deleteMany({ where: { id: { in: ids } } });
        for (const flag of flags)
          await db.client.featureFlag.update({ where: { key: flag.key }, data: flag });
        if (ruleEnabled !== null)
          await db.client.automationRule.update({
            where: { key: 'team.inviteAutoConfirm' },
            data: { enabled: ruleEnabled },
          });
        else
          await db.client.automationRule.deleteMany({ where: { key: 'team.inviteAutoConfirm' } });
      }
    } finally {
      await app?.close();
    }
  });
  test('default-off public access; admin maintenance, uniqueness and stale edits', async () => {
    await http('get', '/api/v1/schools', 'child').expect(403);
    await http('get', '/api/admin/v1/schools', 'limited').expect(403);
    const school = await addSchool('Schools main');
    schoolId = school.id;
    await http('post', '/api/admin/v1/schools', 'admin', {
      name: ' Schools main ',
      type: 'OTHER',
      regionCode: region,
    }).expect(409);
    await http('patch', '/api/admin/v1/schools/' + schoolId, 'admin', {
      version: 1,
      aliases: ['学校别名'],
    }).expect(200);
    await http('patch', '/api/admin/v1/schools/' + schoolId, 'admin', {
      version: 1,
      name: 'stale',
    }).expect(409);
    await db.client.featureFlag.updateMany({
      where: { key: { in: ['schools', 'operations'] } },
      data: { enabled: true },
    });
    await db.client.team.create({
      data: {
        id: teamId,
        slug: 'schools-' + teamId,
        name: { 'zh-CN': '学校乐团' },
        country: 'CN',
        city: {},
        type: 'SCHOOL',
        socials: [],
        status: 'DRAFT',
        schoolId,
        regionCode: region,
        createdBy: adminId,
        updatedBy: adminId,
      },
    });
    for (const [userId, role, scopeType, scopeId] of [
      [userIds.teacher, 'SCHOOL_ADMIN', 'SCHOOL', schoolId],
      [userIds.teacher, 'TEAM_ADMIN', 'TEAM', teamId],
      [userIds.issuer, 'TEAM_COACH', 'TEAM', teamId],
    ])
      await db.client.scopeRole.create({
        data: {
          id: ulid(),
          userId,
          role,
          scopeType,
          scopeId,
          status: 'ACTIVE',
          assignedBy: adminId,
        },
      });
    const list = await http(
      'get',
      '/api/v1/schools?q=' + encodeURIComponent('学校别名'),
      'child',
    ).expect(200);
    expect(list.body.data.items[0].id).toBe(schoolId);
  });
  test('request fallback, scope isolation, affiliation approval and ops completion', async () => {
    const input = { name: 'Schools requested', regionCode: region, type: 'OTHER' };
    const a = (await http('post', '/api/v1/school-requests', 'child', input).expect(200)).body.data;
    const b = (await http('post', '/api/v1/school-requests', 'child', input).expect(200)).body.data;
    expect(b.id).toBe(a.id);
    const task = await db.client.opsTask.findUniqueOrThrow({
      where: { source_refType_refId: { source: 'SCHOOL', refType: 'SCHOOL_REQUEST', refId: a.id } },
    });
    expect(task.ownerScopeType).toBe('PLATFORM');
    await http('post', '/api/v1/manage/school-requests/' + a.id + '/review', 'stranger', {
      version: a.version,
      decision: 'APPROVE',
    }).expect(403);
    const approved = (
      await http('post', '/api/admin/v1/school-requests/' + a.id + '/review', 'admin', {
        version: a.version,
        decision: 'APPROVE',
        reason: '核实名录',
      }).expect(200)
    ).body.data;
    schools.push(approved.mergedSchoolId);
    expect((await db.client.opsTask.findUniqueOrThrow({ where: { id: task.id } })).status).toBe(
      'DONE',
    );
    const affiliation = (
      await http('post', '/api/v1/me/school-affiliations', 'child', {
        schoolId,
        enrollYear: 2026,
      }).expect(200)
    ).body.data;
    await http('post', '/api/v1/manage/affiliations/' + affiliation.id + '/approve', 'stranger', {
      reason: '越权',
    }).expect(403);
    await http('post', '/api/admin/v1/school-affiliations/' + affiliation.id + '/review', 'admin', {
      version: 0,
      decision: 'APPROVE',
      reason: '旧版本',
    }).expect(409);
    const list = (
      await http(
        'get',
        '/api/v1/manage/schools/' + schoolId + '/affiliations?status=PENDING',
        'teacher',
      ).expect(200)
    ).body.data.items;
    expect(list.find((r: { id: string }) => r.id === affiliation.id)).toMatchObject({
      displayName: 'S**',
    });
    await http('post', '/api/v1/manage/affiliations/' + affiliation.id + '/approve', 'teacher', {
      reason: '核实在校',
    }).expect(200);
    expect(
      (
        await db.client.opsTask.findUniqueOrThrow({
          where: {
            source_refType_refId: {
              source: 'SCHOOL',
              refType: 'SCHOOL_AFFILIATION',
              refId: affiliation.id,
            },
          },
        })
      ).status,
    ).toBe('DONE');
  });
  test('school merge preserves affiliations and rejects unresolved assigned roles', async () => {
    const source = await addSchool('Schools duplicate');
    await db.client.schoolAffiliation.create({
      data: {
        id: ulid(),
        schoolId: source.id,
        userId: userIds.child2,
        enrollYear: 2025,
        status: 'APPROVED',
        via: 'ADMIN',
      },
    });
    const role = await db.client.scopeRole.create({
      data: {
        id: ulid(),
        role: 'SCHOOL_ADMIN',
        scopeType: 'SCHOOL',
        scopeId: source.id,
        userId: userIds.teacher,
        status: 'ACTIVE',
        assignedBy: adminId,
      },
    });
    const input = { sourceIds: [source.id], targetId: schoolId, reason: '重复记录合并' };
    await http('post', '/api/admin/v1/schools/merge', 'admin', input).expect(409);
    await db.client.scopeRole.update({ where: { id: role.id }, data: { status: 'REVOKED' } });
    await http('post', '/api/admin/v1/schools/merge', 'admin', input).expect(200);
    expect(
      (await db.client.school.findUniqueOrThrow({ where: { id: source.id } })).mergedIntoId,
    ).toBe(schoolId);
    expect(
      await db.client.schoolAffiliation.findUnique({
        where: { userId_schoolId: { userId: userIds.child2, schoolId } },
      }),
    ).toMatchObject({ status: 'APPROVED' });
  });
  test('team rehearsals isolate personal positions, preserve independent replies, and enforce roll call time', async () => {
    const manages = '/api/v1/manage/teams/' + teamId + '/rehearsals',
      mine = '/api/v1/teams/' + teamId + '/rehearsals';
    const a = ulid(),
      b = ulid();
    const startsAt = new Date(Date.now() + 86400000).toISOString();
    const plan = {
      title: 'Wind',
      edition: '6',
      venue: 'East',
      startsAt,
      seats: [
        { memberId: a, position: '07' },
        { memberId: b, position: '08' },
      ],
    };
    const list = async () =>
      (await http('get', manages, 'teacher').expect(200)).body.data.sessions[0];
    await db.client.teamMember.createMany({
      data: [
        { id: a, userId: userIds.child },
        { id: b, userId: userIds.child2 },
      ].map((r) => ({ ...r, teamId, status: 'CONFIRMED', role: 'MEMBER', joinMethod: 'INVITE' })),
    });
    try {
      await http('post', manages, 'stranger', plan).expect(403);
      await http('get', mine, 'stranger').expect(403);
      await http('post', manages, 'teacher', {
        ...plan,
        seats: [{ memberId: ulid(), position: 'outside' }],
      }).expect(400);
      await http('post', manages, 'teacher', plan).expect(200);
      const { id } = await list();
      const personal = (await http('get', mine, 'child').expect(200)).body.data;
      expect(personal.members).toHaveLength(0);
      expect(personal.sessions[0].seats).toHaveLength(1);
      expect(personal.sessions[0].seats[0]).toMatchObject({
        memberId: a,
        position: '07',
        intent: null,
        attendance: null,
      });
      expect(personal.sessions[0].seats[0]).not.toHaveProperty('userId');
      const reply = mine + '/' + id + '/reply';
      const answers = { seatVersion: 1, version: 1, confirmation: 'READY', intent: 'NO' };
      await http('post', reply, 'child', answers).expect(200);
      await http('post', reply, 'child', answers).expect(409);
      await http('post', reply, 'child2', { ...answers, intent: 'YES' }).expect(200);
      const revision = {
        ...plan,
        id,
        version: 1,
        edition: '7',
        seats: [{ memberId: a, position: '07 plus two' }, plan.seats[1]],
      };
      await http('post', manages, 'teacher', revision).expect(200);
      await http('post', manages, 'teacher', revision).expect(409);
      expect((await list()).seats).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            memberId: a,
            intent: 'NO',
            confirmation: null,
            previous: '07',
            attendance: null,
          }),
          expect.objectContaining({
            memberId: b,
            intent: 'YES',
            confirmation: 'READY',
            attendance: null,
          }),
        ]),
      );
      await http('post', reply, 'child', { ...answers, seatVersion: 3 }).expect(409);
      await http('post', manages, 'teacher', { ...revision, version: 2, venue: 'West' }).expect(
        200,
      );
      expect((await list()).seats).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ memberId: b, intent: null, confirmation: 'READY' }),
        ]),
      );
      const mark = { version: 3, seatVersion: 3, memberId: b, attendance: 'PRESENT' };
      await http('post', manages + '/' + id + '/roll-call', 'teacher', mark).expect(400);
      await db.client.teamRehearsal.update({
        where: { id },
        data: { startsAt: new Date(Date.now() - 1000) },
      });
      await http('post', manages + '/' + id + '/roll-call', 'child', mark).expect(403);
      await http('post', manages + '/' + id + '/roll-call', 'teacher', mark).expect(200);
      await http('post', reply, 'child', { ...answers, version: 3, seatVersion: 4 }).expect(400);
      expect((await list()).seats).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ memberId: b, attendance: 'PRESENT', intent: null }),
        ]),
      );
      await db.client.teamMember.update({ where: { id: a }, data: { status: 'LEFT' } });
      await http('get', mine, 'child').expect(403);
      expect((await list()).seats).toHaveLength(1);
    } finally {
      await db.client.rehearsalSeat.deleteMany({ where: { memberId: { in: [a, b] } } });
      await db.client.teamRehearsal.deleteMany({ where: { teamId } });
      await db.client.teamMember.deleteMany({ where: { id: { in: [a, b] } } });
    }
  });
  test('last invite slot is atomic; retries do not consume twice; removed members need approval', async () => {
    await db.client.automationRule.update({
      where: { key: 'team.inviteAutoConfirm' },
      data: { enabled: true },
    });
    const code = await invite();
    const results = await Promise.all(
      ['child', 'child2'].map((who) =>
        http('post', '/api/v1/invites/' + code.code + '/join', who, {}),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = results[0].status === 200 ? 'child' : 'child2',
      joined = results.find((r) => r.status === 200)!.body.data;
    expect(joined.status).toBe('CONFIRMED');
    await http('post', '/api/v1/invites/' + code.code + '/join', winner, {}).expect(200);
    expect(
      (await db.client.teamInvite.findUniqueOrThrow({ where: { id: code.id } })).usedCount,
    ).toBe(1);
    await http('post', '/api/admin/v1/schools/members/' + joined.id + '/remove', 'admin', {
      reason: '退出后重新审核',
    }).expect(200);
    const next = await invite();
    expect(
      (await http('post', '/api/v1/invites/' + next.code + '/join', winner, {}).expect(200)).body
        .data.status,
    ).toBe('PENDING');
    await http('post', '/api/admin/v1/schools/members/' + joined.id + '/confirm', 'admin', {
      reason: '已核实',
    }).expect(200);
    const revoked = await invite();
    await http('delete', '/api/v1/invites/' + revoked.code, 'teacher').expect(200);
    await http('post', '/api/v1/invites/' + revoked.code + '/join', 'stranger', {}).expect(409);
  });
  test('two-party guardian confirmation, one-use invitations, consent and immediate revocation', async () => {
    await db.client.featureFlag.update({ where: { key: 'schools' }, data: { enabled: true } });
    const { invitation, input, pending } = await bind('parent', 'child', 'CHILD', 'child');
    expect(pending.responderUserId).toBe(userIds.parent);
    expect(pending.summary).toContain('Schools child');
    expect(
      await db.client.notification.findFirst({
        where: { userId: userIds.parent, key: 'guardian_consent', link: '/learn/children' },
      }),
    ).not.toBeNull();
    expect(
      await db.client.guardianInvitation.findUnique({ where: { id: invitation.id } }),
    ).not.toHaveProperty('code');
    await http('post', '/api/v1/me/children/bind', 'child', input).expect(404);
    await http('get', '/api/v1/me/children/' + userIds.child + '/weekly', 'parent').expect(403);
    await http('post', '/api/v1/guardian-requests/' + pending.id + '/approve', 'child', {
      reason: '不能代替对方',
    }).expect(404);
    await http('post', '/api/v1/guardian-requests/' + pending.id + '/approve', 'parent', {
      reason: '确认监护',
    }).expect(200);
    const weekly = await http(
      'get',
      '/api/v1/me/children/' + userIds.child + '/weekly',
      'parent',
    ).expect(200);
    expect(weekly.body.data.availableMetrics).toEqual([]);
    expect(weekly.body.data.teacherReviewSummary).toBeNull();
    await http('get', '/api/v1/me/children/' + userIds.child + '/weekly', 'parent2').expect(403);
    await db.client.featureFlag.updateMany({
      where: { key: { in: ['learning', 'analytics'] } },
      data: { enabled: true },
    });
    const { start, end, weekFrom, weekTo } = guardianReportWeek();
    const stamp = (offset: number) => new Date(+start + offset);
    const homeworkId = ulid();
    const submissions = await Promise.all(
      [
        { homeworkId, submittedAt: start, status: 'RETURNED' },
        { homeworkId, submittedAt: new Date(+end - 1), attempt: 2 },
        { submittedAt: stamp(-1), feedback: '注意呼吸和预备拍' },
        { submittedAt: end },
        { submittedAt: start, userId: userIds.child2 },
        { submittedAt: start, retainUntil: new Date(Date.now() - 1) },
        { submittedAt: stamp(-1), feedback: '下周修改的评分内容，不应出现在上周摘要' },
        // A media update is not teacher feedback.
        { submittedAt: stamp(-1), updatedAt: stamp(5000), feedback: '只有媒体更新' },
      ].map((data) =>
        db.client.homeworkSubmission.create({
          data: {
            id: ulid(),
            homeworkId: ulid(),
            userId: userIds.child,
            retainUntil: new Date(Date.now() + 30 * 86400000),
            ...data,
          },
        }),
      ),
    );
    await db.client.checkIn.createMany({
      data: [
        { date: weekFrom, scopeKey: 'PERSONAL' },
        { date: weekFrom, scopeKey: 'TEAM:' + teamId },
        { date: weekTo, scopeKey: 'PERSONAL' },
        { date: '2000-01-01', scopeKey: 'PERSONAL' },
        { date: '2099-01-01', scopeKey: 'PERSONAL' },
        { date: weekFrom, scopeKey: 'PERSONAL', userId: userIds.child2 },
      ].map((data) => ({
        id: ulid(),
        userId: userIds.child,
        method: 'MANUAL',
        completion: 1,
        proof: 'SELF_REPORTED',
        stampCodes: [],
        ...data,
      })),
    });
    const latestText = '保持预备拍稳定，再逐步加快速度。';
    await db.client.comment.createMany({
      data: [
        { targetId: submissions[0].id, createdAt: start, body: '注意拍点' },
        { targetId: submissions[1].id, createdAt: stamp(3000), body: latestText },
        { targetId: submissions[1].id, createdAt: stamp(4000), status: 'REMOVED' },
        { targetId: submissions[1].id, createdAt: stamp(4000), visibility: 'PRIVATE' },
        { targetId: submissions[1].id, createdAt: end },
        { targetId: submissions[4].id, createdAt: stamp(4000) },
        { targetId: submissions[5].id, createdAt: stamp(4000) },
      ].map((data) => ({
        id: ulid(),
        targetType: 'HOMEWORK_SUBMISSION',
        authorUserId: userIds.teacher,
        personaSnapshot: {},
        body: '不应公开的点评',
        skillTags: [],
        visibility: 'TEAM',
        ...data,
      })),
    });
    const gradeAudit = (index: number, at: Date) =>
      db.client.auditLog.create({
        data: {
          id: ulid(),
          action: 'homework.grade',
          resourceType: 'homework_submissions',
          resourceId: submissions[index].id,
          createdAt: at,
          ip: '127.0.0.1',
          ua: 'schools-e2e',
        },
      });
    await gradeAudit(2, stamp(1000));
    const report = (
      await http('get', '/api/v1/me/children/' + userIds.child + '/weekly', 'parent').expect(200)
    ).body.data;
    expect(report).toMatchObject({
      weekFrom,
      weekTo,
      checkIns: 3,
      homeworkSubmitted: 3,
      availableMetrics: ['completedLessons', 'checkIns', 'homeworkSubmitted'],
      teacherReviewSummary: {
        reviewedHomework: 2,
        latestFeedback: latestText,
        latestReviewedAt: stamp(3000).toISOString(),
      },
    });
    expect(report.summary).toContain(latestText);
    expect(JSON.stringify(report)).not.toMatch(
      /不应公开|只有媒体|audioFileId|audioUrl|authorUserId/,
    );
    await gradeAudit(6, new Date(+end - 1));
    await gradeAudit(6, end);
    const revised = (
      await http('get', '/api/v1/me/children/' + userIds.child + '/weekly', 'parent').expect(200)
    ).body.data;
    expect(revised.teacherReviewSummary).toMatchObject({
      reviewedHomework: 3,
      latestFeedback: null,
    });
    expect(JSON.stringify(revised)).not.toContain('下周修改');
    await db.client.featureFlag.update({ where: { key: 'learning' }, data: { enabled: false } });
    const closed = (
      await http('get', '/api/v1/me/children/' + userIds.child + '/weekly', 'parent').expect(200)
    ).body.data;
    expect(closed.availableMetrics).toEqual(['completedLessons']);
    expect(closed.teacherReviewSummary).toBeNull();
    const privacy = await db.client.policySetting.create({
      data: {
        id: ulid(),
        key: 'guardian.visibility',
        scopeType: 'PARENT',
        scopeId: userIds.child,
        value: {
          kind: 'OBJECT',
          fields: [
            { key: 'learningReport', value: 'false' },
            { key: 'dmContactList', value: 'false' },
          ],
        },
        updatedBy: userIds.child,
      },
    });
    await http('get', '/api/v1/me/children/' + userIds.child + '/weekly', 'parent').expect(403);
    await db.client.policySetting.delete({ where: { id: privacy.id } });
    const consent = (
      await http('post', '/api/v1/me/guardian-requests', 'child', {
        kind: 'ONBOARDING',
        guardianUserId: userIds.parent,
      }).expect(200)
    ).body.data;
    await http('post', '/api/v1/guardian-requests/' + consent.id + '/approve', 'parent', {
      reason: '同意',
    }).expect(200);
    expect(await app.get(Guardians).hasConsent(db.client, userIds.child, 'ONBOARDING')).toBe(true);
    await http('delete', '/api/v1/me/guardian-bindings/' + pending.bindingId, 'child', {
      reason: '解除关系',
    }).expect(200);
    expect(await app.get(Guardians).hasConsent(db.client, userIds.child, 'ONBOARDING')).toBe(false);
    expect(
      (await db.client.user.findUniqueOrThrow({ where: { id: userIds.child } })).guardianConsentAt,
    ).toBeNull();
    await http('get', '/api/v1/me/children/' + userIds.child + '/weekly', 'parent').expect(403);
  });
  test('child-issued binding requires the child to confirm; deletion removes consent and private records', async () => {
    const { pending } = await bind('child2', 'parent2', 'GUARDIAN', 'child2');
    expect(pending.responderUserId).toBe(userIds.child2);
    expect(pending.summary).toContain('Schools parent2');
    expect(
      await db.client.notification.findFirst({
        where: { userId: userIds.child2, key: 'guardian_consent', link: '/learn/me#guardian' },
      }),
    ).not.toBeNull();
    await http('post', '/api/v1/guardian-requests/' + pending.id + '/approve', 'parent2', {
      reason: '不能代替孩子',
    }).expect(404);
    await http('post', '/api/v1/guardian-requests/' + pending.id + '/approve', 'child2', {
      reason: '确认家长',
    }).expect(200);
    const consent = (
      await http('post', '/api/v1/me/guardian-requests', 'child2', {
        kind: 'ONBOARDING',
        guardianUserId: userIds.parent2,
      }).expect(200)
    ).body.data;
    await http('post', '/api/v1/guardian-requests/' + consent.id + '/approve', 'parent2', {
      reason: '同意',
    }).expect(200);
    await db.client.user.update({
      where: { id: userIds.parent2 },
      data: { status: 'DELETION_PENDING' },
    });
    await db.client.accountDeletion.create({
      data: {
        id: ulid(),
        userId: userIds.parent2,
        scheduledAt: new Date(Date.now() - 1),
        requestedAt: new Date(),
        status: 'PENDING',
      },
    });
    await app.get(AccountDeletion).completeDue();
    expect(
      await db.client.guardianBinding.count({ where: { guardianUserId: userIds.parent2 } }),
    ).toBe(0);
    expect(
      await db.client.guardianRequest.count({ where: { guardianUserId: userIds.parent2 } }),
    ).toBe(0);
    expect(
      (await db.client.user.findUniqueOrThrow({ where: { id: userIds.child2 } })).guardianConsentAt,
    ).toBeNull();
  });
  test('issuer deletion committed while joining cannot authorize a new membership', async () => {
    const code = await invite('issuer');
    let release!: () => void, locked!: () => void;
    const held = new Promise<void>((resolve) => {
      locked = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const deletion = db.client.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id=${userIds.issuer} FOR UPDATE`;
        await tx.user.update({
          where: { id: userIds.issuer },
          data: { status: 'DELETION_PENDING' },
        });
        locked();
        await gate;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
    await held;
    const joining = http('post', '/api/v1/invites/' + code.code + '/join', 'stranger', {}).then(
      (r) => r,
    );
    release();
    await deletion;
    expect((await joining).status).toBe(409);
    expect(await db.client.teamMember.count({ where: { teamId, userId: userIds.stranger } })).toBe(
      0,
    );
    expect(
      (await db.client.teamInvite.findUniqueOrThrow({ where: { id: code.id } })).usedCount,
    ).toBe(0);
  });
});
