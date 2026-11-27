import { clsx } from 'clsx';
import { Enso, portraitPhotoInset } from '../brand/Enso';

/** 只裁照片。笔触跨在裁切边缘，外侧墨迹和飞白留在透明区域。 */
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
        'relative isolate mx-auto block aspect-square w-full',
        featured ? 'max-w-[25.25rem]' : 'max-w-[14.9rem]',
      )}
    >
      <span
        className="absolute overflow-hidden rounded-full bg-navy-deep"
        style={{ inset: portraitPhotoInset }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- 肖像来自 CDN */}
        <img
          src={src}
          alt={alt}
          loading={featured ? undefined : 'lazy'}
          className={clsx(
            'size-full object-cover object-top',
            !featured && 'grayscale-[30%] transition duration-500 group-hover:grayscale-0',
          )}
        />
      </span>
      <Enso variant="portrait" className="absolute inset-0 size-full text-accent" />
    </span>
  );
}
