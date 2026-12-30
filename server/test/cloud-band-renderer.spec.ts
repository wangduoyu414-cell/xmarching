import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cloudCommand, renderCloudBand } from '../src/infra/cloud-band-renderer';
describe('cloud-band bounded real media renderer', () => {
  it('rejects unsafe render limits before processing media', async () => {
    await expect(renderCloudBand([], 60)).rejects.toThrow('CLOUD_RENDER_LIMIT');
    await expect(
      renderCloudBand([{ bytes: Buffer.alloc(1), offsetMs: 5001, gain: 1 }], 1),
    ).rejects.toThrow('CLOUD_RENDER_LIMIT');
  });
  it('combines video and audio-only recordings into a timed H264/AAC grid', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cloud-render-test-'));
    try {
      const video = join(dir, 'source.mov'),
        audio = join(dir, 'source.m4a');
      await cloudCommand('ffmpeg', [
        '-v',
        'error',
        '-y',
        '-f',
        'lavfi',
        '-i',
        'color=c=blue:s=320x180:r=25:d=2',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=2',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-shortest',
        video,
      ]);
      await cloudCommand('ffmpeg', [
        '-v',
        'error',
        '-y',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=660:duration=2',
        '-c:a',
        'aac',
        audio,
      ]);
      const clip = {
        size: (await stat(video)).size,
        load: () => readFile(video),
        offsetMs: 100,
        gain: 0.8,
      };
      await expect(renderCloudBand([{ ...clip, size: clip.size + 1 }], 2)).rejects.toThrow(
        'CLOUD_RENDER_MEDIA_INVALID',
      );
      const bytes = await renderCloudBand(
        [
          clip,
          { size: (await stat(audio)).size, load: () => readFile(audio), offsetMs: -100, gain: 1 },
        ],
        2,
      );
      const output = join(dir, 'output.mp4');
      await writeFile(output, bytes);
      const probe = JSON.parse(
        (
          await cloudCommand('ffprobe', [
            '-v',
            'error',
            '-show_streams',
            '-show_format',
            '-of',
            'json',
            output,
          ])
        ).stdout,
      );
      expect(probe.streams).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ codec_name: 'h264', width: 1280, height: 360 }),
          expect.objectContaining({ codec_name: 'aac', sample_rate: '48000' }),
        ]),
      );
      expect(Number(probe.format.duration)).toBeCloseTo(2, 1);
      expect(bytes.length).toBeGreaterThan(5000);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 60000);
});
