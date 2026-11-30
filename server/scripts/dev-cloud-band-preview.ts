import 'reflect-metadata';
import 'dotenv/config';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Providers } from '../src/infra/providers';
import { CloudBand } from '../src/domain/courses/cloud-band';
import { cloudCommand } from '../src/infra/cloud-band-renderer';
import { demoId } from '../prisma/seed/demo-assets';
import { assertLocalPreview } from './dev-learning-preview';
async function main() {
  assertLocalPreview();
  const app = await createApp(),
    db = app.get(Db).client,
    service = app.get(CloudBand),
    challengeId = demoId('cloud-band:challenge'),
    teamId = demoId('identity:team'),
    teacher = demoId('user:approved');
  const p = (id: string) => ({ typ: 'user' as const, id, sessionId: '', permissions: [] });
  const actor = { adminId: teacher, ip: '127.0.0.1', ua: 'dev-cloud-band-preview' };
  let dir: string | undefined;
  try {
    // Once created, preserve operator edits, withdrawal, expiry and feature settings on rerun.
    if (await db.challenge.findUnique({ where: { id: challengeId } }))
      return { challengeId, created: false };
    const members = [demoId('user:minor'), demoId('teacher-preview:brass')];
    for (const userId of members)
      if (
        !(await db.teamMember.count({
          where: { teamId, userId, status: 'CONFIRMED', graduatedAt: null },
        }))
      )
        throw Error('Run existing local teacher preview first');
    if (!(await db.featureFlag.findUnique({ where: { key: 'learning' } }))?.enabled)
      throw Error('Enable local learning preview first');
    await db.featureFlag.update({
      where: { key: 'cloudBand' },
      data: { enabled: true, version: { increment: 1 } },
    });
    await db.challenge.create({
      data: {
        id: challengeId,
        title: '云乐团合奏（本机合成音演示）',
        kind: 'CLOUD_BAND',
        scopeType: 'TEAM',
        scopeId: teamId,
        rules: '使用程序生成的色块和正弦音验证分轨与合成，不是真人录音；成片只供负责人审看。',
        startAt: new Date(Date.now() - 60000),
        endAt: new Date(Date.now() + 30 * 86400000),
        status: 'OPEN',
      },
    });
    dir = await mkdtemp(join(tmpdir(), 'cloud-band-demo-'));
    for (const [i, userId] of members.entries()) {
      const fileId = demoId('cloud-band:file:' + i),
        path = join(dir, i + '.mp4'),
        objectKey = 'demo/cloud-band/' + fileId + '.mp4';
      await cloudCommand('ffmpeg', [
        '-v',
        'error',
        '-y',
        '-f',
        'lavfi',
        '-i',
        `color=c=${i ? 'green' : 'blue'}:s=320x180:r=25:d=3`,
        '-f',
        'lavfi',
        '-i',
        `sine=frequency=${i ? 660 : 440}:duration=3`,
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-shortest',
        path,
      ]);
      const bytes = await readFile(path);
      await app.get(Providers).storage.putObject('PRIVATE', objectKey, bytes, 'video/mp4');
      await db.file.create({
        data: {
          id: fileId,
          objectKey,
          purpose: 'CLOUD_BAND_MEDIA',
          bucket: 'PRIVATE',
          mime: 'video/mp4',
          size: bytes.length,
          originalName: '程序生成的合奏演示.mp4',
          ownerType: 'USER',
          ownerId: userId,
          status: 'READY',
          readyAt: new Date(),
        },
      });
      const track = await service.submit(
        p(userId),
        challengeId,
        {
          challengeId,
          fileId,
          rightsConfirmed: true,
          note: '程序生成的色块与正弦音，不是真人录音',
        },
        actor,
      );
      await service.update(
        p(teacher),
        track.id,
        { version: track.version, status: 'SELECTED', offsetMs: i ? 100 : 0, gain: 1 },
        actor,
      );
    }
    const mix = await service.createMix(
      p(teacher),
      challengeId,
      { challengeId, durationSeconds: 3 },
      actor,
    );
    await service.process();
    return {
      challengeId,
      teamId,
      created: true,
      mix: await service.mix(p(teacher), mix.id),
      tracks: await db.cloudBandTrack.count({ where: { challengeId } }),
      migrationCount:
        await db.$queryRaw`SELECT COUNT(*) AS count FROM _prisma_migrations WHERE finished_at IS NOT NULL`,
    };
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true });
    await app.close();
  }
}
main()
  .then((r) =>
    process.stdout.write(
      JSON.stringify(r, (_, v) => (typeof v === 'bigint' ? Number(v) : v)) + '\n',
    ),
  )
  .catch((error: unknown) => {
    process.stderr.write((error instanceof Error ? error.message : 'Preview failed') + '\n');
    process.exitCode = 1;
  });
