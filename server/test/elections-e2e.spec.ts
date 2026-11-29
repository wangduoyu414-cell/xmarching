import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Sessions } from '../src/domain/auth/sessions';
import { deleteCommunityAccount } from '../src/domain/ecosystem/community-deletion';
import { ResponseContract } from './support/openapi-contract';
describe('free annual elections', () => {
  let app: INestApplication,
    db: Db,
    contract: ResponseContract,
    oldFlag: boolean | undefined,
    electionId: string;
  const run = ulid(),
    admin = ulid(),
    role = ulid(),
    team = ulid(),
    person = ulid(),
    users = Array.from({ length: 4 }, () => ulid()),
    [owner, expert, peer, minor] = users,
    cookies: Record<string, string[]> = {},
    ua = 'elections-' + run;
  function http(
    who: string | null,
    method: 'get' | 'post',
    path: string,
    body?: object,
    key = randomUUID(),
  ) {
    const back = who === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path,
      r = request(app.getHttpServer())
        [method](url)
        .set('Cookie', who ? cookies[who] : [])
        .set({
          Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
          'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
          'User-Agent': ua,
          'Idempotency-Key': key,
        });
    if (body) r.send(body);
    return r.expect((res) => {
      if (res.status < 300) contract.assert(method, url.split('?')[0], res);
    });
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    oldFlag = (await db.client.featureFlag.findUnique({ where: { key: 'yearbook' } }))?.enabled;
    await db.client.featureFlag.upsert({
      where: { key: 'yearbook' },
      create: { key: 'yearbook', enabled: true },
      update: { enabled: true },
    });
    await db.client.admin.create({
      data: {
        id: admin,
        username: ua,
        displayName: 'Election test',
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
        name: 'Election test',
        builtIn: false,
        permissions: ['ecosystem_knowledge:read', 'ecosystem_knowledge:write'],
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    for (const id of users) {
      await db.client.user.create({
        data: {
          id,
          nickname: 'Election test',
          status: 'ACTIVE',
          isMinor: id === minor,
          birthDate: new Date(id === minor ? '2014-01-01' : '1990-01-01'),
          locale: 'zh-CN',
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      const proof = ulid(),
        persona = id === expert ? 'EXPERT' : 'TEACHER';
      await db.client.verification.create({
        data: {
          id: proof,
          subjectType: 'USER',
          subjectId: id,
          type: persona,
          applicantId: id,
          evidenceFileIds: [],
          status: 'APPROVED',
          validTo: new Date(Date.now() + 86400000),
        },
      });
      await db.client.userPersona.create({
        data: {
          id: ulid(),
          userId: id,
          persona,
          primary: true,
          status: 'VERIFIED',
          verificationId: proof,
        },
      });
    }
    await db.client.person.create({
      data: {
        id: person,
        slug: ua.toLowerCase(),
        displayName: 'Expert test',
        userId: expert,
        status: 'PUBLISHED',
        visibility: 'PUBLIC',
        isMinor: false,
      },
    });
    await db.client.team.create({
      data: {
        id: team,
        slug: ua.toLowerCase(),
        name: { 'zh-CN': '评选测试团', en: 'Election team' },
        country: 'CN',
        city: { 'zh-CN': '北京' },
        type: 'SCHOOL',
        socials: [],
        status: 'PUBLISHED',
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
      if (electionId) {
        await db.client.electionPeerReview.deleteMany({ where: { nomination: { electionId } } });
        await db.client.electionNomination.deleteMany({ where: { electionId } });
        await db.client.annualElection.deleteMany({ where: { id: electionId } });
      }
      await db.client.person.deleteMany({ where: { id: person } });
      await db.client.team.deleteMany({ where: { id: team } });
      await db.client.userPersona.deleteMany({ where: { userId: { in: users } } });
      await db.client.verification.deleteMany({ where: { applicantId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.auditLog.deleteMany({ where: { ua } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.adminRole.deleteMany({ where: { roleId: role } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      if (oldFlag === undefined)
        await db.client.featureFlag.deleteMany({ where: { key: 'yearbook' } });
      else
        await db.client.featureFlag.update({
          where: { key: 'yearbook' },
          data: { enabled: oldFlag },
        });
    } finally {
      await app?.close();
    }
  });
  test('nomination, conflict-aware dual review and editorial results keep private evidence private', async () => {
    let e = (
      await http(admin, 'post', 'elections', {
        slug: ua.toLowerCase(),
        year: 2026,
        title: '年度贡献',
        rules: '免费提名、独立评议，运营公布结果。',
        categories: ['年度贡献'],
        committeePersonIds: [person],
        nominationClosesAt: new Date(Date.now() + 3600000).toISOString(),
        reviewClosesAt: new Date(Date.now() + 7200000).toISOString(),
      }).expect(200)
    ).body.data;
    electionId = e.id;
    expect(e.freeParticipation).toBe(true);
    await http(null, 'get', 'elections/' + e.id).expect(404);
    const stage = async (status: string) => {
      e = (
        await http(admin, 'post', `elections/${e.id}/status`, {
          version: e.version,
          status,
        }).expect(200)
      ).body.data;
    };
    await stage('NOMINATING');
    const body = {
      category: '年度贡献',
      targetType: 'TEAM',
      targetId: team,
      reason: 'private nomination evidence',
    };
    await http(minor, 'post', `elections/${e.id}/nominations`, body).expect(403);
    const key = randomUUID();
    let n = (await http(owner, 'post', `elections/${e.id}/nominations`, body, key).expect(200)).body
      .data;
    expect(
      (await http(owner, 'post', `elections/${e.id}/nominations`, body, key).expect(200)).body.data
        .id,
    ).toBe(n.id);
    expect(
      (await http(peer, 'get', `elections/${e.id}/nominations`).expect(200)).body.data.total,
    ).toBe(0);
    n = (
      await http(admin, 'post', `election-nominations/${n.id}/decide`, {
        version: n.version,
        status: 'ACCEPTED',
        citation: '已核对提名',
      }).expect(200)
    ).body.data;
    await stage('REVIEW');
    const review = { decision: 'RECOMMEND', comment: 'private peer evidence', noConflict: true };
    await http(owner, 'post', `election-nominations/${n.id}/reviews`, review).expect(403);
    await http(peer, 'post', `election-nominations/${n.id}/reviews`, review).expect(200);
    const award = () => ({ version: n.version, status: 'WINNER', citation: '年度贡献公开评语' });
    await http(admin, 'post', `election-nominations/${n.id}/decide`, award()).expect(409);
    await http(expert, 'post', `election-nominations/${n.id}/reviews`, {
      ...review,
      comment: 'private committee evidence',
    }).expect(200);
    await db.client.verification.updateMany({
      where: { applicantId: expert },
      data: { validTo: new Date(0) },
    });
    await http(admin, 'post', `election-nominations/${n.id}/decide`, award()).expect(409);
    await db.client.verification.updateMany({
      where: { applicantId: expert },
      data: { validTo: new Date(Date.now() + 86400000) },
    });
    n = (await http(admin, 'post', `election-nominations/${n.id}/decide`, award()).expect(200)).body
      .data;
    await http(null, 'get', `elections/${e.id}/results`).expect(404);
    await stage('PUBLISHED');
    const results = (await http(null, 'get', `elections/${e.id}/results?lang=en`).expect(200)).body
      .data;
    expect(results).toHaveLength(1);
    expect(results[0].targetName).toBe('Election team');
    expect(JSON.stringify(results)).not.toContain('private');
    expect(JSON.stringify(results)).not.toContain(owner);
    expect(
      (await http(admin, 'get', `election-nominations/${n.id}/reviews`).expect(200)).body.data,
    ).toHaveLength(2);
    await db.client.team.update({ where: { id: team }, data: { status: 'DRAFT' } });
    expect((await http(null, 'get', `elections/${e.id}/results`).expect(200)).body.data).toEqual(
      [],
    );
    await db.client.$transaction((tx) => deleteCommunityAccount(tx, peer));
    expect(
      (
        await db.client.electionPeerReview.findFirstOrThrow({
          where: { nominationId: n.id, role: 'PEER' },
        })
      ).comment,
    ).toBe('已注销用户');
    await stage('OFFLINE');
    await http(null, 'get', 'elections/' + e.id).expect(404);
    await db.client.featureFlag.update({ where: { key: 'yearbook' }, data: { enabled: false } });
    await http(null, 'get', 'elections').expect(403);
  }, 30000);
});
