'use client';

import { audioOptions } from '@/lib/media-budget';

import { useEffect, useRef, useState } from 'react';
import { alignmentOffset } from '@/lib/alignment';
import { scheduleClicks } from '@/lib/audio-capture';
import { detectOnsets } from '@/lib/rhythm';
import { useSessionPause } from '@/lib/session';

type Take = { file: File; offset: number | null; url: string; buffer?: AudioBuffer; part: string };
type Props = {
  bpm?: number;
  maxSeconds: number;
  uploading: boolean;
  confirmed: boolean;
  submit: (file: File, offset?: number, part?: string) => Promise<boolean>;
};

function clicks(ctx: AudioContext, start: number, beat: number, duration: number) {
  const times = Array.from({ length: Math.ceil(duration / beat) }, (_, i) => start + beat * i);
  scheduleClicks(ctx, times, 0.32);
}

/** 麦克风和回放各自持有独立的 AudioContext。离开页面时同步取消还在等待的授权请求。 */
export function BandRecorder({ bpm, maxSeconds, confirmed, uploading, submit }: Props) {
  const [part, setPart] = useState('');
  const [headphones, setHeadphones] = useState(false);
  const [state, setState] = useState<'idle' | 'asking' | 'recording' | 'processing' | 'playing'>(
    'idle',
  );
  const [message, setMessage] = useState('');
  const [take, setTake] = useState<Take | null>(null);
  const stop = useRef<((discard: boolean) => void) | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const beat = 60 / (bpm ?? 80);
  const timeLimit = Math.min(120, maxSeconds);
  useSessionPause(() => stop.current?.(true));
  useEffect(() => {
    const leave = () => stop.current?.(true);
    const visibility = () => {
      if (document.hidden) leave();
    };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', leave);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, []);
  useEffect(
    () => () => {
      if (take) URL.revokeObjectURL(take.url);
    },
    [take],
  );

  async function record() {
    if (stop.current || !part.trim() || !headphones) return;
    const mime = ['audio/webm;codecs=opus', 'audio/mp4'].find((type) =>
      window.MediaRecorder?.isTypeSupported?.(type),
    );
    if (!mime || !navigator.mediaDevices?.getUserMedia || !window.AudioContext) {
      setMessage('当前浏览器不支持在线跟录，请用下方的文件上传。');
      return;
    }
    setState('asking');
    setMessage('请允许使用麦克风。');
    let stream: MediaStream | undefined;
    let ctx: AudioContext | undefined;
    let recorder: MediaRecorder | undefined;
    let timer: number | undefined;
    let frame = 0;
    let discarded = false;
    const release = () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((t) => t.stop());
      if (ctx && ctx.state !== 'closed') void ctx.close();
    };
    const cancel = (discard: boolean) => {
      discarded ||= discard;
      if (recorder?.state === 'recording') recorder.stop();
      release();
      if (discarded) {
        stop.current = null;
        setState('idle');
        setMessage('录音已中断，请留在本页重新录制。');
      } else setState('processing');
    };
    stop.current = cancel;
    const chunks: Blob[] = [];
    try {
      ctx = new AudioContext();
      await ctx.resume();
      if (discarded) return;
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      if (discarded) return release();
      const clock = ctx;
      recorder = new MediaRecorder(stream, audioOptions(mime, 'music'));
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = () => {
        if (!discarded) cancel(true);
      };
      recorder.onstop = async () => {
        release();
        if (discarded) return;
        const file = new File(chunks, mime.startsWith('audio/webm') ? 'part.webm' : 'part.m4a', {
          type: mime.split(';')[0],
        });
        try {
          if (!file.size || file.size > 30 * 1024 * 1024) {
            setMessage(
              file.size ? '录音超过 30 MB，请缩短后重录。' : '没有收到声音，请检查麦克风后重录。',
            );
            return;
          }
          let buffer: AudioBuffer | undefined;
          let offset: number | null = null;
          try {
            // decodeAudioData 只依赖解码器，可在关闭扬声器后继续。只检测预备拍，避免为整首歌分配分析缓冲区。
            buffer = await clock.decodeAudioData(await file.arrayBuffer());
            const intro = buffer
              .getChannelData(0)
              .subarray(0, Math.ceil(beat * 4 * buffer.sampleRate));
            offset = alignmentOffset(
              detectOnsets(intro, buffer.sampleRate, {
                quietSec: 0.12,
                minGapSec: Math.min(0.15, beat / 2),
              }),
              beat,
              4,
            );
          } catch {
            /* 保留浏览器可以播放而无法解码的文件，由老师手动对齐。 */
          }
          if (discarded) return;
          if (buffer && buffer.duration > timeLimit + 0.1) {
            setMessage('录音时间超过限制，请缩短后重录。');
            return;
          }
          setTake({ file, buffer, offset, part: part.trim(), url: URL.createObjectURL(file) });
          setMessage(
            offset === null
              ? '没听到对齐拍，可以重录，或交给负责人手动对齐。'
              : '建议偏移 ' + offset + ' 毫秒。负责人确认后生效。',
          );
        } finally {
          if (!discarded) {
            stop.current = null;
            setState('idle');
          }
        }
      };
      const start = clock.currentTime;
      recorder.start();
      clicks(clock, start, beat, timeLimit);
      setState('recording');
      const tick = () => {
        const elapsed = clock.currentTime - start;
        const index = Math.floor(elapsed / beat);
        setMessage(
          index < 3
            ? '预备 ' + (index + 1) + ' / 4'
            : index === 3
              ? '第 4 拍，拍手！'
              : '演奏中，剩余 ' + Math.max(0, Math.ceil(timeLimit - elapsed)) + ' 秒',
        );
        frame = requestAnimationFrame(tick);
      };
      tick();
      timer = window.setTimeout(() => cancel(false), timeLimit * 1000 - 80);
    } catch {
      if (discarded) return;
      cancel(true);
      setMessage('无法开始录音，请检查麦克风权限或改用文件上传。');
    }
  }

  async function replay(buffer: AudioBuffer) {
    if (stop.current) return;
    audio.current?.pause();
    const ctx = new AudioContext();
    const finish = () => {
      if (stop.current !== finish) return;
      void ctx.close();
      stop.current = null;
      setState('idle');
    };
    stop.current = finish;
    setState('playing');
    try {
      await ctx.resume();
      if (stop.current !== finish) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.onended = finish;
      const start = ctx.currentTime + 0.1;
      const offset = (take?.offset ?? 0) / 1000;
      source.start(start + Math.max(0, offset), Math.max(0, -offset));
      clicks(ctx, start, beat, buffer.duration + offset);
    } catch {
      finish();
      setMessage('无法同步回放，可用播放器试听。');
    }
  }

  const idle = state === 'idle' && !uploading;
  return (
    <div className="space-y-3 rounded-[3px] border border-line p-3">
      <h3 className="font-semibold text-navy">在线跟录 · {bpm ? bpm + ' BPM' : '按默认 80 BPM'}</h3>
      <p className="text-xs leading-relaxed text-muted">
        先听 4 拍预备，第 4 拍拍一下手，下一拍开始演奏。预备拍计入 {timeLimit}{' '}
        秒。提交前录音只保存在本机。
      </p>
      {take ? (
        <>
          <span>{take.part} · 本机试听</span>
          <audio
            ref={audio}
            controls
            preload="metadata"
            className="w-full"
            src={take.url}
            onPlay={() => {
              if (state === 'playing') stop.current?.(true);
            }}
          />
        </>
      ) : (
        <>
          <label className="block">
            声部
            <input
              className="mt-1 block h-10 w-full border border-line px-2"
              placeholder="例如小鼓一声部"
              value={part}
              maxLength={40}
              onChange={(e) => setPart(e.target.value)}
              disabled={!idle}
            />
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={headphones}
              onChange={(e) => setHeadphones(e.target.checked)}
              disabled={!idle}
            />
            我已戴好耳机，避免录入节拍声
          </label>
        </>
      )}
      <p role="status" className="font-semibold text-navy">
        {message}
      </p>
      <div className="flex flex-wrap gap-2">
        {!take && state === 'idle' && (
          <button
            type="button"
            className="btn btn-navy btn-sm disabled:opacity-50"
            disabled={!headphones || !part.trim() || uploading || timeLimit < beat * 5}
            onClick={() => void record()}
          >
            开始跟录
          </button>
        )}
        {timeLimit < beat * 5 && <span>时长不足以完成预备拍，请直接上传。</span>}
        {(state === 'recording' || state === 'asking' || state === 'playing') && (
          <button
            type="button"
            className="btn btn-navy btn-sm"
            onClick={() => stop.current?.(state !== 'recording')}
          >
            {state === 'recording' ? '停止录音' : state === 'playing' ? '停止试听' : '取消'}
          </button>
        )}
        {state === 'processing' && <span>正在分析对齐拍…</span>}
        {take && idle && (
          <>
            {take.buffer && (
              <button
                type="button"
                className="btn btn-navy btn-sm"
                onClick={() => void replay(take.buffer!)}
              >
                跟节拍器试听
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setTake(null);
                setMessage('');
              }}
            >
              重录
            </button>
            <button
              type="button"
              className="btn btn-flag btn-sm disabled:opacity-50"
              disabled={!confirmed}
              onClick={async () => {
                if (await submit(take.file, take.offset ?? undefined, take.part)) {
                  setTake(null);
                  setMessage('分轨已提交。');
                }
              }}
            >
              提交录音
            </button>
          </>
        )}
      </div>
    </div>
  );
}
