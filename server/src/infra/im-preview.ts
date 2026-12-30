import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { PDFDocument, PDFName, StandardFonts, rgb } from 'pdf-lib';
import { BizException } from '../common/errors/biz.exception';
import { Providers } from './providers';
import { cloudCommand } from './cloud-band-renderer';
import { sniffFile } from '../domain/files/sniff';
const limit = 32 * 1024 * 1024;
type Preview = { token: string; key: string; data: Buffer; mime: string; expiresAt: number };
/** Short-lived derivatives only: no original URL, persistent copy or extra upload purpose. */
@Injectable()
export class ImPreview {
  private readonly items = new Map<string, Preview>();
  private rendering = false;
  constructor(private readonly providers: Providers) {}
  async prepare(
    key: string,
    file: { objectKey: string; mime: string },
    mark: string,
    deadline: number,
  ) {
    for (const [token, value] of this.items)
      if (value.expiresAt <= Date.now()) this.items.delete(token);
    const cached = [...this.items.values()].find((v) => v.key === key);
    if (cached) return cached;
    if (this.rendering || this.cachedBytes() >= limit || this.items.size >= 128)
      throw new BizException('UPSTREAM_UNAVAILABLE', 503, { reason: 'PREVIEW_BUSY' });
    this.rendering = true;
    try {
      const head = await this.providers.storage.headObject('PRIVATE', file.objectKey);
      if (!head || head.size < 1 || head.size > 50 * 1024 * 1024)
        throw new BizException('FILE_TYPE_NOT_ALLOWED');
      const bytes = await this.providers.storage.readRange(
        'PRIVATE',
        file.objectKey,
        0,
        head.size - 1,
        head.etag,
      );
      const output = await renderImPreview(bytes, file.mime, mark);
      if (output.data.length > limit) throw new BizException('FILE_TOO_LARGE');
      if (this.cachedBytes() + output.data.length > limit)
        throw new BizException('UPSTREAM_UNAVAILABLE', 503, { reason: 'PREVIEW_BUSY' });
      const result = {
        ...output,
        key,
        token: randomBytes(24).toString('hex'),
        expiresAt: Math.min(Date.now() + 60000, deadline),
      };
      if (result.expiresAt <= Date.now()) throw new BizException('NOT_FOUND');
      const { token, expiresAt } = result;
      this.items.set(token, result);
      setTimeout(() => this.items.delete(token), Math.max(1, expiresAt - Date.now())).unref();
      return result;
    } finally {
      this.rendering = false;
    }
  }
  private cachedBytes() {
    let bytes = 0;
    for (const preview of this.items.values()) bytes += preview.data.length;
    return bytes;
  }
  get(token: string, key: string) {
    const item = this.items.get(token);
    if (!item || item.key !== key || item.expiresAt <= Date.now())
      throw new BizException('NOT_FOUND');
    return item;
  }
}
export async function renderImPreview(bytes: Buffer, mime: string, mark: string) {
  if (!/^[A-Z0-9 :_-]{0,120}$/.test(mark) || !sniffFile(bytes, mime))
    throw new BizException('FILE_TYPE_NOT_ALLOWED');
  if (['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
    const image = sharp(bytes, { limitInputPixels: 25000000 })
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true });
    const normalized = await image.png().toBuffer(),
      info = await sharp(normalized).metadata();
    const width = info.width!,
      height = info.height!;
    const overlay = Buffer.from(
      `<svg width="${width}" height="${height}"><rect x="0" y="${Math.max(0, height - 40)}" width="${width}" height="40" fill="black" fill-opacity="0.65"/><text x="8" y="${Math.max(12, height - 14)}" fill="white" font-family="sans-serif" font-size="${Math.max(6, Math.min(16, (width / Math.max(1, mark.length)) * 1.5))}">${mark}</text></svg>`,
    );
    return {
      data: await sharp(normalized)
        .composite(mark ? [{ input: overlay }] : [])
        .png()
        .toBuffer(),
      mime: 'image/png',
    };
  }
  if (mime === 'application/pdf') {
    const source = await PDFDocument.load(bytes, { ignoreEncryption: false });
    if (source.getPageCount() < 1 || source.getPageCount() > 100)
      throw new BizException('FILE_TYPE_NOT_ALLOWED');
    const doc = await PDFDocument.create(),
      font = await doc.embedFont(StandardFonts.Helvetica);
    for (const page of await doc.copyPages(source, source.getPageIndices())) {
      page.node.delete(PDFName.of('AA'));
      page.node.delete(PDFName.of('Annots'));
      doc.addPage(page);
      const { width, height } = page.getSize();
      if (mark) {
        const size = Math.max(2, Math.min(12, (width - 20) / font.widthOfTextAtSize(mark, 1)));
        page.drawText(mark, {
          x: 10,
          y: height / 2,
          size,
          font,
          color: rgb(0.4, 0.4, 0.4),
          opacity: 0.6,
        });
        page.drawText(mark, { x: 10, y: 10, size, font, color: rgb(0.3, 0.3, 0.3) });
      }
    }
    return { data: Buffer.from(await doc.save()), mime: 'application/pdf' };
  }
  if (!mime.startsWith('video/') && !mime.startsWith('audio/'))
    throw new BizException('FILE_TYPE_NOT_ALLOWED');
  const dir = await mkdtemp(join(tmpdir(), 'xm-im-preview-'));
  const safe = [
    '-protocol_whitelist',
    'file,pipe',
    '-format_whitelist',
    'mov,mp3,wav,matroska,webm,aac',
    '-probesize',
    '2097152',
    '-analyzeduration',
    '5000000',
  ];
  try {
    const input = join(dir, 'source'),
      output = join(dir, 'preview.mp4'),
      text = join(dir, 'mark.txt');
    await writeFile(input, bytes, { mode: 0o600 });
    await writeFile(text, mark, { mode: 0o600 });
    const metadata = JSON.parse(
      (
        await cloudCommand(
          'ffprobe',
          [
            '-v',
            'error',
            ...safe,
            '-show_entries',
            'stream=codec_type,width,height:format=duration',
            '-of',
            'json=compact=1',
            input,
          ],
          10000,
        )
      ).stdout,
    ) as {
      streams: { codec_type: string; width?: number; height?: number }[];
      format: { duration?: string };
    };
    const video = metadata.streams.find((s) => s.codec_type === 'video'),
      audio = metadata.streams.some((s) => s.codec_type === 'audio'),
      duration = Number(metadata.format.duration);
    if (
      !Number.isFinite(duration) ||
      duration <= 0 ||
      duration > 600 ||
      (!video && !audio) ||
      (video && ((video.width ?? 0) > 3840 || (video.height ?? 0) > 3840))
    )
      throw new BizException('FILE_TYPE_NOT_ALLOWED');
    const label = mark
      ? `,drawtext=textfile='mark.txt':fontcolor=white:fontsize=14:box=1:boxcolor=black@0.7:boxborderw=5:x=10:y=h-th-10`
      : '';
    const [width, height] =
      video && (video.height ?? 0) > (video.width ?? 0) ? [360, 640] : [640, 360];
    const filter = video
      ? `fps=15,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1${label}`
      : `color=c=black:s=640x360:r=10:d=${duration}${label}`;
    await cloudCommand(
      'ffmpeg',
      [
        '-nostdin',
        '-v',
        'error',
        '-y',
        '-threads',
        '2',
        ...safe,
        '-i',
        input,
        '-filter_complex_threads',
        '1',
        '-filter_complex',
        `${video ? '[0:v:0]' : ''}${filter}[v]`,
        '-map',
        '[v]',
        ...(audio ? ['-map', '0:a:0'] : []),
        '-t',
        String(duration),
        '-map_metadata',
        '-1',
        '-c:v',
        'libx264',
        '-threads:v',
        '2',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        '-b:v',
        '250k',
        '-c:a',
        'aac',
        '-b:a',
        '64k',
        '-movflags',
        '+faststart',
        '-fs',
        String(limit),
        output,
      ],
      45000,
      dir,
    );
    const result = await readFile(output);
    const check = JSON.parse(
      (
        await cloudCommand(
          'ffprobe',
          ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json=compact=1', output],
          10000,
        )
      ).stdout,
    ) as { format: { duration?: string } };
    if (
      result.length > limit ||
      !Number.isFinite(Number(check.format.duration)) ||
      Math.abs(Number(check.format.duration) - duration) > 0.3
    )
      throw new BizException('FILE_TOO_LARGE');
    return { data: result, mime: 'video/mp4' };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
