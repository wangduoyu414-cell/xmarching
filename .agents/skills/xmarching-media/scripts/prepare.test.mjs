import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const script = fileURLToPath(new URL('./prepare.mjs', import.meta.url));
const prepare = (...args) => run(process.execPath, [script, ...args], { timeout: 180000 });
const bytes = async (source, stream) =>
  (
    await run(
      'ffmpeg',
      [
        '-v',
        'error',
        '-nostdin',
        '-i',
        source,
        '-map',
        '0:' + stream,
        '-c',
        'copy',
        '-f',
        'data',
        'pipe:1',
      ],
      { encoding: 'buffer' },
    )
  ).stdout;

test('检查与另存复用兼容音画，竖片等比缩小，批内拒绝无声合奏并保留原件', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'xm-media-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const out = join(dir, '单独上传'),
    short = join(dir, '小组.mp4'),
    tall = join(dir, '竖屏作业.mp4'),
    silent = join(dir, '静音.mp4');
  for (const path of [short, tall]) {
    const size = path === tall ? '810x1440' : '160x90';
    await run('ffmpeg', [
      '-nostdin',
      '-v',
      'error',
      '-filter_threads',
      '1',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=size=' + size + ':duration=1:rate=12',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=1',
      '-threads:v',
      '1',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-n',
      path,
    ]);
  }
  await run('ffmpeg', [
    '-nostdin',
    '-v',
    'error',
    '-i',
    short,
    '-c:v',
    'copy',
    '-an',
    '-n',
    silent,
  ]);
  const original = await readFile(short);
  assert.equal(JSON.parse((await prepare('--scene', 'lesson', short)).stdout).status, 'inspected');
  assert.equal((await readdir(dir)).length, 3);
  await assert.rejects(prepare('--scene', 'ensemble', '--output', out, silent, short), (err) => {
    assert.match(err.stderr, /合奏分轨缺少声音/);
    const data = JSON.parse(err.stdout);
    assert.equal(data.status, 'ready');
    assert.equal(data.video, 'copy');
    assert.equal(data.audio, 'copy');
    return true;
  });
  const saved = join(out, '小组.mp4');
  for (const track of ['v', 'a'])
    assert.deepEqual(await bytes(short, track), await bytes(saved, track));
  const before = await readFile(saved);
  await assert.rejects(prepare('--scene', 'show', '--output', out, short), (err) =>
    err.stderr.includes('目标文件已存在'),
  );
  assert.deepEqual(before, await readFile(saved));
  assert.deepEqual(original, await readFile(short));
  const scaled = JSON.parse((await prepare('--scene', 'assignment', '--output', out, tall)).stdout);
  assert.deepEqual(scaled.frame, [720, 1280]);
  assert.equal(scaled.fps, 12);
  assert.equal(scaled.video, 'h264');
  assert.deepEqual(await bytes(tall, 'a'), await bytes(scaled.output, 'a'));
  const low = JSON.parse(
    (await prepare('--scene', 'lesson', '--economy', '--output', join(dir, 'slow'), tall)).stdout,
  );
  assert.equal(low.economy, true);
  assert.deepEqual(low.frame, [540, 960]);
  assert.equal(low.fps, scaled.fps);
  assert.deepEqual(await bytes(tall, 'a'), await bytes(low.output, 'a'));
  assert.deepEqual((await readdir(out)).sort(), ['小组.mp4', '竖屏作业.mp4']);
});
