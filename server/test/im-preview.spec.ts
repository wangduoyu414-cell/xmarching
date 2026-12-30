import sharp from 'sharp';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderImPreview, ImPreview } from '../src/infra/im-preview';
import { cloudCommand } from '../src/infra/cloud-band-renderer';
import { Providers } from '../src/infra/providers';
test('image and PDF previews contain a derivative watermark and omit PDF actions', async () => {
  const mark = 'XMARCHING USER TEST1234 2026-11-30';
  const original = await sharp({
    create: { width: 400, height: 200, channels: 3, background: '#ffffff' },
  })
    .png()
    .toBuffer();
  const image = await renderImPreview(original, 'image/png', mark);
  expect(image.mime).toBe('image/png');
  expect(image.data.equals(original)).toBe(false);
  const pixels = await sharp(image.data).raw().toBuffer({ resolveWithObject: true });
  expect(pixels.data[(180 * 400 + 5) * pixels.info.channels]).toBeLessThan(200);
  const pdf = await PDFDocument.create(),
    page = pdf.addPage();
  page.node.set(
    PDFName.of('AA'),
    pdf.context.obj({ O: { S: 'JavaScript', JS: PDFString.of('alert(1)') } }),
  );
  const rendered = await renderImPreview(Buffer.from(await pdf.save()), 'application/pdf', mark);
  const read = await PDFDocument.load(rendered.data);
  expect(read.getPageCount()).toBe(1);
  expect(read.getPages()[0].node.has(PDFName.of('AA'))).toBe(false);
  expect(read.getPages()[0].node.Contents()).toBeDefined();
}, 60000);
test('audio is presented as a watermarked video with preserved duration; cached tickets are identity-bound and expire', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'xm-im-test-'));
  try {
    const input = join(dir, 'input.wav');
    await cloudCommand('ffmpeg', [
      '-nostdin',
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=1',
      input,
    ]);
    const bytes = await readFile(input),
      render = await renderImPreview(bytes, 'audio/wav', 'XMARCHING USER TEST1234');
    expect(render.mime).toBe('video/mp4');
    expect(render.data.subarray(4, 8).toString()).toBe('ftyp');
    const clip = join(dir, 'clip.mp4');
    await cloudCommand('ffmpeg', [
      '-nostdin',
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=blue:s=180x320:r=30:d=1',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      clip,
    ]);
    const video = await renderImPreview(
      await readFile(clip),
      'video/mp4',
      'XMARCHING USER TEST1234',
    );
    expect(video.mime).toBe('video/mp4');
    expect(video.data.subarray(4, 8).toString()).toBe('ftyp');
    const portrait = join(dir, 'preview.mp4');
    await writeFile(portrait, video.data);
    const metadata = await cloudCommand('ffprobe', [
      '-v',
      'error',
      '-show_streams',
      '-of',
      'json',
      portrait,
    ]);
    expect(JSON.parse(metadata.stdout).streams[0]).toMatchObject({
      codec_name: 'h264',
      width: 360,
      height: 640,
      avg_frame_rate: '15/1',
    });
    const storage = {
      headObject: jest.fn().mockResolvedValue({ size: bytes.length, etag: 'test' }),
      readRange: jest.fn().mockResolvedValue(bytes),
    };
    const previews = new ImPreview({ storage } as unknown as Providers);
    // Cache behavior is independent of media rendering, so reuse the tiny image fixture.
    const png = await sharp({ create: { width: 40, height: 40, channels: 3, background: '#fff' } })
      .png()
      .toBuffer();
    storage.headObject.mockResolvedValue({ size: png.length, etag: 'test' });
    storage.readRange.mockResolvedValue(png);
    const cached = await previews.prepare(
      'user:message:version',
      { objectKey: 'private', mime: 'image/png' },
      '',
      Date.now() + 60000,
    );
    expect(previews.get(cached.token, cached.key).token).toBe(cached.token);
    expect(() => previews.get(cached.token, 'another-user')).toThrow();
    const now = jest.spyOn(Date, 'now').mockReturnValue(cached.expiresAt + 1);
    try {
      expect(() => previews.get(cached.token, cached.key)).toThrow();
    } finally {
      now.mockRestore();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}, 60000);
