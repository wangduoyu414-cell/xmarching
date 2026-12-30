import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { copyFile, link, lstat, mkdir, mkdtemp, rm, stat, statfs } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { parseArgs, promisify } from 'node:util';

const run = promisify(execFile);
const profiles = {
  show: { edge: 1920, crf: 22 },
  lesson: { edge: 1920, crf: 20 },
  assignment: { edge: 1280, crf: 21 },
  ensemble: { edge: 1280, crf: 20 },
};
const controller = new AbortController();
for (const event of ['SIGTERM', 'SIGINT']) process.once(event, () => controller.abort());
const processOptions = {
  maxBuffer: 256 * 1024,
  windowsHide: true,
  killSignal: 'SIGKILL',
  signal: controller.signal,
};
const restrict = ['-protocol_whitelist', 'file', '-format_whitelist', 'mov,matroska,webm'];

async function inspect(path) {
  const { stdout } = await run(
    'ffprobe',
    [
      '-v',
      'error',
      ...restrict,
      '-show_entries',
      'stream=codec_type,codec_name,channels,sample_rate,width,height,pix_fmt,nb_frames,avg_frame_rate,bit_rate,color_transfer:stream_side_data=rotation:format=duration,size',
      '-of',
      'json',
      path,
    ],
    { ...processOptions, timeout: 120000 },
  );
  const { streams, format } = JSON.parse(stdout);
  const videos = streams.filter((s) => s.codec_type === 'video');
  const audio = streams.filter((s) => s.codec_type === 'audio');
  if (videos.length !== 1 || audio.length > 1 || streams.length !== videos.length + audio.length)
    throw new Error('含多个轨道、字幕或附加内容，请保留原件并单独核对。');
  const [video] = videos;
  const seconds = Number(format.duration),
    size = Number(format.size);
  const [a, b] = video.avg_frame_rate.split('/').map(Number);
  const fps = a / b;
  if (!(
    seconds > 0 &&
    seconds <= 7200 &&
    size > 0 &&
    fps > 0 &&
    fps <= 120 &&
    video.width > 0 &&
    video.height > 0 &&
    video.width <= 4096 &&
    video.height <= 4096
  ))
    throw new Error('时长、分辨率或帧率超出本机处理范围。');
  if (['smpte2084', 'arib-std-b67'].includes(video.color_transfer))
    throw new Error('需要保留 HDR，请单独处理。');
  const rotation = (video.side_data_list ?? []).find((s) => s.rotation != null)?.rotation ?? 0;
  if (rotation % 90 !== 0) throw new Error('画面带有非直角旋转，请先核对构图。');
  const vertical = Math.abs(rotation) % 180 === 90;
  return {
    video,
    audio: audio[0],
    seconds,
    size,
    fps,
    width: vertical ? video.height : video.width,
    height: vertical ? video.width : video.height,
  };
}

function plan(info, scene, economy) {
  const profile = economy ? { edge: 960, crf: 24 } : profiles[scene];
  const { video, audio, width, height, seconds, size } = info;
  if (scene === 'ensemble' && !audio)
    throw new Error('合奏分轨缺少声音，请选择带 AAC 音轨的原片。');
  const copySound = !audio || audio.codec_name === 'aac';
  if (audio && !copySound && (scene === 'ensemble' || audio.channels > 2))
    throw new Error('当前音频需要单独核对，请保留原始分轨。');
  const rate = Number(video.bit_rate) || (size * 8) / seconds;
  const scale = Math.max(width, height) > profile.edge;
  const copyVideo =
    !scale &&
    video.codec_name === 'h264' &&
    video.pix_fmt === 'yuv420p' &&
    rate <= (economy ? 1200000 : 2500000);
  return { ...profile, copySound, copyVideo, scale, economy };
}

function verify(before, after, plan) {
  const ratio = (item) => item.width / item.height;
  if (
    after.video.codec_name !== 'h264' ||
    after.video.pix_fmt !== 'yuv420p' ||
    Math.abs(before.seconds - after.seconds) > 0.12 ||
    Math.abs(before.fps - after.fps) > 0.25 ||
    Math.abs(ratio(after) / ratio(before) - 1) > 0.01 ||
    (before.video.nb_frames &&
      after.video.nb_frames &&
      before.video.nb_frames !== after.video.nb_frames) ||
    Math.max(after.width, after.height) > plan.edge ||
    Boolean(before.audio) !== Boolean(after.audio) ||
    (after.audio &&
      (after.audio.codec_name !== 'aac' ||
        after.audio.channels !== before.audio.channels ||
        after.audio.sample_rate !== before.audio.sample_rate))
  ) {
    throw new Error('时长、帧数、画幅或音轨复核失败，请保留原片。');
  }
}

