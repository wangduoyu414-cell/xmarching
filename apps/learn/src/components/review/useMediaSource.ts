'use client';

import { useEffect } from 'react';
import { nativeHls } from '@/lib/hls';

/**
 * 给 video/audio 挂上作业录像。element 要用回调 ref 存进 state 传进来：
 * 元素换了（比如作业类型读到后从 audio 换成 video）会重新挂。
 */
export function useMediaSource(
  element: HTMLMediaElement | null,
  media: { url?: string | null; hlsUrl?: string | null } | undefined,
) {
  const url = media?.url;
  const hlsUrl = media?.hlsUrl;
  useEffect(() => {
    const src = hlsUrl ?? url;
    if (!element || !src) return;
    if (!hlsUrl || !/\.m3u8(?:$|\?)/i.test(hlsUrl) || nativeHls(element)) {
      // 用 setAttribute：hook 的参数不直接改属性（React 编译器的规则）
      element.setAttribute('src', src);
      return;
    }
    let destroyed = false;
    let hls: { destroy: () => void } | null = null;
    void import('hls.js').then(({ default: Hls }) => {
      if (destroyed) return;
      if (!Hls.isSupported()) {
        element.setAttribute('src', hlsUrl);
        return;
      }
      const instance = new Hls();
      instance.loadSource(hlsUrl);
      instance.attachMedia(element);
      hls = instance;
    });
    return () => {
      destroyed = true;
      hls?.destroy();
    };
  }, [element, url, hlsUrl]);
}
