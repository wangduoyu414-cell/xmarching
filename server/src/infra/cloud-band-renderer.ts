import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile, statfs } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
const exec = promisify(execFile);
export type CloudRenderInput = { offsetMs: number; gain: number } & (
  { bytes: Buffer } | { size: number; load: () => Promise<Buffer> }
);
const sourceSize = (track: CloudRenderInput) =>
  'bytes' in track ? track.bytes.length : track.size;

async function writeTrack(path: string, track: CloudRenderInput) {
  const bytes = 'bytes' in track ? track.bytes : await track.load();
  if (bytes.length !== sourceSize(track)) throw new Error('CLOUD_RENDER_MEDIA_INVALID');
  await writeFile(path, bytes, { mode: 0o600 });
}
/** Production uses the distribution-maintained binaries; portable tools are development only. */
export function cloudBinary(tool: 'ffmpeg' | 'ffprobe'): string {
  if (process.env.NODE_ENV === 'production' || existsSync('/usr/bin/' + tool))
    return '/usr/bin/' + tool;
  const binary: unknown = createRequire(__filename)(tool + '-static');
  return typeof binary === 'string' ? binary : (binary as { path: string }).path;
}
export async function cloudCommand(
  tool: 'ffmpeg' | 'ffprobe',
  args: string[],
  timeout = 45000,
  cwd?: string,
) {
  return exec(cloudBinary(tool), args, {
    cwd,
    timeout,
    maxBuffer: 1024 * 1024,
    windowsHide: true,
    killSignal: 'SIGKILL',
  });
}
export async function renderCloudBand(inputs: CloudRenderInput[], duration: number) {
  if (
    !inputs.length ||
    inputs.length > 8 ||
    !Number.isInteger(duration) ||
    duration < 1 ||
    duration > 120
  )
    throw new Error('CLOUD_RENDER_LIMIT');
  for (const t of inputs)
    if (
      !Number.isSafeInteger(sourceSize(t)) ||
      sourceSize(t) < 1 ||
      sourceSize(t) > 30 * 1024 * 1024 ||
      !Number.isInteger(t.offsetMs) ||
      Math.abs(t.offsetMs) > 5000 ||
      !Number.isFinite(t.gain) ||
      t.gain < 0 ||
      t.gain > 2
    )
      throw new Error('CLOUD_RENDER_LIMIT');
  const disk = await statfs(tmpdir());
  if (disk.bavail * disk.bsize < inputs.reduce((n, i) => n + sourceSize(i), 0) + 768 * 1024 * 1024)
    throw new Error('CLOUD_RENDER_DISK_LOW');
  const dir = await mkdtemp(join(tmpdir(), 'xm-cloud-'));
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
    const [width, height] = inputs.length <= 4 ? [640, 360] : [426, 240];
    const normalized: string[] = [];
    for (const [i, input] of inputs.entries()) {
      const source = join(dir, `${i}.source`),
        target = join(dir, `${i}.mp4`);
      await writeTrack(source, input);
      const probe = await cloudCommand(
        'ffprobe',
        [
          '-v',
          'error',
          ...safe,
          '-show_entries',
          'stream=codec_type,width,height:format=duration',
          '-of',
          'json=compact=1',
          source,
        ],
        15000,
      );
      const metadata = JSON.parse(probe.stdout) as {
        streams: { codec_type: string; width?: number; height?: number }[];
        format: { duration?: string };
      };
      const video = metadata.streams.find((s) => s.codec_type === 'video'),
        audio = metadata.streams.some((s) => s.codec_type === 'audio'),
        seconds = Number(metadata.format.duration);
      if (
        (!video && !audio) ||
        (video && ((video.width ?? 0) > 3840 || (video.height ?? 0) > 3840)) ||
        !Number.isFinite(seconds) ||
        seconds <= 0 ||
        seconds > 600
      )
        throw new Error('CLOUD_RENDER_MEDIA_INVALID');
      const cut = Math.max(0, -input.offsetMs / 1000),
        delay = Math.max(0, input.offsetMs / 1000);
      const v = video
        ? `[0:v:0]trim=start=${cut},setpts=PTS-STARTPTS,fps=25,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,setsar=1,tpad=start_duration=${delay}:start_mode=add:stop_duration=${duration}:stop_mode=add,trim=duration=${duration}[v]`
        : `color=c=black:s=${width}x${height}:r=25:d=${duration}[v]`;
      const a = audio
        ? `[0:a:0]atrim=start=${cut},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume=${input.gain},adelay=${Math.round(delay * 1000)}:all=1,apad,atrim=duration=${duration}[a]`
        : `anullsrc=r=48000:cl=stereo,atrim=duration=${duration}[a]`;
      await cloudCommand('ffmpeg', [
        '-nostdin',
        '-v',
        'error',
        '-y',
        '-threads',
        '2',
        ...safe,
        '-i',
        source,
        '-filter_complex_threads',
        '1',
        '-filter_complex',
        v + ';' + a,
        '-map',
        '[v]',
        '-map',
        '[a]',
        '-t',
        String(duration),
        '-c:v',
        'libx264',
        '-threads:v',
        '2',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        '-b:v',
        '350k',
        '-c:a',
        'aac',
        '-b:a',
        '96k',
        '-fs',
        '15000000',
        target,
      ]);
      await rm(source);
      normalized.push(target);
    }
    const output = join(dir, 'mix.mp4'),
      columns = Math.ceil(Math.sqrt(inputs.length));
    const layout = inputs
      .map((_, i) => `${(i % columns) * width}_${Math.floor(i / columns) * height}`)
      .join('|');
    const videos = inputs.map((_, i) => `[${i}:v:0]`).join(''),
      audios = inputs.map((_, i) => `[${i}:a:0]`).join('');
    const filter =
      (inputs.length > 1
        ? `${videos}xstack=inputs=${inputs.length}:layout=${layout}:fill=black[v];`
        : '[0:v:0]null[v];') +
      `${audios}amix=inputs=${inputs.length}:normalize=1:duration=longest[a]`;
    await cloudCommand(
      'ffmpeg',
      [
        '-nostdin',
        '-v',
        'error',
        '-y',
        ...normalized.flatMap((path) => ['-threads', '1', '-i', path]),
        '-filter_complex_threads',
        '1',
        '-filter_complex',
        filter,
        '-map',
        '[v]',
        '-map',
        '[a]',
        '-t',
        String(duration),
        '-c:v',
        'libx264',
        '-threads:v',
        '2',
        '-preset',
        'veryfast',
        '-pix_fmt',
        'yuv420p',
        '-b:v',
        '1200k',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-movflags',
        '+faststart',
        '-fs',
        '30000000',
        output,
      ],
      120000,
    );
    const check = await cloudCommand(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_type,duration:format=duration',
        '-of',
        'json=compact=1',
        output,
      ],
      15000,
    );
    const info = JSON.parse(check.stdout) as {
      streams: { codec_type: string; duration?: string }[];
      format: { duration?: string };
    };
    if (
      !['audio', 'video'].every((type) =>
        info.streams.some((s) => s.codec_type === type && Number(s.duration) >= duration - 0.15),
      ) ||
      !Number.isFinite(Number(info.format.duration)) ||
      Math.abs(Number(info.format.duration) - duration) > 0.2
    )
      throw new Error('CLOUD_RENDER_MEDIA_INVALID');
    return await readFile(output);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
