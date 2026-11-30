import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Env } from '../src/config/env';
import { Db } from '../src/infra/prisma';
import { Providers } from '../src/infra/providers';
import { Jobs } from '../src/jobs/jobs';
import { AliyunSafety } from '../src/infra/aliyun-safety';
import { validateContentSafety } from '../src/config/content-safety';
describe('durable content moderation tasks with simulated supplier responses', () => {
  let app: INestApplication, db: Db, service: AliyunSafety;
  const run = ulid(),
    owner = ulid(),
    image = ulid(),
    video = ulid(),
    audio = ulid(),
    taskIds = new Set<string>();
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    const config: Record<string, string> = {
      CONTENT_SAFETY_MODE: 'ALIYUN',
      SAFETY_ACCESS_KEY_ID: 'test',
      SAFETY_ACCESS_KEY_SECRET: 'test',
      NODE_ENV: 'test',
    };
    validateContentSafety(config, []);
    service = new AliyunSafety(
      { get: (k: string) => config[k] ?? '' } as unknown as Env,
      db,
      app.get(Providers),
      app.get(Jobs),
    );
    jest
      .spyOn(app.get(Providers).storage, 'signGetUrl')
      .mockResolvedValue('https://private-media.example.invalid/temporary');
    for (const [id, mime] of [
      [image, 'image/png'],
      [video, 'video/quicktime'],
      [audio, 'audio/mp4'],
    ])
      await db.client.file.create({
        data: {
          id,
          ownerId: owner,
          ownerType: 'USER',
          bucket: 'PRIVATE',
          purpose: 'IM_MEDIA',
          objectKey: 'tests/safety/' + id,
          mime,
          size: 100,
          originalName: 'test',
          status: 'READY',
        },
      });
  });
  afterAll(async () => {
    try {
      await db.client.contentSafetyTask.deleteMany({ where: { id: { in: [...taskIds] } } });
      await db.client.file.deleteMany({ where: { id: { in: [image, video, audio] } } });
    } finally {
      await app?.close();
    }
  });
  test('saves vendor tasks once, waits, polls, blocks risks, and preserves failures for manual review', async () => {
    let videoQueries = 0;
    const calls = jest
      .spyOn(service, 'request')
      .mockImplementation(async (kind, _service, params, query) => {
        if (params.dataId) taskIds.add(params.dataId);
        if (kind === 'VIDEO' && !query) return { code: 200, data: { taskId: 'video-vendor-task' } };
        if (kind === 'AUDIO' && !query) return { code: 200, data: { taskId: 'audio-vendor-task' } };
        if (kind === 'VIDEO' && query) {
          expect(params.taskId).toBe('video-vendor-task');
          return ++videoQueries === 1 ? { code: 280 } : { code: 200, data: { riskLevel: 'high' } };
        }
        return { code: 200, data: { riskLevel: 'none' } };
      });
    const input = {
      requestId: run,
      text: '示例正文',
      imageIds: [image],
      attachments: [{ fileId: video, kind: 'VIDEO' }],
    };
    expect(await service.inspect(input)).toMatchObject({
      provider: 'ALIYUN',
      verdict: 'REVIEW',
      pending: true,
    });
    expect(calls).toHaveBeenCalledTimes(3);
    expect((await service.inspect(input)).pending).toBe(true);
    expect(calls).toHaveBeenCalledTimes(3);
    await db.client.contentSafetyTask.updateMany({
      where: { fileId: video },
      data: { updatedAt: new Date(Date.now() - 31000) },
    });
    expect((await service.inspect(input)).pending).toBe(true);
    await db.client.contentSafetyTask.updateMany({
      where: { fileId: video },
      data: { updatedAt: new Date(Date.now() - 31000) },
    });
    expect((await service.inspect(input)).verdict).toBe('BLOCK');
    expect(calls.mock.calls.filter((c) => c[0] === 'VIDEO' && !c[3])).toHaveLength(1);
    const audioInput = {
      requestId: run + ':audio',
      text: '',
      imageIds: [],
      attachments: [{ fileId: audio, kind: 'AUDIO' }],
    };
    expect((await service.inspect(audioInput)).pending).toBe(true);
    await db.client.contentSafetyTask.updateMany({
      where: { fileId: audio },
      data: { updatedAt: new Date(Date.now() - 31000) },
    });
    expect((await service.inspect(audioInput)).verdict).toBe('PASS');
    calls.mockImplementation(async (_kind, _service, params) => {
      taskIds.add(params.dataId);
      throw Error('uncertain creation: not safe to repeat');
    });
    const failed = { requestId: run + ':failed', text: '必须人工核对', imageIds: [] };
    const count = calls.mock.calls.length;
    expect((await service.inspect(failed)).verdict).toBe('REVIEW');
    expect((await service.inspect(failed)).verdict).toBe('REVIEW');
    expect(calls).toHaveBeenCalledTimes(count + 1);
    expect((await service.inspect({ ...failed, text: 'a'.repeat(4001) })).reason).toBe(
      'MANUAL_LONG_CONTENT',
    );
    expect(calls).toHaveBeenCalledTimes(count + 1);
    await db.client.file.update({ where: { id: video }, data: { status: 'DELETED' } });
    expect((await service.inspect(input)).verdict).toBe('REVIEW');
  });
});
