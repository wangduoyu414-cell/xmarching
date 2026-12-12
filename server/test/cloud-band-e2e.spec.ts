import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Sessions } from '../src/domain/auth/sessions';
import { CloudBand } from '../src/domain/courses/cloud-band';
import { Db } from '../src/infra/prisma';
import { Providers } from '../src/infra/providers';
import { cloudCommand } from '../src/infra/cloud-band-renderer';
import { ResponseContract } from './support/openapi-contract';
describe('cloud-band contribution, private real mix and withdrawal', () => {
  let app: INestApplication,
    db: Db,
    service: CloudBand,
    worker: () => Promise<void>,
    contract: ResponseContract;
  const teacher = ulid(),
    student = ulid(),
    observer = ulid(),
    outsider = ulid(),
    admin = ulid(),
    role = ulid(),
    team = ulid(),
    challenge = ulid(),
    file = ulid(),
    run = ulid(),
    cookies: Record<string, string[]> = {},
    flags = new Map<string, boolean | undefined>();
  const key = 'cloud-band-test/' + run + '.m4a';
  function http(
    actor: string,
    method: 'get' | 'post' | 'patch',
    path: string,
    body?: object,
    idem = randomUUID(),
  ) {
    const url = (actor === admin ? '/api/admin/v1/' : '/api/v1/') + path;
    const r = request(app.getHttpServer())
      [method](url)
      .set('Cookie', cookies[actor] ?? [])
      .set({
        Origin: actor === admin ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': actor === admin ? 'xmarching-admin' : 'xmarching-web',
        'Idempotency-Key': idem,
        'User-Agent': run,
      });
    if (body) r.send(body);
    return r.expect((res) => {
      if (res.status < 300 && !path.endsWith('/media'))
        contract.assert(method, url.split('?')[0], res);
    });
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    service = app.get(CloudBand);
    worker = service.process.bind(service);
    jest.spyOn(service, 'process').mockResolvedValue();
    for (const f of ['learning', 'cloudBand']) {
      flags.set(f, (await db.client.featureFlag.findUnique({ where: { key: f } }))?.enabled);
      await db.client.featureFlag.upsert({
        where: { key: f },
        create: { key: f, enabled: true },
        update: { enabled: true },
      });
    }
    await db.client.admin.create({
      data: {
        id: admin,
        username: run,
        displayName: 'Cloud test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: role,
        code: run,
        name: 'Cloud test',
        builtIn: false,
        permissions: ['ecosystem_learning:read', 'ecosystem_learning:write'],
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    for (const id of [teacher, student, observer, outsider])
      await db.client.user.create({
        data: {
          id,
          nickname: id === student ? '未成年测试' : '云乐团测试',
          locale: 'zh-CN',
          status: 'ACTIVE',
          isMinor: id === student,
          birthDate: new Date(id === student ? '2014-01-01' : '1990-01-01'),
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
    await db.client.team.create({
      data: {
        id: team,
        slug: run.toLowerCase(),
        name: { 'zh-CN': '测试团' },
        country: 'CN',
        city: {},
        type: 'COMMUNITY',
        socials: [],
        status: 'DRAFT',
      },
    });
    for (const member of [student, observer])
      await db.client.teamMember.create({
        data: {
          id: ulid(),
          teamId: team,
          userId: member,
          role: 'MEMBER',
          status: 'CONFIRMED',
          joinMethod: 'INVITED',
        },
      });
    await db.client.scopeRole.create({
      data: {
        id: ulid(),
        userId: teacher,
        scopeId: team,
        scopeType: 'TEAM',
        role: 'TEAM_COACH',
        status: 'ACTIVE',
        assignedBy: admin,
      },
    });
    await db.client.challenge.create({
      data: {
        id: challenge,
        title: '云乐团测试',
        kind: 'CLOUD_BAND',
        rules: '私密试奏',
        bpm: 120,
        scopeType: 'TEAM',
        scopeId: team,
        startAt: new Date(Date.now() - 60000),
        endAt: new Date(Date.now() + 3600000),
        status: 'OPEN',
      },
    });
    const dir = await mkdtemp(join(tmpdir(), 'cloud-band-e2e-'));
    try {
      const path = join(dir, 'source.m4a');
      await cloudCommand('ffmpeg', [
        '-v',
        'error',
        '-y',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=1',
        '-c:a',
        'aac',
        path,
      ]);
      const bytes = await readFile(path);
      await app.get(Providers).storage.putObject('PRIVATE', key, bytes, 'audio/mp4');
      await db.client.file.create({
        data: {
          id: file,
          objectKey: key,
          purpose: 'CLOUD_BAND_MEDIA',
          bucket: 'PRIVATE',
          mime: 'audio/mp4',
          size: bytes.length,
          originalName: 'private.m4a',
          ownerId: student,
          ownerType: 'USER',
          status: 'READY',
          readyAt: new Date(),
        },
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
    await app.init();
    contract = new ResponseContract(document(app));
    for (const id of [teacher, student, observer, outsider, admin]) {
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
        run,
      );
    }
  }, 60000);
  afterAll(async () => {
    try {
      const mixes = await db.client.cloudBandMix.findMany({ where: { challengeId: challenge } });
      for (const m of mixes)
        await app.get(Providers).storage.deleteObject('PRIVATE', 'cloud-band/' + m.id + '.mp4');
      await app.get(Providers).storage.deleteObject('PRIVATE', key);
      await db.client.cloudBandMix.deleteMany({ where: { challengeId: challenge } });
      await db.client.cloudBandTrack.deleteMany({ where: { challengeId: challenge } });
      await db.client.file.deleteMany({ where: { id: file } });
      await db.client.challenge.deleteMany({ where: { id: challenge } });
      await db.client.teamMember.deleteMany({ where: { teamId: team } });
      await db.client.scopeRole.deleteMany({ where: { scopeId: team } });
      await db.client.team.deleteMany({ where: { id: team } });
      await db.client.userSession.deleteMany({
        where: { userId: { in: [teacher, student, observer, outsider] } },
      });
      await db.client.user.deleteMany({
        where: { id: { in: [teacher, student, observer, outsider] } },
      });
      await db.client.auditLog.deleteMany({ where: { ua: run } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.adminRole.deleteMany({ where: { roleId: role } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      for (const [f, v] of flags)
        if (v === undefined) await db.client.featureFlag.deleteMany({ where: { key: f } });
        else await db.client.featureFlag.update({ where: { key: f }, data: { enabled: v } });
    } finally {
      await app?.close();
    }
  });
  it('keeps media private, renders once, rechecks access, and invalidates old output on withdrawal', async () => {
    const input = {
        challengeId: challenge,
        fileId: file,
        rightsConfirmed: true,
        note: '原文，保留。',
        suggestedOffsetMs: -200,
      },
      idem = randomUUID();
    await http(student, 'get', 'files/' + file + '/url').expect(404);
    await http(outsider, 'post', 'cloud-band-tracks', input).expect(403);
    await http(student, 'post', 'cloud-band-tracks', { ...input, rightsConfirmed: false }).expect(
      403,
    );
    for (const suggestedOffsetMs of [5001, -5001, 0.2]) {
      await http(student, 'post', 'cloud-band-tracks', { ...input, suggestedOffsetMs }).expect(400);
    }
    const t = (await http(student, 'post', 'cloud-band-tracks', input, idem).expect(200)).body.data;
    expect(
      (await http(student, 'post', 'cloud-band-tracks', input, idem).expect(200)).body.data.id,
    ).toBe(t.id);
    expect(t.displayName).toBe('未**');
    expect(t.note).toBe(input.note);
    expect(t.suggestedOffsetMs).toBe(-200);
    expect(t.offsetMs).toBe(0);
    expect(t.fileId).toBeUndefined();
    await http(outsider, 'get', 'cloud-band-tracks/' + t.id + '/media').expect(403);
    await http(student, 'patch', 'cloud-band-tracks/' + t.id, {
      version: 1,
      status: 'SELECTED',
    }).expect(403);
    const selected = (
      await http(teacher, 'patch', 'cloud-band-tracks/' + t.id, {
        version: 1,
        status: 'SELECTED',
        offsetMs: 0,
        gain: 1,
      }).expect(200)
    ).body.data;
    await http(teacher, 'patch', 'cloud-band-tracks/' + t.id, { version: 1, gain: 1 }).expect(409);
    const render = { challengeId: challenge, durationSeconds: 1 },
      mixKey = randomUUID();
    const m = (await http(teacher, 'post', 'cloud-band-mixes', render, mixKey).expect(200)).body
      .data;
    expect(
      (await http(teacher, 'post', 'cloud-band-mixes', render, mixKey).expect(200)).body.data.id,
    ).toBe(m.id);
    await worker();
    expect(
      (await http(teacher, 'get', 'cloud-band-mixes/' + m.id).expect(200)).body.data.status,
    ).toBe('READY');
    await http(student, 'post', 'cloud-band-mixes', render).expect(403);
    const read = 'cloud-band-mixes/' + m.id;
    for (const [actor, canManage, canViewMixes] of [
      [teacher, true, true],
      [student, false, true],
      [observer, false, false],
    ] as const) {
      expect(
        (await http(actor, 'get', 'cloud-band-access/' + challenge).expect(200)).body.data,
      ).toMatchObject({
        canManage,
        canViewMixes,
        canSubmit: actor === observer,
        maxDurationSeconds: expect.any(Number),
      });
      const list = (
        await http(actor, 'get', 'cloud-band-mixes?challengeId=' + challenge).expect(200)
      ).body.data;
      expect(list.total).toBe(canViewMixes ? 1 : 0);
    }
    for (const actor of [observer, outsider]) {
      await http(actor, 'get', read).expect(403);
      await http(actor, 'get', read + '/media').expect(403);
    }
    await http(student, 'get', read).expect(200);
    await http(student, 'get', read + '/media')
      .set('Range', 'bytes=0-31')
      .expect(206);

    const media = await http(teacher, 'get', 'cloud-band-mixes/' + m.id + '/media')
      .set('Range', 'bytes=0-31')
      .expect(206);
    expect(media.headers['content-range']).toMatch(/^bytes 0-31\//);
    expect(media.headers['cache-control']).toContain('no-store');
    expect(media.body.length).toBe(32);
    await http(admin, 'get', 'cloud-band-tracks?challengeId=' + challenge).expect(200);
    const queued = (await http(teacher, 'post', 'cloud-band-mixes', render).expect(200)).body.data;
    await db.client.scopeRole.updateMany({
      where: { userId: teacher, scopeId: team },
      data: { status: 'REVOKED' },
    });
    await http(teacher, 'post', 'cloud-band-mixes', render, mixKey).expect(403);
    await worker();
    expect(
      (await db.client.cloudBandMix.findUniqueOrThrow({ where: { id: queued.id } })).status,
    ).toBe('CANCELLED');
    await http(student, 'post', 'cloud-band-tracks/' + t.id + '/withdraw', {
      version: selected.version,
    }).expect(200);
    await http(student, 'get', read + '/media').expect(403);
    await http(admin, 'get', 'cloud-band-mixes/' + m.id + '/media').expect(404);
    await http(student, 'get', 'cloud-band-tracks/' + t.id + '/media').expect(404);
    await db.client.featureFlag.update({ where: { key: 'cloudBand' }, data: { enabled: false } });
    await http(student, 'get', 'cloud-band-tracks?challengeId=' + challenge).expect(403);
    await worker();
    expect(
      await app.get(Providers).storage.headObject('PRIVATE', 'cloud-band/' + m.id + '.mp4'),
    ).toBeNull();
  }, 90000);
});
