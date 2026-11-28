import { clsx } from 'clsx';

/**
 * 名人肖像（日场）：圆形照片，字标蓝圆环外再绕一道细金线，像制服的金色滚边；照片保持原色。
 * 名人堂照片墙、首页“名人堂一瞥”、名人大版面共用。
 */
export function ExpertPortrait({
  src,
  alt,
  featured = false,
}: {
  src: string;
  alt: string;
  featured?: boolean;
}) {
  return (
    <span
      className={clsx(
        'relative mx-auto block aspect-square w-full',
        featured ? 'max-w-[22rem] p-2' : 'max-w-[13rem] p-1.5',
      )}
    >
      <span aria-hidden="true" className="absolute inset-0 rounded-full border border-teng/80" />
      <span
        className={clsx(
          'block size-full overflow-hidden rounded-full bg-surface ring-navy',
          featured ? 'ring-4' : 'ring-[3px]',
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- 肖像来自 CDN */}
        <img
          src={src}
          alt={alt}
          loading={featured ? undefined : 'lazy'}
          className="size-full object-cover object-top"
        />
      </span>
    </span>
  );
}
