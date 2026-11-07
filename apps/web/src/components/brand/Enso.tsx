import { clsx } from 'clsx';

/**
 * 一笔圆：取自刘新波 T 恤上的徽章，用作肖像框、印章和“提交成功”。
 * 两笔：主笔粗，副笔细且稍晚，像毛笔的飞白。颜色跟随 currentColor。
 */
export function Enso({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 220 220"
      aria-hidden="true"
      className={clsx('enso overflow-visible', className)}
    >
      <path pathLength={1} strokeWidth={9} d="M158 26.9 A96 96 0 1 1 101.6 14.4" />
      <path
        pathLength={1}
        strokeWidth={2.5}
        opacity={0.55}
        d="M180.5 50.9 A92 92 0 1 1 78.5 23.6"
      />
    </svg>
  );
}
