import { clsx } from 'clsx';
import { useId } from 'react';

// The portrait brush follows this circle at the middle of its ink band.
const portraitSize = 360;
const portraitRadius = 157;
export const portraitPhotoInset = `${50 - (100 * portraitRadius) / portraitSize}%`;

/** 一笔圆：笔触图片决定墨迹形状，居中的圆形描边控制入场动画。 */
export function Enso({
  className,
  variant = 'accent',
}: {
  className?: string;
  variant?: 'accent' | 'portrait' | 'stamp';
}) {
  const maskId = useId();
  const isPortrait = variant === 'portrait';
  const size = isPortrait ? portraitSize : 448;
  const center = size / 2;
  const brush = {
    portrait: '/brand/portrait-brush.svg',
    stamp: '/brand/red-round.webp',
    accent: '/brand/red-open.webp',
  }[variant];
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      aria-hidden="true"
      className={clsx('enso pointer-events-none', className)}
    >
      <defs>
        <mask
          id={maskId}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width={size}
          height={size}
          style={{ maskType: 'alpha' }}
        >
          <image href={brush} width={size} height={size} />
        </mask>
      </defs>
      <g mask={`url(#${maskId})`}>
        <circle
          cx={center}
          cy={center}
          r={isPortrait ? portraitRadius : 172}
          transform={`rotate(${isPortrait ? -125 : -60} ${center} ${center})`}
          pathLength={1}
          strokeWidth={112}
        />
      </g>
    </svg>
  );
}
