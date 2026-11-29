import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Sessions } from '../src/domain/auth/sessions';
import { Assessments } from '../src/domain/courses/assessments';
import { Db } from '../src/infra/prisma';
import { Providers } from '../src/infra/providers';
import { pendingObjectKey } from '../src/domain/files/files';
import { FeatureFlag, PolicySetting, Prisma } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';
describe('private device assessments and current consent', () => {
  let app: INestApplication,
    db: Db,
    contract: ResponseContract,
    flag: FeatureFlag | null,
    oldAudio: PolicySetting | null,
    cleanup: () => Promise<void>;
  const admin = ulid(),
    role = ulid(),
    student = ulid(),
    child = ulid(),
    outsider = ulid(),
    users = [student, child, outsider],
    course = ulid(),
    lesson = ulid(),
    binding = ulid(),
    consent = ulid(),
    rule = ulid(),
    files: string[] = [],
    cookies: Record<string, string[]> = {},
    ua = 'assessment-' + admin;
  function http(
    who: string,
    method: 'get' | 'post' | 'patch' | 'delete',
    path: string,
    body?: object,
    key = randomUUID(),
  ) {
    const back = who === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path,
      r = request(app.getHttpServer())
        [method](url)
        .set('Cookie', cookies[who] ?? [])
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
    contract = new ResponseContract(document(app));
    cleanup = app.get(Assessments).cleanup.bind(app.get(Assessments));
    jest.spyOn(app.get(Assessments), 'cleanup').mockResolvedValue(undefined);
    flag = await db.client.featureFlag.findUnique({ where: { key: 'learning' } });
    await db.client.featureFlag.upsert({
      where: { key: 'learning' },
      create: { key: 'learning', enabled: true },
      update: { enabled: true },
    });
    oldAudio = await db.client.policySetting.findFirst({
      where: { key: 'assessment.audio', scopeType: 'PLATFORM', scopeId: 'PLATFORM' },
    });
    await db.client.admin.create({
      data: {
        id: admin,
        username: ua,
        displayName: 'Assessment fixture',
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
        name: 'Assessment fixture',
        builtIn: false,
        permissions: ['ecosystem_learning:read'],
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
          nickname: 'Assessment fixture',
          status: 'ACTIVE',
          isMinor: id === child,
          birthDate: new Date(id === child ? '2016-01-01' : '1990-01-01'),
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
    await db.client.course.create({
      data: {
        id: course,
        slug: 'assessment-' + course.toLowerCase(),
        track: 'PERCUSSION',
        level: 'BEGINNER',
        title: { 'zh-CN': 'Assessment fixture' },
        access: 'LOGIN',
        learnAccess: 'FREE',
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    });
    await db.client.lesson.create({
      data: {
        id: lesson,
        courseId: course,
        title: { 'zh-CN': 'Eight beats' },
        video: { provider: 'MOCK', status: 'READY', videoId: ulid(), durationSec: 30 },
        durationSec: 30,
      },
    });
    await db.client.guardianBinding.create({
      data: {
        id: binding,
        childUserId: child,
        guardianUserId: student,
        relationship: 'PARENT',
        status: 'APPROVED',
        boundAt: new Date(),
      },
    });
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
    await app.init();
  });
  afterAll(async () => {
    try {
      const stored = await db.client.file.findMany({ where: { id: { in: files } } });
      for (const f of stored) {
        await app.get(Providers).storage.deleteObject(f.bucket, f.objectKey);
        await app.get(Providers).storage.deleteObject(f.bucket, pendingObjectKey(f.objectKey));
      }
      await db.client.file.deleteMany({ where: { id: { in: files } } });
      await db.client.assessment.deleteMany({ where: { userId: { in: users } } });
      await db.client.assessmentConsent.deleteMany({ where: { userId: { in: users } } });
      await db.client.checkIn.deleteMany({ where: { userId: { in: users } } });
      await db.client.stampAward.deleteMany({ where: { userId: { in: users } } });
      await db.client.activityEvent.deleteMany({ where: { userId: { in: users } } });
      await db.client.guardianRequest.deleteMany({ where: { bindingId: binding } });
      await db.client.guardianBinding.deleteMany({ where: { id: binding } });
      await db.client.lesson.deleteMany({ where: { id: lesson } });
      await db.client.course.deleteMany({ where: { id: course } });
      await db.client.userPersona.deleteMany({ where: { userId: { in: users } } });
      await db.client.consent.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      if (oldAudio)
        await db.client.policySetting.update({
          where: { id: oldAudio.id },
          data: { value: oldAudio.value as Prisma.InputJsonValue, version: oldAudio.version },
        });
      else await db.client.policySetting.deleteMany({ where: { id: rule } });
      if (flag)
        await db.client.featureFlag.update({
          where: { key: 'learning' },
          data: { enabled: flag.enabled },
        });
      else await db.client.featureFlag.deleteMany({ where: { key: 'learning' } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.auditLog.deleteMany({ where: { OR: [{ adminId: admin }, { ua }] } });
      await db.client.adminRole.deleteMany({ where: { adminId: admin } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
    } finally {
      await app?.close();
    }
  });
  test('first use and guardian consent, private results, check-in threshold, raw audio controls and withdrawal', async () => {
    const pose = {
      lessonId: lesson,
      kind: 'POSE',
      score: 95,
      metrics: [{ key: 'sampleCount', value: '120' }],
    };
    await http(student, 'post', 'assessments', pose).expect(403);
    await http(child, 'patch', 'me/assessment-consents', {
      kind: 'CAMERA',
      accepted: true,
      version: 0,
    }).expect(403);
    await db.client.guardianRequest.create({
      data: {
        id: consent,
        bindingId: binding,
        childUserId: child,
        guardianUserId: student,
        responderUserId: student,
        kind: 'CAMERA',
        summary: 'Camera only',
        status: 'APPROVED',
        expiresAt: new Date(Date.now() + 86400000),
        decidedAt: new Date(),
      },
    });
    await http(child, 'patch', 'me/assessment-consents', {
      kind: 'CAMERA',
      accepted: true,
      version: 0,
    }).expect(200);
    await http(child, 'post', 'assessments', { ...pose, score: 10 })
      .expect(200)
      .expect((r) => expect(r.body.data.checkInIds).toEqual([]));
    const camera = (
      await http(student, 'patch', 'me/assessment-consents', {
        kind: 'CAMERA',
        accepted: true,
        version: 0,
      }).expect(200)
    ).body.data.find((r: { kind: string }) => r.kind === 'CAMERA');
    const key = randomUUID(),
      result = (await http(student, 'post', 'assessments', pose, key).expect(200)).body.data;
    expect(result).toMatchObject({ source: 'CLIENT_REPORTED', score: 95, completion: 95 });
    expect(result.checkInIds).toHaveLength(1);
    expect((await http(student, 'post', 'assessments', pose, key).expect(200)).body.data.id).toBe(
      result.id,
    );
    expect(await db.client.checkIn.count({ where: { userId: student } })).toBe(1);
    expect((await db.client.checkIn.findFirstOrThrow({ where: { userId: student } })).proof).toBe(
      'SELF_REPORTED',
    );
    await http(student, 'post', 'assessments', {
      ...pose,
      metrics: [{ key: 'frames', value: '[]' }],
    }).expect(400);
    await db.client.course.update({ where: { id: course }, data: { learnAccess: 'PAID' } });
    await http(student, 'post', 'assessments', pose).expect(403);
    await db.client.course.update({ where: { id: course }, data: { learnAccess: 'FREE' } });
    await http(outsider, 'delete', 'me/assessments/' + result.id).expect(404);
    expect((await http(outsider, 'get', 'me/assessments').expect(200)).body.data.items).toEqual([]);
    const upload = {
      purpose: 'ASSESSMENT_AUDIO',
      fileName: 'eight-beats.mp3',
      contentType: 'audio/mpeg',
      size: 10,
    };
    await http(student, 'post', 'uploads/policy', upload).expect(403);
    const value = {
      kind: 'OBJECT',
      fields: [
        { key: 'enabled', value: 'true' },
        { key: 'uploadRaw', value: 'true' },
      ],
    };
    if (oldAudio)
      await db.client.policySetting.update({ where: { id: oldAudio.id }, data: { value } });
    else
      await db.client.policySetting.create({
        data: {
          id: rule,
          scopeType: 'PLATFORM',
          scopeId: 'PLATFORM',
          key: 'assessment.audio',
          value,
          updatedBy: admin,
        },
      });
    await http(child, 'patch', 'me/assessment-consents', {
      kind: 'RAW_AUDIO',
      accepted: true,
      version: 0,
    }).expect(403);
    const raw = (
      await http(student, 'patch', 'me/assessment-consents', {
        kind: 'RAW_AUDIO',
        accepted: true,
        version: 0,
      }).expect(200)
    ).body.data.find((r: { kind: string }) => r.kind === 'RAW_AUDIO');
    async function recording() {
      const bytes = Buffer.from('ID3fixture'),
        policy = (
          await http(student, 'post', 'uploads/policy', { ...upload, size: bytes.length }).expect(
            200,
          )
        ).body.data;
      files.push(policy.fileId);
      const form = new FormData();
      for (const [k, v] of Object.entries(policy.fields)) form.append(k, String(v));
      form.append(
        'file',
        new Blob([new Uint8Array(bytes)], { type: 'audio/mpeg' }),
        'eight-beats.mp3',
      );
      expect((await fetch(policy.uploadUrl, { method: 'POST', body: form })).ok).toBe(true);
      await http(student, 'post', 'uploads/' + policy.fileId + '/complete').expect(200);
      return policy.fileId;
    }
    const fileId = await recording(),
      rhythm = {
        lessonId: lesson,
        kind: 'RHYTHM',
        score: 88,
        completion: 100,
        metrics: [
          { key: 'meanOffsetMs', value: '-20' },
          { key: 'beatCount', value: '8' },
        ],
        rawFileId: fileId,
        consentId: raw.id,
      },
      audio = (await http(student, 'post', 'assessments', rhythm).expect(200)).body.data;
    await http(student, 'get', 'files/' + fileId + '/url').expect(404);
    await http(outsider, 'get', 'me/assessments/' + audio.id + '/audio').expect(404);
    await http(student, 'get', 'me/assessments/' + audio.id + '/audio').expect(200);
    const back = (await http(admin, 'get', 'assessments?lessonId=' + lesson).expect(200)).body.data
      .items;
    expect(back).toHaveLength(3);
    expect(back.every((r: object) => !('rawFileId' in r))).toBe(true);
    await db.client.assessment.update({
      where: { id: audio.id },
      data: { rawExpiresAt: new Date(Date.now() - 1000) },
    });
    await http(student, 'get', 'me/assessments/' + audio.id + '/audio').expect(404);
    await cleanup();
    expect((await db.client.file.findUniqueOrThrow({ where: { id: fileId } })).status).toBe(
      'DELETED',
    );
    const secondFile = await recording(),
      second = (
        await http(student, 'post', 'assessments', { ...rhythm, rawFileId: secondFile }).expect(200)
      ).body.data;
    await db.client.featureFlag.update({ where: { key: 'learning' }, data: { enabled: false } });
    await http(student, 'patch', 'me/assessment-consents', {
      kind: 'RAW_AUDIO',
      accepted: false,
      version: raw.version,
    }).expect(200);
    await http(student, 'get', 'me/assessments/' + second.id + '/audio').expect(403);
    expect((await db.client.file.findUniqueOrThrow({ where: { id: secondFile } })).status).toBe(
      'DELETED',
    );
    await http(student, 'patch', 'me/assessment-consents', {
      kind: 'CAMERA',
      accepted: false,
      version: camera.version,
    }).expect(200);
    await http(student, 'delete', 'me/assessments/' + result.id).expect(200);
    await db.client.featureFlag.update({ where: { key: 'learning' }, data: { enabled: true } });
    await http(student, 'post', 'assessments', pose, key).expect(403);
    await db.client.guardianBinding.update({ where: { id: binding }, data: { status: 'REVOKED' } });
    await http(child, 'post', 'assessments', pose).expect(403);
  });
});
