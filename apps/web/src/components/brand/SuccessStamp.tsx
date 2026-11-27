'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { SystemIllustration } from './SystemIllustration';
import { Enso } from './Enso';

const COLORS = ['#d6402e', '#f2b437', '#2457a6', '#2e8b5a', '#b48a45'];

/**
 * 提交成功的大时刻：一笔圆描出、旗红印章“盖下”，再洒一次旗面四色彩带（docs/04 §4“成功”）。
 * 系统设了“减少动态效果”时只显示结果，不洒彩带。
 */
export function SuccessStamp({ stamp, children }: { stamp: string; children?: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = host.current;
    if (!node || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const pieces: HTMLElement[] = [];
    for (let i = 0; i < 28; i++) {
      const piece = document.createElement('i');
      piece.setAttribute('aria-hidden', 'true');
      piece.style.cssText = `position:absolute;left:50%;top:40%;width:7px;height:14px;pointer-events:none;background:${COLORS[i % COLORS.length]}`;
      node.appendChild(piece);
      pieces.push(piece);
      const angle = ((Math.random() * 120 + 30) * Math.PI) / 180;
      const distance = 90 + Math.random() * 110;
      const dx = Math.cos(angle) * distance;
      const dy = -Math.sin(angle) * distance;
      piece.animate(
        [
          { transform: 'translate(-50%, -50%) rotate(0deg)', opacity: 1 },
          {
            transform: `translate(${dx}px, ${dy}px) rotate(${Math.random() * 540 - 270}deg)`,
            opacity: 1,
            offset: 0.55,
          },
          {
            transform: `translate(${dx * 1.15}px, ${dy + 150}px) rotate(${Math.random() * 720}deg)`,
            opacity: 0,
          },
        ],
        {
          duration: 1500 + Math.random() * 500,
          easing: 'cubic-bezier(.2,.7,.3,1)',
          delay: 500,
          fill: 'forwards',
        },
      );
    }
    return () => pieces.forEach((piece) => piece.remove());
  }, []);

  return (
    <div ref={host} className="relative flex flex-col items-center text-center">
      <div data-in="" className="relative size-40 text-navy">
        <SystemIllustration
          name="success"
          className="absolute top-6 left-1/2 size-20 -translate-x-1/2"
        />
        <Enso variant="stamp" className="absolute inset-0 size-full" />
        {/* 位置和角度都由 stamp-in 动画的 transform 决定（停在最后一帧），不要再加 translate、rotate 类 */}
        <span className="absolute left-1/2 top-[70%] animate-[stamp-in_0.5s_cubic-bezier(.3,1.4,.5,1)_0.55s_both] whitespace-nowrap border-[3px] border-double border-accent bg-accent/5 px-3 py-1.5 font-serif text-2xl font-bold tracking-[0.2em] text-accent">
          {stamp}
        </span>
      </div>
      {children}
    </div>
  );
}
