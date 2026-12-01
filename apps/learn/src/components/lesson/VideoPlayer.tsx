'use client';

import { nativeHls } from '@/lib/hls';
import { useEffect, useRef, useState } from 'react';

/**
 * 课时视频：签名的 HLS 地址。Safari 和微信内置浏览器原生播放，其余按需加载 hls.js。
 * 动态水印每 20 秒换一次位置，压在画面上，不挡操作。播放中每 15 秒、暂停和结束时记一次进度。
 */
export function VideoPlayer({
  src,
  watermark,
  resumeAt,
  onProgress,
}: {
  src: string;
  watermark: string;
  resumeAt: number;
  onProgress: (positionSec: number) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  const [spot, setSpot] = useState({ x: 8, y: 10 });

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
      if (el.currentTime - last >= 15) {
        last = el.currentTime;
        onProgress(el.currentTime);
      }
    };
    const flush = () => onProgress(el.currentTime);
    const resume = () => {
      if (resumeAt > 0 && resumeAt < el.duration - 5) el.currentTime = resumeAt;
    };
    el.addEventListener('timeupdate', tick);
    el.addEventListener('pause', flush);
    el.addEventListener('ended', flush);
    el.addEventListener('loadedmetadata', resume);
    return () => {
      el.removeEventListener('timeupdate', tick);
      el.removeEventListener('pause', flush);
      el.removeEventListener('ended', flush);
      el.removeEventListener('loadedmetadata', resume);
    };
  }, [onProgress, resumeAt]);

  return (
    <div className="relative aspect-video w-full overflow-hidden bg-navy-deep">
      <video ref={video} controls playsInline className="size-full" />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute select-none text-xs font-semibold text-white/45 transition-[left,top] duration-1000 [text-shadow:0_1px_2px_rgb(0_0_0/40%)]"
        style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
      >
        {watermark}
      </span>
      {failed && (
        <p className="absolute inset-0 grid place-items-center bg-navy-deep/90 px-6 text-center text-sm text-white">
          视频加载失败，请换个网络再试。
        </p>
      )}
    </div>
  );
}
