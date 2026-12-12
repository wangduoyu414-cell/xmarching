'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/** 登录回跳可能先拿到页面骨架，活动列表到达时浏览器已错过锚点。 */
export function ActivitiesSection({ children }: { children: ReactNode }) {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      // 已滚动的页面保留浏览器的历史位置和用户手动选择。
      if (window.location.hash === '#activities' && window.scrollY === 0)
        section.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <section ref={section} id="activities" className="scroll-mt-20 bg-surface py-8 md:py-12">
      {children}
    </section>
  );
}
