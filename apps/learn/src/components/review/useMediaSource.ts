'use client';

import { useEffect } from 'react';
import { nativeHls } from '@/lib/hls';
import { hlsBuffer, pauseOutsideVideo, releaseHlsWhenIdle, releaseMedia } from '@/lib/media-budget';

export function useMediaSource(
  element: HTMLMediaElement | null,
  media: { url?: string | null; hlsUrl?: string | null } | undefined,
) {
  const url = media?.url;
  const hlsUrl = media?.hlsUrl;
  useEffect(() => {
    const src = hlsUrl ?? url;
    if (!element || !src) return;
    const stop = element instanceof HTMLVideoElement ? pauseOutsideVideo(element) : undefined;
    let destroyed = false;
    let destroy: (() => void) | undefined;
    if (!hlsUrl || !/\.m3u8(?:$|[?#])/i.test(hlsUrl) || nativeHls(element)) {
      element.setAttribute('src', src);
    } else {
      const failed = () => {
        if (!destroyed) element.dispatchEvent(new Event('error'));
      };
      void import('hls.js')
        .then(({ default: Hls }) => {
          if (destroyed) return;
          if (!Hls.isSupported()) {
            element.setAttribute('src', hlsUrl);
            return;
          }
          const instance = new Hls(hlsBuffer('review'));
          destroy = releaseHlsWhenIdle(element, instance);
          instance.on(Hls.Events.ERROR, (_, data) => {
            if (data.fatal) failed();
          });
          instance.loadSource(hlsUrl);
          instance.attachMedia(element);
        })
        .catch(failed);
    }
    return () => {
      destroyed = true;
      stop?.();
      destroy?.();
      releaseMedia(element);
    };
  }, [element, url, hlsUrl]);
}
