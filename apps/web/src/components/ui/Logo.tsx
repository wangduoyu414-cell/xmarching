import { clsx } from 'clsx';

/**
 * 联盟字标：素材库“首页/xmarching蓝色”裁掉透明边后导出（public/brand/logo.png）。
 * 深色底上反白。字标不重画，拿到矢量原件后再替换。
 */
export function Logo({
  tone = 'navy',
  className,
}: {
  tone?: 'navy' | 'light';
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 静态字标，尺寸固定
    <img
      src="/brand/logo.png"
      alt=""
      width={720}
      height={247}
      className={clsx('block h-8 w-auto', tone === 'light' && 'brightness-0 invert', className)}
    />
  );
}
