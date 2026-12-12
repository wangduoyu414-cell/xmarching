import { deviceKey, readLatency, verifiedLatency, type OutputRoute } from './audio-calibration';
import { scheduleClicks, startCapture, type CaptureHandle } from './audio-capture';
import { detectOnsets, pairHits, playingHits, practiceBeats, stability } from './rhythm';

export function readRoute(route: OutputRoute) {
  try {
    return readLatency(window.localStorage, deviceKey(navigator.userAgent), route);
  } catch {
    return null;
  }
}

/** 以 Web Audio 为唯一时钟。画面按帧跟随，节拍声预先排好，不靠 UI 定时器发声。 */
function waitForBeats(
  ctx: AudioContext,
  start: number,
  interval: number,
  until: number,
  signal: AbortSignal,
  onBeat: (n: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    let frame = 0,
      previous = -1;
    const finish = (problem?: string) => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      if (problem) reject(new Error(problem));
      else resolve();
    };
    const cancel = () => finish('练习已停止');
    const timer = window.setTimeout(
      () => finish('收音中断，请重试。'),
      (until - ctx.currentTime) * 1000 + 3000,
    );
    const render = () => {
      if (ctx.currentTime >= until) return finish();
      const beat = Math.floor((ctx.currentTime - start) / interval);
      if (beat >= 0 && beat < 12 && beat !== previous) {
        previous = beat;
        onBeat(beat);
      }
      frame = requestAnimationFrame(render);
    };
    signal.addEventListener('abort', cancel, { once: true });
    render();
  });
}

export async function runRhythm(
  bpm: number,
  route: OutputRoute,
  signal: AbortSignal,
  onBeat: (n: number) => void,
) {
  const Ctor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor || !navigator.mediaDevices?.getUserMedia)
    throw new Error('这个浏览器不能收音，请换浏览器并检查麦克风权限。');
  const ctx = new Ctor();
  let stream: MediaStream | undefined;
  let capture: CaptureHandle | undefined;
  const release = () => {
    stream?.getTracks().forEach((t) => t.stop());
    if (capture) void capture.stop().catch(() => undefined);
    capture = undefined;
    if (ctx.state !== 'closed') void ctx.close().catch(() => undefined);
  };
  signal.addEventListener('abort', release, { once: true });
  try {
    await ctx.resume();
    signal.throwIfAborted();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      video: false,
    });
    signal.throwIfAborted();
    capture = await startCapture(ctx, stream);
    signal.throwIfAborted();
    const calibration = readRoute(route);
    const latency = verifiedLatency(calibration, route);
    const schedule = practiceBeats(ctx.currentTime, bpm, latency !== null);
    const { all, beats, interval, clicks } = schedule;
    scheduleClicks(ctx, clicks, 0.4);
    const last = beats[beats.length - 1]!;
    await waitForBeats(
      ctx,
      all[0]!,
      interval,
      last + interval + (latency ?? 0) + 0.2,
      signal,
      onBeat,
    );
    const audio = await capture.stop();
    capture = undefined;
    signal.throwIfAborted();
    if (
      !stream.active ||
      audio.samples.length / audio.sampleRate + audio.startTime <
        last + interval / 2 + (latency ?? 0)
    )
      throw new Error('收音不完整，请检查设备后重试。');
    const onsets = detectOnsets(audio.samples, audio.sampleRate, {
      quietSec: 0.5,
      minGapSec: Math.min(interval / 2, 0.15),
    }).map((t) => t + audio.startTime);
    audio.samples.fill(0);
    const hits = playingHits(onsets, beats, interval, latency ?? 0);
    if (latency === null) return { kind: 'SILENT' as const, stability: stability(hits, bpm) };
    if (verifiedLatency(calibration, route, audio.mode, audio.sampleRate) === null)
      throw new Error('收音方式或采样率已变化，请重新校准，或选择静音拍。');
    return {
      kind: 'FULL' as const,
      ...pairHits(beats, hits, { windowSec: interval / 2, latencySec: latency }),
    };
  } finally {
    signal.removeEventListener('abort', release);
    release();
  }
}
