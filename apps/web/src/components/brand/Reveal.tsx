'use client';

import { createElement, useEffect, useState, type ReactNode } from 'react';

/**
 * 8 拍入场：进入视口后给容器加 data-in，子元素按四分之一拍依次出现（样式见 globals.css）。
 * 没有脚本时内容直接显示；系统设了“减少动态效果”时不做动画。
 */
export function Reveal({
  as = 'div',
  className,
  children,
  id,
}: {
  as?: 'div' | 'section' | 'ul' | 'ol';
  className?: string;
  children: ReactNode;
  id?: string;
}) {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    if (!node) return;
    if (
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      node.setAttribute('data-in', '');
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0, rootMargin: '0px 0px -40px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);

  return createElement(
    as,
    { ref: setNode, id, className, 'data-reveal': '', 'data-in': inView ? '' : undefined },
    children,
  );
}
