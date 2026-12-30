'use client';

import { Loader2, Play, RotateCw, VideoOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/client';
import type { Image } from '@/lib/types';
import {
  hlsBuffer,
  pauseOutsideVideo,
  releaseHlsWhenIdle,
  releaseMedia,
} from '@xmarching/community-ui/media';
import { useWork } from './hooks';

type Phase = 'idle' | 'starting' | 'ready' | 'error';

export function WorkPlayer({
  id,
  cover,
  title,
}: {
  id: string;
  cover: Image | null;
  title: string;
}) {
  const t = useTranslations('review');
  const labels = useTranslations('clinics');
  const { data, isLoading, isError, isStale, refetch } = useWork(id);
  const video = useRef<HTMLVideoElement>(null);
  const counted = useRef(false);
  const releasePlayer = useRef<(() => void) | null>(null);
  const attempt = useRef<symbol | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const detach = pauseOutsideVideo(element);
    return () => {
      attempt.current = null;
      detach();
      releasePlayer.current?.();
      releasePlayer.current = null;
      if (element.hasAttribute('src')) releaseMedia(element);
    };
  }, []);

  const stop = () => {
    attempt.current = null;
    releasePlayer.current?.();
    releasePlayer.current = null;
    if (video.current) releaseMedia(video.current);
    setPhase('error');
  };

  async function start() {
    const element = video.current;
    if (!element || phase === 'starting' || phase === 'ready') return;
    const request = Symbol();
    attempt.current = request;
    const current = () => attempt.current === request && video.current === element;
    setPhase('starting');

    // 当前播放固定使用启动时的签名，点赞、收藏引起的数据刷新不会中断正在观看的节目。
    try {
      const work =
        isStale || isError || phase === 'error'
          ? (await refetch({ throwOnError: true })).data
          : data;
      if (!current()) return;
      const source = work?.play?.hlsUrl;
      if (!source) {
        setPhase('idle');
        return;
      }
      const play = () => {
        if (!current()) return;
        setPhase('ready');
        element.focus({ preventScroll: true });
        void element.play().catch((error: unknown) => {
          if (
            error instanceof DOMException &&
            ['NotAllowedError', 'AbortError'].includes(error.name)
          )
            return;
          if (current()) stop();
        });
      };
      if (
        !/\.m3u8(?:$|[?#])/i.test(source) ||
        element.canPlayType('application/vnd.apple.mpegurl')
      ) {
        element.src = source;
        play();
        return;
      }
      const { default: Hls } = await import('hls.js');
      if (!current()) return;
      if (!Hls.isSupported()) return stop();
      const hls = new Hls(hlsBuffer('lesson'));
      releasePlayer.current = releaseHlsWhenIdle(element, hls);
      hls.on(Hls.Events.ERROR, (_, error) => {
        if (current() && error.fatal) stop();
      });
      hls.once(Hls.Events.MANIFEST_PARSED, play);
      hls.attachMedia(element);
      hls.loadSource(source);
    } catch {
      if (current()) stop();
    }
  }

  const onPlaying = () => {
    if (counted.current) return;
    counted.current = true;
    void api.POST('/api/v1/works/{id}/views', { params: { path: { id } } }).catch(() => undefined);
  };

  const failed = phase === 'error' || isError;
  const loading = phase === 'starting' || (phase === 'idle' && isLoading);
  const Action = failed ? RotateCw : Play;
  return (
    <div className="relative mx-auto aspect-video w-full max-h-[calc(100svh-6rem)] overflow-hidden bg-black">
      <video
        ref={video}
        controls={phase === 'ready'}
        tabIndex={phase === 'ready' ? 0 : -1}
        playsInline
        preload="none"
        poster={cover?.url}
        onPlaying={onPlaying}
        onError={phase === 'ready' || phase === 'starting' ? stop : undefined}
        aria-label={title}
        className="size-full bg-black object-contain focus-visible:-outline-offset-4"
      />
      {phase !== 'ready' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 overflow-y-auto bg-black/25 p-2 text-center text-white">
          {loading ? (
            <span
              role="status"
              className="inline-flex items-center gap-2 rounded bg-navy-deep/85 px-4 py-2 text-sm"
            >
              <Loader2 className="size-5 shrink-0 animate-spin" aria-hidden="true" />
              {t('loading')}
            </span>
          ) : failed || data?.play?.hlsUrl ? (
            <>
              {failed && (
                <p role="alert" className="rounded bg-navy-deep/90 px-3 py-2 text-sm">
                  {labels('videoError')}
                </p>
              )}
              <button
                type="button"
                className="inline-flex min-h-12 items-center gap-2 rounded-full bg-teng px-5 py-2 text-sm font-bold text-navy-deep shadow-md hover:bg-white focus-visible:outline-white"
                onClick={() => void start()}
              >
                <Action className="size-5 shrink-0" aria-hidden="true" />
                {failed ? labels('retryVideo') : labels('playVideo')}
              </button>
            </>
          ) : (
            <p className="flex items-center gap-2 bg-navy-deep/85 px-4 py-2 text-sm">
              <VideoOff className="size-4 shrink-0" aria-hidden="true" />
              {t('noVideo')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
