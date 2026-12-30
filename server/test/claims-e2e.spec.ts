import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Providers } from '../src/infra/providers';
import { Env } from '../src/config/env';
import { Sessions } from '../src/domain/auth/sessions';
import { EcosystemIdentity } from '../src/domain/ecosystem/identity';
import { AccountDeletion } from '../src/domain/auth/account-deletion';
import { Principal } from '../src/domain/auth/sessions';
import { FeatureFlag, AutomationRule, PolicySetting } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';
import { decrypt } from '../src/common/crypto';

describe('verification, claims and registrations', () => {
  let app: INestApplication, db: Db, contract: ResponseContract;
  const adminId = ulid(),
    roleId = ulid(),
    users = [ulid(), ulid(), ulid()],
    teams = [ulid(), ulid()],
    personId = ulid(),
    orgId = ulid(),
    creditId = ulid(),
    registrationId = ulid();
  const suffix = ulid().toLowerCase(),
    cookies: Record<string, string[]> = {},
    files: string[] = [],
    mergeTargets: { kind: string; id: string }[] = [],
    intents: string[] = [];
  let flags: FeatureFlag[], rule: AutomationRule | null, policy: PolicySetting | null;
  const permissions = [
    'ecosystem_claims:read',
    'ecosystem_claims:write',
    'ecosystem_operations:read',
    'ecosystem_operations:write',
    'team:write',
    'ecosystem_organizations:write',
    'ecosystem_graph:write',
  ];
  function http(
    actor: string | null,
    method: 'get' | 'post',
    path: string,
    body?: object,
    key = randomUUID(),
  ) {
    const admin = actor === adminId,
      url = (admin ? '/api/admin/v1/' : '/api/v1/') + path;
    const req = request(app.getHttpServer())
      [method](url)
      .set('Cookie', actor ? cookies[actor] : [])
      .set({
        Origin: admin ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': admin ? 'xmarching-admin' : 'xmarching-web',
        'Idempotency-Key': key,
        'User-Agent': 'claims-e2e',
      });
    if (body) req.send(body);
    return req.expect((res) => {
      if (res.status < 300 && !path.startsWith('claim-intents/export'))
        contract.assert(method, url, res);
    });
  }
  async function claim(user: string, type: string, id: string, extra: object = {}) {
    return (
      await http(user, 'post', 'claims', {
        subjectType: type,
        subjectId: id,
        evidenceFileIds: [],
        evidenceText: '合成材料：申请管理档案',
        ...extra,
      }).expect(200)
    ).body.data;
  }
  async function review(id: string, version: number) {
    return (
      await http(adminId, 'post', 'claims/' + id + '/review', {
        decision: 'APPROVE',
        version,
      }).expect(200)
    ).body.data;
  }
  async function revoke(id: string, version: number) {
    return http(adminId, 'post', 'claims/' + id + '/revoke', {
      reason: '合成测试撤销',
      version,
    }).expect(200);
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    flags = await db.client.featureFlag.findMany({
      where: { key: { in: ['claims', 'operations', 'identity', 'graph', 'organizations'] } },
    });
    rule = await db.client.automationRule.findUnique({ where: { key: 'claim.autoApprove' } });
    policy = await db.client.policySetting.findUnique({
      where: {
        key_scopeType_scopeId: {
          key: 'claim.autoApprove',
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
        },
      },
    });
    await db.client.featureFlag.updateMany({
      where: { key: { in: ['claims', 'operations', 'identity', 'graph', 'organizations'] } },
      data: { enabled: true },
    });
    await db.client.automationRule.upsert({
      where: { key: 'claim.autoApprove' },
      create: {
        id: ulid(),
        key: 'claim.autoApprove',
        enabled: false,
        updatedBy: adminId,
        params: [{ key: 'policyKey', value: 'claim.autoApprove' }],
      },
      update: { enabled: false },
    });
    await db.client.admin.create({
      data: {
        id: adminId,
        username: 'claims_' + suffix,
        displayName: 'Claim test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: roleId,
        code: 'claims_' + suffix,
        name: 'Claims test',
        permissions,
        builtIn: false,
      },
    });
    await db.client.adminRole.create({ data: { adminId, roleId } });
    for (const id of users)
      await db.client.user.create({
        data: {
          id,
          nickname: '认领测试' + id.slice(-4),
          locale: 'zh-CN',
          status: 'ACTIVE',
          isMinor: false,
          birthDate: new Date('1990-01-01'),
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
          ...(id === users[2]
            ? {
                verifiedEmailKey: suffix + '@example.test',
                email: suffix + '@example.test',
                emailVerifiedAt: new Date(),
              }
            : {}),
        },
      });
    for (const id of teams)
      await db.client.team.create({
        data: {
          id,
          slug: 'claim-' + id.toLowerCase(),
          name: { 'zh-CN': '认领测试乐团' },
          country: 'CN',
          city: {},
          type: 'COMMUNITY',
          socials: [],
          status: 'PUBLISHED',
        },
      });
    await db.client.person.create({
      data: { id: personId, slug: 'claim-' + suffix, displayName: '合成人物', isMinor: false },
    });
    await db.client.organization.create({
      data: {
        id: orgId,
        slug: 'claim-' + suffix,
        name: { 'zh-CN': '合成机构' },
        type: 'OTHER',
        categories: [],
        regionCode: 'CN',
      },
    });
    await db.client.credit.create({
      data: {
        id: creditId,
        showId: ulid(),
        subjectType: 'NAME_ONLY',
        nameText: '合成署名',
        role: 'TEACHER',
        initiatedBy: 'TEAM',
        initiatorUserId: users[1],
      },
    });
    await db.client.registration.create({
      data: {
        id: registrationId,
        no: 'CL' + suffix.slice(-15),
        targetType: 'EVENT',
        targetId: ulid(),
        userId: users[0],
        teamId: teams[1],
        teamName: '合成乐团',
        teamNameKey: 'claim-' + suffix,
        country: 'CN',
        city: '北京',
        leaderName: '合成领队',
        leaderPhoneCountryCode: '+86',
        leaderPhone: '13800000000',
        leaderEmail: suffix + '@example.test',
        memberCount: 20,
        needInvitationLetter: false,
        attachments: [],
        quote: {},
        status: 'CONFIRMED',
        approvedAt: new Date(),
        locale: 'zh-CN',
        submittedAt: new Date(),
      },
    });
    await app.init();
    contract = new ResponseContract(document(app));
    for (const id of [adminId, ...users]) {
      cookies[id] = [];
      await app.get(Sessions).issue(
        id === adminId ? 'admin' : 'user',
        id,
        {
          cookie(name: string, value: string) {
            cookies[id].push(name + '=' + value);
            return this;
          },
        } as Response,
        '127.0.0.1',
        'claims-e2e',
      );
    }
  });
  afterAll(async () => {
    try {
      const records = await db.client.claim.findMany({
        where: { claimantId: { in: users } },
        select: { id: true },
      });
      const proofs = await db.client.verification.findMany({
        where: { applicantId: { in: users } },
        select: { id: true },
      });
      await db.client.opsTask.deleteMany({
        where: { refId: { in: [...records, ...proofs].map((r) => r.id) } },
      });
      await db.client.claim.deleteMany({ where: { claimantId: { in: users } } });
      await db.client.verification.deleteMany({ where: { applicantId: { in: users } } });
      await db.client.claimIntent.deleteMany({ where: { id: { in: intents } } });
      for (const file of await db.client.file.findMany({ where: { id: { in: files } } }))
        await app.get(Providers).storage.deleteObject(file.bucket, file.objectKey);
      await db.client.file.deleteMany({ where: { id: { in: files } } });
      await db.client.userPersona.deleteMany({ where: { userId: { in: users } } });
      await db.client.scopeRole.deleteMany({ where: { userId: { in: users } } });
      await db.client.orgMember.deleteMany({ where: { userId: { in: users } } });
      for (const target of mergeTargets)
        if (target.kind === 'TEAM') await db.client.team.delete({ where: { id: target.id } });
        else await db.client.organization.delete({ where: { id: target.id } });
      await db.client.credit.delete({ where: { id: creditId } });
      await db.client.person.deleteMany({
        where: { OR: [{ id: personId }, { userId: { in: users } }] },
      });
      await db.client.organization.delete({ where: { id: orgId } });
      await db.client.registration.delete({ where: { id: registrationId } });
      await db.client.team.deleteMany({ where: { id: { in: teams } } });
      await db.client.activityEventTeam.deleteMany({ where: { event: { userId: { in: users } } } });
      await db.client.activityEvent.deleteMany({ where: { userId: { in: users } } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.accountDeletion.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.auditLog.deleteMany({ where: { ua: 'claims-e2e' } });
      await db.client.adminSession.deleteMany({ where: { adminId } });
      await db.client.adminRole.deleteMany({ where: { roleId } });
      await db.client.role.delete({ where: { id: roleId } });
      await db.client.admin.delete({ where: { id: adminId } });
      for (const flag of flags)
        await db.client.featureFlag.update({ where: { key: flag.key }, data: flag });
      if (rule)
        await db.client.automationRule.update({
          where: { key: rule.key },
          data: { enabled: rule.enabled, params: rule.params!, version: rule.version },
        });
      else await db.client.automationRule.delete({ where: { key: 'claim.autoApprove' } });
      const key = { key: 'claim.autoApprove', scopeType: 'PLATFORM', scopeId: 'PLATFORM' };
      if (policy)
        await db.client.policySetting.update({
          where: { key_scopeType_scopeId: key },
          data: { value: policy.value!, version: policy.version, updatedBy: policy.updatedBy },
        });
      else await db.client.policySetting.deleteMany({ where: key });
    } finally {
      await app?.close();
    }
  });
  test('FR-43 own claim labels use object names and language without listing another applicant claims', async () => {
    await db.client.team.update({
      where: { id: teams[0] },
      data: { name: { 'zh-CN': '认领测试乐团', en: 'Claim band' } },
    });
    const own = await db.client.claim.create({
      data: {
        id: ulid(),
        subjectType: 'TEAM',
        subjectId: teams[0],
        claimantId: users[0],
        evidenceFileIds: [],
      },
    });
    try {
      const mine = (await http(users[0], 'get', 'me/claims?lang=en').expect(200)).body.data.items;
      expect(mine.find((r: { id: string }) => r.id === own.id)).toMatchObject({
        subjectLabel: 'Claim band',
      });
      expect(mine.find((r: { id: string }) => r.id === own.id)).not.toHaveProperty('applicantName');
      const other = (await http(users[1], 'get', 'me/claims?lang=en').expect(200)).body.data.items;
      expect(other.some((r: { id: string }) => r.id === own.id)).toBe(false);
    } finally {
      await db.client.claim.delete({ where: { id: own.id } });
      await db.client.team.update({
        where: { id: teams[0] },
        data: { name: { 'zh-CN': '认领测试乐团' } },
      });
    }
  });

  test('manual conflicts, revocation and verified-contact automation preserve prior roles', async () => {
    await db.client.featureFlag.update({ where: { key: 'claims' }, data: { enabled: false } });
    await http(users[0], 'post', 'claims', {
      subjectType: 'TEAM',
      subjectId: teams[0],
      evidenceFileIds: [],
    }).expect(403);
    await db.client.featureFlag.update({ where: { key: 'claims' }, data: { enabled: true } });
    const first = await claim(users[0], 'TEAM', teams[0]);
    expect(first.status).toBe('PENDING');
    const listed = (await http(adminId, 'get', 'claims').expect(200)).body.data.items;
    expect(listed.find((r: { id: string }) => r.id === first.id)).toMatchObject({
      subjectLabel: '认领测试乐团',
      applicantName: expect.stringContaining('认领测试'),
    });
    expect(
      await db.client.opsTask.count({
        where: { source: 'CLAIM', refId: first.id, status: 'OPEN' },
      }),
    ).toBe(1);
    const approved = await review(first.id, first.version);
    const competing = await claim(users[1], 'TEAM', teams[0]);
    expect(competing.status).toBe('DISPUTED');
    await http(adminId, 'post', 'claims/' + competing.id + '/review', {
      decision: 'APPROVE',
      version: competing.version,
    }).expect(422);
    await revoke(approved.id, approved.version);
    expect(
      await db.client.scopeRole.count({
        where: { userId: users[0], scopeId: teams[0], status: 'ACTIVE' },
      }),
    ).toBe(0);
    await review(competing.id, competing.version);
    await db.client.policySetting.upsert({
      where: {
        key_scopeType_scopeId: {
          key: 'claim.autoApprove',
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
        },
      },
      create: {
        id: ulid(),
        key: 'claim.autoApprove',
        scopeType: 'PLATFORM',
        scopeId: 'PLATFORM',
        value: { choice: 'REGISTRATION' },
        updatedBy: adminId,
      },
      update: { value: { choice: 'REGISTRATION' } },
    });
    await db.client.automationRule.update({
      where: { key: 'claim.autoApprove' },
      data: { enabled: true },
    });
    const existingRole = await db.client.scopeRole.create({
      data: {
        id: ulid(),
        userId: users[2],
        scopeType: 'TEAM',
        scopeId: teams[1],
        role: 'TEAM_ADMIN',
        status: 'ACTIVE',
        assignedBy: adminId,
      },
    });
    const auto = await claim(users[2], 'TEAM', teams[1], { evidenceText: '' });
    expect(auto.status).toBe('APPROVED');
    expect((await db.client.claim.findUniqueOrThrow({ where: { id: auto.id } })).autoRuleKey).toBe(
      'claim.autoApprove',
    );
    await revoke(auto.id, auto.version);
    expect(
      (await db.client.scopeRole.findUniqueOrThrow({ where: { id: existingRole.id } })).status,
    ).toBe('ACTIVE');
    const pending = await claim(users[0], 'ORG', orgId);
    await http(users[1], 'post', 'claims/' + pending.id + '/withdraw', {
      version: pending.version,
      reason: '不是我的记录',
    }).expect(404);
    await http(users[0], 'post', 'claims/' + pending.id + '/withdraw', {
      version: pending.version,
      reason: '撤回申请',
    }).expect(200);
  });
  test('person, organization and name-only credit grants can be reversed without publishing private people', async () => {
    const person = await claim(users[0], 'PERSON', personId),
      accepted = await review(person.id, person.version);
    expect(await db.client.person.findUnique({ where: { id: personId } })).toMatchObject({
      userId: users[0],
      visibility: 'PRIVATE',
    });
    await revoke(accepted.id, accepted.version);
    expect(
      (await db.client.person.findUniqueOrThrow({ where: { id: personId } })).userId,
    ).toBeNull();
    const org = await claim(users[0], 'ORG', orgId),
      orgAccepted = await review(org.id, org.version);
    expect(
      await db.client.orgMember.findUnique({
        where: { orgId_userId: { orgId, userId: users[0] } },
      }),
    ).toMatchObject({ role: 'OWNER', status: 'ACTIVE' });
    await revoke(orgAccepted.id, orgAccepted.version);
    expect(
      (await db.client.organization.findUniqueOrThrow({ where: { id: orgId } })).claimStatus,
    ).toBe('UNCLAIMED');
    const credit = await claim(users[0], 'CREDIT', creditId),
      creditAccepted = await review(credit.id, credit.version);
    expect(
      (await db.client.credit.findUniqueOrThrow({ where: { id: creditId } })).subjectType,
    ).toBe('PERSON');
    await revoke(creditAccepted.id, creditAccepted.version);
    expect(
      (await db.client.credit.findUniqueOrThrow({ where: { id: creditId } })).subjectType,
    ).toBe('NAME_ONLY');
  });
  test('private proof upload, ops review, certification expiry and revocation enforce ownership', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a+HkAAAAASUVORK5CYII=',
      'base64',
    );
    const upload = (
      await http(users[0], 'post', 'uploads/policy', {
        purpose: 'VERIFICATION_EVIDENCE',
        fileName: 'proof.png',
        contentType: 'image/png',
        size: png.length,
      }).expect(200)
    ).body.data;
    files.push(upload.fileId);
    const form = new FormData();
    for (const [key, value] of Object.entries(upload.fields)) form.append(key, String(value));
    form.append('file', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'proof.png');
    expect((await fetch(upload.uploadUrl, { method: 'POST', body: form })).ok).toBe(true);
    await http(users[0], 'post', 'uploads/' + upload.fileId + '/complete').expect(200);
    const input = {
      subjectType: 'USER',
      subjectId: users[0],
      type: 'TEACHER',
      evidenceFileIds: [upload.fileId],
      evidenceText: '合成证明材料',
    };
    await http(users[1], 'post', 'verifications', { ...input, subjectId: users[1] }).expect(422);
    const proof = (await http(users[0], 'post', 'verifications', input).expect(200)).body.data;
    const stored = await db.client.verification.findUniqueOrThrow({ where: { id: proof.id } });
    expect(stored.evidenceTextCipher).not.toContain(input.evidenceText);
    expect(decrypt(stored.evidenceTextCipher!, app.get(Env))).toBe(input.evidenceText);
    await http(users[1], 'get', 'files/' + upload.fileId + '/url').expect(404);
    await http(adminId, 'get', 'files/' + upload.fileId + '/url').expect(200);
    const task = await db.client.opsTask.findFirstOrThrow({
      where: { source: 'VERIFICATION', refId: proof.id },
    });
    await http(adminId, 'post', 'ops/tasks/' + task.id + '/transition', {
      version: task.version,
      action: 'DONE',
      decision: 'APPROVE',
      reason: '已核对合成材料',
    }).expect(200);
    const identity = app.get(EcosystemIdentity),
      p = { id: users[0], typ: 'user' } as Principal;
    expect((await identity.snapshot(p)).verificationStatus).toBe('VERIFIED');
    await db.client.verification.update({
      where: { id: proof.id },
      data: { validTo: new Date(Date.now() - 1000) },
    });
    expect((await identity.snapshot(p)).verificationStatus).toBe('SELF_DECLARED');
    const expired = (await http(adminId, 'get', 'verifications/' + proof.id).expect(200)).body.data;
    expect(expired.status).toBe('EXPIRED');
    await http(adminId, 'post', 'verifications/' + proof.id + '/revoke', {
      version: expired.version,
      reason: '合成测试撤销',
    }).expect(200);
    expect(
      (
        await db.client.userPersona.findUniqueOrThrow({
          where: { userId_persona: { userId: users[0], persona: 'TEACHER' } },
        })
      ).status,
    ).toBe('SELF_DECLARED');
    expect((await http(users[1], 'get', 'me/verifications').expect(200)).body.data.total).toBe(0);
    await db.client.role.update({
      where: { id: roleId },
      data: { permissions: ['ecosystem_operations:read'] },
    });
    await http(adminId, 'get', 'verifications/' + proof.id).expect(403);
    await http(adminId, 'get', 'files/' + upload.fileId + '/url').expect(403);
    await db.client.role.update({ where: { id: roleId }, data: { permissions } });
    const file = await db.client.file.findUniqueOrThrow({ where: { id: upload.fileId } });
    await db.client.registration.update({
      where: { id: registrationId },
      data: { status: 'CANCELLED' },
    });
    await db.client.user.update({ where: { id: users[0] }, data: { status: 'DELETION_PENDING' } });
    await db.client.accountDeletion.create({
      data: {
        id: ulid(),
        userId: users[0],
        status: 'PENDING',
        requestedAt: new Date(),
        scheduledAt: new Date(Date.now() - 1000),
      },
    });
    await app.get(AccountDeletion).completeDue();
    await http(adminId, 'get', 'files/' + upload.fileId + '/url').expect(404);
    expect(await app.get(Providers).storage.headObject(file.bucket, file.objectKey)).toBeNull();
    expect(
      (await db.client.verification.findUniqueOrThrow({ where: { id: proof.id } }))
        .evidenceTextCipher,
    ).toBeNull();
  });
  test('team and organization merges preserve revocation of the original grant', async () => {
    for (const kind of ['TEAM', 'ORG'] as const) {
      const source = kind === 'TEAM' ? teams[0] : orgId;
      const row =
        kind === 'TEAM'
          ? await db.client.claim.findFirstOrThrow({
              where: { subjectId: source, status: 'APPROVED' },
            })
          : await claim(users[1], kind, source).then((c) => review(c.id, c.version));
      const target = ulid();
      mergeTargets.push({ kind, id: target });
      if (kind === 'TEAM')
        await db.client.team.create({
          data: {
            name: { 'zh-CN': '合成合并乐团' },
            country: 'CN',
            city: {},
            type: 'COMMUNITY',
            socials: [],
            status: 'PUBLISHED',
            id: target,
            slug: 'merged-' + target.toLowerCase(),
          },
        });
      else
        await db.client.organization.create({
          data: {
            name: { 'zh-CN': '合成合并机构' },
            type: 'OTHER',
            categories: [],
            regionCode: 'CN',
            claimStatus: 'CLAIMED',
            id: target,
            slug: 'merged-' + target.toLowerCase(),
          },
        });
      const pendingTasks = [];
      if (kind === 'TEAM') {
        const competing = await claim(users[2], 'TEAM', source);
        const pending = (
          await http(users[1], 'post', 'verifications', {
            subjectType: 'TEAM',
            subjectId: source,
            type: 'TEAM_OFFICIAL',
            evidenceFileIds: [],
            evidenceText: '合并前提交的合成证明',
          }).expect(200)
        ).body.data;
        expect(competing.status).toBe('DISPUTED');
        expect(pending.status).toBe('PENDING');
        for (const refId of [competing.id, pending.id])
          pendingTasks.push(
            await db.client.opsTask.findFirstOrThrow({ where: { refId, status: 'OPEN' } }),
          );
      }
      await http(adminId, 'post', 'entities/merge', {
        entityType: kind,
        sourceIds: [source],
        targetId: target,
        reason: '合成重复档案',
      }).expect(200);
      const moved = await db.client.claim.findUniqueOrThrow({ where: { id: row.id } });
      expect(moved.subjectId).toBe(target);
      for (const task of pendingTasks) {
        await http(adminId, 'post', `ops/tasks/${task.id}/transition`, {
          version: task.version,
          action: 'DONE',
          decision: 'REJECT',
          reason: '过期操作',
        }).expect(409);
        expect(await db.client.opsTask.findUniqueOrThrow({ where: { id: task.id } })).toMatchObject(
          { status: 'OPEN', version: task.version + 1 },
        );
        const sourceRecord =
          task.source === 'CLAIM'
            ? await db.client.claim.findUniqueOrThrow({ where: { id: task.refId } })
            : await db.client.verification.findUniqueOrThrow({ where: { id: task.refId } });
        expect(sourceRecord).toMatchObject({
          subjectId: target,
          status: task.source === 'CLAIM' ? 'DISPUTED' : 'PENDING',
        });
      }
      await revoke(moved.id, moved.version);
      expect(
        kind === 'TEAM'
          ? await db.client.scopeRole.count({
              where: { userId: users[1], scopeId: target, status: 'ACTIVE' },
            })
          : await db.client.orgMember.count({
              where: { userId: users[1], orgId: target, status: 'ACTIVE', role: 'OWNER' },
            }),
      ).toBe(0);
    }
  });
  test('guest intent replay is encrypted, exports are authorized and handling grants no authority', async () => {
    const body = {
        teamName: '意向-' + suffix,
        teamId: teams[1],
        contactName: '合成联系人',
        contactPhone: '+8613800000000',
        persona: '领队',
      },
      key = randomUUID();
    const result = (await http(null, 'post', 'claim-intents', body, key).expect(200)).body.data;
    intents.push(result.id);
    expect((await http(null, 'post', 'claim-intents', body, key).expect(200)).body.data.id).toBe(
      result.id,
    );
    const stored = await db.client.claimIntent.findUniqueOrThrow({ where: { id: result.id } });
    expect(stored.contactPhoneCipher).not.toContain(body.contactPhone);
    const before = await db.client.scopeRole.count();
    await http(adminId, 'post', 'claim-intents/' + result.id + '/handle', {
      reason: '已登记，无授权变更',
    }).expect(200);
    expect(await db.client.scopeRole.count()).toBe(before);
    const exported = await http(
      adminId,
      'get',
      'claim-intents/export?q=' + encodeURIComponent(body.teamName),
    ).expect(200);
    expect(exported.headers['content-type']).toContain('spreadsheetml');
    expect(
      (await http(adminId, 'get', 'claim-intents/' + result.id).expect(200)).body.data.handled,
    ).toBe(true);
    await request(app.getHttpServer()).get('/api/admin/v1/claim-intents/export').expect(401);
  });
});
