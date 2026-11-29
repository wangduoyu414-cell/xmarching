'use client';

import { type RefObject, useEffect } from 'react';

/**
 * 给 video/audio 挂上作业录像：有 HLS 地址时，Safari 和微信直接播，其他浏览器按需加载 hls.js；
 * 只有普通地址时直接用。
 */
export function useMediaSource(
  ref: RefObject<HTMLMediaElement | null>,
  media: { url?: string | null; hlsUrl?: string | null } | undefined,
) {
  const url = media?.url;
  const hlsUrl = media?.hlsUrl;
  useEffect(() => {
    const element = ref.current;
    const src = hlsUrl ?? url;
    if (!element || !src) return;
    if (!hlsUrl || element.canPlayType('application/vnd.apple.mpegurl')) {
      element.src = src;
      return;
    }
    let destroyed = false;
    let hls: { destroy: () => void } | null = null;
    void import('hls.js').then(({ default: Hls }) => {
      if (destroyed || !Hls.isSupported()) return;
      const instance = new Hls();
      instance.loadSource(src);
      instance.attachMedia(element);
      hls = instance;
    });
    return () => {
      destroyed = true;
      hls?.destroy();
    };
  }, [ref, url, hlsUrl]);
}
