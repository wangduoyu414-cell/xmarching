'use client';

import { useEffect, useState, type RefObject } from 'react';

/** 只将播放器整体放大。不能让容器全屏的浏览器使用页内全屏，保留水印和正向控制。 */
export function usePlayerFullscreen(player: RefObject<HTMLDivElement | null>) {
  const [native, setNative] = useState(false);
  const [inPage, setInPage] = useState(false);
  useEffect(() => {
    const changed = () => setNative(document.fullscreenElement === player.current);
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, [player]);

  useEffect(() => {
    const root = player.current;
    if (!root || !inPage) return;
    const overflow = document.body.style.overflow;
    const previous = document.activeElement;
    document.body.style.overflow = 'hidden';
    root.focus({ preventScroll: true });
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setInPage(false);
      if (event.key !== 'Tab') return;
      const list = root.querySelectorAll<HTMLElement>(
        'button:enabled, input:enabled, select:enabled',
      );
      const visible = Array.from(list).filter(
        (el) => el.tabIndex >= 0 && el.getClientRects().length,
      );
      const last = visible.at(-1);
      if (event.shiftKey && document.activeElement === root) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        root.focus();
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = overflow;
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, [inPage, player]);

  async function toggle() {
    const root = player.current;
    if (!root) return;
    if (inPage) setInPage(false);
    else if (document.fullscreenElement === root) await document.exitFullscreen().catch(() => {});
    else {
      try {
        await root.requestFullscreen();
      } catch {
        if (root.isConnected) setInPage(true);
      }
    }
  }
  return { expanded: native || inPage, toggle };
}