async function encode(input, output, info, plan) {
  const { copySound, copyVideo, edge, scale, crf } = plan;
  const filter = scale
    ? [
        '-vf',
        'scale=' + edge + ':' + edge + ':force_original_aspect_ratio=decrease:force_divisible_by=2',
      ]
    : [];
  const picture = copyVideo
    ? ['-c:v', 'copy']
    : [
        ...filter,
        '-c:v',
        'libx264',
        '-threads:v',
        '1',
        '-preset',
        'veryfast',
        '-crf',
        String(crf),
        ...(plan.economy ? ['-maxrate:v', '1200k', '-bufsize:v', '2400k'] : []),
        '-pix_fmt',
        'yuv420p',
        '-g',
        String(Math.round(info.fps * 2)),
        '-fps_mode',
        'passthrough',
      ];
  const sound = copySound ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k'];
  await run(
    'ffmpeg',
    [
      '-nostdin',
      '-loglevel',
      'error',
      '-threads',
      '1',
      '-filter_threads',
      '1',
      ...restrict,
      '-i',
      input,
      '-map',
      '0:v:0',
      '-map',
      '0:a:0?',
      '-map_metadata',
      '-1',
      '-map_chapters',
      '-1',
      ...picture,
      ...sound,
      '-movflags',
      '+faststart',
      '-n',
      output,
    ],
    { ...processOptions, timeout: Math.max(600000, Math.ceil(info.seconds * 15000)) },
  );
}

async function prepare(input, scene, destination, economy) {
  const file = await lstat(input);
  if (!file.isFile() || !/\.(mp4|mov|webm)$/i.test(input))
    throw new Error('只处理明确指定的 MP4、MOV 或 WebM 普通文件。');
  const before = await inspect(input),
    mode = plan(before, scene, economy);
  const summary = {
    file: basename(input),
    scene,
    economy,
    dimensions: [before.width, before.height],
    fps: before.fps,
    seconds: before.seconds,
    sourceBytes: before.size,
    video: mode.copyVideo ? 'copy' : 'h264',
    audio: !before.audio ? 'none' : mode.copySound ? 'copy' : 'aac',
  };
  if (!destination) return { ...summary, status: 'inspected' };
  const output = join(destination, basename(input, extname(input)) + '.mp4');
  try {
    await lstat(output);
    throw new Error('目标文件已存在，请换用新目录。');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const disk = await statfs(destination);
  if (disk.bavail * disk.bsize < Math.max(2 * file.size, 256 * 1024 * 1024))
    throw new Error('可用空间不足，已跳过。');
  const dir = await mkdtemp(join(destination, '.xm-video-'));
  const temp = join(dir, 'prepared.mp4');
  try {
    await encode(input, temp, before, mode);
    let after = await inspect(temp);
    verify(before, after, mode);
    let video = summary.video;
    if (
      after.size >= before.size &&
      !mode.copyVideo &&
      !mode.scale &&
      mode.copySound &&
      before.video.codec_name === 'h264' &&
      before.video.pix_fmt === 'yuv420p'
    ) {
      await rm(temp);
      await encode(input, temp, before, { ...mode, copyVideo: true });
      after = await inspect(temp);
      verify(before, after, mode);
      video = 'copy';
    }
    const original = await stat(input);
    if (original.size !== file.size || original.mtimeMs !== file.mtimeMs)
      throw new Error('处理期间原文件已变化，请重新选择。');
    try {
      await link(temp, output);
    } catch (error) {
      if (!['ENOTSUP', 'EOPNOTSUPP', 'EPERM', 'EXDEV', 'ENOSYS'].includes(error.code)) throw error;
      await copyFile(temp, output, constants.COPYFILE_EXCL);
    }
    return {
      ...summary,
      video,
      status: 'ready',
      output,
      bytes: after.size,
      frame: [after.width, after.height],
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    options: {
      scene: { type: 'string' },
      output: { type: 'string' },
      economy: { type: 'boolean', default: false },
    },
    allowPositionals: true,
  });
  if (!Object.hasOwn(profiles, values.scene) || !positionals.length || values.output === '')
    throw new Error(
      '指定 --scene show|lesson|assignment|ensemble，随后列出所选文件。另存时使用 --output 目录。',
    );
  const destination = values.output ? resolve(values.output) : undefined;
  if (destination) await mkdir(destination, { recursive: true, mode: 0o700 });
  for (const name of positionals) {
    if (controller.signal.aborted) break;
    try {
      console.log(
        JSON.stringify(await prepare(resolve(name), values.scene, destination, values.economy)),
      );
    } catch (error) {
      const reason = controller.signal.aborted
        ? '已停止。'
        : error.killed
          ? '处理超时。'
          : error.code === 'ENOENT'
            ? '找不到文件、ffmpeg 或 ffprobe。'
            : error.code
              ? '媒体处理失败，请核对格式和文件权限。'
              : error.message;
      console.error(JSON.stringify({ file: basename(name), status: 'failed', reason }));
      process.exitCode = 1;
    }
  }
  if (controller.signal.aborted) process.exitCode = 130;
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
