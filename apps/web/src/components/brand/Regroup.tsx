'use client';

import { useEffect, useState } from 'react';
import { SystemIllustration } from './SystemIllustration';
import { useRouter } from '@/i18n/navigation';

/** 站成 X 的 17 个点（与 DrillX 相同），以及走散时各自偏开的位置（固定值，服务端和浏览器一致） */
const X = [
  ...Array.from({ length: 9 }, (_, index) => [20 + index * 20, 20 + index * 20]),
  ...Array.from({ length: 9 }, (_, index) => [20 + index * 20, 180 - index * 20]).filter(
    ([x]) => x !== 100,
  ),
] as [number, number][];
const DRIFT: [number, number][] = [
  [-38, 26],
  [44, -12],
  [-20, 52],
  [58, 30],
  [-62, -18],
  [18, 64],
  [-46, 40],
  [36, -48],
  [-14, -60],
  [66, 8],
  [-30, -42],
  [52, 54],
  [-58, 12],
  [24, -66],
  [-8, 46],
  [40, 20],
  [-50, -34],
];
const FILL = ['#1a3a5c', '#b48a45', '#1a3a5c', '#b8322e'];

/**
 * 404 的“归队”（docs/04 §4、§8 #13）：走散的点阵，按下按钮后聚回 X，再回到首页。
 * 系统设了“减少动态效果”时直接回首页。
 */
export function Regroup({ label }: { label: string }) {
  const router = useRouter();
  const [formed, setFormed] = useState(false);

  useEffect(() => {
    if (!formed) return;
    const timer = setTimeout(() => router.push('/'), 1200);
    return () => clearTimeout(timer);
  }, [formed, router]);

  const regroup = () => {
    if (formed) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return router.push('/');
    setFormed(true);
  };

  return (
    <div className="flex flex-col items-center">
      <div className="flex items-center justify-center gap-4">
        <SystemIllustration
          name="lost"
          className={
            'size-24 sm:size-32 transition-opacity motion-reduce:transition-none ' +
            (formed ? 'opacity-0' : 'opacity-100')
          }
        />
        <svg
          viewBox="0 0 200 200"
          aria-hidden="true"
          className="size-44 overflow-visible sm:size-52"
        >
          {X.map(([x, y], index) => (
            <circle
              key={`${x}-${y}`}
              cx={x}
              cy={y}
              r={6}
              fill={FILL[index % FILL.length]}
              style={{
                transform: formed
                  ? 'none'
                  : `translate(${DRIFT[index]![0]}px, ${DRIFT[index]![1]}px)`,
                transition: `transform 0.8s cubic-bezier(.3,1.3,.5,1) ${index * 20}ms`,
              }}
            />
          ))}
        </svg>
      </div>
      <button type="button" onClick={regroup} className="btn btn-flag mt-10">
        {label}
      </button>
    </div>
  );
}
