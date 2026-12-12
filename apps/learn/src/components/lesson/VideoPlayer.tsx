'use client';

import { clsx } from 'clsx';
import { FlipHorizontal2, Repeat, RotateCcw, RotateCw, X } from 'lucide-react';
import type { DemoListener } from '@/lib/practice';
import { nativeHls } from '@/lib/hls';
import { useEffect, useRef, useState } from 'react';

const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25] as const;

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * 课时视频：支持签名 HLS 与直链 MP4；Safari 原生播放，其余按需加载 hls.js。
 * 内置行进乐团跟练常用控制条：水平镜像翻转、倍速（0.5×–1.25×）、±5 秒快进退、A-B 段落循环。
 * 动态水印每 20 秒换一次位置；播放中每 15 秒、暂停和结束时记一次进度，拖回进度条后自动重置计时基线。
 */
export function VideoPlayer({
  src,
  watermark,
  resumeAt,
  onProgress,
  onDemo,
}: {
  src: string;
  watermark: string;
  resumeAt: number;
  onProgress: (positionSec: number) => void;
  onDemo?: DemoListener;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = video.current;
    if (!el || !onDemo || failed) return;
    let playing = false;
    const sync = (event: Event) => {
      if (event.type === 'playing' || event.type === 'seeked')
        playing = !el.paused && !el.seeking && el.readyState >= 3;
      else if (event.type !== 'durationchange' && event.type !== 'loadedmetadata') playing = false;
      onDemo({ playing, durationSec: el.duration });
    };
    const events = [
      'playing',
      'pause',
      'waiting',
      'seeking',
      'seeked',
      'ended',
      'emptied',
      'error',
      'loadedmetadata',
      'durationchange',
    ];
    events.forEach((name) => el.addEventListener(name, sync));
    return () => {
      events.forEach((name) => el.removeEventListener(name, sync));
      onDemo({ playing: false });
    };
  }, [src, onDemo, failed]);
  const [spot, setSpot] = useState({ x: 8, y: 10 });
  const [mirrored, setMirrored] = useState(false);
  const [rate, setRate] = useState<number>(1);
  const [loopA, setLoopA] = useState<number | null>(null);
  const [loopB, setLoopB] = useState<number | null>(null);
  const loopRef = useRef<{ a: number | null; b: number | null }>({ a: null, b: null });

  useEffect(() => {
    loopRef.current = { a: loopA, b: loopB };
  }, [loopA, loopB]);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    let destroy: (() => void) | undefined;
    let cancelled = false;
    const isHls = /\.m3u8(?:$|\?)/i.test(src);
    if (!isHls || nativeHls(el)) el.src = src;
    else
      void import('hls.js').then(({ default: Hls }) => {
        if (cancelled) return;
        if (!Hls.isSupported()) {
          setFailed(true);
          return;
        }
        const hls = new Hls();
        hls.loadSource(src);
        hls.attachMedia(el);
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) setFailed(true);
        });
        destroy = () => hls.destroy();
      });
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [src]);

  useEffect(() => {
    const timer = window.setInterval(
      () => setSpot({ x: 6 + Math.random() * 52, y: 8 + Math.random() * 70 }),
      20_000,
    );
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    let last = 0;
    const tick = () => {
      const { a, b } = loopRef.current;
      if (a != null && b != null && b > a + 0.3 && el.currentTime >= b) {
        el.currentTime = a;
        last = a;
        return;
      }
      if (el.currentTime - last >= 15) {
        last = el.currentTime;
        onProgress(el.currentTime);
      }
    };
    const onSeeked = () => {
      last = el.currentTime;
    };
    const flush = () => onProgress(el.currentTime);
    const resume = () => {
      if (resumeAt > 0 && Number.isFinite(el.duration) && resumeAt < el.duration - 5) {
        el.currentTime = resumeAt;
        last = resumeAt;
      }
    };
    el.addEventListener('timeupdate', tick);
    el.addEventListener('seeked', onSeeked);
    el.addEventListener('pause', flush);
    el.addEventListener('ended', flush);
    el.addEventListener('loadedmetadata', resume);
    return () => {
      el.removeEventListener('timeupdate', tick);
      el.removeEventListener('seeked', onSeeked);
      el.removeEventListener('pause', flush);
      el.removeEventListener('ended', flush);
      el.removeEventListener('loadedmetadata', resume);
    };
  }, [onProgress, resumeAt]);

  const applyRate = (next: number) => {
    setRate(next);
    if (video.current) video.current.playbackRate = next;
  };

  const skip = (delta: number) => {
    const el = video.current;
    if (!el) return;
    const max = Number.isFinite(el.duration) ? el.duration : el.currentTime + Math.max(0, delta);
    el.currentTime = Math.max(0, Math.min(max, el.currentTime + delta));
  };

  const markLoopPoint = () => {
    const el = video.current;
    if (!el) return;
    const t = el.currentTime;
    if (loopA == null || loopB != null) {
      setLoopA(t);
      setLoopB(null);
    } else if (t > loopA + 0.5) {
      setLoopB(t);
      el.currentTime = loopA;
      void el.play().catch(() => {});
    } else {
      setLoopA(t);
    }
  };

  const clearLoop = () => {
    setLoopA(null);
    setLoopB(null);
  };

  return (
    <div className="w-full overflow-hidden bg-navy-deep">
      <div className="relative aspect-video w-full overflow-hidden bg-navy-deep">
        <video
          ref={video}
          controls
          playsInline
          className={clsx(
            'size-full transition-transform duration-200',
            mirrored && '-scale-x-100',
          )}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute select-none text-xs font-semibold text-white/45 transition-[left,top] duration-1000 [text-shadow:0_1px_2px_rgb(0_0_0/40%)]"
          style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
        >
          {watermark}
        </span>
        {mirrored && (
          <span className="pointer-events-none absolute left-3 top-3 rounded-[2px] bg-navy/85 px-2 py-0.5 text-[11px] font-semibold text-teng">
            镜像跟练已开启
          </span>
        )}
        {failed && (
          <p className="absolute inset-0 grid place-items-center bg-navy-deep/90 px-6 text-center text-sm text-white">
            视频加载失败，请换个网络再试。
          </p>
        )}
      </div>

      {/* 跟练专业控制条：镜像 / 倍速 / ±5s / A-B 循环 */}
      <div
        aria-label="跟练控制条"
        className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-[#122b45] px-3 py-2 text-xs text-white/90"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={mirrored}
            onClick={() => setMirrored((m) => !m)}
            className={clsx(
              'inline-flex h-8 items-center gap-1 rounded-[3px] px-2.5 font-semibold transition-colors',
              mirrored
                ? 'bg-teng text-navy'
                : 'border border-white/20 bg-white/10 text-white hover:bg-white/20',
            )}
          >
            <FlipHorizontal2 aria-hidden="true" className="size-3.5" />
            镜像
          </button>

          <button
            type="button"
            onClick={() => skip(-5)}
            aria-label="后退 5 秒"
            className="inline-flex h-8 items-center gap-1 rounded-[3px] border border-white/20 bg-white/10 px-2 font-num font-semibold text-white hover:bg-white/20"
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            5s
          </button>
          <button
            type="button"
            onClick={() => skip(5)}
            aria-label="前进 5 秒"
            className="inline-flex h-8 items-center gap-1 rounded-[3px] border border-white/20 bg-white/10 px-2 font-num font-semibold text-white hover:bg-white/20"
          >
            5s
            <RotateCw aria-hidden="true" className="size-3.5" />
          </button>

          <button
            type="button"
            onClick={markLoopPoint}
            className={clsx(
              'inline-flex h-8 items-center gap-1 rounded-[3px] px-2.5 font-semibold transition-colors',
              loopA != null
                ? 'bg-teng text-navy'
                : 'border border-white/20 bg-white/10 text-white hover:bg-white/20',
            )}
          >
            <Repeat aria-hidden="true" className="size-3.5" />
            {loopA == null
              ? '设 A-B 循环'
              : loopB == null
                ? `A ${fmtSec(loopA)} · 点设 B`
                : `循环 ${fmtSec(loopA)}–${fmtSec(loopB)}`}
          </button>
          {loopA != null && (
            <button
              type="button"
              onClick={clearLoop}
              aria-label="清除 A-B 循环"
              className="inline-flex h-8 items-center rounded-[3px] border border-white/20 bg-white/10 px-2 text-white hover:bg-white/20"
            >
              <X aria-hidden="true" className="size-3.5" />
            </button>
          )}
        </div>

        <div role="group" aria-label="播放倍速" className="flex items-center gap-1">
          {PLAYBACK_RATES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={rate === r}
              onClick={() => applyRate(r)}
              className={clsx(
                'h-8 rounded-[3px] px-2 font-num font-semibold transition-colors',
                rate === r
                  ? 'bg-white text-navy'
                  : 'border border-white/15 bg-white/5 text-white/85 hover:bg-white/15',
              )}
            >
              {r}×
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
