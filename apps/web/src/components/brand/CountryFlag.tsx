import { clsx } from 'clsx';

/** 未放旗帜图标的地区：TW 按“中国台北”惯例只显示文字，XK 不在官方国家列表里 */
const TEXT_ONLY = new Set(['TW', 'XK']);

/**
 * 国旗/区旗：取自 public/flags（country-flag-icons，MIT），3:2 比例，跟随文字高度。
 * 不用 emoji——Windows 上 emoji 国旗会显示成两个字母。
 */
export function CountryFlag({
  code,
  className,
  title,
}: {
  code: string | null | undefined;
  className?: string;
  /** 读屏与悬停提示，例如国家或地区名称 */
  title?: string;
}) {
  const upper = code?.toUpperCase();
  if (!upper || !/^[A-Z]{2}$/.test(upper) || TEXT_ONLY.has(upper)) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 小尺寸静态 SVG
    <img
      src={`/flags/${upper}.svg`}
      alt={title ?? ''}
      title={title}
      width={18}
      height={12}
      loading="lazy"
      className={clsx(
        'inline-block h-[0.85em] w-auto shrink-0 rounded-[1px] align-[-0.08em] shadow-[0_0_0_1px_rgb(0_0_0/12%)]',
        className,
      )}
    />
  );
}
