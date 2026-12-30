'use client';
import { useTranslations } from 'next-intl';
import { websiteReader } from '@/i18n/website-reader';
import { websiteImageSource } from '@/i18n/website';
import { useState, useSyncExternalStore, type ComponentProps } from 'react';
import Image from 'next/image';

const mobileQuery = '(max-width: 639px)';
function watchMobile(notify: () => void) {
  const media = window.matchMedia(mobileQuery);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}
const desktop = () => false;
const matchMobile = () => window.matchMedia(mobileQuery).matches;
const noop = () => () => {};

type Props = Omit<ComponentProps<'img'>, 'src' | 'alt' | 'width' | 'height'> & {
  slotKey: string;
  src: string;
  alt: string;
  width?: number;
  height?: number;
  optimized?: boolean;
  fill?: boolean;
  mobileKey?: string;
  mobileSrc?: string;
  siteImage?: { url: string; alt?: string };
};

/** Only replace this occurrence. Leave the original URL, size and styles as a local fallback. */
export function WebsiteImage({
  slotKey,
  src,
  alt,
  optimized,
  fill,
  mobileKey,
  mobileSrc,
  siteImage,
  ...props
}: Props) {
  const { raw: read } = websiteReader(useTranslations());
  const [failed, setFailed] = useState<string[]>([]);
  const [mobileFailed, setMobileFailed] = useState<string>();
  const small = useSyncExternalStore(
    mobileSrc ? watchMobile : noop,
    mobileSrc ? matchMobile : desktop,
    desktop,
  );
  const replacement = read('image.' + slotKey + '.src');
  const mobile = mobileKey && read('image.' + mobileKey + '.src');
  const image = websiteImageSource(replacement, siteImage?.url, src, failed);
  const smallImage = mobile && mobileFailed !== mobile ? mobile : mobileSrc;
  const description =
    small && mobileSrc
      ? (smallImage !== mobileSrc && read('image.' + mobileKey + '.alt')) || alt
      : (image === replacement && read('image.' + slotKey + '.alt')) ||
        (image === siteImage?.url && siteImage.alt) ||
        alt;
  const onError = () => {
    if (mobileSrc && matchMobile()) {
      if (smallImage !== mobileSrc) setMobileFailed(mobile);
    } else if (image !== src) setFailed((current) => [...current, image]);
  };
  if (optimized && image === src) {
    return (
      <Image
        src={src}
        alt={alt}
        fill={fill}
        width={props.width}
        height={props.height}
        sizes={props.sizes}
        loading={props.loading}
        fetchPriority={props.fetchPriority}
        className={props.className}
        unoptimized={!fill}
      />
    );
  }
  const photo = (
    // eslint-disable-next-line @next/next/no-img-element -- Uploaded assets use the configured public media origin.
    <img
      loading="lazy"
      decoding="async"
      {...props}
      src={image}
      alt={description}
      onError={onError}
      style={
        fill
          ? { ...props.style, position: 'absolute', inset: 0, width: '100%', height: '100%' }
          : props.style
      }
    />
  );
  return mobileSrc ? (
    <picture>
      <source media={mobileQuery} srcSet={smallImage} />
      {photo}
    </picture>
  ) : (
    photo
  );
}
