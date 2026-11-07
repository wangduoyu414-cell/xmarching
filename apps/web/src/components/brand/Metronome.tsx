import { clsx } from 'clsx';

/**
 * 节拍器（docs/04 §4）：加载时摆动；出错时停在一侧（“暂停演奏”）。
 * 摆杆绕底部的轴转动；系统设了“减少动态效果”时不摆。
 */
export function Metronome({
  stopped = false,
  className,
}: {
  stopped?: boolean;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 64 80" aria-hidden="true" className={clsx('text-navy', className)}>
      <path
        d="M23 6h18l14 64H9z"
        fill="none"
        stroke="currentColor"
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <path d="M5 72h54" stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
      <g
        className={clsx(
          'origin-[32px_60px]',
          stopped
            ? 'rotate-[22deg]'
            : 'animate-[metronome_0.9s_ease-in-out_infinite_alternate] motion-reduce:animate-none',
        )}
      >
        <path d="M32 60V13" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" />
        <rect x={27} y={24} width={10} height={7} rx={1.5} fill="#b8322e" />
      </g>
      <circle cx={32} cy={60} r={3.2} fill="#b48a45" />
    </svg>
  );
}
