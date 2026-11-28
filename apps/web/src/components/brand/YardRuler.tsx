'use client';

import { useEffect, useRef } from 'react';

/**
 * 页头下沿的码线刻度尺：红线随滚动前进，显示读到了哪里。
 * 线头的圆点在读到底时会伸出右边 4px，横向裁掉，免得整页出现横向滚动。
 */
export function YardRuler() {
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const root = document.documentElement;
      const progress = root.scrollTop / Math.max(1, root.scrollHeight - root.clientHeight);
      if (bar.current) bar.current.style.width = `${(Math.min(1, progress) * 100).toFixed(2)}%`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="yard-ruler relative h-2.5 overflow-x-clip border-b border-line"
    >
      <div
        ref={bar}
        className="absolute -bottom-px left-0 h-[3px] w-0 bg-accent after:absolute after:-right-1 after:-top-[3px] after:size-2.5 after:rounded-full after:bg-accent"
      />
    </div>
  );
}
