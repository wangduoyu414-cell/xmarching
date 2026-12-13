'use client';

import { Loader2, VideoOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { api } from '@/lib/client';
import type { Image } from '@/lib/types';
import { useWork } from './hooks';

/**
 * 节目播放器：播放地址是 HLS。Safari 原生播放，其他浏览器按需加载 hls.js。
 * 第一次开始播放时记一次播放数（后端按设备去重）。
 */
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
  const { data, isLoading } = useWork(id);
  const video = useRef<HTMLVideoElement>(null);
  const counted = useRef(false);
  const source = data?.play?.hlsUrl ?? null;

  useEffect(() => {
    const element = video.current;
    if (!element || !source) return;
    const isHls = /\.m3u8(?:$|\?)/i.test(source);
    if (!isHls || element.canPlayType('application/vnd.apple.mpegurl')) {
      element.src = source;
      return;
    }
    let stopped = false;
    let destroy: (() => void) | undefined;
    void import('hls.js').then(({ default: Hls }) => {
      if (stopped || !Hls.isSupported()) return;
      const hls = new Hls();
      hls.loadSource(source);
      hls.attachMedia(element);
      destroy = () => hls.destroy();
    });
    return () => {
      stopped = true;
      destroy?.();
    };
  }, [source]);

  const onPlay = () => {
    if (counted.current) return;
    counted.current = true;
    void api.POST('/api/v1/works/{id}/views', { params: { path: { id } } });
  };

  return (
    <div className="relative aspect-video overflow-hidden bg-black">
      {source ? (
        <video
          ref={video}
          controls
          playsInline
          preload="metadata"
          poster={cover?.url}
          onPlay={onPlay}
          aria-label={title}
          className="size-full bg-black object-contain focus-visible:-outline-offset-4"
        />
      ) : (
        <>
          {cover && (
            // eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN
            <img
              src={cover.url}
              alt=""
              className="absolute inset-0 size-full object-contain opacity-50"
            />
          )}
          <div className="absolute inset-0 grid place-items-center text-white">
            {isLoading ? (
              <Loader2 className="size-8 animate-spin" aria-label={t('loading')} />
            ) : (
              <p className="flex items-center gap-2 bg-navy-deep/70 px-4 py-2 text-sm">
                <VideoOff className="size-4" aria-hidden="true" />
                {t('noVideo')}
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
