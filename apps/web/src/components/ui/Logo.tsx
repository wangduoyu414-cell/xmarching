import { clsx } from 'clsx';

/** 品牌标识：方块里的白色 X + XMARCHING 字标（页头藏青、页脚红色，与设计稿一致） */
export function Logo({
  tone = 'navy',
  className,
}: {
  tone?: 'navy' | 'light';
  className?: string;
}) {
  const light = tone === 'light';
  return (
    <span className={clsx('inline-flex items-center gap-2', className)}>
      <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
        <rect width="32" height="32" rx="3" className={light ? 'fill-accent' : 'fill-navy'} />
        <path
          d="M9 8h4.2l2.8 4.6L18.8 8H23l-4.9 7.9L23.2 24H19l-3-4.9-3 4.9H8.8l5.1-8.1z"
          fill="#fff"
        />
      </svg>
      <span
        className={clsx(
          'text-lg font-extrabold tracking-tight',
          light ? 'text-white' : 'text-navy',
        )}
      >
        XMARCHING
      </span>
    </span>
  );
}
